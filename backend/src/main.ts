/**
 * main.ts
 *
 * Điểm khởi động ứng dụng NestJS DocuGuard Backend.
 *
 * NHỮNG GÌ ĐƯỢC CẤU HÌNH Ở ĐÂY:
 * - Global Prefix: tất cả route bắt đầu bằng /api
 * - Global Filters: chuẩn hóa format lỗi (HttpExceptionFilter)
 * - Global Interceptors: chuẩn hóa format response (ResponseInterceptor)
 * - CORS: cho phép frontend gọi API
 *
 * SAU KHI CÀI SWAGGER (Giai đoạn 2):
 * import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
 * → Thêm cấu hình Swagger để có API docs tự động.
 */

import { NestFactory } from '@nestjs/core';
import { json, urlencoded } from 'express';
import { AppModule } from './app.module.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { ResponseInterceptor } from './common/interceptors/response.interceptor.js';
import {
  createRateLimitMiddleware,
  securityHeadersMiddleware,
} from './common/security/security.middleware.js';
import { appConfig } from './config/app.config.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Tắt header X-Powered-By mặc định của Express & bật Graceful Shutdown cho Kubernetes/Docker
  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.disable('x-powered-by');
  expressApp.set('trust proxy', 1);
  // Nâng giới hạn payload JSON/Form lên 25MB (tránh lỗi 413 Request Entity Too Large khi sửa tệp CSV/văn bản lớn)
  app.use(json({ limit: '25mb' }));
  app.use(urlencoded({ extended: true, limit: '25mb' }));
  app.enableShutdownHooks();

  // Enterprise Runtime Security: OWASP Headers + Sliding/Fixed-Window Rate Limiting
  app.use(securityHeadersMiddleware);
  app.use(createRateLimitMiddleware());

  // Tiền tố /api cho tất cả route (trừ /health — sẽ thành /api/health)
  app.setGlobalPrefix('api');

  // CORS: hỗ trợ danh sách origin phân tách bằng dấu phẩy + Reverse Proxy / Cloudflare Tunnel / DuckDNS
  const configuredOrigins = appConfig.frontendOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const allowedOrigins = new Set([
    ...configuredOrigins,
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:8080',
    'http://127.0.0.1:8080',
  ]);
  const dynamicDomainPattern =
    /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.(trycloudflare\.com|duckdns\.org|ngrok-free\.app)$/i;
  const chromeExtensionPattern = /^chrome-extension:\/\/[a-z0-9]+$/i;

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (
        !origin ||
        allowedOrigins.has(origin) ||
        dynamicDomainPattern.test(origin) ||
        chromeExtensionPattern.test(origin)
      ) {
        callback(null, true);
        return;
      }
      callback(new Error(`Origin ${origin} not allowed by CORS`), false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
  });

  // Global Exception Filter — định dạng lỗi thống nhất
  app.useGlobalFilters(new HttpExceptionFilter());

  // Global Interceptor — bọc response thành công
  app.useGlobalInterceptors(new ResponseInterceptor());

  await app.listen(appConfig.port, '0.0.0.0');
  console.log(`🚀 DocuGuard Backend đang chạy tại cổng ${appConfig.port}`);
  console.log(`🌍 Môi trường: ${appConfig.nodeEnv}`);
  console.log(`📡 API health check: http://localhost:${appConfig.port}/api/health`);
}

await bootstrap();
