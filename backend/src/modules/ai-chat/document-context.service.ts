import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'node:crypto';
import { open, realpath } from 'node:fs/promises';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { type Model, Types } from 'mongoose';
import { appConfig } from '../../config/app.config.js';
import type { ChatCitation } from '../../database/schemas/chat-message.schema.js';
import { DocumentChunk } from '../../database/schemas/document-chunk.schema.js';
import {
  Document,
  DocumentStatus,
  IntegrityStatus,
} from '../../database/schemas/document.schema.js';
import {
  buildVisibleDocumentsFilter,
  type DocumentViewer,
} from '../documents/document-visibility.util.js';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const DEFAULT_CHUNK_SIZE = 800;
const DEFAULT_CHUNK_OVERLAP = 150;
const MAX_CHUNKS = 6;
const MAX_LAZY_INDEX_PER_QUERY = 25;
const CLIP_BODY = '\n## Nội dung gốc đã chọn\n';
const TEXT_TYPES = new Set([
  'text/plain',
  'text/csv',
  'text/markdown',
  'text/x-markdown',
]);
const RAG_MIME_REGEX =
  /^(application\/pdf|text\/(plain|csv|markdown|x-markdown))(\s*;|$)/i;

const RAG_STOP_WORDS = new Set([
  // Vietnamese stop words (normalized, without diacritics)
  'la',
  'gi',
  'cua',
  'va',
  'cho',
  'trong',
  'cac',
  'mot',
  'nay',
  'co',
  'duoc',
  've',
  'tai',
  'lieu',
  'nhu',
  'the',
  'nao',
  'bao',
  'nhieu',
  'oi',
  'hay',
  'biet',
  'hoi',
  'voi',
  'den',
  'tu',
  'theo',
  'khong',
  'nhung',
  'nguoi',
  'khi',
  'sau',
  'truoc',
  'kia',
  'day',
  'do',
  'se',
  'da',
  'dang',
  'bi',
  'bang',
  'tren',
  'duoi',
  'cung',
  'con',
  'rat',
  'hoac',
  'neu',
  'thi',
  'ma',
  'de',
  'can',
  'phai',
  'noi',
  'dung',
  'thong',
  'tin',
  'xin',
  'vui',
  'long',
  'giup',
  'toi',
  'ban',
  'minh',
  'chung',
  'xem',
  'tim',
  'kiem',
  'tom',
  'tat',
  // English stop words
  'what',
  'is',
  'are',
  'was',
  'were',
  'the',
  'of',
  'and',
  'in',
  'for',
  'to',
  'on',
  'by',
  'at',
  'from',
  'with',
  'about',
  'how',
  'much',
  'many',
  'who',
  'when',
  'where',
  'which',
  'this',
  'that',
  'these',
  'those',
  'can',
  'could',
  'would',
  'should',
  'please',
  'tell',
  'me',
  'find',
]);

function isGenericYearOrShortNumber(token: string): boolean {
  return /^(?:19|20)\d{2}$/.test(token) || /^\d{2,3}$/.test(token);
}

function isSpecificIdentifierToken(token: string): boolean {
  return (
    (/[a-z]/.test(token) && /\d/.test(token)) ||
    (token.length >= 5 && !isGenericYearOrShortNumber(token))
  );
}

function extractSpecificCodes(rawQuery: string): string[] {
  const matches =
    rawQuery.match(/\b[A-Za-z0-9]{2,}(?:[-_][A-Za-z0-9]{2,})+\b/g) ?? [];
  return Array.from(
    new Set(
      matches
        .filter((code) => /[A-Za-z]/.test(code) && /\d/.test(code))
        .map((code) => code.toLowerCase()),
    ),
  );
}

export type RagViewer = DocumentViewer | string;

export interface DocumentExcerpt extends ChatCitation {
  text: string;
}

export interface RagChunkResult extends DocumentExcerpt {
  score: number;
}

export interface PlainTextChunk {
  chunkIndex: number;
  chunkId: string;
  text: string;
  startLine?: number;
  endLine?: number;
  normalizedTokens: string[];
}

export interface RagStatusSummary {
  totalEligibleDocs: number;
  indexedDocs: number;
  totalChunks: number;
}

function normalizeViewer(viewer: RagViewer): DocumentViewer {
  return typeof viewer === 'string' ? { id: viewer } : viewer;
}

function countNewlines(text: string, from: number, to: number): number {
  let count = 0;
  for (let i = from; i < to; i += 1) {
    if (text.charCodeAt(i) === 10) count += 1;
  }
  return count;
}

