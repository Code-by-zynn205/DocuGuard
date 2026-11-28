import { expect, type Page } from '@playwright/test';
import {
  authenticate, documentId, failure, finishStream, frame, gatewayOrigin, localOrigin,
  message, sourceHash, startStream, test, timestamp,
} from './chat-fixture';

async function send(page: Page, content: string) {
  await page.getByRole('textbox', { name: 'Câu hỏi của bạn' }).fill(content);
  await page.getByRole('button', { name: 'Gửi', exact: true }).click();
}

for (const [name, origin] of [['local', localOrigin], ['gateway', gatewayOrigin]]) {
  test(`streams a general chat incrementally via ${name}`, async ({ page, context, backend }) => {
    let finish: () => void;
    backend.stream = (response, payload) => {
      const ids = startStream(response, payload);
      const part = Buffer.from(frame('delta', { content: 'Đang trả lời tiếng Việt' }));
      const split = part.indexOf(Buffer.from('Đ')) + 1;
      response.write(part.subarray(0, split));
      setTimeout(() => response.write(part.subarray(split)), 10);
      finish = () => finishStream(response, ids, payload, '**Câu trả lời**\n\n```ts\nconst answer = 42;\n```');
    };
    await authenticate(context, origin);
    await page.goto(`${origin}/ai-chat`);
    await send(page, 'Giải thích giúp tôi');
    await expect(page.getByText('Đang trả lời tiếng Việt')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Dừng trả lời' })).toBeVisible();
    finish!();
    await expect(page.locator('strong').getByText('Câu trả lời', { exact: true })).toBeVisible();
    await expect(page.locator('pre code')).toContainText('const answer = 42;');
    await expect(page.getByRole('button', { name: 'Dừng trả lời' })).toHaveCount(0);
    expect(backend.createBodies).toEqual([{}]);
    expect(backend.sendBodies[0].clientMessageId).toMatch(/^[\da-f-]{36}$/);
  });
}

test('opens chat from the document preview and resolves a citation to the current version', async ({ context, page, backend }) => {
  backend.documents[0].currentVersion = 2;
  backend.documents[0].fileHash = 'd'.repeat(64);
  backend.stream = (res, payload) => finishStream(res, startStream(res, payload), payload, 'Điều khoản gia hạn. [S1]', {
    citations: [{ documentId, chunkId: 'S1', fileHash: sourceHash, versionNumber: 1, excerpt: 'Gia hạn 12 tháng.', startLine: 4, endLine: 5 }],
  });
  await authenticate(context, localOrigin);
  await page.goto(`${localOrigin}/documents`);
  await page.getByRole('button', { name: 'Hợp đồng mẫu' }).click();
  await page.getByRole('button', { name: 'Hỏi AI theo tài liệu' }).click();
  await expect(page).toHaveURL(new RegExp(`/ai-chat\\?documentId=${documentId}`));
  await expect(page.getByLabel('Ngữ cảnh')).toHaveValue(documentId);
  await send(page, 'Gia hạn bao lâu?');
  expect(backend.createBodies).toEqual([{ documentId }]);
  await expect(page.getByRole('link', { name: '[S1]', exact: true })).toBeVisible();
  await expect(page.getByText('Gia hạn 12 tháng.')).toBeVisible();
  await expect(page.getByText('Tài liệu đã thay đổi.', { exact: false })).toBeVisible();
  const [source] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('link', { name: 'Mở phiên bản hiện tại' }).click(),
  ]);
  await expect(source.getByRole('dialog', { name: 'Hợp đồng mẫu' })).toBeVisible();
  await expect(source.getByText(/Trích dẫn thuộc phiên bản 1.*phiên bản 2/)).toBeVisible();
  await expect(source.getByText('Nội dung tài liệu hiện tại')).toBeVisible();
  expect(backend.previewIds).toEqual([documentId, documentId]);
});

