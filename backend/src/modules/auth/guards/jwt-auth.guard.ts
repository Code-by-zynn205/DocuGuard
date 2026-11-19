/**
 * jwt-auth.guard.ts
 *
 * Guard bảo vệ các API cần xác thực JWT.
 * Hỗ trợ xác thực nội bộ (service-to-service) cho n8n Automation Engine qua:
 * 1. Header X-DocuGuard-Secret trùng khớp N8N_WEBHOOK_SECRET.
 * 2. Hoặc request nội bộ xuất phát trực tiếp từ container 'n8n' trên mạng Docker riêng (docuguard-network).
 */

import { ExecutionContext, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import * as dns from 'node:dns/promises';
import type { Request } from 'express';
import { appConfig } from '../../../config/app.config.js';
import { verifyWebhookSecret } from '../../../common/security/security.middleware.js';

const N8N_SERVICE_PRINCIPAL = {
  id: 'n8n-service',
  email: 'n8n-bot@docuguard.io',
  role: 'admin',
  fullName: 'n8n Automation Engine',
  department: 'Automation',
};

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  private cachedN8nIp: string | null = null;
  private cachedN8nIpAt = 0;

  private async resolveN8nContainerIp(): Promise<string | null> {
    const now = Date.now();
    if (now - this.cachedN8nIpAt < 60_000) {
      return this.cachedN8nIp;
    }
    try {
      const result = await dns.lookup('n8n', { family: 4 });
      this.cachedN8nIp = result.address;
    } catch {
      this.cachedN8nIp = null;
    }
    this.cachedN8nIpAt = now;
    return this.cachedN8nIp;
  }

  private normalizeIp(ip?: string): string {
    if (!ip) return '';
    return ip.replace(/^::ffff:/, '').trim();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { user?: unknown }>();

    // 1. Kiểm tra X-DocuGuard-Secret cho cuộc gọi nội bộ từ n8n
    const headerSecret = req.headers['x-docuguard-secret'];
    const providedSecret = Array.isArray(headerSecret) ? headerSecret[0] : headerSecret;
    if (
      providedSecret &&
      appConfig.n8nWebhookSecret &&
      verifyWebhookSecret(providedSecret, appConfig.n8nWebhookSecret)
    ) {
      req.user = N8N_SERVICE_PRINCIPAL;
      return true;
    }

    // 2. Nếu không có Authorization header, kiểm tra xem request có xuất phát trực tiếp từ container n8n nội bộ không
    if (!req.headers['authorization']) {
      const n8nIp = await this.resolveN8nContainerIp();
      const remoteIp = this.normalizeIp(req.socket?.remoteAddress);
      if (n8nIp && remoteIp === n8nIp) {
        req.user = N8N_SERVICE_PRINCIPAL;
        return true;
      }
    }

    // 3. Mọi request từ người dùng/trình duyệt BẮT BUỘC xác thực JWT chuẩn
    return (await super.canActivate(context)) as boolean;
  }
}
