import { Module } from '@nestjs/common';
import { DocumentsController } from './documents.controller.js';
import { DocumentsService } from './documents.service.js';
import { OcrService } from './ocr.service.js';
import { PdfIntelligenceService } from './pdf-intelligence.service.js';
import { N8nModule } from '../../integrations/n8n/n8n.module.js';

@Module({
  imports: [N8nModule],
  controllers: [DocumentsController],
  providers: [DocumentsService, OcrService, PdfIntelligenceService],
  exports: [DocumentsService, OcrService, PdfIntelligenceService],
})
export class DocumentsModule {}