@Injectable()
export class DocumentContextService {
  private readonly logger = new Logger(DocumentContextService.name);

  constructor(
    @InjectModel(Document.name) private readonly documents: Model<Document>,
    @InjectModel(DocumentChunk.name)
    private readonly chunksModel: Model<DocumentChunk>,
  ) {}

  async ensureIndexes() {
    await this.chunksModel.createIndexes();
  }

  private accessibleDocumentFilter(viewer: RagViewer): Record<string, unknown> {
    const normalized = normalizeViewer(viewer);
    const visibilityFilter = buildVisibleDocumentsFilter(
      normalized,
      'accessible',
    );
    const baseFilter: Record<string, unknown> = {
      status: { $in: [DocumentStatus.ACTIVE, DocumentStatus.ARCHIVED] },
      isConfidential: { $ne: true },
    };
    return Object.keys(visibilityFilter).length > 0
      ? { $and: [baseFilter, visibilityFilter] }
      : baseFilter;
  }

  private ragEligibleFilter(
    viewer: RagViewer,
    documentId?: Types.ObjectId,
  ): Record<string, unknown> {
    const clauses: Record<string, unknown>[] = [
      this.accessibleDocumentFilter(viewer),
      {
        isMissing: { $ne: true },
        integrityStatus: IntegrityStatus.INTACT,
        fileSize: { $lte: MAX_FILE_BYTES },
        mimeType: { $regex: RAG_MIME_REGEX },
      },
    ];
    if (documentId) {
      clauses.push({ _id: documentId });
    }
    return { $and: clauses };
  }

  async getAuthorizedDocument(
    viewer: RagViewer,
    documentId: Types.ObjectId,
  ) {
    const document = await this.documents
      .findOne({
        $and: [{ _id: documentId }, this.accessibleDocumentFilter(viewer)],
      })
      .lean()
      .exec();

    if (!document) {
      throw new NotFoundException(
        'Không tìm thấy tài liệu có thể dùng cho chat.',
      );
    }
    return document;
  }

  async getAuthorizedDocumentIds(
    viewer: RagViewer,
    documentIds: Types.ObjectId[],
  ) {
    if (!documentIds.length) return new Set<string>();
    const allowed = await this.documents
      .find({
        $and: [
          { _id: { $in: documentIds } },
          this.accessibleDocumentFilter(viewer),
        ],
      })
      .select('_id')
      .lean()
      .exec();
    return new Set(allowed.map((row) => String(row._id)));
  }

