'use client';

import { useState } from 'react';
import { Database, FileText, History, MessageCircle, MessagesSquare, RefreshCw } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/ui/Button';
import { useAiChat } from '@/hooks/useAiChat';
import { useApi } from '@/hooks/useApi';
import { useToast } from '@/hooks/useToast';
import { apiClient, normalizeApiError } from '@/lib/api';
import { getAuthUser } from '@/lib/auth';
import { canChatWithDocument, isChatDocumentReady } from '@/lib/chat-documents';
import type { Document } from '@/types';
import type { ChatSession, RagStatus } from '@/types/ai-chat';
import { ChatComposer } from './ChatComposer';
import { ChatSessionList } from './ChatSessionList';
import { ChatTranscript } from './ChatTranscript';

export function AiChatWorkspace({ initialDocumentId }: { initialDocumentId?: string }) {
  const chat = useAiChat(initialDocumentId);
  const toast = useToast();
  const [showHistory, setShowHistory] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ChatSession>();
  const [deleting, setDeleting] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const { data, isMock, loading: documentsLoading, error: documentsError, refetch } = useApi<Document[]>('/documents');
  const {
    data: ragStatus,
    loading: ragStatusLoading,
    refetch: refetchRagStatus,
  } = useApi<RagStatus>('/ai-chat/rag/status', { mockFallback: false });
  const userId = getAuthUser()?._id;
  const accessibleDocuments = (isMock ? [] : data ?? []).filter((document) => canChatWithDocument(document, userId));
  const eligibleDocuments = accessibleDocuments.filter(isChatDocumentReady);
  const currentDocument = accessibleDocuments.find(({ _id }) => _id === chat.documentId);
  const isDraft = !chat.session;
  const isScoped = Boolean(chat.documentId);
  const invalidDocument = isDraft && isScoped &&
    (!currentDocument || !isChatDocumentReady(currentDocument));
  const modeLabel = currentDocument?.title ?? (isScoped ? 'Tài liệu đã chọn' : 'Tìm kiếm toàn kho tài liệu (RAG)');
  const blocked = invalidDocument || chat.historyLoading || Boolean(chat.historyIssue);

  async function handleReindexRag() {
    if (reindexing) return;
    setReindexing(true);
    try {
      const res = await apiClient.post<
        RagStatus & { processedCount?: number; failedCount?: number }
      >('/ai-chat/rag/reindex', {}, { mockFallback: false, timeoutMs: 60_000 });
      await refetchRagStatus();
      const indexed = res.data?.indexedDocs ?? 0;
      const total = res.data?.totalEligibleDocs ?? 0;
      const chunks = res.data?.totalChunks ?? 0;
      toast.success(
        'Đã cập nhật chỉ mục tìm kiếm tài liệu',
        `Đã lập chỉ mục ${indexed}/${total} tài liệu (${chunks} đoạn nội dung sẵn sàng hỏi đáp).`,
      );
    } catch (error) {
      toast.error('Không thể cập nhật chỉ mục', normalizeApiError(error));
    } finally {
      setReindexing(false);
    }
  }

  const attempt = chat.attempt;
  const recovery = attempt && (attempt.stage === 'interrupted' || attempt.stage === 'stopped' || attempt.stage === 'failed')
    ? {
        label: attempt.stage === 'interrupted' ? 'Khôi phục lượt gửi' : 'Tạo lại câu trả lời',
        run: () => void chat.send(attempt.request.content, attempt.stage === 'interrupted' ? attempt.request : undefined),
      }
    : undefined;

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await chat.deleteSession(deleteTarget);
      setDeleteTarget(undefined);
      toast.success('Đã xóa phiên chat', deleteTarget.title);
    } catch (error) {
      toast.error('Không thể xóa phiên chat', normalizeApiError(error));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto flex h-[calc(100dvh-4rem)] min-h-[29rem] max-w-7xl flex-col gap-4 p-4 sm:p-6">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl border border-brand-border bg-brand-soft text-brand-text">
            <MessagesSquare className="size-5" aria-hidden />
          </span>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink">Trợ lý AI</h1>
            <p className="text-xs text-ink-secondary">
              Hỏi đáp thông minh trên tài liệu của bạn có trích dẫn nguồn
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-ink-secondary">
              <Database className="size-3.5 text-brand-text" aria-hidden />
              {ragStatusLoading && !ragStatus
                ? 'RAG: Đang kiểm tra chỉ mục...'
                : `RAG: ${ragStatus?.indexedDocs ?? 0}/${ragStatus?.totalEligibleDocs ?? eligibleDocuments.length} tài liệu · ${ragStatus?.totalChunks ?? 0} đoạn`}
            </span>
            <button
              type="button"
              disabled={reindexing}
              onClick={() => void handleReindexRag()}
              className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-surface-subtle px-2 py-0.5 font-semibold text-brand-text transition-colors hover:bg-surface-hover disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`size-3 ${reindexing ? 'animate-spin' : ''}`} aria-hidden />
              {reindexing ? 'Đang cập nhật...' : 'Cập nhật chỉ mục'}
            </button>
          </div>
          <Button size="sm" variant="secondary" className="lg:hidden" aria-controls="chat-sessions"
            aria-expanded={showHistory} onClick={() => setShowHistory((visible) => !visible)} leftIcon={<History className="size-4" />}>
            {showHistory ? 'Quay lại chat' : 'Lịch sử'}
          </Button>
        </div>
      </div>
      <div className="grid min-h-0 flex-1 overflow-hidden rounded-xl border border-border-subtle bg-surface lg:grid-cols-[minmax(16rem,18rem)_minmax(0,1fr)]">
        <aside id="chat-sessions" aria-label="Phiên hội thoại" className={`min-h-0 bg-surface-subtle lg:block lg:border-r lg:border-border-subtle ${showHistory ? 'block' : 'hidden'}`}>
          <ChatSessionList sessions={chat.sessions} activeId={chat.session?.id} loading={chat.sessionsLoading}
            issue={chat.sessionsIssue} hasMore={chat.sessionCursor !== null} disabled={chat.busy || deleting}
            onNew={() => { chat.selectSession(); setShowHistory(false); }}
            onSelect={(session) => { chat.selectSession(session); setShowHistory(false); }}
            onDelete={setDeleteTarget} onLoadMore={() => void chat.loadSessions(chat.sessionCursor ?? undefined)} />
        </aside>
        <section aria-label="Khung Chat AI" className={`min-h-0 min-w-0 flex-col lg:flex ${showHistory ? 'hidden' : 'flex'}`}>
          <header className="shrink-0 border-b border-border-subtle bg-surface px-4 py-3 sm:px-6">
            {isDraft ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <label htmlFor="chat-document" className="text-sm font-semibold text-ink">Ngữ cảnh</label>
                <select id="chat-document" value={chat.documentId} disabled={chat.busy}
                  onChange={(event) => chat.setDocumentId(event.target.value)}
                  className="h-9 max-w-full rounded-lg border border-border-strong bg-surface px-2.5 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20">
                  <option value="">Tìm kiếm toàn kho tài liệu (RAG)</option>
                  {invalidDocument && <option value={chat.documentId}>{currentDocument?.title ?? 'Tài liệu được chọn'}</option>}
                  {eligibleDocuments.map(({ _id, title }) => <option key={_id} value={_id}>{title}</option>)}
                </select>
                {documentsLoading && <span role="status" className="text-xs text-ink-muted">Đang tải tài liệu...</span>}
                {documentsError && <Button size="sm" variant="ghost" onClick={() => void refetch()}>Tải lại tài liệu</Button>}
                {invalidDocument && !documentsLoading && (
                  <p role="alert" className="basis-full text-xs text-danger-text">
                    {documentsError ? 'Chưa thể xác minh quyền truy cập tài liệu.' : currentDocument
                      ? 'Tài liệu chưa được xác minh toàn vẹn, vượt giới hạn 5 MB hoặc có định dạng chưa hỗ trợ.'
                      : 'Tài liệu không tồn tại hoặc bạn không có quyền hỏi đáp về tài liệu này.'}
                  </p>
                )}
              </div>
            ) : (
              <div className="flex min-w-0 items-center gap-2">
                {isScoped ? <FileText className="size-4 shrink-0 text-brand-text" aria-hidden /> : <MessageCircle className="size-4 shrink-0 text-brand-text" aria-hidden />}
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-semibold text-ink">{chat.session?.title}</h2>
                  <p className="truncate text-xs text-ink-muted">{modeLabel}</p>
                </div>
              </div>
            )}
          </header>
          <ChatTranscript key={chat.session?.id ?? 'draft'} messages={chat.messages} attempt={attempt} document={currentDocument} documents={accessibleDocuments}
            loading={chat.historyLoading} issue={chat.historyIssue} hasMore={chat.messageCursor !== null}
            canGenerate={!chat.busy && !blocked}
            onLoadMore={() => { if (chat.session && chat.messageCursor) void chat.loadHistory(chat.session.id, chat.messageCursor); }}
            onRetry={() => { if (chat.session) void chat.loadHistory(chat.session.id, chat.messageCursor ?? undefined); }}
            onRegenerate={(content) => void chat.send(content)}
            onSelectPrompt={(prompt) => void chat.send(prompt)} />
          <ChatComposer value={chat.draft} disabled={blocked} busy={chat.busy} canStop={attempt?.stage === 'sending'}
            issue={chat.turnIssue} recovery={recovery} onChange={chat.setDraft} onStop={chat.stop}
            onSend={() => void chat.send(chat.draft)} />
        </section>
      </div>
      <Modal isOpen={Boolean(deleteTarget)} title="Xóa phiên hội thoại?" onClose={() => { if (!deleting) setDeleteTarget(undefined); }}
        footer={<><Button variant="secondary" disabled={deleting} onClick={() => setDeleteTarget(undefined)}>Hủy</Button>
          <Button variant="danger" loading={deleting} onClick={() => void confirmDelete()}>Xóa phiên</Button></>}>
        Toàn bộ tin nhắn trong phiên <strong>{deleteTarget?.title}</strong> sẽ bị xóa.
      </Modal>
    </div>
  );
}
