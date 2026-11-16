import { describe, it, expect, vi } from 'vitest';
import {
  createRateLimitMiddleware,
  securityHeadersMiddleware,
  verifyWebhookSecret,
} from './security.middleware.js';

function createMockRes() {
  const headers: Record<string, string> = {};
  const res: any = {
    statusCode: 200,
    body: null,
    removeHeader: vi.fn((k: string) => {
      delete headers[k.toLowerCase()];
    }),
    setHeader: vi.fn((k: string, v: string) => {
      headers[k.toLowerCase()] = v;
    }),
    status: vi.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn((payload: unknown) => {
      res.body = payload;
      return res;
    }),
    headers,
  };
  return res;
}

describe('Enterprise Security Middleware', () => {
  it('gắn đầy đủ OWASP security headers và gỡ X-Powered-By', () => {
    const res = createMockRes();
    const next = vi.fn();

    securityHeadersMiddleware({} as any, res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(res.removeHeader).toHaveBeenCalledWith('X-Powered-By');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['permissions-policy']).toContain('camera=()');
  });

  it('chặn HTTP 429 khi vượt ngưỡng rate-limit trên /api/auth/login', () => {
    const limiter = createRateLimitMiddleware({
      windowMs: 60_000,
      authMaxRequests: 2,
      maxRequests: 100,
    });
    const req: any = { path: '/api/auth/login', headers: {}, ip: '10.0.0.5' };
    const next = vi.fn();

    limiter(req, createMockRes(), next);
    limiter(req, createMockRes(), next);
    expect(next).toHaveBeenCalledTimes(2);

    const blockedRes = createMockRes();
    limiter(req, blockedRes, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(blockedRes.statusCode).toBe(429);
    expect(blockedRes.headers['retry-after']).toBeDefined();
  });

  it('miễn trừ rate-limit cho /api/health probe', () => {
    const limiter = createRateLimitMiddleware({ maxRequests: 1 });
    const req: any = { path: '/api/health', headers: {}, ip: '10.0.0.9' };
    const next = vi.fn();

    limiter(req, createMockRes(), next);
    limiter(req, createMockRes(), next);
    limiter(req, createMockRes(), next);

    expect(next).toHaveBeenCalledTimes(3);
  });

  it('so sánh webhook secret an toàn với timingSafeEqual', () => {
    expect(verifyWebhookSecret('my-secret-2026', 'my-secret-2026')).toBe(true);
    expect(verifyWebhookSecret('wrong-secret', 'my-secret-2026')).toBe(false);
    expect(verifyWebhookSecret(undefined, 'my-secret-2026')).toBe(false);
    expect(verifyWebhookSecret(undefined, '')).toBe(true);
  });
});
