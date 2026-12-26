import { Injectable, Logger } from '@nestjs/common';
import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const IMAGE_EXTENSIONS = new Set([
  '.png',
  '.jpeg',
  '.jpg',
  '.webp',
  '.tiff',
  '.tif',
  '.bmp',
]);

const OCR_TIMEOUT_MS = 30_000;
const OCR_MAX_BUFFER_BYTES = 10 * 1024 * 1024;

export interface ImageOcrResult {
  text: string;
  engine: string;
  ocrAvailable: boolean;
}

export interface PdfOcrResult {
  text: string;
  pagesProcessed: number;
  engine: string;
  ocrAvailable: boolean;
}

export interface FileOcrResult {
  text: string;
  usedOcr: boolean;
  pagesProcessed: number;
  engine: string;
  ocrAvailable: boolean;
}

@Injectable()
export class OcrService {
  private readonly logger = new Logger(OcrService.name);
  private availabilityCache: boolean | null = null;

  protected async runBinary(
    command: string,
    args: string[],
    timeoutMs = OCR_TIMEOUT_MS,
  ): Promise<{ stdout: string; stderr: string }> {
    const result = await execFileAsync(command, args, {
      timeout: timeoutMs,
      maxBuffer: OCR_MAX_BUFFER_BYTES,
      encoding: 'utf8',
    });
    return {
      stdout: String(result.stdout ?? ''),
      stderr: String(result.stderr ?? ''),
    };
  }

  private cleanOcrText(raw: string): string {
    return raw
      .replace(/\r\n/g, '\n')
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  private isImageFile(filePath: string, mimeType?: string): boolean {
    const normalizedMime = (mimeType || '').split(';', 1)[0].trim().toLowerCase();
    if (normalizedMime.startsWith('image/')) {
      return true;
    }
    const ext = path.extname(filePath || '').toLowerCase();
    return IMAGE_EXTENSIONS.has(ext);
  }

  private isPdfFile(filePath: string, mimeType?: string): boolean {
    const normalizedMime = (mimeType || '').split(';', 1)[0].trim().toLowerCase();
    if (normalizedMime === 'application/pdf' || normalizedMime.includes('pdf')) {
      return true;
    }
    const ext = path.extname(filePath || '').toLowerCase();
    return ext === '.pdf';
  }

  async isAvailable(): Promise<boolean> {
    if (this.availabilityCache !== null) {
      return this.availabilityCache;
    }

    try {
      await this.runBinary('tesseract', ['--version'], 5_000);
      this.availabilityCache = true;
    } catch {
      this.availabilityCache = false;
    }

    return this.availabilityCache;
  }

  async extractTextFromImage(filePath: string): Promise<ImageOcrResult> {
    const ocrAvailable = await this.isAvailable();
    if (!ocrAvailable) {
      return { text: '', engine: 'unavailable', ocrAvailable: false };
    }

    if (!filePath || !fs.existsSync(filePath)) {
      return { text: '', engine: 'none', ocrAvailable: true };
    }

    try {
      const { stdout } = await this.runBinary(
        'tesseract',
        [filePath, 'stdout', '-l', 'vie+eng', '--psm', '3'],
        OCR_TIMEOUT_MS,
      );
      return {
        text: this.cleanOcrText(stdout),
        engine: 'tesseract-vie+eng',
        ocrAvailable: true,
      };
    } catch (primaryErr: any) {
      const errMsg = `${primaryErr?.stderr || ''} ${primaryErr?.message || ''}`;
      this.logger.debug(
        `Tesseract vie+eng thất bại, thử fallback sang eng: ${errMsg.slice(0, 200)}`,
      );

      try {
        const { stdout } = await this.runBinary(
          'tesseract',
          [filePath, 'stdout', '-l', 'eng', '--psm', '3'],
          OCR_TIMEOUT_MS,
        );
        return {
          text: this.cleanOcrText(stdout),
          engine: 'tesseract-eng',
          ocrAvailable: true,
        };
      } catch (fallbackErr: any) {
        this.logger.warn(
          `OCR ảnh thất bại cho "${path.basename(filePath)}": ${fallbackErr?.message || 'unknown error'}`,
        );
        return {
          text: '',
          engine: 'tesseract-error',
          ocrAvailable: true,
        };
      }
    }
  }

  async extractTextFromScannedPdf(
    pdfPath: string,
    maxPages = 3,
  ): Promise<PdfOcrResult> {
    const ocrAvailable = await this.isAvailable();
    if (!ocrAvailable) {
      return { text: '', pagesProcessed: 0, engine: 'unavailable', ocrAvailable: false };
    }

    if (!pdfPath || !fs.existsSync(pdfPath)) {
      return { text: '', pagesProcessed: 0, engine: 'none', ocrAvailable: true };
    }

    const safeMaxPages = Math.max(1, Math.min(20, Math.floor(maxPages || 3)));
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'docuguard-ocr-'));