  normalizeSearchString(text: string): string {
    return text
      .normalize('NFD')
      .toLowerCase()
      .replace(/\p{M}/gu, '')
      .replace(/đ/g, 'd')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private extractWords(text: string): string[] {
    return (
      text
        .normalize('NFD')
        .toLowerCase()
        .replace(/\p{M}/gu, '')
        .replace(/đ/g, 'd')
        .match(/[\p{L}\p{N}]{2,}/gu) ?? []
    );
  }

  normalizeTokens(text: string): string[] {
    return Array.from(new Set(this.extractWords(text)));
  }

  chunkPlainText(
    text: string,
    opts?: {
      chunkSize?: number;
      overlap?: number;
      firstLine?: number;
      includeLines?: boolean;
    },
  ): PlainTextChunk[] {
    const normalized = text.replace(/\r\n?/g, '\n');
    if (!normalized.trim()) return [];

    const chunkSize = Math.max(200, opts?.chunkSize ?? DEFAULT_CHUNK_SIZE);
    const overlap = Math.min(
      Math.max(0, opts?.overlap ?? DEFAULT_CHUNK_OVERLAP),
      Math.floor(chunkSize / 2),
    );
    const firstLine = opts?.firstLine ?? 1;
    const includeLines = opts?.includeLines ?? true;

    const results: PlainTextChunk[] = [];
    let start = 0;

    while (start < normalized.length) {
      let end = Math.min(start + chunkSize, normalized.length);
      if (end < normalized.length) {
        const window = normalized.slice(start, end);
        const minBoundary = Math.floor(chunkSize * 0.45);
        const paraBreak = window.lastIndexOf('\n\n');
        const lineBreak = window.lastIndexOf('\n');
        const sentenceBreak = Math.max(
          window.lastIndexOf('. '),
          window.lastIndexOf('! '),
          window.lastIndexOf('? '),
        );
        const wordBreak = window.lastIndexOf(' ');

        if (paraBreak > minBoundary) {
          end = start + paraBreak + 2;
        } else if (lineBreak > minBoundary) {
          end = start + lineBreak + 1;
        } else if (sentenceBreak > minBoundary) {
          end = start + sentenceBreak + 2;
        } else if (wordBreak > minBoundary) {
          end = start + wordBreak + 1;
        } else if (/^[\uDC00-\uDFFF]$/.test(normalized[end])) {
          end -= 1;
        }
      }

      const rawChunk = normalized.slice(start, end);
      const trimmed = rawChunk.trim();
      if (trimmed) {
        const chunkIndex = results.length;
        const item: PlainTextChunk = {
          chunkIndex,
          chunkId: `C${chunkIndex + 1}`,
          text: trimmed,
          normalizedTokens: this.normalizeTokens(trimmed),
        };
        if (includeLines) {
          const leadingOffset = rawChunk.indexOf(trimmed);
          const contentStart = start + Math.max(0, leadingOffset);
          const contentEnd = contentStart + trimmed.length;
          const startLine = firstLine + countNewlines(normalized, 0, contentStart);
          const endLine = Math.max(
            startLine,
            firstLine + countNewlines(normalized, 0, contentEnd),
          );
          item.startLine = startLine;
          item.endLine = endLine;
        }
        results.push(item);
      }

      if (end >= normalized.length) break;

      let nextStart = Math.max(start + 1, end - overlap);
      if (nextStart < end && nextStart > start + 1) {
        const snapSlice = normalized.slice(
          nextStart,
          Math.min(end, nextStart + 40),
        );
        const spaceIdx = snapSlice.search(/[\s\n]/);
        if (spaceIdx > 0 && nextStart + spaceIdx + 1 < end) {
          nextStart += spaceIdx + 1;
        }
      }
      start = nextStart;
    }

    return results;
  }

  async saveDocumentChunks(input: {
    documentId: string;
    fileHash?: string;
    versionNumber?: number;
    source?: string;
    chunks: Array<{
      chunkIndex?: number;
      chunkId?: string;
      text: string;
      startLine?: number;
      endLine?: number;
    }>;
  }) {
    if (!input.documentId || !Types.ObjectId.isValid(input.documentId)) {
      throw new BadRequestException('documentId không hợp lệ.');
    }

    const docObjectId = new Types.ObjectId(input.documentId);
    const doc = await this.documents
      .findOne({ _id: docObjectId, status: { $ne: DocumentStatus.DELETED } })
      .lean()
      .exec();
    if (!doc) {
      throw new NotFoundException('Không tìm thấy tài liệu để lưu chỉ mục RAG.');
    }

    const fileHash = input.fileHash?.trim() || doc.fileHash;
    const versionNumber = input.versionNumber ?? doc.currentVersion ?? 1;
    const source = input.source?.trim() || 'backend-rag-indexer';

    const usedIndexes = new Set<number>();
    const prepared = (Array.isArray(input.chunks) ? input.chunks : [])
      .filter(
        (item) => typeof item?.text === 'string' && item.text.trim().length > 0,
      )
      .map((item, idx) => {
        const cleanText = item.text.trim();
        let chunkIndex =
          typeof item.chunkIndex === 'number' &&
          Number.isInteger(item.chunkIndex) &&
          item.chunkIndex >= 0 &&
          !usedIndexes.has(item.chunkIndex)
            ? item.chunkIndex
            : idx;
        while (usedIndexes.has(chunkIndex)) chunkIndex += 1;
        usedIndexes.add(chunkIndex);

        const chunkId =
          typeof item.chunkId === 'string' && item.chunkId.trim()
            ? item.chunkId.trim()
            : `C${chunkIndex + 1}`;
        return {
          documentId: doc._id,
          documentTitle: doc.title,
          fileHash,
          versionNumber,
          chunkIndex,
          chunkId,
          text: cleanText,
          normalizedTokens: this.normalizeTokens(cleanText),
          ...(typeof item.startLine === 'number'
            ? { startLine: item.startLine }
            : {}),
          ...(typeof item.endLine === 'number'
            ? { endLine: item.endLine }
            : {}),
          source,
          ownerId: doc.uploadedBy,
          ownerEmail: doc.ownerEmail?.trim().toLowerCase(),
        };
      });

    await this.chunksModel.deleteMany({ documentId: doc._id }).exec();
    if (prepared.length > 0) {
      await this.chunksModel.insertMany(prepared, { ordered: true });
    }

    const ragMetaUpdate = {
      ragIndexed: prepared.length > 0,
      ragChunkCount: prepared.length,
      ragIndexedAt: new Date().toISOString(),
      ragIndexedHash: fileHash,
      ragSource: source,
    };

    if (doc.metadata && typeof doc.metadata === 'object') {
      await this.documents
        .updateOne(
          { _id: doc._id },
          {
            $set: {
              'metadata.ragIndexed': ragMetaUpdate.ragIndexed,
              'metadata.ragChunkCount': ragMetaUpdate.ragChunkCount,
              'metadata.ragIndexedAt': ragMetaUpdate.ragIndexedAt,
              'metadata.ragIndexedHash': ragMetaUpdate.ragIndexedHash,
              'metadata.ragSource': ragMetaUpdate.ragSource,
            },
          },
        )
        .exec();
    } else {
      await this.documents
        .updateOne({ _id: doc._id }, { $set: { metadata: ragMetaUpdate } })
        .exec();
    }

    return {
      documentId: String(doc._id),
      title: doc.title,
      chunksIndexed: prepared.length,
      fileHash,
      versionNumber,
    };
  }

  private async extractCleanTextFromDocument(
    document: Document & { _id: Types.ObjectId },
    signal: AbortSignal,
  ): Promise<{ text: string; firstLine: number; mime: string }> {
    if (
      document.isMissing ||
      document.integrityStatus !== IntegrityStatus.INTACT
    ) {
      throw new ConflictException(
        'Tệp tài liệu thiếu hoặc chưa xác minh được tính toàn vẹn.',
      );
    }
    const mime = (document.mimeType || '').split(';', 1)[0].trim().toLowerCase();
    if (mime !== 'application/pdf' && !TEXT_TYPES.has(mime)) {
      throw new UnprocessableEntityException(
        'Chat hỗ trợ PDF có văn bản, TXT, CSV và Markdown.',
      );
    }

    const bytes = await this.readVerifiedFile(document, signal);
    let text: string;
    if (
      mime === 'application/pdf' &&
      bytes.subarray(0, 1024).includes('%PDF-')
    ) {
      text = await this.extractPdf(bytes, signal);
    } else if (TEXT_TYPES.has(mime)) {
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        throw new UnprocessableEntityException('Tệp văn bản cần dùng UTF-8.');
      }
    } else {
      throw new UnprocessableEntityException('Tệp PDF không hợp lệ.');
    }

    let firstLine = 1;
    if (document.metadata?.clippedFromBrowser === true) {
      const bodyStart = document.metadata.chatContentStart;
      if (
        typeof bodyStart === 'number' &&
        Number.isSafeInteger(bodyStart) &&
        bodyStart >= CLIP_BODY.length &&
        text.slice(bodyStart - CLIP_BODY.length, bodyStart) === CLIP_BODY
      ) {
        firstLine += text.slice(0, bodyStart).split(/\r\n?|\n/).length - 1;
        text = text.slice(bodyStart);
      }
    }

    text = text.replace(/\r\n?/g, '\n');
    if (!text.trim() || text.includes('\0')) {
      throw new UnprocessableEntityException(
        'Không trích xuất được văn bản từ tài liệu.',
      );
    }

    return { text, firstLine, mime };
  }

