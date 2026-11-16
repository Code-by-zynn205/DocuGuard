import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/**
 * Security Headers Middleware theo chuẩn OWASP ASVS / Helmet.
 * Tự chủ không phụ thuộc package ngoài, áp dụng cho mọi HTTP response.
 */
export function securityHeadersMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  res.removeHeader('X-Powered-By');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=()',
  );
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

  if (process.env.NODE_ENV === 'production') {
    res.setHeader(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains; preload',
    );
  }

  next();
}

export interface RateLimitOptions {
  windowMs?: number;
  maxRequests?: number;
  authMaxRequests?: number;
  maxTrackedKeys?: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Memory-bounded Fixed-Window Rate Limiter theo IP & route tier.
 * - Miễn trừ /api/health để liveness/readiness probe không bao giờ bị 429.
 * - Siết chặt endpoint nhạy cảm /api/auth/login & /api/auth/register chống brute-force.
 */
export function createRateLimitMiddleware(options: RateLimitOptions = {}) {
  const windowMs = options.windowMs ?? 60_000;
  const maxRequests = options.maxRequests ?? 200;
  const authMaxRequests = options.authMaxRequests ?? 20;
  const maxTrackedKeys = options.maxTrackedKeys ?? 10_000;

  const buckets = new Map<string, Bucket>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const path = req.path || req.url || '';
    if (path === '/api/health' || path === '/health') {
      next();
      return;
    }

    const now = Date.now();
    const isAuthRoute =
      path.startsWith('/api/auth/login') ||
      path.startsWith('/api/auth/register') ||
      path.startsWith('/auth/login');
    const limit = isAuthRoute ? authMaxRequests : maxRequests;

    const forwardedFor = req.headers['x-forwarded-for'];
    const clientIp =
      (Array.isArray(forwardedFor)
        ? forwardedFor[0]
        : typeof forwardedFor === 'string'
          ? forwardedFor.split(',')[0]
          : req.ip || req.socket?.remoteAddress || 'unknown'
      ).trim();

    const bucketKey = `${isAuthRoute ? 'auth' : 'api'}:${clientIp}`;

    // Dọn dẹp khi bộ nhớ vượt ngưỡng để tránh Memory Exhaustion DoS
    if (buckets.size >= maxTrackedKeys && !buckets.has(bucketKey)) {
      for (const [k, b] of buckets.entries()) {
        if (b.resetAt <= now) {
          buckets.delete(k);
        }
      }
      if (buckets.size >= maxTrackedKeys) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey) buckets.delete(oldestKey);
      }
    }

    let bucket = buckets.get(bucketKey);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(bucketKey, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, limit - bucket.count);
    const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));

    res.setHeader('X-RateLimit-Limit', String(limit));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > limit) {
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        success: false,
        statusCode: 429,
        message: 'Quá giới hạn số lượng yêu cầu. Vui lòng thử lại sau.',
        retryAfterSeconds: retryAfterSec,
      });
      return;
    }

    next();
  };
}

/**
 * So sánh secret webhook theo thời gian hằng số (chống Timing Attack).
 */
export function verifyWebhookSecret(
  providedSecret: string | undefined,
  expectedSecret: string,
): boolean {
  if (!expectedSecret) {
    return true;
  }
  if (!providedSecret) {
    return false;
  }
  const a = Buffer.from(providedSecret, 'utf8');
  const b = Buffer.from(expectedSecret, 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}
