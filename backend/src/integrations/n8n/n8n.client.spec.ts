import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { N8nClient } from './n8n.client.js';

describe('N8nClient - Deduplicate automation_logs', () => {
  let client: N8nClient;
  let mockLogModel: any;
  let mockUpdateOne: any;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mockLogModel = {
      create: vi.fn().mockResolvedValue({ _id: 'log-1' }),
    };
    mockUpdateOne = vi.fn().mockResolvedValue({});
    const mockConnection: any = {
      collection: vi.fn(() => ({ updateOne: mockUpdateOne })),
    };
    client = new N8nClient(mockLogModel, mockConnection);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('không ghi trùng automation_logs khi webhook thành công và trả về status completed', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: vi.fn().mockResolvedValue(JSON.stringify({ status: 'completed', workflow: 'WF-01' })),
    }) as any;

    const ok = await client.triggerAutoOrganize({ mode: 'single', documentId: 'doc-1' });

    expect(ok).toBe(true);
    expect(mockLogModel.create).not.toHaveBeenCalled();
    expect(mockUpdateOne).not.toHaveBeenCalled();
  });

  it('không ghi trùng automation_logs khi webhook trả về status recorded (kể cả JSON đẹp)', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: vi.fn().mockResolvedValue('{\n  "status": "recorded",\n  "workflow": "WF-06"\n}'),
    }) as any;

    const ok = await client.triggerErrorDeadLetterGuard({ executionId: 'exec-1' });

    expect(ok).toBe(true);
    expect(mockLogModel.create).not.toHaveBeenCalled();
  });

  it('vẫn ghi automation_logs khi webhook thành công nhưng workflow không trả status tự ghi log', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: vi.fn().mockResolvedValue('{"message":"Workflow was started"}'),
    }) as any;

    const ok = await client.triggerHealthScan({ triggerSource: 'manual' });

    expect(ok).toBe(true);
    expect(mockLogModel.create).toHaveBeenCalledTimes(1);
    expect(mockUpdateOne).toHaveBeenCalledTimes(1);
  });

  it('luôn ghi automation_logs với trạng thái failed khi webhook lỗi', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      text: vi.fn().mockResolvedValue('Internal workflow error'),
    }) as any;

    const ok = await client.triggerIncidentWorkflow({ incidentId: 'inc-1' });

    expect(ok).toBe(false);
    expect(mockLogModel.create).toHaveBeenCalledTimes(1);
    expect(mockLogModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'failed',
        errorDetails: expect.stringContaining('HTTP 500'),
      }),
    );
  });
});
