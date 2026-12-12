'use client';

import { memo, useLayoutEffect, useRef } from 'react';
import { Bot, ChevronUp, Loader2, MessageCircle, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/Button';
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
}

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
      <span className={`flex size-8 shrink-0 items-center justify-center rounded-xl ${user ? 'bg-surface-muted text-slate-600 dark:text-slate-300' : 'bg-cyan-500/10 text-cyber-accent'}`}>
        <Icon className="size-4" aria-hidden />
      </span>
      <div className={`min-w-0 rounded-xl border px-3 py-2.5 text-sm leading-relaxed sm:px-4 ${user ? 'max-w-[84%] border-cyan-500/20 bg-cyan-500/10' : 'max-w-full flex-1 border-border-subtle bg-surface-muted/35'}`}>
        {user ? <p className="whitespace-pre-wrap break-words">{message.content}</p> : (
          <>
            {message.status !== 'completed' && (
              <p className="mb-1 text-xs font-medium text-slate-600 dark:text-slate-400">{labels[message.status]}</p>
            )}
            {message.content && <ChatMessageContent messageId={message.id} content={message.content} citationIds={message.citations.map(({ chunkId }) => chunkId)} />}
            <ChatCitations messageId={message.id} citations={message.citations} document={document} documents={documents} />
          </>
        )}
      </div>
    </article>
  );
});

export function ChatTranscript({ messages, attempt, document, documents, loading, issue, hasMore, canGenerate, onLoadMore, onRetry, onRegenerate }: Props) {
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

  return (
    <div ref={scroll} onScroll={(event) => {
      const node = event.currentTarget;
      nearBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 80;
    }} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6" aria-label="Lịch sử tin nhắn" tabIndex={0}>
      <div className="mx-auto max-w-3xl space-y-4">
        {issue && (
          <div role="alert" className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-3 text-sm text-rose-800 dark:text-rose-200">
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
        {loading && !hasMore && <p role="status" className="flex items-center justify-center gap-2 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> Đang tải tin nhắn...</p>}
        {!loading && !messages.length && !attempt && !issue && (
          <div className="flex flex-col items-center gap-2 py-12 text-center sm:py-20">
            <span className="mb-1 rounded-xl bg-cyan-500/10 p-3 text-cyber-accent"><MessageCircle className="size-6" aria-hidden /></span>
            <h3 className="text-base font-semibold">Bạn muốn hỏi gì?</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">{document ? 'Đặt câu hỏi về tài liệu đang chọn.' : 'Đặt câu hỏi để tìm kiếm trên toàn kho tài liệu (RAG) có trích dẫn nguồn.'}</p>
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
            <div className="ml-10 min-w-0 rounded-xl border border-border-subtle bg-surface-muted/35 p-3 text-sm leading-relaxed">
              <p role="status" className="mb-1 flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
                {(attempt.stage === 'sending' || attempt.stage === 'stopping') && <Loader2 className="size-3.5 animate-spin text-cyber-accent" aria-hidden />}
                {attemptLabels[attempt.stage]}
              </p>
              {partial && <ChatMessageContent messageId={attempt.request.clientMessageId} content={partial} citationIds={[]} />}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