test('recovers a disconnected request with the same ID and applies replay without duplicate messages', async ({ context, page, backend }) => {
  backend.stream = (res, payload) => {
    if (backend.sendBodies.length === 2) {
      failure(res, 409, 'Câu hỏi này đang được xử lý.');
      return;
    }
    const ids = startStream(res, payload);
    if (backend.sendBodies.length === 1) {
      res.end(frame('delta', { content: 'Đoạn trả lời dở' }));
      return;
    }
    finishStream(res, ids, payload, 'Nội dung đã lưu');
  };
  await authenticate(context, localOrigin);
  await page.goto(`${localOrigin}/ai-chat`);
  await send(page, 'Thử khôi phục');
  await expect(page.getByText('Kết nối bị ngắt trước khi nhận đủ câu trả lời.')).toBeVisible();
  await page.getByRole('button', { name: 'Khôi phục lượt gửi' }).click();
  await expect(page.getByText('Câu hỏi này đang được xử lý.')).toBeVisible();
  await page.getByRole('button', { name: 'Khôi phục lượt gửi' }).click();
  await expect(page.getByText('Nội dung đã lưu')).toBeVisible();
  await expect(page.getByText('Thử khôi phục', { exact: true })).toHaveCount(1);
  await expect(page.getByText('Đoạn trả lời dở')).toHaveCount(0);
  expect(backend.sendBodies[2]).toEqual(backend.sendBodies[0]);
  expect(backend.sendBodies[1]).toEqual(backend.sendBodies[0]);
  expect(backend.createBodies).toHaveLength(1);
});

test('aborts the direct backend response and regenerates with a new ID', async ({ context, page, backend }) => {
  let disconnected = false;
  backend.stream = (res, payload) => {
    const ids = startStream(res, payload);
    if (backend.sendBodies.length === 2) {
      finishStream(res, ids, payload, 'Câu trả lời mới');
      return;
    }
    res.on('close', () => {
      disconnected = true;
      backend.history.set(payload.sessionId, [
        message(ids.assistantMessageId, 'assistant', '', { status: 'cancelled', clientMessageId: payload.clientMessageId }),
        message(ids.userMessageId!, 'user', payload.content, { clientMessageId: payload.clientMessageId }),
      ]);
    });
    res.write(frame('delta', { content: 'Nội dung chưa xong' }));
  };
  await authenticate(context, localOrigin);
  await page.goto(`${localOrigin}/ai-chat`);
  await send(page, 'Dừng câu này');
  await expect(page.getByText('Nội dung chưa xong')).toBeVisible();
  await page.getByRole('button', { name: 'Dừng trả lời' }).click();
  await expect.poll(() => disconnected).toBe(true);
  await expect(page.getByText('Đã dừng nhận câu trả lời')).toBeVisible();
  await page.getByRole('button', { name: 'Tạo lại câu trả lời' }).click();
  await expect(page.getByText('Câu trả lời mới')).toBeVisible();
  expect(backend.sendBodies[0].clientMessageId).not.toBe(backend.sendBodies[1].clientMessageId);
  expect(backend.sendBodies[0].content).toBe(backend.sendBodies[1].content);
});