  async indexDocumentFromDisk(
    document: Document & { _id: Types.ObjectId },
    signal?: AbortSignal,
  ) {
    const effectiveSignal = signal ?? AbortSignal.timeout(15_000);
    const { text, firstLine, mime } = await this.extractCleanTextFromDocument(
      document,
      effectiveSignal,
    );
    const chunks = this.chunkPlainText(text, {
      chunkSize: DEFAULT_CHUNK_SIZE,
      overlap: DEFAULT_CHUNK_OVERLAP,
      firstLine,
      includeLines: mime !== 'application/pdf',
    });
    return this.saveDocumentChunks({
      documentId: String(document._id),
      fileHash: document.fileHash,
      versionNumber: document.currentVersion ?? 1,
      source: 'backend-rag-indexer',
      chunks,
    });
  }

  private scoreChunks<
    T extends {
      documentId: Types.ObjectId;
      documentTitle: string;
      chunkIndex: number;
      text: string;
      normalizedTokens?: string[];
    },
  >(
    chunks: T[],
    query: string,
  ): {
    queryTokens: string[];
    nonGenericQueryTokens: string[];
    specificCodes: string[];
    scored: Array<{
      chunk: T;
      score: number;
      matchedMeaningfulCount: number;
      matchedNonGenericTokens: string[];
      matchedCode: boolean;
      matchedExactPhrase: boolean;
    }>;
  } {
    if (!chunks.length) {
      return {
        queryTokens: [],
        nonGenericQueryTokens: [],
        specificCodes: [],
        scored: [],
      };
    }

    const rawQueryWords = this.extractWords(query);
    const filteredQueryWords = rawQueryWords.filter(
      (word) => !RAG_STOP_WORDS.has(word),
    );
    const meaningfulWords =
      filteredQueryWords.length > 0 ? filteredQueryWords : rawQueryWords;
    const queryTokens = Array.from(new Set(meaningfulWords));
    const nonGenericQueryTokens = queryTokens.filter(
      (token) => !isGenericYearOrShortNumber(token),
    );
    const specificCodes = extractSpecificCodes(query);
    const normalizedQuery = this.normalizeSearchString(query);

    const bigrams: string[] = [];
    for (let i = 0; i + 1 < meaningfulWords.length; i += 1) {
      const a = meaningfulWords[i];
      const b = meaningfulWords[i + 1];
      if (isGenericYearOrShortNumber(a) && isGenericYearOrShortNumber(b)) {
        continue;
      }
      bigrams.push(`${a} ${b}`);
    }

    if (queryTokens.length === 0) {
      return {
        queryTokens: [],
        nonGenericQueryTokens: [],
        specificCodes,
        scored: chunks.map((chunk) => ({
          chunk,
          score: 0,
          matchedMeaningfulCount: 0,
          matchedNonGenericTokens: [],
          matchedCode: false,
          matchedExactPhrase: false,
        })),
      };
    }

    const totalDocs = chunks.length;
    const dfMap = new Map<string, number>();
    const prepared = chunks.map((chunk) => {
      const words = this.extractWords(chunk.text);
      const tfMap = new Map<string, number>();
      for (const word of words) {
        tfMap.set(word, (tfMap.get(word) ?? 0) + 1);
      }
      const uniqueTokens =
        Array.isArray(chunk.normalizedTokens) &&
        chunk.normalizedTokens.length > 0
          ? new Set(chunk.normalizedTokens)
          : new Set(words);
      for (const token of queryTokens) {
        if (uniqueTokens.has(token)) {
          dfMap.set(token, (dfMap.get(token) ?? 0) + 1);
        }
      }
      const lowerRawText = chunk.text.toLowerCase();
      const lowerRawTitle = (chunk.documentTitle || '').toLowerCase();
      return {
        chunk,
        tfMap,
        docLen: Math.max(1, words.length),
        lowerRawText,
        lowerRawTitle,
        normalizedText: this.normalizeSearchString(chunk.text),
        normalizedTitle: this.normalizeSearchString(chunk.documentTitle || ''),
        titleTokens: new Set(this.extractWords(chunk.documentTitle || '')),
      };
    });

    const avgDocLen =
      prepared.reduce((acc, item) => acc + item.docLen, 0) /
      Math.max(1, totalDocs);
    const k1 = 1.5;
    const b = 0.75;

    const scored = prepared.map((entry) => {
      let score = 0;
      let matchedMeaningfulCount = 0;
      const matchedNonGenericTokens: string[] = [];

      for (const token of queryTokens) {
        const isGeneric = isGenericYearOrShortNumber(token);
        const tokenWeight = isGeneric ? 0.25 : 1.0;
        const tf = entry.tfMap.get(token) ?? 0;
        const inTitle = entry.titleTokens.has(token);

        if (tf > 0) {
          const df = dfMap.get(token) ?? 0;
          const idf = Math.log((totalDocs - df + 0.5) / (df + 0.5) + 1);
          score +=
            tokenWeight *
            idf *
            ((tf * (k1 + 1)) /
              (tf + k1 * (1 - b + b * (entry.docLen / avgDocLen))));
        }
        if (inTitle) {
          score += 1.5 * tokenWeight;
        }
        if (tf > 0 || inTitle) {
          matchedMeaningfulCount += 1;
          if (!isGeneric) {
            matchedNonGenericTokens.push(token);
          }
        }
      }

      let matchedExactPhrase = false;
      if (normalizedQuery.length >= 6) {
        if (entry.normalizedText.includes(normalizedQuery)) {
          score += 4.0;
          matchedExactPhrase = true;
        }
        if (entry.normalizedTitle.includes(normalizedQuery)) {
          score += 3.0;
          matchedExactPhrase = true;
        }
      }

      let matchedCode = false;
      for (const code of specificCodes) {
        const spacedCode = code.replace(/[-_]+/g, ' ');
        if (
          entry.lowerRawText.includes(code) ||
          entry.lowerRawTitle.includes(code) ||
          entry.normalizedText.includes(spacedCode) ||
          entry.normalizedTitle.includes(spacedCode)
        ) {
          score += 6.0;
          matchedCode = true;
        }
      }

      for (const bigram of bigrams) {
        if (entry.normalizedText.includes(bigram)) {
          score += 1.2;
        }
      }

      return {
        chunk: entry.chunk,
        score,
        matchedMeaningfulCount,
        matchedNonGenericTokens,
        matchedCode,
        matchedExactPhrase,
      };
    });

    return { queryTokens, nonGenericQueryTokens, specificCodes, scored };
  }

