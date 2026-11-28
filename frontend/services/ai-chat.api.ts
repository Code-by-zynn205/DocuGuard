import { ApiException, apiClient, getApiBaseUrl, parseErrorResponse } from '@/lib/api';
import { clearAuthSession, getAuthToken } from '@/lib/auth';
import { readSse } from '@/lib/sse';
import type {
  ChatMessage,
  ChatSession,
  ChatStreamEvent,
  ChatStreamResult,
  ChatTurn,
  CreateChatSession,
  CursorPage,
  SendChatMessage,
} from '@/types/ai-chat';

const chatPath = '/ai-chat';
const streamPath = '/api/ai-chat/messages/stream';

export class ChatApiError extends ApiException {
  constructor(statusCode: number, message: string, readonly retryAfterSeconds?: number) {
    super(statusCode, message, { path: streamPath });
  }
}

function parseEvent(name: string, data: string): ChatStreamEvent | undefined {
  switch (name) {
    case 'meta':
    case 'delta':
    case 'done':
    case 'error':
      return { name, data: JSON.parse(data) };
  }
}

async function streamMessage(
  request: SendChatMessage,
  signal: AbortSignal,
  onEvent: (event: Extract<ChatStreamEvent, { name: 'meta' | 'delta' }>) => void,
): Promise<ChatStreamResult> {
  const token = getAuthToken();
  const deadline = AbortSignal.timeout(65_000);
  try {
    const response = await fetch(`${getApiBaseUrl()}${streamPath}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(request),
      cache: 'no-store',
      signal: AbortSignal.any([signal, deadline]),
    });

    if (!response.ok) {
      if (response.status === 401 && getAuthToken() === token) clearAuthSession();
      const error = await parseErrorResponse(response, streamPath);
      const detail = error.details as { retryAfterSeconds?: number } | undefined;
      const retryAfter = response.headers.get('Retry-After');
      const seconds = detail?.retryAfterSeconds ?? (retryAfter ? Number(retryAfter) : NaN);
      throw new ChatApiError(error.statusCode, error.message, Number.isFinite(seconds) ? seconds : undefined);
    }

    if (!response.body || !response.headers.get('Content-Type')?.startsWith('text/event-stream')) {
      await response.body?.cancel();
      throw new ChatApiError(502, 'Máy chủ không trả về luồng Chat AI.');
    }

    for await (const frame of readSse(response.body)) {
      const event = parseEvent(frame.name, frame.data);
      if (!event) continue;
      if (event.name === 'done') return event.data;
      if (event.name === 'error') {
        const { statusCode, message, retryAfterSeconds } = event.data;
        throw new ChatApiError(statusCode, message, retryAfterSeconds);
      }
      onEvent(event);
    }
    throw new ChatApiError(0, 'Kết nối bị ngắt trước khi nhận đủ câu trả lời.');
  } catch (error) {
    if (signal.aborted || error instanceof ApiException) throw error;
    if (deadline.aborted) {
      throw new ChatApiError(0, 'Máy chủ phản hồi quá lâu. Bạn có thể khôi phục lượt gửi.');
    }
    if (error instanceof SyntaxError) {
      throw new ChatApiError(0, 'Dữ liệu trả lời bị gián đoạn. Bạn có thể khôi phục lượt gửi.');
    }
    throw new ChatApiError(0, 'Mất kết nối với Chat AI. Bạn có thể khôi phục lượt gửi.');
  }
}

export const aiChatApi = {
  createSession: async (body: CreateChatSession, signal?: AbortSignal) =>
    (await apiClient.post<ChatSession>(`${chatPath}/sessions`, body, { signal })).data,
  listSessions: async (cursor?: string, signal?: AbortSignal) =>
    (await apiClient.get<CursorPage<ChatSession>>(`${chatPath}/sessions`, { params: { cursor }, signal })).data,
  listMessages: async (sessionId: string, cursor?: string, signal?: AbortSignal) =>
    (await apiClient.get<CursorPage<ChatMessage>>(`${chatPath}/sessions/${sessionId}/messages`, {
      params: { cursor }, signal,
    })).data,
  deleteSession: async (sessionId: string) =>
    (await apiClient.delete<{ id: string; deleted: true }>(`${chatPath}/sessions/${sessionId}`)).data,
  sendMessage: async (body: SendChatMessage, signal?: AbortSignal) =>
    (await apiClient.post<ChatTurn>(`${chatPath}/messages`, body, { signal, timeoutMs: 55_000 })).data,
  streamMessage,
};
