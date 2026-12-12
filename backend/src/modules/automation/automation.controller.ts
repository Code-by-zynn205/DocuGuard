import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { AutomationService } from './automation.service.js';

@Controller('automation')
export class AutomationController {
  constructor(private readonly automationService: AutomationService) {}

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  async findAll() {
    return this.automationService.findAll();
  }

  @Get('workflows')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  async findWorkflows() {
    return this.automationService.findAll();
  }

  @Get('executions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  async findExecutions(@Query('limit') limit?: string) {
    const parsedLimit = Math.min(Math.max(Number(limit) || 25, 1), 100);
    return this.automationService.getExecutionHistory(parsedLimit);
  }

  @Post('log-execution')
  @UseGuards(JwtAuthGuard)
  async recordExecutionFromN8n(
    @Body()
    body: {
      workflowKey?: string;
      workflowName?: string;
      status?: string;
      triggerSource?: string;
      scannedDocumentsCount?: number;
      incidentsCreatedCount?: number;
      notificationsSentCount?: number;
      durationMs?: number;
      payload?: Record<string, unknown>;
    },
  ) {
    return this.automationService.recordExecutionFromN8n(body);
  }

  @Post('error-report')
  @UseGuards(JwtAuthGuard)
  async recordErrorReport(
    @Body()
    body: {
      workflowId?: string;
      workflowName?: string;
      executionId?: string;
      lastNodeExecuted?: string;
      errorMessage?: string;
      failedAt?: string;
    },
  ) {
    return this.automationService.recordErrorReport(body);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  async toggleActive(
    @Param('id') id: string,
    @Body('isActive') isActive: boolean,
  ) {
    return this.automationService.toggleActive(id, isActive);
  }

  @Post(':id/trigger')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  async trigger(
    @Param('id') id: string,
    @Body() body?: { triggerSource?: string; documentId?: string },
  ) {
    return this.automationService.triggerWorkflow(
      id,
      body?.triggerSource || 'manual',
      body?.documentId,
    );
  }
}

