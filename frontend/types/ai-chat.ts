export interface CreateChatSession {
  title?: string;
  documentId?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  documentId?: string;
  lastMessageAt: string;
  createdAt: string;
}

export interface ChatCitation {
  documentId: string;
  documentTitle?: string;
  versionNumber: number;
  fileHash: string;
  chunkId: string;
  excerpt: string;
  startLine?: number;
  endLine?: number;
}

export interface RagStatus {
  totalEligibleDocs: number;
  indexedDocs: number;
  totalChunks: number;
}

export interface ChatMessage {
  id: string;
  clientMessageId: string;
  role: 'user' | 'assistant';
  content: string;
  status: 'pending' | 'completed' | 'failed' | 'cancelled';
  citations: ChatCitation[];
  model?: string;
  usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
  createdAt: string;
}

export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
}

export interface SendChatMessage {
  sessionId: string;
  content: string;
  clientMessageId: string;
}

export interface ChatTurn {
  sessionId: string;
  userMessage: ChatMessage | null;
  assistantMessage: ChatMessage;
}

export interface ChatStreamIds {
  sessionId: string;
  userMessageId: string | null;
  assistantMessageId: string;
}

export type ChatStreamResult = ChatStreamIds & ChatMessage;

export interface ChatStreamError {
  statusCode: number;
  message: string;
  retryAfterSeconds?: number;
}

export type ChatStreamEvent =
  | { name: 'meta'; data: ChatStreamIds }
  | { name: 'delta'; data: { content: string } }
  | { name: 'done'; data: ChatStreamResult }
  | { name: 'error'; data: ChatStreamError };
