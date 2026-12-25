'use client';

import { useState } from 'react';
import { FileText, Loader2, MessageCircle, Plus, Search, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { ChatIssue } from '@/hooks/useAiChat';
import type { ChatSession } from '@/types/ai-chat';

interface Props {
  sessions: ChatSession[];
  activeId?: string;
  loading: boolean;
  hasMore: boolean;
  issue?: ChatIssue;
  disabled: boolean;
  onNew: () => void;
  onSelect: (session: ChatSession) => void;
  onDelete: (session: ChatSession) => void;
  onLoadMore: () => void;
}

const dateFormat = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });

export function ChatSessionList({ sessions, activeId, loading, hasMore, issue, disabled, onNew, onSelect, onDelete, onLoadMore }: Props) {
  const [query, setQuery] = useState('');
  const normalized = query.trim().toLocaleLowerCase('vi');
  const filtered = sessions.filter((session) => session.title.toLocaleLowerCase('vi').includes(normalized));
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="space-y-3 border-b border-border-subtle p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">Phiên hội thoại</h2>
          <Button size="sm" disabled={disabled} onClick={onNew} leftIcon={<Plus className="size-4" />}>Phiên mới</Button>
        </div>
        <label className="flex h-9 items-center gap-2 rounded-lg border border-border-strong bg-surface px-3 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20 transition-all">
          <Search className="size-4 shrink-0 text-ink-muted" aria-hidden />
          <input
            type="search" value={query} onChange={(event) => setQuery(event.target.value)}
            aria-label="Tìm phiên đã tải" placeholder="Tìm phiên đã tải..."
            className="min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-ink-muted outline-none"
          />
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {filtered.length > 0 && (
          <ul className="space-y-1">
            {filtered.map((session) => {
              const selected = activeId === session.id;
              const Icon = session.documentId ? FileText : MessageCircle;
              return (
                <li key={session.id} className={`group flex items-center gap-1 rounded-lg border pr-1 transition-colors ${selected ? 'border-brand-border bg-brand-soft' : 'border-transparent hover:bg-surface-hover'}`}>
                  <button type="button" aria-current={selected ? 'true' : undefined} title={session.title}
                    onClick={() => onSelect(session)} disabled={disabled}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 py-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-60 cursor-pointer">
                    <Icon className={`size-4 shrink-0 ${selected ? 'text-brand-text' : 'text-ink-muted'}`} aria-hidden />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-ink">{session.title}</span>
                      <time dateTime={session.lastMessageAt} className="block text-xs text-ink-muted">{dateFormat.format(new Date(session.lastMessageAt))}</time>
                    </span>
                  </button>
                  <Button size="sm" variant="ghost" aria-label={`Xóa phiên ${session.title}`} disabled={disabled}
                    className="!px-2 text-ink-muted hover:bg-danger-soft hover:text-danger-text"
                    onClick={() => onDelete(session)} leftIcon={<Trash2 className="size-3.5" />} />
                </li>
              );
            })}
          </ul>
        )}
        {!loading && !issue && !filtered.length && (
          <p className="px-3 py-4 text-sm text-ink-muted">
            {normalized ? 'Chưa có kết quả trong các phiên đã tải.' : hasMore ? 'Trang này chưa có phiên khả dụng.' : 'Chưa có phiên hội thoại.'}
          </p>
        )}
        {issue && <p role="alert" className="px-3 py-2 text-sm text-danger-text">{issue.message}</p>}
        {loading && <p role="status" className="flex items-center gap-2 px-3 py-3 text-sm text-ink-muted"><Loader2 className="size-4 animate-spin text-brand-text" /> Đang tải phiên...</p>}
        {!loading && (hasMore || issue) && (
          <Button variant="ghost" size="sm" fullWidth onClick={onLoadMore}>{issue ? 'Thử tải lại' : 'Tải thêm phiên'}</Button>
        )}
      </div>
    </div>
  );
}
