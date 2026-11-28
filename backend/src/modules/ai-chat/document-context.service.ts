import {
  ConflictException,
  Injectable,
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
import {
  Document,
  DocumentStatus,
  IntegrityStatus,
} from '../../database/schemas/document.schema.js';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const CHUNK_SIZE = 1000;
const MAX_CHUNKS = 6;
const CLIP_BODY = '\n## Nội dung gốc đã chọn\n';
const TEXT_TYPES = new Set([
  'text/plain',
  'text/csv',
  'text/markdown',
  'text/x-markdown',
]);

export interface DocumentExcerpt extends ChatCitation {
  text: string;
}

@Injectable()
export class DocumentContextService {
  constructor(
    @InjectModel(Document.name) private readonly documents: Model<Document>,
  ) {}

  async getAuthorizedDocument(userId: string, documentId: Types.ObjectId) {
    const document = await this.documents
      .findOne({
        _id: documentId,
        ...this.ownerFilter(userId),
      })
      .lean()
      .exec();

    if (!document)
      throw new NotFoundException(
        'Không tìm thấy tài liệu có thể dùng cho chat.',
      );
    return document;
  }

  async getAuthorizedDocumentIds(
    userId: string,
    documentIds: Types.ObjectId[],
  ) {
    if (!documentIds.length) return new Set<string>();
    const allowed = await this.documents
      .find({ _id: { $in: documentIds }, ...this.ownerFilter(userId) })
      .select('_id')
      .lean()
      .exec();
    return new Set(allowed.map((row) => String(row._id)));
  }

  private ownerFilter(userId: string) {
    return {
      uploadedBy: new Types.ObjectId(userId),
      status: { $in: [DocumentStatus.ACTIVE, DocumentStatus.ARCHIVED] },
      isConfidential: { $ne: true },
      $or: [
        { 'metadata.clippedFromBrowser': { $ne: true } },
        { 'metadata.chatOwnerId': userId },
      ],
    };
  }

  async getExcerpts(
    document: Document & { _id: Types.ObjectId },
    query: string,
    signal: AbortSignal,
  ) {
    if (
      document.isMissing ||
      document.integrityStatus !== IntegrityStatus.INTACT
    ) {
      throw new ConflictException(
        'Tệp tài liệu thiếu hoặc chưa xác minh được tính toàn vẹn.',
      );
    }
    const mime = document.mimeType.split(';', 1)[0].trim().toLowerCase();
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
        typeof bodyStart !== 'number' ||
        !Number.isSafeInteger(bodyStart) ||
        bodyStart < CLIP_BODY.length ||
        text.slice(bodyStart - CLIP_BODY.length, bodyStart) !== CLIP_BODY
      ) {
        throw new UnprocessableEntityException(
          'Không tìm thấy nội dung gốc của đoạn clip.',
        );
      }
      firstLine += text.slice(0, bodyStart).split(/\r\n?|\n/).length - 1;
      text = text.slice(bodyStart);
    }
    text = text.replace(/\r\n?/g, '\n');
    if (!text.trim() || text.includes('\0')) {
      throw new UnprocessableEntityException(
        'Không trích xuất được văn bản từ tài liệu.',
      );
    }

    const terms = new Set(this.searchWords(query));
    const chunks: Array<{
      index: number;
      score: number;
      source: DocumentExcerpt;
    }> = [];
    let line = firstLine;
    let start = 0;
    while (start < text.length) {
      let end = Math.min(start + CHUNK_SIZE, text.length);
      if (end < text.length) {
        const window = text.slice(start, end);
        const boundary = Math.max(
          window.lastIndexOf('\n'),
          window.lastIndexOf(' '),
        );
        if (boundary > CHUNK_SIZE / 2) end = start + boundary + 1;
        else if (/^[\uDC00-\uDFFF]$/.test(text[end])) end--;
      }
      const chunk = text.slice(start, end);
      const startLine = line;
      line += chunk.split('\n').length - 1;
      if (chunk.trim()) {
        const index = chunks.length + 1;
        const score = [...new Set(this.searchWords(chunk))].filter((word) =>
          terms.has(word),
        ).length;
        const source: DocumentExcerpt = {
          documentId: document._id,
          versionNumber: document.currentVersion ?? 1,
          fileHash: document.fileHash,
          chunkId: `S${index}`,
          excerpt: chunk.trim().slice(0, 200),
          text: chunk.trim(),
        };
        if (mime !== 'application/pdf') {
          source.startLine = startLine;
          source.endLine = line - Number(chunk.endsWith('\n'));
        }
        chunks.push({ index, score, source });
      }
      start = end;
    }

    return chunks
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .slice(0, MAX_CHUNKS)
      .sort((a, b) => a.index - b.index)
      .map(({ source }) => source);
  }

  private searchWords(text: string) {
    return (
      text
        .normalize('NFD')
        .toLowerCase()
        .replace(/\p{M}/gu, '')
        .replace(/đ/g, 'd')
        .match(/[\p{L}\p{N}]{2,}/gu) ?? []
    );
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
