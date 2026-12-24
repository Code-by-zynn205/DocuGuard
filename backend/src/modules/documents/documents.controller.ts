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
  @UseInterceptors(FileInterceptor('file'))
  async classifyAndRenamePdf(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: PdfIntelligenceRequestDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    if (dto.documentId) {
      await this.documentsService.findOne(dto.documentId, user);
    }
    return this.pdfIntelligenceService.classifyAndRenamePdf(file, dto);
  }

  @Post('invoice-audit')
  @UseInterceptors(FileInterceptor('file'))
  async auditInvoicePdf(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: PdfIntelligenceRequestDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    if (dto.documentId) {
      await this.documentsService.findOne(dto.documentId, user);
    }
    return this.pdfIntelligenceService.auditInvoicePdf(file, dto);
  }

  @Post('organize-all')
  async organizeAll(
    @Body('triggerSource') triggerSource?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.documentsService.organizeAllDocuments(triggerSource || 'manual', user);
  }

  @Post(':id/organize')
  async organizeOne(
    @Param('id') id: string,
    @Body('triggerSource') triggerSource?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.documentsService.organizeDocument(id, triggerSource || 'manual', user);
  }

  /**
   * Trích xuất văn bản OCR cục bộ (Tesseract) cho tài liệu ảnh chụp hoặc PDF scan
   */
  @Post(':id/ocr')
  async runOcr(
    @Param('id') id: string,
    @Body('force') force?: boolean,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.documentsService.runOcrForDocument(id, user, { force: Boolean(force) });
  }

  /**
   * Endpoint cho n8n WF-01 (IDRAS-style Auto-Organize): đọc metadata + snippet để n8n phân nhánh AI/Switch
   */
  @Get(':id/classify-context')
  async getClassifyContext(
    @Param('id') id: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.documentsService.getClassifyContext(id, user);
  }

  /**
   * Endpoint cho n8n WF-01 lưu lại kết quả định tuyến thư mục sau khi Switch & AI phân loại
   */
  @Post(':id/apply-classification')
  async applyClassification(
    @Param('id') id: string,
    @Body()
    dto: {
      folderPath?: string;
      category?: string;
      department?: string;
      tags?: string[];
      organizedReason?: string;
      confidence?: number;
      needsReview?: boolean;
      classifiedBy?: string;
      triggerSource?: string;
    },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.documentsService.applyClassification(id, dto, user);
  }

  @Patch(':id/folder')
  async updateFolder(
    @Param('id') id: string,
    @Body() body: { folderPath: string; approveReview?: boolean },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.documentsService.updateFolder(id, body, user);
  }

  @Post()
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
    @Query('scope') scope?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.documentsService.findAll({ category, status, search, scope }, user);
  }

  @Get(':id')
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.documentsService.findOneEnriched(id, user);
  }

  // ──────────────────────────────────────────────────────────────
  // SHARE & VISIBILITY MANAGEMENT (Google Drive Model)
  // ──────────────────────────────────────────────────────────────

  @Get(':id/shares')
  async listShares(
    @Param('id') id: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.documentsService.listShares(id, user);
  }

  @Post(':id/shares')
  async shareDocument(
    @Param('id') id: string,
    @Body() body: { email: string; permission?: 'view' | 'edit' },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.documentsService.shareDocument(id, body, user);
  }

  @Patch(':id/shares/:email')
  async updateSharePermission(
    @Param('id') id: string,
    @Param('email') email: string,
    @Body('permission') permission: 'view' | 'edit',
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.documentsService.updateSharePermission(id, decodeURIComponent(email), permission, user);
  }

  @Delete(':id/shares/:email')
  async revokeShare(
    @Param('id') id: string,
    @Param('email') email: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.documentsService.revokeShare(id, decodeURIComponent(email), user);
  }

  @Patch(':id/visibility')
  async updateVisibility(
    @Param('id') id: string,
    @Body('visibility') visibility: 'private' | 'shared_org',
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.documentsService.updateVisibility(id, visibility, user);
  }

  // ──────────────────────────────────────────────────────────────
  // INTEGRITY, RECOVERY & RE-SEAL
  // ──────────────────────────────────────────────────────────────

  @Post(':id/verify-integrity')
  async verifyIntegrity(
    @Param('id') id: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.documentsService.verifyIntegrity(id, user);
  }

  @Post(':id/recover')
  async recover(
    @Param('id') id: string,
    @Body('reason') reason?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.documentsService.recover(id, reason, user?.id, user);
  }

  @Post(':id/reseal')
  async resealBaseline(
    @Param('id') id: string,
    @Body('reason') reason?: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.documentsService.resealBaseline(id, reason, user);
  }

  @Patch(':id')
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
  async updateHealth(
    @Param('id') id: string,
    @Body() dto: UpdateDocumentHealthDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.documentsService.updateHealth(id, dto, user);
  }

  @Delete(':id')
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
