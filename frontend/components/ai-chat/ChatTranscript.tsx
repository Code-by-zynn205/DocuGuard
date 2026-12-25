'use client';

import { memo, useLayoutEffect, useRef } from 'react';
import {
  ArrowUpRight,
  Bot,
  ChevronUp,
  Loader2,
  MessageCircle,
  Sparkles,
  UserRound,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import type { ChatAttempt, ChatIssue } from '@/hooks/useAiChat';
import type { Document } from '@/types';
import type { ChatMessage } from '@/types/ai-chat';
import { ChatCitations } from './ChatCitations';
import { ChatMessageContent } from './ChatMessageContent';

interface Props {
  messages: ChatMessage[];
  attempt?: ChatAttempt;
  document?: Document;
  documents?: Document[];
  loading: boolean;
  issue?: ChatIssue;
  hasMore: boolean;
  canGenerate: boolean;
  onLoadMore: () => void;
  onRetry: () => void;
  onRegenerate: (content: string) => void;
  onSelectPrompt?: (prompt: string) => void;
}

const RAG_PROMPTS = [
  'Tóm tắt những tài liệu quan trọng nhất trong kho của tôi',
  'Kiểm tra xem có hợp đồng hoặc hồ sơ nào sắp hết hạn không?',
  'Liệt kê các thông tin tài chính và hóa đơn đã lưu',
  'Những tài liệu gần đây nhất của tôi nói về nội dung gì?',
] as const;

const DOCUMENT_PROMPTS = [
  'Tóm tắt các ý chính của tài liệu này',
  'Liệt kê các mốc thời gian, con số hoặc điều khoản quan trọng',
  'Có điểm rủi ro hoặc chi tiết nào cần lưu ý trong tài liệu này không?',
  'Trích xuất các đầu mục hành động chính từ tài liệu',
] as const;

const labels = {
  pending: 'Đang chờ phản hồi',
  failed: 'Không thể hoàn tất câu trả lời',
  cancelled: 'Đã dừng trả lời',
};

const attemptLabels = {
  sending: 'Đang trả lời',
  stopping: 'Đang dừng trả lời',
  stopped: 'Đã dừng nhận câu trả lời',
  interrupted: 'Lượt trả lời bị gián đoạn',
  failed: 'Không thể hoàn tất câu trả lời',
};

const MessageRow = memo(function MessageRow({ message, document, documents }: { message: ChatMessage; document?: Document; documents?: Document[] }) {
  const user = message.role === 'user';
  const Icon = user ? UserRound : Bot;
  return (
    <article className={`flex gap-2.5 ${user ? 'flex-row-reverse' : ''}`} aria-label={user ? 'Bạn' : 'Trợ lý AI'}>
      <span className={`flex size-8 shrink-0 items-center justify-center rounded-xl ${user ? 'bg-surface-muted text-ink-secondary' : 'border border-brand-border bg-brand-soft text-brand-text'}`}>
        <Icon className="size-4" aria-hidden />
      </span>
      <div className={`min-w-0 rounded-xl border px-3 py-2.5 text-sm leading-relaxed text-ink sm:px-4 ${user ? 'max-w-[84%] border-brand-border bg-brand-soft' : 'max-w-full flex-1 border-border-subtle bg-surface-subtle'}`}>
        {user ? <p className="whitespace-pre-wrap break-words">{message.content}</p> : (
          <>
            {message.status !== 'completed' && (
              <p className="mb-1 text-xs font-medium text-ink-muted">{labels[message.status]}</p>
            )}
            {message.content && <ChatMessageContent messageId={message.id} content={message.content} citationIds={message.citations.map(({ chunkId }) => chunkId)} />}
            <ChatCitations messageId={message.id} citations={message.citations} document={document} documents={documents} />
          </>
        )}
      </div>
    </article>
  );
});

export function ChatTranscript({
  messages,
  attempt,
  document,
  documents,
  loading,
  issue,
  hasMore,
  canGenerate,
  onLoadMore,
  onRetry,
  onRegenerate,
  onSelectPrompt,
}: Props) {
  const scroll = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const preserved = useRef<{ height: number; top: number } | null>(null);
  const partial = attempt?.content;

  useLayoutEffect(() => {
    const node = scroll.current;
    if (!node) return;
    if (preserved.current) {
      if (!loading) {
        node.scrollTop = preserved.current.top + node.scrollHeight - preserved.current.height;
        preserved.current = null;
      }
      return;
    }
    if (nearBottom.current) node.scrollTop = node.scrollHeight;
  }, [messages, partial, loading, attempt?.stage]);

  const currentId = attempt?.request.clientMessageId;
  const currentMessages = currentId ? messages.filter(({ clientMessageId }) => clientMessageId === currentId) : [];
  const question = currentMessages.find(({ role }) => role === 'user');
  const visible = messages.filter(({ clientMessageId }) => clientMessageId !== currentId);
  const questions = new Map(messages.filter(({ role }) => role === 'user').map((message) => [message.clientMessageId, message.content]));
  const inaccessible = issue?.status === 403 || issue?.status === 404;
  const suggestedPrompts = document ? DOCUMENT_PROMPTS : RAG_PROMPTS;
  const isSearchingRag = attempt?.stage === 'sending' && !partial;

  return (
    <div ref={scroll} onScroll={(event) => {
      const node = event.currentTarget;
      nearBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 80;
    }} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6" aria-label="Lịch sử tin nhắn" tabIndex={0}>
      <div className="mx-auto max-w-3xl space-y-4">
        {issue && (
          <div role="alert" className="rounded-lg border border-danger-border bg-danger-soft p-3 text-sm text-danger-text">
            {issue.message}
            {!inaccessible && <Button variant="ghost" size="sm" className="ml-2" onClick={onRetry}>Tải lại</Button>}
          </div>
        )}
        {hasMore && !issue && (
          <div className="text-center">
            <Button size="sm" variant="ghost" loading={loading} disabled={!canGenerate && !loading}
              leftIcon={<ChevronUp className="size-4" />} onClick={() => {
                const node = scroll.current;
                if (node) preserved.current = { height: node.scrollHeight, top: node.scrollTop };
                onLoadMore();
              }}>Tải tin nhắn cũ hơn</Button>
          </div>
        )}
        {loading && !hasMore && <p role="status" className="flex items-center justify-center gap-2 text-sm text-ink-muted"><Loader2 className="size-4 animate-spin text-brand-text" /> Đang tải tin nhắn...</p>}
        {!loading && !messages.length && !attempt && !issue && (
          <div className="flex flex-col items-center gap-2 py-8 text-center sm:py-12">
            <span className="mb-1 rounded-xl border border-brand-border bg-brand-soft p-3 text-brand-text">
              <MessageCircle className="size-6" aria-hidden />
            </span>
            <h3 className="text-base font-semibold text-ink">Bạn muốn hỏi gì?</h3>
            <p className="max-w-md text-sm text-ink-secondary">
              {document
                ? 'Đặt câu hỏi về tài liệu đang chọn hoặc bắt đầu nhanh với một gợi ý bên dưới.'
                : 'Đặt câu hỏi để tìm kiếm trên toàn kho tài liệu (RAG) có trích dẫn nguồn chính xác.'}
            </p>
            <div
              role="group"
              aria-label="Câu hỏi gợi ý nhanh"
              className="mt-5 grid w-full max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2"
            >
              {suggestedPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={!canGenerate || !onSelectPrompt}
                  onClick={() => onSelectPrompt?.(prompt)}
                  className="group flex items-start justify-between gap-2.5 rounded-xl border border-border-subtle bg-surface-subtle px-3.5 py-3 text-left text-[13px] leading-snug text-ink transition-colors hover:border-brand-border hover:bg-brand-soft/60 hover:text-brand-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  <span className="flex items-start gap-2">
                    <Sparkles
                      className="mt-0.5 size-3.5 shrink-0 text-brand-text/80"
                      aria-hidden="true"
                    />
                    <span>{prompt}</span>
                  </span>
                  <ArrowUpRight
                    className="mt-0.5 size-3.5 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand-text"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          </div>
        )}
        {visible.map((message) => {
          const previousQuestion = questions.get(message.clientMessageId);
          const terminal = message.role === 'assistant' && (message.status === 'failed' || message.status === 'cancelled');
          return (
            <div key={message.id} className="space-y-2">
              <MessageRow message={message} document={document} documents={documents} />
              {terminal && previousQuestion && (
                <Button size="sm" variant="ghost" className="ml-10" disabled={!canGenerate}
                  onClick={() => onRegenerate(previousQuestion)}>Tạo lại câu trả lời</Button>
              )}
            </div>
          );
        })}
        {attempt && (
          <>
            <MessageRow message={question ?? {
              id: currentId!, role: 'user', clientMessageId: currentId!, content: attempt.request.content,
              status: 'completed', citations: [], createdAt: attempt.createdAt,
            }} />
            <div className="ml-10 min-w-0 rounded-xl border border-border-subtle bg-surface-subtle p-3.5 text-sm leading-relaxed text-ink">
              <p role="status" className="flex items-center gap-2 text-xs font-medium text-ink-secondary">
                {(attempt.stage === 'sending' || attempt.stage === 'stopping') && (
                  <Loader2 className="size-3.5 shrink-0 animate-spin text-brand-text" aria-hidden />
                )}
                <span>
                  {isSearchingRag
                    ? 'Đang tìm đoạn bằng chứng trong tài liệu...'
                    : attemptLabels[attempt.stage]}
                </span>
              </p>
              {isSearchingRag && (
                <div className="mt-2.5 space-y-2" aria-hidden="true">
                  <Skeleton className="h-3 w-3/4" rounded="md" />
                  <Skeleton className="h-3 w-1/2" rounded="md" />
                </div>
              )}
              {partial && (
                <div className="mt-1.5">
                  <ChatMessageContent
                    messageId={attempt.request.clientMessageId}
                    content={partial}
                    citationIds={[]}
                  />
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
