'use client';

import { useEffect, useState } from 'react';
import { Send, Square } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { ChatIssue } from '@/hooks/useAiChat';

function RetryDelay({ retryAt }: { retryAt: number }) {
  const [seconds, setSeconds] = useState(() => Math.max(0, Math.ceil((retryAt - Date.now()) / 1000)));
  useEffect(() => {
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) window.clearInterval(timer);
    }, 250);
    return () => window.clearInterval(timer);
  }, [retryAt]);
  return seconds > 0 ? <span> Còn {seconds} giây.</span> : null;
}

interface Props {
  value: string;
  disabled: boolean;
  busy: boolean;
  canStop: boolean;
  issue?: ChatIssue;
  recovery?: { label: string; run: () => void };
  onChange: (content: string) => void;
  onSend: () => void;
  onStop: () => void;
}

export function ChatComposer({ value, disabled, busy, canStop, issue, recovery, onChange, onSend, onStop }: Props) {
  const [cooldownFinished, setCooldownFinished] = useState<number>();
  const retryAt = issue?.retryAt;
  useEffect(() => {
    if (!retryAt) return;
    const timer = window.setTimeout(() => setCooldownFinished(retryAt), Math.max(0, retryAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [retryAt]);

  const coolingDown = retryAt !== undefined && cooldownFinished !== retryAt;
  const canSend = Boolean(value.trim()) && !busy && !disabled && !coolingDown;
  return (
    <div className="border-t border-border-subtle bg-surface px-4 py-3 sm:px-6">
      <div className="mx-auto max-w-3xl">
        {issue && (
          <p role="alert" className={`mb-2 rounded-lg border px-3 py-2 text-sm ${issue.status === 429 ? 'border-warning-border bg-warning-soft text-warning-text' : 'border-danger-border bg-danger-soft text-danger-text'}`}>
            {issue.message}{retryAt && <RetryDelay key={retryAt} retryAt={retryAt} />}
          </p>
        )}
        {recovery && (
          <Button className="mb-2" size="sm" variant="secondary" disabled={busy || disabled || coolingDown} onClick={recovery.run}>
            {recovery.label}
          </Button>
        )}
        <form onSubmit={(event) => { event.preventDefault(); if (canSend) onSend(); }}
          className="rounded-xl border border-border-strong bg-surface-subtle p-2.5 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20 transition-all">
          <textarea
            aria-label="Câu hỏi của bạn" value={value} disabled={disabled || busy} onChange={(event) => onChange(event.target.value)}
            maxLength={4000} rows={2} placeholder="Nhập câu hỏi của bạn..."
            className="block w-full resize-y bg-transparent px-1.5 py-1 text-sm text-ink outline-none placeholder:text-ink-muted disabled:opacity-60"
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (canSend) onSend();
            }}
          />
          <div className="flex items-center justify-between gap-3 px-1">
            <span className="font-mono text-xs text-ink-muted">{value.length}/4000</span>
            {canStop ? (
              <Button size="sm" variant="secondary" onClick={onStop} leftIcon={<Square className="size-3.5" />}>Dừng trả lời</Button>
            ) : (
              <Button size="sm" type="submit" loading={busy} disabled={!canSend} leftIcon={<Send className="size-3.5" />}>Gửi</Button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
