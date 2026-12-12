import {
  ConflictException,
  ForbiddenException,
  GatewayTimeoutException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Content } from '@google/genai';
import { createHash } from 'node:crypto';
import { type Model, Types } from 'mongoose';
import {
  ChatMessage,
  ChatMessageStatus,
} from '../../database/schemas/chat-message.schema.js';
import {
  ChatSession,
  type ChatTurnLease,
} from '../../database/schemas/chat-session.schema.js';
import { Document } from '../../database/schemas/document.schema.js';
import { User } from '../../database/schemas/user.schema.js';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator.js';
import {
  canUserEditDocument,
  canUserManageDocument,
  type DocumentViewer,
} from '../documents/document-visibility.util.js';
import { AnswerBuilder } from './answer-builder.js';
import {
  DocumentContextService,
  type DocumentExcerpt,
} from './document-context.service.js';
import type { CreateChatSessionDto } from './dto/create-chat-session.dto.js';
import type { ListChatQueryDto } from './dto/list-chat-query.dto.js';
import type { RetrieveRagDto, SaveRagChunksDto } from './dto/rag.dto.js';
import type { SendChatMessageDto } from './dto/send-chat-message.dto.js';
import { GeminiService } from './gemini.service.js';

const LEASE_MS = 60_000;
const TURN_TIMEOUT_MS = 45_000;
const MAINTENANCE_MS = 15_000;
const HISTORY_TURNS = 8;
const HISTORY_MAX_BYTES = 12_000;

type StoredSession = ChatSession & { _id: Types.ObjectId };
type StoredMessage = ChatMessage & { _id: Types.ObjectId };
type AuthorizedDocument = Awaited<
  ReturnType<DocumentContextService['getAuthorizedDocument']>
>;

interface SendOptions {
  signal: AbortSignal;
  stream?: {
    start: (ids: {
      sessionId: string;
      userMessageId: string;
      assistantMessageId: string;
    }) => void;
    delta: (text: string) => Promise<void>;
  };
}