test('stops reading a response through the gateway while the upstream is idle', async ({ context, page, backend }) => {
  let finish: () => void;
  backend.stream = (res, payload) => {
    const ids = startStream(res, payload);
    res.write(frame('delta', { content: 'Đoạn đầu từ gateway' }));
    finish = () => {
      if (!res.destroyed) finishStream(res, ids, payload, 'Đoạn trả lời đến sau khi dừng');
    };
  };
  await authenticate(context, gatewayOrigin);
  await page.goto(`${gatewayOrigin}/ai-chat`);
  await send(page, 'Dừng luồng qua gateway');
  await expect(page.getByText('Đoạn đầu từ gateway')).toBeVisible();
  const history = page.waitForResponse((response) => /\/sessions\/[^/]+\/messages$/.test(response.url()));
  await page.getByRole('button', { name: 'Dừng trả lời' }).click();
  await history;
  await expect(page.getByText('Đã dừng nhận câu trả lời')).toBeVisible();
  finish!();
  await expect(page.getByText('Đoạn trả lời đến sau khi dừng')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tạo lại câu trả lời' })).toBeEnabled();
});

test('preserves the document context in the sign-in redirect', async ({ page }) => {
  const target = `/ai-chat?documentId=${documentId}`;
  await page.goto(`${localOrigin}${target}`);
  expect(new URL(page.url()).searchParams.get('redirect')).toBe(target);
});

test('loads cursor pages including an empty session page, sorts history and deletes a session', async ({ context, page, backend }) => {
  const sessionId = '1'.repeat(24);
  const session = { id: sessionId, title: 'Phiên kiểm thử', createdAt: timestamp, lastMessageAt: timestamp };
  const cursor = `1767398400000.${sessionId}`;
  backend.sessions = [session];
  backend.list = (after) => after ? { items: backend.sessions, nextCursor: null } : { items: [], nextCursor: cursor };
  backend.messages = (_, after) => after
    ? { items: [message('old', 'user', 'Câu hỏi cũ', { createdAt: '2026-01-01T00:00:00.000Z' })], nextCursor: null }
    : { items: [message('new', 'assistant', 'Câu trả lời gần đây')], nextCursor: cursor };

  await authenticate(context, localOrigin);
  await page.goto(`${localOrigin}/ai-chat`);
  await expect(page.getByText('Trang này chưa có phiên khả dụng.')).toBeVisible();
  await page.getByRole('button', { name: 'Tải thêm phiên' }).click();
  await page.getByRole('searchbox', { name: 'Tìm phiên đã tải' }).fill('kiểm thử');
  await page.getByRole('button', { name: /Phiên kiểm thử/ }).filter({ hasText: 'Phiên kiểm thử' }).click();
  await page.getByRole('button', { name: 'Tải tin nhắn cũ hơn' }).click();
  await expect(page.getByLabel('Lịch sử tin nhắn').locator('article').first()).toContainText('Câu hỏi cũ');
  await expect(page.getByLabel('Lịch sử tin nhắn').locator('article').last()).toContainText('Câu trả lời gần đây');
  await page.getByRole('button', { name: 'Xóa phiên Phiên kiểm thử' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Xóa phiên', exact: true }).click();
  await expect(page.getByText('Đã xóa phiên chat')).toBeVisible();
  expect(backend.sessions).toHaveLength(0);
});

test('shows permission errors and declines to open restricted citations', async ({ context, page, backend }) => {
  backend.rejectDocument = true;
  await authenticate(context, localOrigin);
  await page.goto(`${localOrigin}/ai-chat?documentId=${documentId}`);
  await send(page, 'Đọc tài liệu');
  await expect(page.getByRole('region', { name: 'Khung Chat AI' }).getByRole('alert')).toContainText('Bạn không còn quyền truy cập');
  await expect(page.getByRole('textbox', { name: 'Câu hỏi của bạn' })).toHaveValue('Đọc tài liệu');
  expect(backend.sendBodies).toHaveLength(0);
  backend.documents[0].isConfidential = true;
  await page.goto(`${localOrigin}/documents?preview=${documentId}&version=1&hash=${sourceHash}`);
  await expect(page.getByText('Tài liệu trích dẫn không còn tồn tại hoặc bạn không có quyền truy cập.')).toBeVisible();
  expect(backend.previewIds).toHaveLength(0);
});

test('handles rate limiting both before and after the stream starts', async ({ context, page, backend }) => {
  backend.stream = (res, payload) => {
    if (backend.sendBodies.length === 1) {
      failure(res, 429, 'Rate limited', { 'Retry-After': '1' });
      return;
    }
    startStream(res, payload);
    res.end(frame('error', { statusCode: 429, message: 'Rate limited', retryAfterSeconds: 4 }));
  };
  await authenticate(context, gatewayOrigin);
  await page.goto(`${gatewayOrigin}/ai-chat`);
  await send(page, 'Câu hỏi khi hết hạn mức');
  const alert = page.getByRole('region', { name: 'Khung Chat AI' }).getByRole('alert');
  await expect(alert).toContainText('Đã đạt giới hạn yêu cầu.');
  await page.getByRole('button', { name: 'Khôi phục lượt gửi' }).click();
  await expect(alert).toContainText(/Còn [34] giây/);
});
