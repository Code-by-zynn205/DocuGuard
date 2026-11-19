import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { appConfig } from '../../config/app.config.js';
import { verifyWebhookSecret } from '../../common/security/security.middleware.js';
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

  @Post('error-report')
  async recordErrorReport(
    @Headers('x-docuguard-secret') providedSecret: string | undefined,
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
    if (
      appConfig.nodeEnv === 'production' &&
      !verifyWebhookSecret(providedSecret, appConfig.n8nWebhookSecret)
    ) {
      throw new UnauthorizedException('X-DocuGuard-Secret không hợp lệ.');
    }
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

