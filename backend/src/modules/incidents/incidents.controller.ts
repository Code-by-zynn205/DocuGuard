import { Controller, Get, Post, Patch, Param, Body, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators/current-user.decorator.js';
import { IncidentsService } from './incidents.service.js';
import { CreateIncidentDto, UpdateIncidentStatusDto } from './dto/create-incident.dto.js';

@Controller('incidents')
@UseGuards(JwtAuthGuard)
export class IncidentsController {
  constructor(private readonly incidentsService: IncidentsService) {}

  @Post()
  async create(
    @Body() dto: CreateIncidentDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.incidentsService.create(dto, user?.id);
  }

  @Get('summary')
  async getSummary(@CurrentUser() user?: AuthenticatedUser) {
    return this.incidentsService.getSummary(user);
  }

  @Get()
  async findAll(
    @Query('severity') severity?: string,
    @Query('status') status?: string,
    @Query('type') type?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.incidentsService.findAll({ severity, status, type }, user);
  }

  @Get(':id')
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.incidentsService.findOne(id, user);
  }

  @Patch(':id/status')
  async updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateIncidentStatusDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.incidentsService.updateStatus(id, dto, user?.id, user);
  }

  /**
   * Callback nội bộ từ n8n WF-02: ghi nhận bước xử lý tự động (gửi Gmail, chuẩn bị khôi phục...)
   * trực tiếp vào dòng thời gian (Timeline) của chính sự cố đang mở.
   */
  @Post(':id/n8n-event')
  async appendN8nEvent(
    @Param('id') id: string,
    @Body()
    body: {
      action?: string;
      note?: string;
      gmailSent?: boolean;
      workflowName?: string;
      executionId?: string;
    },
  ) {
    return this.incidentsService.appendN8nEvent(id, body);
  }
}
