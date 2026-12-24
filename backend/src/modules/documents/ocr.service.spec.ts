import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { OcrService } from './ocr.service.js';

class TestableOcrService extends OcrService {
  public mockRunBinary = vi.fn<
    (command: string, args: string[], timeoutMs?: number) => Promise<{ stdout: string; stderr: string }>
  >();

  protected override runBinary(
    command: string,
    args: string[],
    timeoutMs?: number,
  ): Promise<{ stdout: string; stderr: string }> {
    return this.mockRunBinary(command, args, timeoutMs);
  }
}

describe('OcrService - Local Tesseract OCR', () => {
  let service: TestableOcrService;
  let fixtureDir: string;
  let sampleImgPath: string;
  let samplePdfPath: string;

  beforeEach(() => {
    service = new TestableOcrService();
    fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'docuguard-ocr-test-'));
    sampleImgPath = path.join(fixtureDir, 'hoa-don.png');
    samplePdfPath = path.join(fixtureDir, 'scan.pdf');
    fs.writeFileSync(sampleImgPath, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    fs.writeFileSync(samplePdfPath, Buffer.from('%PDF-1.4\n%%EOF', 'latin1'));
  });

  afterEach(() => {
    fs.rmSync(fixtureDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it('kiểm tra và cache kết quả isAvailable() khi tesseract tồn tại', async () => {
    service.mockRunBinary.mockResolvedValueOnce({ stdout: 'tesseract 5.3.0', stderr: '' });

    const first = await service.isAvailable();
    const second = await service.isAvailable();

    expect(first).toBe(true);
    expect(second).toBe(true);
    expect(service.mockRunBinary).toHaveBeenCalledTimes(1);
    expect(service.mockRunBinary).toHaveBeenCalledWith('tesseract', ['--version'], 5000);
  });

  it('fallback an toàn khi máy chủ chưa cài đặt binary tesseract', async () => {
    service.mockRunBinary.mockRejectedValueOnce(new Error('spawn tesseract ENOENT'));

    const res = await service.extractTextForFile(sampleImgPath, 'image/png');

    expect(res.ocrAvailable).toBe(false);
    expect(res.usedOcr).toBe(false);
    expect(res.text).toBe('');
    expect(res.engine).toBe('unavailable');
  });

  it('trích xuất văn bản ảnh với vie+eng và tự fallback sang eng khi thiếu gói ngôn ngữ vie', async () => {
    service.mockRunBinary
      .mockResolvedValueOnce({ stdout: 'tesseract 5.3.0', stderr: '' }) // --version
      .mockRejectedValueOnce(new Error("Error opening data file /usr/share/tessdata/vie.traineddata")) // vie+eng fail
      .mockResolvedValueOnce({ stdout: 'HOA DON GTGT Viettel IDC 12.500.000 VND\n', stderr: '' }); // eng ok

    const res = await service.extractTextForFile(sampleImgPath, 'image/png');

    expect(res.ocrAvailable).toBe(true);
    expect(res.usedOcr).toBe(true);
    expect(res.pagesProcessed).toBe(1);
    expect(res.engine).toBe('tesseract-eng');
    expect(res.text).toBe('HOA DON GTGT Viettel IDC 12.500.000 VND');
    expect(service.mockRunBinary).toHaveBeenNthCalledWith(
      2,
      'tesseract',
      [sampleImgPath, 'stdout', '-l', 'vie+eng', '--psm', '3'],
      30_000,
    );
    expect(service.mockRunBinary).toHaveBeenNthCalledWith(
      3,
      'tesseract',
      [sampleImgPath, 'stdout', '-l', 'eng', '--psm', '3'],
      30_000,
    );
  });

  it('định tuyến PDF scan qua pdftoppm -> tesseract theo đúng thứ tự trang và luôn dọn thư mục tạm', async () => {
    let createdTempDir = '';

    service.mockRunBinary.mockImplementation(async (command, args) => {
      if (command === 'tesseract' && args[0] === '--version') {
        return { stdout: 'tesseract 5.3.0', stderr: '' };
      }
      if (command === 'pdftoppm') {
        const prefix = args[args.length - 1];
        createdTempDir = path.dirname(prefix);
        fs.writeFileSync(`${prefix}-2.png`, Buffer.from('png2'));
        fs.writeFileSync(`${prefix}-1.png`, Buffer.from('png1'));
        return { stdout: '', stderr: '' };
      }
      if (command === 'tesseract') {
        if (args[0].endsWith('-1.png')) {
          return { stdout: 'Trang 1: Hop dong dich vu', stderr: '' };
        }
        return { stdout: 'Trang 2: Dieu khoan thanh toan', stderr: '' };
      }
      throw new Error(`Unexpected command ${command}`);
    });

    const res = await service.extractTextForFile(samplePdfPath, 'application/pdf');

    expect(res.ocrAvailable).toBe(true);
    expect(res.usedOcr).toBe(true);
    expect(res.pagesProcessed).toBe(2);
    expect(res.engine).toBe('tesseract-vie+eng');
    expect(res.text).toBe('Trang 1: Hop dong dich vu\n\nTrang 2: Dieu khoan thanh toan');
    expect(createdTempDir).toBeTruthy();
    expect(fs.existsSync(createdTempDir)).toBe(false);
  });

  it('dọn sạch thư mục tạm ngay cả khi pdftoppm bị lỗi', async () => {
    let createdTempDir = '';

    service.mockRunBinary.mockImplementation(async (command, args) => {
      if (command === 'tesseract' && args[0] === '--version') {
        return { stdout: 'tesseract 5.3.0', stderr: '' };
      }
      if (command === 'pdftoppm') {
        createdTempDir = path.dirname(args[args.length - 1]);
        throw new Error('spawn pdftoppm ENOENT');
      }
      throw new Error(`Unexpected command ${command}`);
    });

    const res = await service.extractTextFromScannedPdf(samplePdfPath, 2);

    expect(res.ocrAvailable).toBe(true);
    expect(res.pagesProcessed).toBe(0);
    expect(res.text).toBe('');
    expect(res.engine).toBe('pdftoppm-error');
    expect(createdTempDir).toBeTruthy();
    expect(fs.existsSync(createdTempDir)).toBe(false);
  });

  it('trả về unsupported cho định dạng không phải ảnh hoặc PDF', async () => {
    service.mockRunBinary.mockResolvedValueOnce({ stdout: 'tesseract 5.3.0', stderr: '' });
    const txtPath = path.join(fixtureDir, 'note.txt');
    fs.writeFileSync(txtPath, 'hello');

    const res = await service.extractTextForFile(txtPath, 'text/plain');

    expect(res.usedOcr).toBe(false);
    expect(res.engine).toBe('unsupported');
    expect(res.text).toBe('');
  });
});