  async retrieveChunksForRag(
    viewer: RagViewer,
    params: { query: string; documentId?: string; topK?: number },
    signal?: AbortSignal,
  ): Promise<RagChunkResult[]> {
    const topK = Math.min(Math.max(params.topK ?? MAX_CHUNKS, 1), 20);
    let targetDocId: Types.ObjectId | undefined;
    if (params.documentId) {
      if (!Types.ObjectId.isValid(params.documentId)) {
        return [];
      }
      targetDocId = new Types.ObjectId(params.documentId);
    }

    const allowedDocs = await this.documents
      .find(this.ragEligibleFilter(viewer, targetDocId))
      .sort({ updatedAt: -1 })
      .lean()
      .exec();

    if (!allowedDocs.length) return [];

    const allowedDocIds = allowedDocs.map((d) => d._id);
    const existingStats = await this.chunksModel
      .aggregate<{ _id: Types.ObjectId; fileHash: string; count: number }>([
        { $match: { documentId: { $in: allowedDocIds } } },
        {
          $group: {
            _id: '$documentId',
            fileHash: { $first: '$fileHash' },
            count: { $sum: 1 },
          },
        },
      ])
      .exec();
    const statByDocId = new Map(
      existingStats.map((row) => [String(row._id), row]),
    );

    let indexedNow = 0;
    for (const doc of allowedDocs) {
      if (indexedNow >= MAX_LAZY_INDEX_PER_QUERY) break;
      if (signal?.aborted) break;
      const stat = statByDocId.get(String(doc._id));
      const upToDate =
        Boolean(stat && stat.count > 0 && stat.fileHash === doc.fileHash) &&
        doc.metadata?.ragIndexedHash === doc.fileHash;
      if (!upToDate) {
        indexedNow += 1;
        try {
          await this.indexDocumentFromDisk(doc, signal);
        } catch (err: any) {
          this.logger.debug(
            `Bỏ qua tự động lập chỉ mục RAG cho "${doc.title}": ${err?.message}`,
          );
        }
      }
    }

    const docMap = new Map(allowedDocs.map((d) => [String(d._id), d]));
    const rawChunks = await this.chunksModel
      .find({ documentId: { $in: allowedDocIds } })
      .lean()
      .exec();

    const validChunks = rawChunks.filter((chunk) => {
      const doc = docMap.get(String(chunk.documentId));
      return Boolean(doc && chunk.fileHash === doc.fileHash);
    });

    if (!validChunks.length) return [];

    const { queryTokens, nonGenericQueryTokens, specificCodes, scored } =
      this.scoreChunks(validChunks, params.query);

    let selected: typeof scored;
    if (targetDocId) {
      selected = scored
        .sort(
          (a, b) => b.score - a.score || a.chunk.chunkIndex - b.chunk.chunkIndex,
        )
        .slice(0, topK)
        .sort((a, b) => a.chunk.chunkIndex - b.chunk.chunkIndex);
    } else {
      if (queryTokens.length === 0) return [];
      const minNonGenericForLongQuery = Math.max(
        2,
        Math.ceil(nonGenericQueryTokens.length * 0.25),
      );
      const minNonGenericWhenCodeQueried = Math.max(
        3,
        Math.ceil(nonGenericQueryTokens.length * 0.35),
      );

      selected = scored
        .filter((item) => {
          if (item.score <= 0) return false;
          if (queryTokens.length === 1) {
            return item.matchedMeaningfulCount >= 1;
          }
          // Không bao giờ trả tài liệu chỉ khớp duy nhất token năm 4 số hoặc số ngắn chung chung
          if (
            item.matchedNonGenericTokens.length === 0 &&
            !item.matchedCode &&
            !item.matchedExactPhrase
          ) {
            return false;
          }
          if (item.matchedCode || item.matchedExactPhrase) {
            return true;
          }
          if (specificCodes.length > 0) {
            return (
              item.matchedNonGenericTokens.length >=
                minNonGenericWhenCodeQueried && item.score >= 2.0
            );
          }
          if (
            item.matchedNonGenericTokens.length >= minNonGenericForLongQuery &&
            item.score >= 1.5
          ) {
            return true;
          }
          if (
            queryTokens.length <= 3 &&
            item.matchedNonGenericTokens.some(isSpecificIdentifierToken) &&
            item.score >= 2.0
          ) {
            return true;
          }
          return false;
        })
        .sort(
          (a, b) =>
            b.score - a.score ||
            String(a.chunk.documentId).localeCompare(
              String(b.chunk.documentId),
            ) ||
            a.chunk.chunkIndex - b.chunk.chunkIndex,
        )
        .slice(0, topK);
    }

    return selected.map(({ chunk, score }, index) => {
      const doc = docMap.get(String(chunk.documentId))!;
      const result: RagChunkResult = {
        documentId: chunk.documentId,
        documentTitle: doc.title,
        versionNumber: doc.currentVersion ?? chunk.versionNumber ?? 1,
        fileHash: doc.fileHash,
        chunkId: `S${index + 1}`,
        excerpt: chunk.text.slice(0, 220),
        text: chunk.text,
        score: Number(score.toFixed(3)),
      };
      if (chunk.startLine !== undefined) result.startLine = chunk.startLine;
      if (chunk.endLine !== undefined) result.endLine = chunk.endLine;
      return result;
    });
  }

