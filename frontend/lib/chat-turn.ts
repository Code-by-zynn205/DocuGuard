import type { ChatMessage, SendChatMessage } from '@/types/ai-chat';

export function createClientMessageId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();

  // randomUUID is restricted to secure contexts. getRandomValues also works on an HTTP gateway.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export function createChatTurn(sessionId: string, content: string): SendChatMessage {
  return { sessionId, content: content.trim(), clientMessageId: createClientMessageId() };
}

export function mergeMessages(previous: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(previous.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export function completedOrTerminal(status: ChatMessage['status'] | undefined) {
  return status === 'completed' || status === 'failed' || status === 'cancelled';
}
