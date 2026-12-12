import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators/current-user.decorator.js';
import { type ClipRequestDto, WebClipperService } from './web-clipper.service.js';

@Controller('web-clipper')
@UseGuards(JwtAuthGuard)
export class WebClipperController {
  constructor(private readonly webClipperService: WebClipperService) {}

  @Post('clip')
  async clip(@Body() dto: ClipRequestDto, @CurrentUser() user: AuthenticatedUser) {
    return this.webClipperService.clipAndSave(dto, user);
  }

  @Get('clips')
  async getClips(
    @Query('email') email?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.webClipperService.getClippedHistory(email, user);
  }
}