@Injectable()
export class AiChatService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AiChatService.name);
  private readonly localTurns = new Map<string, AbortController>();
  private maintenanceTimer?: NodeJS.Timeout;
  private maintenance?: Promise<void>;

  constructor(
    @InjectModel(ChatSession.name)
    private readonly sessions: Model<ChatSession>,
    @InjectModel(ChatMessage.name)
    private readonly messages: Model<ChatMessage>,
    @InjectModel(Document.name)
    private readonly documentsModel: Model<Document>,
    @InjectModel(User.name)
    private readonly users: Model<User>,
    private readonly documentContext: DocumentContextService,
    private readonly gemini: GeminiService,
  ) {}

  async onModuleInit() {
    // Mongoose autoIndex is disabled in production. Create these collections' indexes explicitly.
    await Promise.all([
      this.sessions.createIndexes(),
      this.messages.createIndexes(),
      this.documentContext.ensureIndexes(),
    ]);
    this.maintenanceTimer = setInterval(() => {
      this.maintenance ??= this.cleanUp()
        .catch(() => {
          this.logger.warn('Không thể dọn các phiên chat ở lần chạy này.');
        })
        .finally(() => {
          this.maintenance = undefined;
        });
    }, MAINTENANCE_MS).unref();
  }

  async onModuleDestroy() {
    clearInterval(this.maintenanceTimer);
    for (const controller of this.localTurns.values()) controller.abort();
    await this.maintenance;
  }

  async createSession(user: AuthenticatedUser, dto: CreateChatSessionDto) {
    const documentId = dto.documentId
      ? new Types.ObjectId(dto.documentId)
      : undefined;
    if (documentId)
      await this.documentContext.getAuthorizedDocument(user, documentId);
    const session = await this.sessions.create({
      userId: new Types.ObjectId(user.id),
      documentId,
      title:
        dto.title ?? (documentId ? 'Hỏi đáp tài liệu' : 'Cuộc trò chuyện mới'),
    });
    return this.sessionView(session);
  }

  async listSessions(user: AuthenticatedUser, query: ListChatQueryDto) {
    const limit = query.limit ?? 20;
    const rows = await this.sessions
      .find({
        userId: new Types.ObjectId(user.id),
        deletedAt: null,
        ...this.cursorFilter('lastMessageAt', query.cursor),
      })
      .sort({ lastMessageAt: -1, _id: -1 })
      .limit(limit + 1)
      .lean()
      .exec();
    const page = rows.slice(0, limit);
    const documentIds = page.flatMap((row) =>
      row.documentId ? [row.documentId] : [],
    );
    const allowed = await this.documentContext.getAuthorizedDocumentIds(
      user,
      documentIds,
    );
    return {
      items: page
        .filter((row) => !row.documentId || allowed.has(String(row.documentId)))
        .map((row) => this.sessionView(row)),
      nextCursor:
        rows.length > limit
          ? this.cursor(page[limit - 1], 'lastMessageAt')
          : null,
    };
  }

  async listMessages(
    user: AuthenticatedUser,
    sessionId: string,
    query: ListChatQueryDto,
  ) {
    const session = await this.getSession(user.id, sessionId);
    if (session.documentId)
      await this.documentContext.getAuthorizedDocument(
        user,
        session.documentId,
      );
    await this.expireTurn(session);
    const limit = query.limit ?? 20;
    const rows = await this.messages
      .find({
        sessionId: session._id,
        ...this.cursorFilter('createdAt', query.cursor),
      })
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .lean()
      .exec();
    return {
      items: rows.slice(0, limit).map((row) => this.messageView(row)),
      nextCursor:
        rows.length > limit ? this.cursor(rows[limit - 1], 'createdAt') : null,
    };
  }

  async deleteSession(user: AuthenticatedUser, sessionId: string) {
    const key = {
      _id: new Types.ObjectId(sessionId),
      userId: new Types.ObjectId(user.id),
    };
    const session =
      (await this.sessions
        .findOneAndUpdate(
          { ...key, deletedAt: null },
          {
            $set: { deletedAt: new Date() },
          },
          { returnDocument: 'after' },
        )
        .lean()
        .exec()) ?? (await this.sessions.findOne(key).lean().exec());
    if (!session) throw new NotFoundException('Không tìm thấy phiên chat.');
    this.localTurns.get(String(session._id))?.abort();
    if (!session.activeTurn) await this.purgeSession(session._id);
    return { deleted: true, id: String(session._id) };
  }

  async saveRagChunks(user: AuthenticatedUser, dto: SaveRagChunksDto) {
    if (user.id !== 'n8n-service' && user.role !== 'admin') {
      const targetDoc = await this.documentsModel
        .findById(dto.documentId)
        .lean()
        .exec();
      if (!targetDoc) {
        throw new NotFoundException(
          'Không tìm thấy tài liệu để lưu chỉ mục RAG.',
        );
      }
      if (
        !canUserEditDocument(targetDoc, user) &&
        !canUserManageDocument(targetDoc, user)
      ) {
        throw new ForbiddenException(
          'Bạn không có quyền cập nhật chỉ mục tri thức cho tài liệu này.',
        );
      }
    }
    return this.documentContext.saveDocumentChunks(dto);
  }

  async retrieveRag(
    user: AuthenticatedUser,
    dto: RetrieveRagDto,
    signal?: AbortSignal,
  ) {
    let effectiveViewer: DocumentViewer = user;
    const isPrivilegedCaller =
      user.id === 'n8n-service' || user.role === 'admin';
    const hasTargetOverride = Boolean(
      dto.targetUserId?.trim() || dto.targetEmail?.trim(),
    );

    if (isPrivilegedCaller && hasTargetOverride) {
      const targetId = dto.targetUserId?.trim();
      const targetEmail = dto.targetEmail?.trim().toLowerCase();
      let foundUser: { _id: Types.ObjectId; email: string; role: string } | null =
        null;

      if (targetId && Types.ObjectId.isValid(targetId)) {
        foundUser = await this.users
          .findById(targetId)
          .select('_id email role')
          .lean()
          .exec();
      }
      if (!foundUser && targetEmail) {
        foundUser = await this.users
          .findOne({ email: targetEmail })
          .select('_id email role')
          .lean()
          .exec();
      }

      if (foundUser) {
        effectiveViewer = {
          id: String(foundUser._id),
          email: foundUser.email,
          role: foundUser.role,
        };
      } else {
        effectiveViewer = {
          id: targetId && Types.ObjectId.isValid(targetId) ? targetId : undefined,
          email: targetEmail || undefined,
          role: dto.targetRole?.trim() || 'viewer',
        };
      }
    }

    const chunks = await this.documentContext.retrieveChunksForRag(
      effectiveViewer,
      {
        query: dto.query,
        documentId: dto.documentId,
        topK: dto.topK,
      },
      signal,
    );

    return {
      query: dto.query,
      retrievedCount: chunks.length,
      chunks: chunks.map((chunk) => ({
        ...chunk,
        documentId: String(chunk.documentId),
      })),
    };
  }

  async getRagStatus(user: AuthenticatedUser) {
    return this.documentContext.getRagStatus(user);
  }

  async reindexRagVault(user: AuthenticatedUser, signal?: AbortSignal) {
    return this.documentContext.reindexViewerVault(user, signal);
  }

  async send(
    user: AuthenticatedUser,
    dto: SendChatMessageDto,
    options: SendOptions,
  ) {
    const session = await this.getSession(user.id, dto.sessionId);
    const document =
      session.documentId &&
      (await this.documentContext.getAuthorizedDocument(
        user,
        session.documentId,
      ));
    await this.expireTurn(session);
    const requestHash = createHash('sha256').update(dto.content).digest('hex');
    const existing = await this.findAssistant(session._id, dto.clientMessageId);
    if (existing) return this.replay(existing, requestHash);
    this.gemini.assertAvailable(Boolean(document));
    options.signal.throwIfAborted();

    const lease: ChatTurnLease = {
      clientMessageId: dto.clientMessageId,
      requestHash,
      expiresAt: new Date(Date.now() + LEASE_MS),
    };
    const acquired = await this.sessions
      .updateOne(
        {
          _id: session._id,
          deletedAt: null,
          activeTurn: null,
        },
        { $set: { activeTurn: lease } },
      )
      .exec();
    if (!acquired.modifiedCount) {
      const concurrent = await this.findAssistant(
        session._id,
        dto.clientMessageId,
      );
      if (concurrent) return this.replay(concurrent, requestHash);
      await this.getSession(user.id, dto.sessionId);
      throw new ConflictException('Phiên chat đang xử lý một câu hỏi.');
    }

    const local = new AbortController();
    const localKey = String(session._id);
    this.localTurns.set(localKey, local);
    const deadline = AbortSignal.timeout(TURN_TIMEOUT_MS);
    const signal = AbortSignal.any([options.signal, local.signal, deadline]);
    try {
      signal.throwIfAborted();
      const assistant = await this.ensureAssistant(session._id, lease);
      // A duplicate may have finished between the first lookup and obtaining the lease.
      if (
        assistant.requestHash !== requestHash ||
        assistant.status !== ChatMessageStatus.PENDING
      ) {
        return await this.replay(assistant, requestHash);
      }
      if (assistant.leaseExpiresAt.getTime() !== lease.expiresAt.getTime()) {
        // A previous process may have paused between obtaining its lease and writing the placeholder.
        await this.settleTurn(
          session._id,
          {
            clientMessageId: assistant.clientMessageId,
            requestHash: assistant.requestHash,
            expiresAt: assistant.leaseExpiresAt,
          },
          ChatMessageStatus.FAILED,
        );
        const previous = await this.findAssistant(
          session._id,
          dto.clientMessageId,
        );
        if (!previous) throw new ConflictException('Lượt chat đã kết thúc.');
        return await this.replay(previous, requestHash);
      }
      signal.throwIfAborted();
      const userMessage = await this.saveQuestion(
        session._id,
        lease,
        dto.content,
      );
      const history = await this.loadHistory(
        session._id,
        dto.clientMessageId,
        document || undefined,
      );
      const lastQuestion = history.at(-2)?.parts?.[0]?.text ?? '';
      let excerpts: DocumentExcerpt[] = [];
      if (document) {
        excerpts = await this.documentContext.getExcerpts(
          document,
          `${dto.content}\n${lastQuestion}`,
          signal,
        );
      } else if (this.gemini.isDocumentContextAvailable()) {
        const ragResults = await this.documentContext.retrieveChunksForRag(
          user,
          { query: `${dto.content}\n${lastQuestion}` },
          signal,
        );
        excerpts = ragResults.map(({ score: _score, ...excerpt }) => excerpt);
      }

      const useDocumentContext = Boolean(document) || excerpts.length > 0;
      await this.checkTurn(
        session,
        lease,
        user,
        document || undefined,
        signal,
      );

      const ids = {
        sessionId: localKey,
        userMessageId: String(userMessage._id),
        assistantMessageId: String(assistant._id),
      };
      const answer = new AnswerBuilder(excerpts);
      let streamingStarted = false;
      const emit = async (delta: string) => {
        if (!options.stream || !delta) return;
        if (!streamingStarted) {
          options.stream.start(ids);
          streamingStarted = true;
        }
        await options.stream.delta(delta);
      };
      const result = await this.gemini.generate(
        [...history, this.userContent(dto.content, excerpts)],
        useDocumentContext,
        signal,
        async (text) => {
          signal.throwIfAborted();
          await emit(answer.append(text));
        },
        Boolean(options.stream),
      );
      const { content, citations, tail } = answer.finish();
      if (!content)
        throw new UnprocessableEntityException(
          'AI không tạo được câu trả lời.',
        );
      await emit(tail);
      await this.checkTurn(
        session,
        lease,
        user,
        document || undefined,
        signal,
      );
      const saved = await this.messages
        .findOneAndUpdate(
          {
            _id: assistant._id,
            status: ChatMessageStatus.PENDING,
            requestHash,
            leaseExpiresAt: lease.expiresAt,
          },
          {
            $set: {
              status: ChatMessageStatus.COMPLETED,
              content,
              citations,
              documentHash: document ? document.fileHash : undefined,
              documentVersion: document
                ? (document.currentVersion ?? 1)
                : undefined,
              model: result.model,
              usage: result.usage,
            },
          },
          { returnDocument: 'after' },
        )
        .lean()
        .exec();
      if (!saved) throw new ConflictException('Lượt chat đã kết thúc.');
      await this.checkTurn(
        session,
        lease,
        user,
        document || undefined,
        signal,
      );
      return this.turnView(saved, userMessage);
    } catch (error) {
      const cancelled = options.signal.aborted || local.signal.aborted;
      try {
        await this.settleTurn(
          session._id,
          lease,
          cancelled ? ChatMessageStatus.CANCELLED : ChatMessageStatus.FAILED,
        );
      } catch {
        this.logger.warn(
          'Trạng thái lượt chat sẽ được khôi phục khi khóa hết hạn.',
        );
      }
      if (deadline.aborted && !cancelled)
        throw new GatewayTimeoutException('Lượt chat đã hết thời gian xử lý.');
      throw error;
    } finally {
      if (this.localTurns.get(localKey) === local)
        this.localTurns.delete(localKey);
      // If a DB operation failed partway, the pending assistant remains fenced by the lease.
      try {
        const assistant = await this.findAssistant(
          session._id,
          lease.clientMessageId,
        );
        if (assistant && assistant.status !== ChatMessageStatus.PENDING) {
          await this.releaseTurn(session._id, lease);
        }
      } catch {
        this.logger.warn('Khóa lượt chat sẽ được dọn sau khi hết hạn.');
      }
    }
  }

  private async getSession(
    userId: string,
    sessionId: string,
  ): Promise<StoredSession> {
    const session = await this.sessions
      .findOne({
        _id: new Types.ObjectId(sessionId),
        userId: new Types.ObjectId(userId),
        deletedAt: null,
      })
      .lean()
      .exec();
    if (!session) throw new NotFoundException('Không tìm thấy phiên chat.');
    return session;
  }

  private findAssistant(sessionId: Types.ObjectId, clientMessageId: string) {
    return this.messages
      .findOne({ sessionId, clientMessageId, role: 'assistant' })
      .lean()
      .exec();
  }

  private async replay(assistant: StoredMessage, requestHash: string) {
    if (assistant.requestHash !== requestHash) {
      throw new ConflictException(
        'clientMessageId đã được dùng cho một câu hỏi khác.',
      );
    }
    if (assistant.status === ChatMessageStatus.PENDING) {
      throw new ConflictException('Câu hỏi này đang được xử lý.');
    }
    const question = await this.messages
      .findOne({
        sessionId: assistant.sessionId,
        clientMessageId: assistant.clientMessageId,
        role: 'user',
      })
      .lean()
      .exec();
    return this.turnView(assistant, question);
  }

  private async ensureAssistant(
    sessionId: Types.ObjectId,
    lease: ChatTurnLease,
  ) {
    const key = {
      sessionId,
      clientMessageId: lease.clientMessageId,
      role: 'assistant',
    } as const;
    try {
      return await this.messages
        .findOneAndUpdate(
          key,
          {
            $setOnInsert: {
              ...key,
              status: ChatMessageStatus.PENDING,
              requestHash: lease.requestHash,
              leaseExpiresAt: lease.expiresAt,
              createdAt: new Date(lease.expiresAt.getTime() - LEASE_MS + 1),
            },
          },
          { upsert: true, returnDocument: 'after' },
        )
        .lean()
        .exec();
    } catch (error) {
      if (
        typeof error !== 'object' ||
        !error ||
        !('code' in error) ||
        error.code !== 11000
      )
        throw error;
      const existing = await this.findAssistant(
        sessionId,
        lease.clientMessageId,
      );
      if (!existing) throw error;
      return existing;
    }
  }

  private saveQuestion(
    sessionId: Types.ObjectId,
    lease: ChatTurnLease,
    content: string,
  ) {
    const key = {
      sessionId,
      clientMessageId: lease.clientMessageId,
      role: 'user',
    } as const;
    return this.messages
      .findOneAndUpdate(
        key,
        {
          $setOnInsert: {
            ...key,
            content,
            requestHash: lease.requestHash,
            status: ChatMessageStatus.COMPLETED,
            leaseExpiresAt: lease.expiresAt,
            createdAt: new Date(lease.expiresAt.getTime() - LEASE_MS),
          },
        },
        { upsert: true, returnDocument: 'after' },
      )
      .lean()
      .exec();
  }

  private async loadHistory(
    sessionId: Types.ObjectId,
    clientMessageId: string,
    document?: AuthorizedDocument,
  ) {
    const answers = await this.messages
      .find({
        sessionId,
        role: 'assistant',
        status: ChatMessageStatus.COMPLETED,
        clientMessageId: { $ne: clientMessageId },
        ...(document
          ? {
              documentHash: document.fileHash,
              documentVersion: document.currentVersion ?? 1,
            }
          : {}),
      })
      .sort({ createdAt: -1, _id: -1 })
      .limit(HISTORY_TURNS)
      .lean()
      .exec();
    const questions = await this.messages
      .find({
        sessionId,
        role: 'user',
        clientMessageId: {
          $in: answers.map((answer) => answer.clientMessageId),
        },
      })
      .lean()
      .exec();
    const byClientId = new Map(
      questions.map((question) => [question.clientMessageId, question.content]),
    );
    const history: Content[] = [];
    let bytes = 0;
    for (const answer of answers) {
      const question = byClientId.get(answer.clientMessageId);
      if (!question) continue;
      bytes += Buffer.byteLength(question) + Buffer.byteLength(answer.content);
      if (bytes > HISTORY_MAX_BYTES) break;
      history.unshift(
        { role: 'user', parts: [{ text: question }] },
        {
          role: 'model',
          parts: [{ text: answer.content.replace(/\[S\d+\]/g, '') }],
        },
      );
    }
    return history;
  }

  private userContent(question: string, excerpts: DocumentExcerpt[]): Content {
    const parts = excerpts.length
      ? [
          {
            text: JSON.stringify({
              excerpts: excerpts.map(({ chunkId, documentTitle, text }) => ({
                id: chunkId,
                ...(documentTitle ? { title: documentTitle } : {}),
                text,
              })),
            }),
          },
          { text: question },
        ]
      : [{ text: question }];
    return { role: 'user', parts };
  }

  private async checkTurn(
    session: StoredSession,
    lease: ChatTurnLease,
    user: AuthenticatedUser,
    document: AuthorizedDocument | undefined,
    signal: AbortSignal,
  ) {
    signal.throwIfAborted();
    if (document) {
      const current = await this.documentContext.getAuthorizedDocument(
        user,
        document._id,
      );
      if (
        current.fileHash !== document.fileHash ||
        current.currentVersion !== document.currentVersion ||
        current.integrityStatus !== document.integrityStatus ||
        current.isMissing
      ) {
        throw new ConflictException('Tài liệu đã thay đổi trong lượt chat.');
      }
    }
    const active = await this.sessions.exists({
      ...this.leaseFilter(session._id, lease),
      deletedAt: null,
    });
    if (!active || lease.expiresAt.getTime() <= Date.now()) {
      throw new ConflictException('Phiên hoặc lượt chat đã kết thúc.');
    }
    signal.throwIfAborted();
  }

  private async expireTurn(session: StoredSession) {
    if (
      !session.activeTurn ||
      session.activeTurn.expiresAt.getTime() > Date.now()
    )
      return;
    await this.settleTurn(
      session._id,
      session.activeTurn,
      session.deletedAt
        ? ChatMessageStatus.CANCELLED
        : ChatMessageStatus.FAILED,
    );
    await this.releaseTurn(session._id, session.activeTurn);
  }

  private async settleTurn(
    sessionId: Types.ObjectId,
    lease: ChatTurnLease,
    status: ChatMessageStatus,
  ) {
    await this.messages
      .updateOne(
        {
          sessionId,
          clientMessageId: lease.clientMessageId,
          role: 'assistant',
          requestHash: lease.requestHash,
          status: ChatMessageStatus.PENDING,
          leaseExpiresAt: lease.expiresAt,
        },
        { $set: { status } },
      )
      .exec();
  }

  private leaseFilter(sessionId: Types.ObjectId, lease: ChatTurnLease) {
    return {
      _id: sessionId,
      'activeTurn.clientMessageId': lease.clientMessageId,
      'activeTurn.requestHash': lease.requestHash,
      'activeTurn.expiresAt': lease.expiresAt,
    };
  }

  private async releaseTurn(sessionId: Types.ObjectId, lease: ChatTurnLease) {
    const session = await this.sessions
      .findOneAndUpdate(
        this.leaseFilter(sessionId, lease),
        {
          $unset: { activeTurn: 1 },
          $max: { lastMessageAt: new Date() },
        },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
    if (session?.deletedAt) await this.purgeSession(sessionId);
  }

  private async purgeSession(sessionId: Types.ObjectId) {
    await this.messages.deleteMany({ sessionId }).exec();
    await this.sessions
      .updateOne(
        { _id: sessionId, purgedAt: null },
        { $set: { purgedAt: new Date() } },
      )
      .exec();
  }

  private async cleanUp() {
    const expired = await this.sessions
      .find({ 'activeTurn.expiresAt': { $lte: new Date() } })
      .limit(50)
      .lean()
      .exec();
    for (const session of expired) await this.expireTurn(session);
    const deleted = await this.sessions
      .find({ deletedAt: { $ne: null }, purgedAt: null, activeTurn: null })
      .limit(50)
      .lean()
      .exec();
    for (const session of deleted) await this.purgeSession(session._id);
  }

  private sessionView(session: StoredSession) {
    const { _id, title, documentId, lastMessageAt, createdAt } = session;
    return { id: String(_id), title, documentId, lastMessageAt, createdAt };
  }

  private messageView(message: StoredMessage) {
    const {
      _id,
      clientMessageId,
      role,
      content,
      status,
      citations,
      model,
      usage,
      createdAt,
    } = message;
    return {
      id: String(_id),
      clientMessageId,
      role,
      content,
      status,
      citations,
      model,
      usage,
      createdAt,
    };
  }

  private turnView(assistant: StoredMessage, question: StoredMessage | null) {
    return {
      sessionId: String(assistant.sessionId),
      userMessage: question && this.messageView(question),
      assistantMessage: this.messageView(assistant),
    };
  }

  private cursor(
    row: { _id: Types.ObjectId } & Partial<
      Record<'createdAt' | 'lastMessageAt', Date>
    >,
    field: 'createdAt' | 'lastMessageAt',
  ) {
    return `${row[field]!.getTime()}.${String(row._id)}`;
  }

  private cursorFilter(field: 'createdAt' | 'lastMessageAt', cursor?: string) {
    if (!cursor) return {};
    const [time, id] = cursor.split('.');
    const date = new Date(Number(time));
    return {
      $or: [
        { [field]: { $lt: date } },
        { [field]: date, _id: { $lt: new Types.ObjectId(id) } },
      ],
    };
  }
}
