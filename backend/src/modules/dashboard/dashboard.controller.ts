import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../auth/decorators/current-user.decorator.js';
import { DashboardService } from './dashboard.service.js';

@Controller('dashboard')
@UseGuards(JwtAuthGuard)
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('stats')
  async getStats(@CurrentUser() user?: AuthenticatedUser) {
    return this.dashboardService.getStats(user);
  }

  @Get('summary')
  async getSummary(@CurrentUser() user?: AuthenticatedUser) {
    return this.dashboardService.getStats(user);
  }
}
