import { Body, Controller, Get, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators/current-user.decorator.js';
import { RecoveryService } from './recovery.service.js';
import { appConfig } from '../../config/app.config.js';

@Controller(['recovery', 'recoveries'])
export class RecoveryController {
  constructor(private readonly recoveryService: RecoveryService) {}

  @Get()
  @UseGuards(JwtAuthGuard)
  async findAll(
    @Query('status') status?: string,
    @Query('search') search?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.recoveryService.findAll({ status, search }, user);
  }

  @Get('email-action')
  async handleEmailAction(
    @Query('token') token: string,
    @Query('action') action: string,
    @Res() res: Response,
  ) {
    try {
      const result = await this.recoveryService.handleEmailAction(token, action);
      const isApproved = result.status === 'completed';
      const title = result.alreadyProcessed
        ? 'Yêu cầu này đã được xử lý trước đó'
        : isApproved
          ? 'Đã phê duyệt & khôi phục tài liệu thành công!'
          : 'Đã từ chối yêu cầu khôi phục';

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(`
        <!doctype html>
        <html lang="vi">
          <body style="font-family:Arial,sans-serif;background:#F2F0EB;color:#24231F;padding:40px;text-align:center;">
            <div style="max-width:520px;margin:auto;background:#FAF9F5;padding:32px;border-radius:16px;border:1px solid #DFDCD3;">
              <h2 style="margin-top:0;color:${isApproved ? '#21634A' : '#9E3542'};">${title}</h2>
              <p>Mã yêu cầu: <b>${result.recovery.recoveryCode}</b></p>
              <p>Tài liệu: <b>${result.recovery.documentTitle || result.recovery.documentId}</b></p>
              <p style="margin-top:24px;">
                <a href="${appConfig.frontendOrigin}/recovery" style="display:inline-block;padding:10px 20px;background:#36537E;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold;">
                  Quay lại DocuGuard Khôi phục dữ liệu
                </a>
              </p>
            </div>
          </body>
        </html>
      `);
    } catch (error: any) {
      res.status(400).setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(`<h3>Lỗi xử lý liên kết: ${error?.message || 'Không hợp lệ'}</h3>`);
    }
  }

  @Post('request')
  @UseGuards(JwtAuthGuard)
  async createRequest(
    @Body() body: { documentId: string; reason?: string; approverEmail?: string },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.recoveryService.createApprovalRequest(body, user);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.recoveryService.findOne(id, user);
  }

  @Post(':id/approve')
  @UseGuards(JwtAuthGuard)
  async approve(
    @Param('id') id: string,
    @Body('approvalNotes') approvalNotes?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.recoveryService.approve(id, approvalNotes, user?.id, user);
  }

  @Post(':id/reject')
  @UseGuards(JwtAuthGuard)
  async reject(
    @Param('id') id: string,
    @Body('approvalNotes') approvalNotes?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.recoveryService.reject(id, approvalNotes, user?.id, user);
  }
}
