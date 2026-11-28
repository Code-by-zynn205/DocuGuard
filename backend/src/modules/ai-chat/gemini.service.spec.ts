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
});
