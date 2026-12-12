import { test as base, type BrowserContext } from '@playwright/test';
import { createServer, request, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Document } from '../types';
import type { ChatMessage, ChatSession, ChatStreamIds, SendChatMessage } from '../types/ai-chat';

export const localOrigin = 'http://127.0.0.1:3000';
export const gatewayOrigin = 'http://127.0.0.1:3080';
export const documentId = 'a'.repeat(24);
export const sourceHash = 'b'.repeat(64);
const userId = 'c'.repeat(24);
export const timestamp = '2026-01-03T00:00:00.000Z';
const token = `test.${Buffer.from(JSON.stringify({ sub: userId, role: 'admin', type: 'access', exp: 4102444800 })).toString('base64url')}.test`;

export const documentFixture: Document = {
  _id: documentId, title: 'Hợp đồng mẫu', originalFileName: 'hop-dong.txt',
  uploadedBy: userId, mimeType: 'text/plain', fileSize: 1024,
  fileHash: sourceHash, filePath: '/fixtures/hop-dong.txt', department: 'Pháp chế',
  category: 'contract', currentVersion: 1, status: 'active', isConfidential: false,
  isMissing: false, integrityStatus: 'intact', healthScore: 100, healthStatus: 'healthy',
  healthDeductions: [], createdAt: timestamp, updatedAt: timestamp, isDuplicate: false, duplicateCount: 0,
  requiredAppendices: [], attachedAppendices: [], missingAppendices: [], hasMissingAppendix: false,
  renewalRemindersSent: { day30: false, day15: false, day7: false }, tags: [],
};

type StreamHandler = (response: ServerResponse, body: SendChatMessage) => void;

interface ChatBackend {
  documents: Document[];
  createBodies: { documentId?: string }[];
  sendBodies: SendChatMessage[];
  previewIds: string[];
  sessions: ChatSession[];
  history: Map<string, ChatMessage[]>;
  list: (cursor: string | null) => { items: ChatSession[]; nextCursor: string | null };
  messages: (sessionId: string, cursor: string | null) => { items: ChatMessage[]; nextCursor: string | null };
  stream: StreamHandler;
  rejectDocument: boolean;
}

function success(response: ServerResponse, data: unknown, status = 200) {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify({ success: true, data, timestamp }));
}

export function failure(response: ServerResponse, statusCode: number, message: string, headers?: Record<string, string>) {
  response.writeHead(statusCode, { 'Content-Type': 'application/json', ...headers });
  response.end(JSON.stringify({ success: false, statusCode, message, timestamp }));
}

async function readBody(req: IncomingMessage) {
  const chunks: Uint8Array[] = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString());
}

export function message(id: string, role: ChatMessage['role'], content: string, extra: Partial<ChatMessage> = {}): ChatMessage {
  return { id, clientMessageId: id, role, content, status: 'completed', citations: [], createdAt: timestamp, ...extra };
}

export function startStream(response: ServerResponse, payload: SendChatMessage): ChatStreamIds {
  const ids = { sessionId: payload.sessionId, userMessageId: `${payload.clientMessageId}-q`, assistantMessageId: `${payload.clientMessageId}-a` };
  response.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
  });
  response.flushHeaders();
  response.write(frame('meta', ids));
  return ids;
}

export function frame(event: string, data: unknown) {
  return `event: ${event}\r\ndata: ${JSON.stringify(data)}\r\n\r\n`;
}

export function finishStream(response: ServerResponse, ids: ChatStreamIds, payload: SendChatMessage, content: string, extra: Partial<ChatMessage> = {}) {
  response.end(frame('done', {
    ...ids, ...message(ids.assistantMessageId, 'assistant', content, { clientMessageId: payload.clientMessageId, ...extra }),
  }));
}

function listen(server: Server, port: number) {
  return new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => {
      server.off('error', reject);
      resolve();
    });
  });
}

function close(server: Server) {
  return new Promise<void>((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections();
  });
}

