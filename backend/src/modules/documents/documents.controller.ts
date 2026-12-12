import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseInterceptors,
  UploadedFile,
  Res,
  UseGuards,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { Types } from 'mongoose';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators/current-user.decorator.js';
import { DocumentsService } from './documents.service.js';
import { PdfIntelligenceService } from './pdf-intelligence.service.js';
import {
  CreateDocumentDto,
  PdfIntelligenceRequestDto,
  UpdateDocumentHealthDto,
} from './dto/create-document.dto.js';

@Controller('documents')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DocumentsController {
  constructor(
    private readonly documentsService: DocumentsService,
    private readonly pdfIntelligenceService: PdfIntelligenceService,
  ) {}

  @Post('pdf-classify')
  @Roles('admin', 'reviewer')
  @UseInterceptors(FileInterceptor('file'))
  async classifyAndRenamePdf(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: PdfIntelligenceRequestDto,
  ) {
    return this.pdfIntelligenceService.classifyAndRenamePdf(file, dto);
  }

  @Post('invoice-audit')
  @Roles('admin', 'reviewer')
  @UseInterceptors(FileInterceptor('file'))
  async auditInvoicePdf(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: PdfIntelligenceRequestDto,
  ) {
    return this.pdfIntelligenceService.auditInvoicePdf(file, dto);
  }

  @Post('organize-all')
  @Roles('admin', 'reviewer')
  async organizeAll(@Body('triggerSource') triggerSource?: string) {
    return this.documentsService.organizeAllDocuments(triggerSource || 'manual');
  }

  @Post(':id/organize')
  @Roles('admin', 'reviewer')
  async organizeOne(
    @Param('id') id: string,
    @Body('triggerSource') triggerSource?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    await this.documentsService.findOne(id, user);
    return this.documentsService.organizeDocument(id, triggerSource || 'manual');
  }

  @Post()
  @Roles('admin', 'reviewer')
  @UseInterceptors(FileInterceptor('file'))
  async uploadDocument(
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: CreateDocumentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const userId = user?.id && Types.ObjectId.isValid(user.id) ? user.id : undefined;
    return this.documentsService.create(file, dto, userId, user?.email);
  }

  @Get()
  async findAll(
    @Query('category') category?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.documentsService.findAll({ category, status, search }, user);
  }

  @Get(':id')
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.documentsService.findOne(id, user);
  }

  @Post(':id/verify-integrity')
  @Roles('admin', 'reviewer')
  async verifyIntegrity(
    @Param('id') id: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    await this.documentsService.findOne(id, user);
    return this.documentsService.verifyIntegrity(id);
  }

  @Post(':id/recover')
  @Roles('admin', 'reviewer')
  async recover(
    @Param('id') id: string,
    @Body('reason') reason?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    await this.documentsService.findOne(id, user);
    return this.documentsService.recover(id, reason);
  }

  @Patch(':id')
  @Roles('admin', 'reviewer')
  async updateDocument(
    @Param('id') id: string,
    @Body()
    dto: {
      title?: string;
      description?: string;
      department?: string;
      category?: string;
      isConfidential?: boolean;
      content?: string;
      resealBaseline?: boolean;
    },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.documentsService.updateDocument(id, dto, user?.email, user?.role, user);
  }

  @Patch(':id/health')
  @Roles('admin', 'reviewer')
  async updateHealth(
    @Param('id') id: string,
    @Body() dto: UpdateDocumentHealthDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    await this.documentsService.findOne(id, user);
    return this.documentsService.updateHealth(id, dto);
  }

  @Delete(':id')
  @Roles('admin')
  async softDelete(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.documentsService.softDelete(id, user?.email, user);
  }

  @Get(':id/download')
  async downloadFile(
    @Param('id') id: string,
    @Res() res: Response,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const { stream, fileName, mimeType } = await this.documentsService.getFileStream(id, user);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
    stream.pipe(res);
  }

  @Get(':id/content')
  async previewFile(
    @Param('id') id: string,
    @Res() res: Response,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const { stream, fileName, mimeType } = await this.documentsService.getFileStream(id, user);
    res.setHeader('Content-Type', mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(fileName)}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    stream.pipe(res);
  }
}
