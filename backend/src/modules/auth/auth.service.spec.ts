import { describe, it, expect, beforeEach, vi } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Types } from 'mongoose';
import { AuthService } from './auth.service.js';
import { appConfig } from '../../config/app.config.js';

describe('AuthService - Refresh Token Rotation Security (R2-BUG-02)', () => {
  let service: AuthService;
  let jwtService: JwtService;
  let storedUser: {
    _id: Types.ObjectId;
    email: string;
    fullName: string;
    role: string;
    department: string;
    isActive: boolean;
    refreshTokenHash: string | null;
  };
  let mockUserModel: any;
  let mockAuditLogModel: any;

  beforeEach(() => {
    jwtService = new JwtService();
    storedUser = {
      _id: new Types.ObjectId(),
      email: 'security.tester.very.long.email@docuguard.io',
      fullName: 'Security Tester',
      role: 'viewer',
      department: 'QA',
      isActive: true,
      refreshTokenHash: null,
    };

    mockUserModel = {
      findById: vi.fn().mockImplementation(() => ({
        select: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue(storedUser),
        }),
      })),
      findByIdAndUpdate: vi.fn().mockImplementation(async (_id: string, update: Record<string, unknown>) => {
        if ('refreshTokenHash' in update) {
          storedUser.refreshTokenHash = update.refreshTokenHash as string | null;
        }
        return storedUser;
      }),
    };

    mockAuditLogModel = {
      create: vi.fn().mockResolvedValue({}),
    };

    service = new AuthService(mockUserModel, mockAuditLogModel, jwtService);
  });

  it('từ chối refresh token CŨ sau khi rotate dù 2 JWT có chung hơn 72 byte đầu tiên và thu hồi phiên (refreshTokenHash = null)', async () => {
    const loginRes = await service.login({
      id: storedUser._id.toString(),
      email: storedUser.email,
      fullName: storedUser.fullName,
      role: storedUser.role,
      department: storedUser.department,
      isActive: true,
    });
    const oldRefreshToken = loginRes.refreshToken;
    expect(storedUser.refreshTokenHash).toBeTruthy();

    // Rotate 1 lần bằng token hợp lệ -> nhận refreshToken MỚI
    const rotatedRes = await service.refreshTokens({ refreshToken: oldRefreshToken });
    const newRefreshToken = rotatedRes.refreshToken;

    // Xác nhận 2 JWT dài > 150 ký tự và có chung ít nhất 72 byte đầu tiên (header + sub + email + role)
    expect(oldRefreshToken.length).toBeGreaterThan(150);
    expect(newRefreshToken.length).toBeGreaterThan(150);
    expect(oldRefreshToken.slice(0, 72)).toBe(newRefreshToken.slice(0, 72));
    expect(oldRefreshToken).not.toBe(newRefreshToken);

    // Replay attack: dùng lại oldRefreshToken PHẢI bị chặn 401 và xóa sạch refreshTokenHash trong DB
    await expect(
      service.refreshTokens({ refreshToken: oldRefreshToken }),
    ).rejects.toThrow(UnauthorizedException);
    expect(storedUser.refreshTokenHash).toBeNull();

    // Sau khi phát hiện replay và thu hồi phiên, ngay cả newRefreshToken cũng không còn dùng được
    await expect(
      service.refreshTokens({ refreshToken: newRefreshToken }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('cho phép sử dụng refresh token mới sau khi rotate thành công', async () => {
    const first = await service.login({
      id: storedUser._id.toString(),
      email: storedUser.email,
      fullName: storedUser.fullName,
      role: storedUser.role,
      department: storedUser.department,
      isActive: true,
    });

    const second = await service.refreshTokens({ refreshToken: first.refreshToken });
    const third = await service.refreshTokens({ refreshToken: second.refreshToken });

    expect(third.accessToken).toBeTruthy();
    expect(third.refreshToken).toBeTruthy();
    expect(third.refreshToken).not.toBe(second.refreshToken);
    const verified = jwtService.verify(third.refreshToken, {
      secret: appConfig.jwtRefreshSecret,
    });
    expect(verified.sub).toBe(storedUser._id.toString());
  });
});
