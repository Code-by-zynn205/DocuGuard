import {
  type INestApplication,
  ServiceUnavailableException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { type Connection, Types } from 'mongoose';
import request from 'supertest';

interface MessageContent {
  role: string;
  parts: { text: string }[];
}

describe('DocuGuard AI chat (e2e)', () => {
  const api = '/api/ai-chat';
  const owner = new Types.ObjectId();
  const other = new Types.ObjectId();
  const documentId = new Types.ObjectId();
  const legacyId = new Types.ObjectId();
  const assertAvailable = vi.fn();
  const generate =
    vi.fn<
      (
        history: MessageContent[],
        document: boolean,
        signal: AbortSignal,
        onText: (text: string) => Promise<void>,
        streaming: boolean,
      ) => Promise<{ model: string }>
    >();
  let mongo: MongoMemoryServer | undefined;
  let app: INestApplication<Server> | undefined;
  let connection: Connection;
  let directory: string;
  let token: string;
  let otherToken: string;
  let filePath: string;
  let fileHash: string;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    directory = await mkdtemp(path.join(tmpdir(), 'docuguard-chat-'));
    vi.stubEnv('MONGODB_URI', mongo.getUri('docuguard_chat_test'));
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('DOCUMENT_STORAGE_PATH', directory);
    vi.stubEnv('JWT_SECRET', 'docuguard-test-signing-secret');
    vi.stubEnv('N8N_BASE_URL', 'http://127.0.0.1:1');

    const { AppModule } = await import('../dist/app.module.js');
    const { GeminiService } =
      await import('../dist/modules/ai-chat/gemini.service.js');
    const { HttpExceptionFilter } =
      await import('../dist/common/filters/http-exception.filter.js');
    const { ResponseInterceptor } =
      await import('../dist/common/interceptors/response.interceptor.js');
    const fixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GeminiService)
      .useValue({ assertAvailable, generate })
      .compile();
    app = fixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.listen(0, '127.0.0.1');
    connection = app.get(getConnectionToken());
    const ownerEmail = 'owner@example.test';
    const otherEmail = 'other@example.test';
    await connection.collection('users').insertMany([
      {
        _id: owner,
        email: ownerEmail,
        role: 'reviewer',
        fullName: 'Owner',
        isActive: true,
      },
      {
        _id: other,
        email: otherEmail,
        role: 'viewer',
        fullName: 'Other user',
        isActive: true,
      },
    ]);
    const jwt = app.get(JwtService);
    token = jwt.sign({ sub: String(owner), type: 'access' });
    otherToken = jwt.sign({ sub: String(other), type: 'access' });
    filePath = path.join(directory, 'contract.txt');
    const text = 'Hợp đồng có thời hạn 24 tháng.\nTự động gia hạn 12 tháng.';
    fileHash = createHash('sha256').update(text).digest('hex');
    await writeFile(filePath, text);
    const base = {
      filePath,
      fileHash,
      mimeType: 'text/plain',
      status: 'active',
      integrityStatus: 'intact',
      fileSize: Buffer.byteLength(text),
      currentVersion: 1,
    };
    await connection.collection('documents').insertMany([
      { ...base, _id: documentId, uploadedBy: owner },
      { ...base, _id: legacyId, ownerEmail },
    ]);
  });

  beforeEach(() => {
    assertAvailable.mockReset();
    generate
      .mockReset()
      .mockImplementation(async (_history, _document, _signal, onText) => {
        await onText('Hợp đồng có thời hạn 24 tháng [S1]. [S777]');
        return { model: 'fake-gemini' };
      });
  });

  afterAll(async () => {
    try {
      await app?.close();
      await mongo?.stop();
    } finally {
      if (directory) await rm(directory, { recursive: true, force: true });
      vi.unstubAllEnvs();
    }
  });

  const server = () => app!.getHttpServer();
  const bearer = (jwt = token) => `Bearer ${jwt}`;

  async function createSession(id?: Types.ObjectId) {
    const res = await request(server())
      .post(`${api}/sessions`)
      .set('Authorization', bearer())
      .send(id ? { documentId: String(id) } : {})
      .expect(201);
    return res.body.data.id as string;
  }

  function send(
    sessionId: string,
    clientMessageId: string,
    content = 'Hợp đồng có thời hạn bao lâu?',
  ) {
    return request(server())
      .post(`${api}/messages`)
      .set('Authorization', bearer())
      .send({ sessionId, clientMessageId, content });
  }

  it('boots the backend and creates the unique index with production autoIndex disabled', async () => {
    const response = await request(server()).get('/api/health').expect(200);
    expect(response.body.data.checks.database).toBe('ok');
    const indexes = await connection.collection('chat_messages').indexes();
    expect(indexes).toContainEqual(
      expect.objectContaining({
        key: { sessionId: 1, clientMessageId: 1, role: 1 },
        unique: true,
      }),
    );
    expect(
      await connection.collection('chat_sessions').indexes(),
    ).toContainEqual(
      expect.objectContaining({
        key: { userId: 1, deletedAt: 1, lastMessageAt: -1, _id: -1 },
      }),
    );
  });

  it('blocks another user, unauthenticated callers and legacy documents without a verified owner', async () => {
    await request(server()).post(`${api}/sessions`).send({}).expect(401);
    await request(server())
      .post(`${api}/sessions`)
      .set('Authorization', bearer(otherToken))
      .send({ documentId: String(documentId) })
      .expect(404);
    await request(server())
      .post(`${api}/sessions`)
      .set('Authorization', bearer())
      .send({ documentId: String(legacyId) })
      .expect(404);

    const sessionId = await createSession(documentId);
    await request(server())
      .get(`${api}/sessions/${sessionId}/messages`)
      .set('Authorization', bearer(otherToken))
      .expect(404);
    await request(server())
      .post(`${api}/messages/stream`)
      .set('Authorization', bearer(otherToken))
      .send({
        sessionId,
        clientMessageId: 'other',
        content: 'Tài liệu nói gì?',
      })
      .expect('Content-Type', /application\/json/)
      .expect(404);
    expect(generate).not.toHaveBeenCalled();
  });

  it('records the authenticated owner for new multipart uploads', async () => {
    const uploaded = await request(server())
      .post('/api/documents')
      .set('Authorization', bearer())
      .field('title', 'Tài liệu mới')
      .attach('file', Buffer.from('Văn bản thử nghiệm'), 'new-document.txt')
      .expect(201);
    expect(uploaded.body.data.uploadedBy).toBe(String(owner));
    await createSession(new Types.ObjectId(uploaded.body.data._id));
  });

  it('extracts text from a PDF through the compiled worker and cites its version', async () => {
    const pdf = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< >>\nstream\nBT (Contract term: 24 months.) Tj ET\nendstream\nendobj\n%%EOF',
    );
    const pdfPath = path.join(directory, 'test-contract.pdf');
    const pdfId = new Types.ObjectId();
    await writeFile(pdfPath, pdf);
    await connection.collection('documents').insertOne({
      _id: pdfId,
      filePath: pdfPath,
      fileHash: createHash('sha256').update(pdf).digest('hex'),
      fileSize: pdf.length,
      uploadedBy: owner,
      mimeType: 'application/pdf',
      status: 'active',
      integrityStatus: 'intact',
      currentVersion: 2,
    });

    const sessionId = await createSession(pdfId);
    const res = await send(sessionId, 'pdf').expect(200);
    const citation = res.body.data.assistantMessage.citations[0];
    expect(citation).toMatchObject({
      documentId: String(pdfId),
      versionNumber: 2,
      excerpt: 'Contract term: 24 months.',
    });
    expect(citation).not.toHaveProperty('startLine');
  });

  it('adds document context, preserves multi-turn history and returns only validated citations', async () => {
    const sessionId = await createSession(documentId);
    const first = await send(sessionId, 'q1').expect(200);
    expect(first.body.data.assistantMessage.citations).toEqual([
      expect.objectContaining({
        chunkId: 'S1',
        documentId: String(documentId),
        fileHash,
        versionNumber: 1,
        startLine: 1,
        endLine: 2,
      }),
    ]);
    expect(first.body.data.assistantMessage.content).not.toContain('S777');

    await send(sessionId, 'q2', 'Vậy thời hạn gia hạn là bao lâu?').expect(200);
    const [history, scoped] = generate.mock.calls[1];
    expect(scoped).toBe(true);
    expect(history.map(({ role }) => role)).toEqual(['user', 'model', 'user']);
    expect(history[0].parts[0].text).toContain('thời hạn bao lâu');
    expect(history[2].parts[0].text).toContain('Tự động gia hạn 12 tháng');

    const page = await request(server())
      .get(`${api}/sessions/${sessionId}/messages?limit=2`)
      .set('Authorization', bearer())
      .expect(200);
    expect(
      page.body.data.items.map(
        (row: { clientMessageId: string }) => row.clientMessageId,
      ),
    ).toEqual(['q2', 'q2']);
    const older = await request(server())
      .get(`${api}/sessions/${sessionId}/messages`)
      .query({ cursor: page.body.data.nextCursor, limit: 2 })
      .set('Authorization', bearer())
      .expect(200);
    expect(older.body.data.items).toHaveLength(2);
    expect(older.body.data.nextCursor).toBeNull();
  });

  it('replays the persisted answer across JSON and SSE, and rejects a conflicting payload', async () => {
    const sessionId = await createSession();
    const first = await send(sessionId, 'retry').expect(200);
    const duplicate = await send(sessionId, 'retry').expect(200);
    expect(duplicate.body.data).toEqual(first.body.data);
    const stream = await request(server())
      .post(`${api}/messages/stream`)
      .set('Authorization', bearer())
      .send({
        sessionId,
        clientMessageId: 'retry',
        content: 'Hợp đồng có thời hạn bao lâu?',
      })
      .expect('Content-Type', /text\/event-stream/)
      .expect(200);
    expect(stream.text).toContain('event: done');
    expect(stream.text).toContain(first.body.data.assistantMessage.id);
    await send(sessionId, 'retry', 'Câu khác').expect(409);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it('keeps one provider call for concurrent sends with the same clientMessageId', async () => {
    const sessionId = await createSession();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    generate.mockImplementationOnce(
      async (_history, _document, _signal, onText) => {
        await gate;
        await onText('Câu trả lời');
        return { model: 'fake-gemini' };
      },
    );

    const original = send(sessionId, 'concurrent')
      .expect(200)
      .then((result) => result);
    try {
      await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(1));
      await send(sessionId, 'concurrent').expect(409);
    } finally {
      release();
      await original;
    }
    const retry = await send(sessionId, 'concurrent').expect(200);
    expect(retry.body.data).toEqual((await original).body.data);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it('rechecks document ownership before history access or replay', async () => {
    const sessionId = await createSession(documentId);
    await send(sessionId, 'before-revocation').expect(200);
    const documents = connection.collection('documents');
    await documents.updateOne(
      { _id: documentId },
      { $set: { uploadedBy: other } },
    );
    try {
      await request(server())
        .get(`${api}/sessions/${sessionId}/messages`)
        .set('Authorization', bearer())
        .expect(404);
      await send(sessionId, 'before-revocation').expect(404);
      const sessions = await request(server())
        .get(`${api}/sessions`)
        .set('Authorization', bearer())
        .expect(200);
      expect(sessions.body.data.items).not.toContainEqual(
        expect.objectContaining({ id: sessionId }),
      );
      expect(generate).toHaveBeenCalledTimes(1);
    } finally {
      await documents.updateOne(
        { _id: documentId },
        { $set: { uploadedBy: owner } },
      );
    }
  });

  it('sends provider errors as JSON before the stream starts and as SSE once deltas have started', async () => {
    const sessionId = await createSession();
    const { GeminiRateLimitException } =
      await import('../dist/modules/ai-chat/gemini.service.js');
    const stream = (clientMessageId: string) =>
      request(server())
        .post(`${api}/messages/stream`)
        .set('Authorization', bearer())
        .send({ sessionId, clientMessageId, content: 'Câu hỏi' });
    generate.mockRejectedValueOnce(new GeminiRateLimitException(3));
    const before = await stream('before')
      .expect('Retry-After', '3')
      .expect(429);
    expect(before.body).toMatchObject({ success: false, statusCode: 429 });
    generate.mockImplementationOnce(
      async (_history, _document, _signal, onText) => {
        await onText('Một phần câu trả lời');
        throw new ServiceUnavailableException('Provider unavailable');
      },
    );
    const after = await stream('after')
      .expect('Content-Type', /text\/event-stream/)
      .expect(200);
    expect(after.text).toContain('event: error');
    expect(after.text).not.toContain('event: done');
  });

  it('persists cancellation after the client disconnects mid-stream and replays the status', async () => {
    const sessionId = await createSession();
    let providerSignal: AbortSignal | undefined;
    generate.mockImplementationOnce(
      async (_history, _document, signal, onText) => {
        providerSignal = signal;
        await onText('Một phần câu trả lời');
        await new Promise<void>((resolve) => {
          if (signal.aborted) resolve();
          else
            signal.addEventListener('abort', () => resolve(), { once: true });
        });
        signal.throwIfAborted();
        return { model: 'fake-gemini' };
      },
    );

    const { port } = server().address() as AddressInfo;
    const body = JSON.stringify({
      sessionId,
      clientMessageId: 'disconnect',
      content: 'Dừng giữa chừng',
    });
    await new Promise<void>((resolve, reject) => {
      const req = httpRequest(
        {
          hostname: '127.0.0.1',
          port,
          method: 'POST',
          path: `${api}/messages/stream`,
          headers: {
            Authorization: bearer(),
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(body),
          },
        },
        (res) => {
          let received = '';
          res.setEncoding('utf8').on('data', (chunk: string) => {
            received += chunk;
            if (received.includes('event: delta')) {
              res.destroy();
              resolve();
            }
          });
          res.on('end', () =>
            reject(new Error('Stream ended before a delta was received')),
          );
        },
      );
      req.on('error', reject);
      req.end(body);
    });
    await vi.waitFor(async () => {
      const saved = await connection.collection('chat_messages').findOne({
        sessionId: new Types.ObjectId(sessionId),
        clientMessageId: 'disconnect',
        role: 'assistant',
      });
      expect(saved).toMatchObject({
        status: 'cancelled',
        content: '',
        citations: [],
      });
    });
    expect(providerSignal?.aborted).toBe(true);
    const replay = await send(
      sessionId,
      'disconnect',
      'Dừng giữa chừng',
    ).expect(200);
    expect(replay.body.data.assistantMessage.status).toBe('cancelled');
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it('deletes a private session and its messages idempotently', async () => {
    const sessionId = await createSession();
    await send(sessionId, 'deleted-turn').expect(200);
    await request(server())
      .delete(`${api}/sessions/${sessionId}`)
      .set('Authorization', bearer(otherToken))
      .expect(404);
    await request(server())
      .delete(`${api}/sessions/${sessionId}`)
      .set('Authorization', bearer())
      .expect(200);
    await request(server())
      .delete(`${api}/sessions/${sessionId}`)
      .set('Authorization', bearer())
      .expect(200);
    await request(server())
      .get(`${api}/sessions/${sessionId}/messages`)
      .set('Authorization', bearer())
      .expect(404);
    const sessions = await request(server())
      .get(`${api}/sessions`)
      .set('Authorization', bearer())
      .expect(200);
    expect(sessions.body.data.items).not.toContainEqual(
      expect.objectContaining({ id: sessionId }),
    );
    expect(
      await connection
        .collection('chat_messages')
        .countDocuments({ sessionId: new Types.ObjectId(sessionId) }),
    ).toBe(0);
  });
});
