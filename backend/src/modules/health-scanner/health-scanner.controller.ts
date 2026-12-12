import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../auth/decorators/current-user.decorator.js';
import { HealthScannerService } from './health-scanner.service.js';

@Controller('health-scanner')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin', 'reviewer')
export class HealthScannerController {
  constructor(private readonly healthScannerService: HealthScannerService) {}

  @Get()
  async getAll(
    @Query('status') status?: string,
    @Query('search') search?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.healthScannerService.getResults({ status, search }, user);
  }

  @Get('results')
  async getResults(
    @Query('status') status?: string,
    @Query('search') search?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.healthScannerService.getResults({ status, search }, user);
  }

  @Get('summary')
  async getSummary(@CurrentUser() user?: AuthenticatedUser) {
    return this.healthScannerService.getSummary(user);
  }

  @Post('scan')
  async triggerScan(@Body('triggerSource') triggerSource?: string) {
    return this.healthScannerService.runFullScan(triggerSource || 'manual');
  }
}