function forward(req: IncomingMessage, res: ServerResponse) {
  const backend = req.url?.startsWith('/api/');
  const upstream = request({
    host: '127.0.0.1', port: backend ? 3001 : 3000, method: req.method, path: req.url,
    headers: req.headers,
  }, (incoming) => {
    res.writeHead(incoming.statusCode ?? 502, incoming.headers);
    res.flushHeaders();
    incoming.pipe(res);
  });
  res.on('close', () => upstream.destroy());
  upstream.on('error', () => { if (!res.writableEnded) res.destroy(); });
  req.pipe(upstream);
}

export async function authenticate(context: BrowserContext, origin: string) {
  await context.addCookies([
    { url: origin, name: 'docuguard_token', value: token },
    { url: origin, name: 'docuguard_role', value: 'admin' },
  ]);
  await context.addInitScript(({ jwt }) => localStorage.setItem('docuguard_access_token', jwt), { jwt: token });
}

export const test = base.extend<{ backend: ChatBackend }>({
  backend: async ({}, runTest) => {
    const backend: ChatBackend = {
      documents: [structuredClone(documentFixture)], createBodies: [], sendBodies: [], previewIds: [],
      sessions: [], history: new Map(), rejectDocument: false,
      list: () => ({ items: backend.sessions, nextCursor: null }),
      messages: (sessionId) => ({ items: backend.history.get(sessionId) ?? [], nextCursor: null }),
      stream: (res, payload) => finishStream(res, startStream(res, payload), payload, 'Câu trả lời'),
    };

    async function handle(req: IncomingMessage, res: ServerResponse) {
      if (req.headers.origin) res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
      res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      if (req.method === 'OPTIONS') { res.writeHead(204).end(); return; }
      if (req.headers.authorization !== `Bearer ${token}`) { failure(res, 401, 'JWT required'); return; }

      const url = new URL(req.url ?? '/', localOrigin);
      const path = url.pathname;
      const cursor = url.searchParams.get('cursor');
      if (path === '/api/auth/profile') {
        success(res, { id: userId, email: 'chat@example.test', fullName: 'Người dùng thử', role: 'admin' });
      } else if (path === '/api/health') {
        success(res, { status: 'ok' });
      } else if (path === '/api/incidents' || path === '/api/audit-logs') {
        success(res, []);
      } else if (path === '/api/documents') {
        success(res, backend.documents);
      } else if (path.startsWith('/api/documents/') && path.endsWith('/content')) {
        backend.previewIds.push(path.split('/')[3]);
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Nội dung tài liệu hiện tại');
      } else if (path === '/api/ai-chat/sessions' && req.method === 'GET') {
        success(res, backend.list(cursor));
      } else if (path === '/api/ai-chat/sessions' && req.method === 'POST') {
        const body: { documentId?: string } = await readBody(req);
        backend.createBodies.push(body);
        if (body.documentId && backend.rejectDocument) { failure(res, 404, 'Không tìm thấy tài liệu có thể dùng cho chat.'); return; }
        const session = {
          id: backend.createBodies.length.toString(16).padStart(24, '0'),
          title: body.documentId ? 'Hỏi đáp tài liệu' : 'Cuộc trò chuyện mới',
          documentId: body.documentId, createdAt: timestamp, lastMessageAt: timestamp,
        };
        backend.sessions.unshift(session);
        success(res, session, 201);
      } else if (path.startsWith('/api/ai-chat/sessions/') && path.endsWith('/messages')) {
        success(res, backend.messages(path.split('/')[4], cursor));
      } else if (path.startsWith('/api/ai-chat/sessions/') && req.method === 'DELETE') {
        const id = path.split('/')[4];
        backend.sessions = backend.sessions.filter((session) => session.id !== id);
        backend.history.delete(id);
        success(res, { deleted: true, id });
      } else if (path === '/api/ai-chat/messages/stream') {
        const payload: SendChatMessage = await readBody(req);
        backend.sendBodies.push(payload);
        backend.stream(res, payload);
      } else {
        failure(res, 404, 'Unexpected fixture request');
      }
    }

    const app = createServer((req, res) => { void handle(req, res).catch((error) => res.destroy(error)); });
    const gateway = process.env.PLAYWRIGHT_EXTERNAL_GATEWAY === '1' ? undefined : createServer(forward);
    await listen(app, 3001);
    try {
      if (gateway) await listen(gateway, 3080);
      await runTest(backend);
    } finally {
      await Promise.all([gateway && close(gateway), close(app)]);
    }
  },
});