  async getRagStatus(viewer: RagViewer): Promise<RagStatusSummary> {
    const eligibleDocs = await this.documents
      .find(this.ragEligibleFilter(viewer))
      .select('_id fileHash')
      .lean()
      .exec();

    if (!eligibleDocs.length) {
      return { totalEligibleDocs: 0, indexedDocs: 0, totalChunks: 0 };
    }

    const hashByDocId = new Map(
      eligibleDocs.map((d) => [String(d._id), d.fileHash]),
    );
    const grouped = await this.chunksModel
      .aggregate<{
        _id: { documentId: Types.ObjectId; fileHash: string };
        count: number;
      }>([
        {
          $match: {
            documentId: { $in: eligibleDocs.map((d) => d._id) },
          },
        },
        {
          $group: {
            _id: { documentId: '$documentId', fileHash: '$fileHash' },
            count: { $sum: 1 },
          },
        },
      ])
      .exec();

    let indexedDocs = 0;
    let totalChunks = 0;
    for (const row of grouped) {
      const expectedHash = hashByDocId.get(String(row._id.documentId));
      if (expectedHash && expectedHash === row._id.fileHash && row.count > 0) {
        indexedDocs += 1;
        totalChunks += row.count;
      }
    }

    return {
      totalEligibleDocs: eligibleDocs.length,
      indexedDocs,
      totalChunks,
    };
  }

