import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../auth/decorators/current-user.decorator.js';
import { GoogleWorkspaceService } from './google-workspace.service.js';

@Controller('google')
@UseGuards(JwtAuthGuard)
export class GoogleController {
  constructor(private readonly googleService: GoogleWorkspaceService) {}

  private resolveTarget(user?: AuthenticatedUser, email?: string) {
    // Ưu tiên tài khoản đang đăng nhập để mỗi người chỉ kết nối & đồng bộ Google Drive của chính mình
    if (user && user.id !== 'n8n-service') {
      return { userId: user.id, email: user.email };
    }
    return email ? { email } : undefined;
  }

  @Get('status')
  async getStatus(
    @Query('email') email?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.googleService.getStatus(this.resolveTarget(user, email));
  }

  @Get('drive/files')
  async listDriveFiles(
    @Query('email') email?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.googleService.listDriveFiles(this.resolveTarget(user, email));
  }

  @Post('drive/sync')
  async syncDrive(
    @Body('email') email?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.googleService.syncUserDrive(this.resolveTarget(user, email));
  }

  @Post('gmail/test')
  async sendTestEmail(
    @Body('email') email?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const targetEmail =
      user && user.id !== 'n8n-service' ? user.email : email;
    return this.googleService.sendGmail({
      toEmail: targetEmail,
      subject: '[DocuGuard] Kiểm tra kết nối Gmail Alert & Safe Recovery',
      htmlBody:
        '<h3>Kết nối Gmail thành công!</h3><p>Hệ thống DocuGuard đã sẵn sàng gửi cảnh báo toàn vẹn SHA-256 và phê duyệt 1-click qua Gmail của bạn.</p>',
    });
  }

  @Post('gmail/send')
  async sendEmail(
    @Body() body: { toEmail?: string; subject: string; htmlBody: string },
  ) {
    return this.googleService.sendGmail({
      toEmail: body.toEmail,
      subject: body.subject,
      htmlBody: body.htmlBody,
    });
  }
}
