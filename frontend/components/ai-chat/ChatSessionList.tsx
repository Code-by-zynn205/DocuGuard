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
          <h2 className="text-sm font-semibold">Phiên hội thoại</h2>
          <Button size="sm" disabled={disabled} onClick={onNew} leftIcon={<Plus className="size-4" />}>Phiên mới</Button>
        </div>
        <label className="flex items-center gap-2 rounded-lg border border-border-subtle bg-surface px-3 focus-within:border-cyber-accent">
          <Search className="size-4 shrink-0 text-slate-500" aria-hidden />
          <input
            type="search" value={query} onChange={(event) => setQuery(event.target.value)}
            aria-label="Tìm phiên đã tải" placeholder="Tìm phiên đã tải..."
            className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none"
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
                <li key={session.id} className={`group flex items-center gap-1 rounded-lg border pr-1 ${selected ? 'border-cyan-500/25 bg-cyan-500/10' : 'border-transparent hover:bg-surface-muted'}`}>
                  <button type="button" aria-current={selected ? 'true' : undefined} title={session.title}
                    onClick={() => onSelect(session)} disabled={disabled}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 py-2 text-left focus-visible:outline-cyan-500 disabled:opacity-60">
                    <Icon className={`size-4 shrink-0 ${selected ? 'text-cyber-accent' : 'text-slate-500'}`} aria-hidden />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{session.title}</span>
                      <time dateTime={session.lastMessageAt} className="block text-xs text-slate-500 dark:text-slate-400">{dateFormat.format(new Date(session.lastMessageAt))}</time>
                    </span>
                  </button>
                  <Button size="sm" variant="ghost" aria-label={`Xóa phiên ${session.title}`} disabled={disabled}
                    className="!px-2 text-slate-500 hover:text-rose-600"
                    onClick={() => onDelete(session)} leftIcon={<Trash2 className="size-3.5" />} />
                </li>
              );
            })}
          </ul>
        )}
        {!loading && !issue && !filtered.length && (
          <p className="px-3 py-4 text-sm text-slate-500 dark:text-slate-400">
            {normalized ? 'Chưa có kết quả trong các phiên đã tải.' : hasMore ? 'Trang này chưa có phiên khả dụng.' : 'Chưa có phiên hội thoại.'}
          </p>
        )}
        {issue && <p role="alert" className="px-3 py-2 text-sm text-rose-700 dark:text-rose-300">{issue.message}</p>}
        {loading && <p role="status" className="flex items-center gap-2 px-3 py-3 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> Đang tải phiên...</p>}
        {!loading && (hasMore || issue) && (
          <Button variant="ghost" size="sm" fullWidth onClick={onLoadMore}>{issue ? 'Thử tải lại' : 'Tải thêm phiên'}</Button>
        )}
      </div>
    </div>
  );
}
