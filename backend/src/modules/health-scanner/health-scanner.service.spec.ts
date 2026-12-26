import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { HealthScannerService } from './health-scanner.service.js';
import { IntegrityStatus, HealthStatus } from '../../database/schemas/document.schema.js';

describe('HealthScannerService - Continuous Omni-Channel Integrity Watch', () => {
  let tmpDir: string;
  let localFilePath: string;
  let backupFilePath: string;
  let originalHash: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dg-watch-'));
    localFilePath = path.join(tmpDir, 'report.txt');
    backupFilePath = path.join(tmpDir, 'report.txt.backup');
    const original = Buffer.from('original-clean-content');
    originalHash = crypto.createHash('sha256').update(original).digest('hex');
    fs.writeFileSync(localFilePath, original);
    fs.writeFileSync(backupFilePath, original);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('phát hiện chỉnh sửa trực tiếp tệp trên ổ đĩa ngoài web và gộp với sự kiện Drive (chống gửi trùng)', async () => {
    // Giả lập kẻ lạ sửa trực tiếp tệp trên ổ đĩa ngoài DocuGuard web
    fs.writeFileSync(localFilePath, 'tampered-on-disk-outside-web');

    const localDoc: any = {
      _id: { toString: () => '6af77f8846bf5f8c38e73901' },
      title: 'BaoCaoNoiBo.txt',
      originalFileName: 'report.txt',
      filePath: localFilePath,
      backupFilePath,
      backupHash: originalHash,
      fileHash: originalHash,
      fileSize: 22,
      description: 'Tài liệu nội bộ',
      ownerEmail: 'owner@example.test',
      integrityStatus: IntegrityStatus.INTACT,
      healthStatus: HealthStatus.HEALTHY,
      healthScore: 100,
      healthDeductions: [],
      isMissing: false,
      metadata: {},
      markModified: vi.fn(),
      save: vi.fn().mockResolvedValue(undefined),
    };

    const documentModel: any = {
      find: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue([localDoc]) }),
      db: {
        collection: vi.fn().mockReturnValue({
          findOne: vi.fn().mockResolvedValue({ autoRecoverOnTamper: false }),
        }),
      },
    };

    const incidentModel: any = {
      findOne: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          lean: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue(null) }),
        }),
        sort: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue(null) }),
      }),
      create: vi.fn().mockResolvedValue({
        _id: { toString: () => '6af77f8846bf5f8c38e73999' },
        incidentCode: 'INC-999001',
      }),
      updateMany: vi.fn().mockResolvedValue({}),
    };

    const recoveryModel: any = {
      findOne: vi.fn().mockReturnValue({
        sort: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue(null) }),
      }),
      create: vi.fn().mockResolvedValue({
        _id: { toString: () => '6af77f8846bf5f8c38e73988' },
      }),
    };

    const driveEvent = {
      incidentId: '6af77f8846bf5f8c38e73777',
      incidentCode: 'INC-777001',
      documentId: '6af77f8846bf5f8c38e73700',
      title: 'DeCuongDoAnCS3.docx',
      originalFileName: 'DeCuongDoAnCS3.docx',
      expectedHash: 'aaa',
      actualHash: 'bbb',
      ownerEmail: 'vyltn.23ite@vku.udn.vn',
      actorEmail: 'vyltn.23ite@vku.udn.vn',
      severity: 'critical' as const,
      source: 'google_drive' as const,
      description: 'Sửa trực tiếp trên Google Drive',
    };

    const googleWorkspace: any = {
      watchAllConnectedUsersDrive: vi.fn().mockResolvedValue({
        usersScanned: 2,
        filesChecked: 10,
        createdCount: 0,
        verifiedCount: 9,
        tamperedCount: 1,
        missingCount: 0,
        events: [driveEvent],
        perUser: [],
      }),
      dispatchTamperAlert: vi.fn().mockResolvedValue(undefined),
    };

    const service = new HealthScannerService(
      documentModel,
      incidentModel,
      {} as any,
      {} as any,
      {} as any,
      undefined,
      googleWorkspace,
      recoveryModel,
    );

    const res = await service.runContinuousIntegrityWatch({
      triggerSource: 'cron',
      dispatchViaN8n: false,
    });

    expect(res.detectedCount).toBe(2);
    expect(res.drive.tamperedCount).toBe(1);
    expect(res.localStorage.tamperedCount).toBe(1);
    expect(localDoc.integrityStatus).toBe(IntegrityStatus.TAMPERED);
    expect(localDoc.metadata.lastTamperSource).toBe('local_storage');
    expect(res.detectedEvents.map((e) => e.source)).toEqual(['google_drive', 'local_storage']);
    expect(res.detectedEvents[0].ownerEmail).toBe('vyltn.23ite@vku.udn.vn');
    expect(res.detectedEvents[1].ownerEmail).toBe('owner@example.test');
    expect(googleWorkspace.dispatchTamperAlert).not.toHaveBeenCalled();
  });
});