    try {
      const tempPrefix = path.join(tempDir, 'page');
      await this.runBinary(
        'pdftoppm',
        ['-png', '-r', '180', '-f', '1', '-l', String(safeMaxPages), pdfPath, tempPrefix],
        OCR_TIMEOUT_MS,
      );

      const pageFiles = fs
        .readdirSync(tempDir)
        .filter((name) => name.toLowerCase().endsWith('.png'))
        .sort((a, b) => {
          const numA = Number(a.match(/(\d+)\.png$/i)?.[1] ?? 0);
          const numB = Number(b.match(/(\d+)\.png$/i)?.[1] ?? 0);
          return numA !== numB ? numA - numB : a.localeCompare(b);
        });

      if (pageFiles.length === 0) {
        return {
          text: '',
          pagesProcessed: 0,
          engine: 'tesseract-pdf-empty',
          ocrAvailable: true,
        };
      }

      const pageTexts: string[] = [];
      let detectedEngine = 'tesseract-vie+eng';

      for (const pageFile of pageFiles) {
        const pageResult = await this.extractTextFromImage(path.join(tempDir, pageFile));
        if (pageResult.engine && pageResult.engine !== 'none') {
          detectedEngine = pageResult.engine;
        }
        if (pageResult.text) {
          pageTexts.push(pageResult.text);
        }
      }

      return {
        text: pageTexts.join('\n\n').trim(),
        pagesProcessed: pageFiles.length,
        engine: detectedEngine,
        ocrAvailable: true,
      };
    } catch (err: any) {
      this.logger.warn(
        `OCR PDF scan thất bại cho "${path.basename(pdfPath)}": ${err?.message || 'unknown error'}`,
      );
      return {
        text: '',
        pagesProcessed: 0,
        engine: 'pdftoppm-error',
        ocrAvailable: true,
      };
    } finally {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch (cleanupErr: any) {
        this.logger.debug(`Không thể xóa thư mục tạm OCR ${tempDir}: ${cleanupErr?.message}`);
      }
    }
  }

  async extractTextForFile(
    filePath: string,
    mimeType?: string,
    maxPages = 3,
  ): Promise<FileOcrResult> {
    if (this.isImageFile(filePath, mimeType)) {
      const res = await this.extractTextFromImage(filePath);
      return {
        text: res.text,
        usedOcr: Boolean(res.text),
        pagesProcessed: res.text ? 1 : 0,
        engine: res.engine,
        ocrAvailable: res.ocrAvailable,
      };
    }

    if (this.isPdfFile(filePath, mimeType)) {
      const res = await this.extractTextFromScannedPdf(filePath, maxPages);
      return {
        text: res.text,
        usedOcr: Boolean(res.text),
        pagesProcessed: res.pagesProcessed,
        engine: res.engine,
        ocrAvailable: res.ocrAvailable,
      };
    }

    const ocrAvailable = await this.isAvailable();
    return {
      text: '',
      usedOcr: false,
      pagesProcessed: 0,
      engine: 'unsupported',
      ocrAvailable,
    };
  }
}