  async reindexViewerVault(viewer: RagViewer, signal?: AbortSignal) {
    const eligibleDocs = await this.documents
      .find(this.ragEligibleFilter(viewer))
      .sort({ updatedAt: -1 })
      .lean()
      .exec();

    let processedCount = 0;
    let failedCount = 0;
    const documentIds: string[] = [];

    for (const doc of eligibleDocs) {
      if (signal?.aborted) break;
      try {
        const res = await this.indexDocumentFromDisk(doc, signal);
        processedCount += 1;
        documentIds.push(res.documentId);
      } catch (err: any) {
        failedCount += 1;
        this.logger.debug(
          `Không thể lập chỉ mục RAG cho "${doc.title}": ${err?.message}`,
        );
      }
    }

    const status = await this.getRagStatus(viewer);
    return {
      ...status,
      processedCount,
      failedCount,
      documentIds,
    };
  }

  async getExcerpts(
    document: Document & { _id: Types.ObjectId },
    query: string,
    signal: AbortSignal,
  ): Promise<DocumentExcerpt[]> {
    const { text, firstLine, mime } = await this.extractCleanTextFromDocument(
      document,
      signal,
    );
    const plainChunks = this.chunkPlainText(text, {
      chunkSize: DEFAULT_CHUNK_SIZE,
      overlap: DEFAULT_CHUNK_OVERLAP,
      firstLine,
      includeLines: mime !== 'application/pdf',
    });

    if (!plainChunks.length) {
      throw new UnprocessableEntityException(
        'Không trích xuất được văn bản từ tài liệu.',
      );
    }

    if (document.metadata?.ragIndexedHash !== document.fileHash) {
      void this.saveDocumentChunks({
        documentId: String(document._id),
        fileHash: document.fileHash,
        versionNumber: document.currentVersion ?? 1,
        source: 'backend-rag-indexer',
        chunks: plainChunks,
      }).catch(() => undefined);
    }

    const { scored } = this.scoreChunks(
      plainChunks.map((c) => ({
        ...c,
        documentId: document._id,
        documentTitle: document.title,
      })),
      query,
    );

    return scored
      .sort((a, b) => b.score - a.score || a.chunk.chunkIndex - b.chunk.chunkIndex)
      .slice(0, MAX_CHUNKS)
      .sort((a, b) => a.chunk.chunkIndex - b.chunk.chunkIndex)
      .map(({ chunk }, idx) => {
        const excerpt: DocumentExcerpt = {
          documentId: document._id,
          documentTitle: document.title,
          versionNumber: document.currentVersion ?? 1,
          fileHash: document.fileHash,
          chunkId: `S${idx + 1}`,
          excerpt: chunk.text.slice(0, 220),
          text: chunk.text,
        };
        if (chunk.startLine !== undefined) excerpt.startLine = chunk.startLine;
        if (chunk.endLine !== undefined) excerpt.endLine = chunk.endLine;
        return excerpt;
      });
  }

