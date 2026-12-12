import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators/current-user.decorator.js';
import { AuditService } from './audit.service.js';

@Controller('audit-logs')
@UseGuards(JwtAuthGuard)
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  async findAll(
    @Query('entityType') entityType?: string,
    @Query('action') action?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.auditService.findAll(
      {
        entityType,
        action,
        search,
        limit: limit ? parseInt(limit, 10) : undefined,
      },
      user,
    );
  }

  @Get('recent')
  async findRecent(
    @Query('limit') limit?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.auditService.findRecent(limit ? parseInt(limit, 10) : 10, user);
  }

  @Get('entity/:type/:id')
  async findByEntity(
    @Param('type') type: string,
    @Param('id') id: string,
  ) {
    return this.auditService.findByEntity(type, id);
  }
}
