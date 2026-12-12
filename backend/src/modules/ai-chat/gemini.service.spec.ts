import { HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GeminiService } from './gemini.service.js';

const models = vi.hoisted(() => ({
  generateContent: vi.fn(),
  generateContentStream: vi.fn(),
}));
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = models;
  },
}));

describe('GeminiService', () => {
  const makeService = () =>
    new GeminiService(
      new ConfigService({
        GEMINI_API_ENABLED: 'true',
        GEMINI_API_KEY: 'test-placeholder-key',
      }),
    );

  beforeEach(() => vi.resetAllMocks());

  it('maps 429 with retry delay and makes one provider request', async () => {
    models.generateContent.mockRejectedValue(
      Object.assign(new Error('{"retryDelay":"2.5s"}'), { status: 429 }),
    );

    await expect(
      makeService().generate(
        [],
        false,
        new AbortController().signal,
        vi.fn(),
        false,
      ),
    ).rejects.toMatchObject({ status: 429, retryAfterSeconds: 3 });
    expect(models.generateContent).toHaveBeenCalledTimes(1);
    expect(models.generateContent.mock.calls[0][0]).toMatchObject({
      model: 'gemini-3.5-flash-lite',
    });
  });

  it('maps a provider timeout to HTTP 504', async () => {
    models.generateContent.mockRejectedValue(
      Object.assign(new Error('SDK timeout'), { name: 'TimeoutError' }),
    );

    await expect(
      makeService().generate(
        [],
        false,
        new AbortController().signal,
        vi.fn(),
        false,
      ),
    ).rejects.toMatchObject({ status: 504 });
  });

  it('stops reading a stalled stream on client abort', async () => {
    let finishRead!: (result: IteratorResult<unknown>) => void;
    const pending = new Promise<IteratorResult<unknown>>((resolve) => {
      finishRead = resolve;
    });
    const stream = {
      next: vi.fn(() => pending),
      return: vi.fn().mockResolvedValue({ done: true }),
    };
    models.generateContentStream.mockResolvedValue(stream);
    const client = new AbortController();
    const result = makeService().generate(
      [],
      false,
      client.signal,
      vi.fn(),
      true,
    );
    await vi.waitFor(() => expect(stream.next).toHaveBeenCalledTimes(1));
    client.abort();

    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect(stream.return).toHaveBeenCalledTimes(1);
    finishRead({ done: true, value: undefined });
  });

  it('requires explicit activation for Gemini and for sending document context', () => {
    expect(() =>
      new GeminiService(
        new ConfigService({ GEMINI_API_KEY: 'placeholder' }),
      ).assertAvailable(false),
    ).toThrow(HttpException);
    expect(() => makeService().assertAvailable(true)).toThrow(HttpException);
  });

  it('falls back to Groq for both non-streaming and streaming document context when GROQ_API_KEY is configured', async () => {
    const originalFetch = globalThis.fetch;
    try {
      const encoder = new TextEncoder();
      const ssePayload = [
        'data: {"choices":[{"delta":{"content":"<think>suy luận nội bộ</think>\\nTheo tài liệu "}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"giá trị là 15 triệu [S1]."}}],"x_groq":{"usage":{"prompt_tokens":42,"completion_tokens":12,"total_tokens":54}}}\n\n',
        'data: [DONE]\n\n',
      ].join('');

      const fetchMock = vi.fn().mockResolvedValueOnce(
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(encoder.encode(ssePayload));
              controller.close();
            },
          }),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        ),
      );
      globalThis.fetch = fetchMock as typeof fetch;

      const groqService = new GeminiService(
        new ConfigService({
          GROQ_API_KEY: 'test-groq-placeholder',
          GROQ_MODEL: 'qwen/qwen3.8-27b',
        }),
      );

      expect(groqService.assertAvailable(true)).toBe('groq');
      const chunks: string[] = [];
      const result = await groqService.generate(
        [{ role: 'user', parts: [{ text: 'Tổng giá trị hợp đồng là bao nhiêu?' }] }],
        true,
        new AbortController().signal,
        (delta) => {
          chunks.push(delta);
        },
        true,
      );

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(chunks.join('')).toBe('Theo tài liệu giá trị là 15 triệu [S1].');
      expect(result).toEqual({
        model: 'qwen/qwen3.8-27b',
        usage: { inputTokens: 42, outputTokens: 12, totalTokens: 54 },
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