  private async readVerifiedFile(document: Document, signal: AbortSignal) {
    signal.throwIfAborted();
    if (document.fileSize > MAX_FILE_BYTES) {
      throw new UnprocessableEntityException(
        'Tài liệu vượt giới hạn 5 MiB của chat.',
      );
    }
    const root = await realpath(appConfig.documentStoragePath).catch(
      () => null,
    );
    if (!root) throw new NotFoundException('Không tìm thấy tệp tài liệu.');
    const byName = path.join(root, path.win32.basename(document.filePath));
    const localPath = await realpath(document.filePath).catch(() =>
      realpath(byName).catch(() => null),
    );
    if (!localPath) throw new NotFoundException('Không tìm thấy tệp tài liệu.');
    const relative = path.relative(root, localPath);
    if (
      !relative ||
      path.isAbsolute(relative) ||
      relative === '..' ||
      relative.startsWith(`..${path.sep}`)
    ) {
      throw new NotFoundException('Không tìm thấy tệp tài liệu.');
    }

    const file = await open(localPath, 'r').catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT')
          throw new NotFoundException('Không tìm thấy tệp tài liệu.');
        throw error;
      },
    );
    try {
      const stat = await file.stat();
      if (!stat.isFile())
        throw new NotFoundException('Không tìm thấy tệp tài liệu.');
      const { size } = stat;
      if (size > MAX_FILE_BYTES)
        throw new UnprocessableEntityException(
          'Tài liệu vượt giới hạn 5 MiB của chat.',
        );
      const buffer = Buffer.alloc(size + 1);
      let offset = 0;
      while (offset < buffer.length) {
        signal.throwIfAborted();
        const { bytesRead } = await file.read(
          buffer,
          offset,
          buffer.length - offset,
          offset,
        );
        if (!bytesRead) break;
        offset += bytesRead;
      }
      const content = buffer.subarray(0, offset);
      if (
        offset !== size ||
        createHash('sha256').update(content).digest('hex') !== document.fileHash
      ) {
        throw new ConflictException(
          'Nội dung tệp không khớp phiên bản tài liệu.',
        );
      }
      return content;
    } finally {
      await file.close();
    }
  }

  private extractPdf(bytes: Buffer, signal: AbortSignal): Promise<string> {
    signal.throwIfAborted();
    return new Promise((resolve, reject) => {
      const worker = new Worker(
        new URL('./document-text.worker.js', import.meta.url),
        { workerData: bytes },
      );
      const stop = () => {
        void worker.terminate();
        reject(signal.reason);
      };
      signal.addEventListener('abort', stop, { once: true });
      worker.once('message', (text: string) => resolve(text));
      worker.once('error', () =>
        reject(
          new UnprocessableEntityException('Không đọc được nội dung PDF.'),
        ),
      );
      worker.once('exit', () => {
        signal.removeEventListener('abort', stop);
        reject(
          new UnprocessableEntityException('Không đọc được nội dung PDF.'),
        );
      });
    });
  }
}
