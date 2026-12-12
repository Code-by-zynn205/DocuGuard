'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ROUTES } from '@/constants';
import { ApiException, normalizeApiError } from '@/lib/api';
import { getAuthToken } from '@/lib/auth';
import { completedOrTerminal, createChatTurn, mergeMessages } from '@/lib/chat-turn';
import { aiChatApi, ChatApiError } from '@/services/ai-chat.api';
import type { ChatMessage, ChatSession, ChatStreamIds, SendChatMessage } from '@/types/ai-chat';

export interface ChatIssue {
  message: string;
  status?: number;
  retryAt?: number;
}

export interface ChatAttempt {
  request: SendChatMessage;
  stage: 'sending' | 'stopping' | 'interrupted' | 'stopped' | 'failed';
  content: string;
  createdAt: string;
}

function toIssue(error: unknown): ChatIssue {
  const status = error instanceof ApiException ? error.statusCode : undefined;
  const retryAfter = error instanceof ChatApiError ? error.retryAfterSeconds : undefined;
  const message = normalizeApiError(error);
  if (status === 401) return { status, message: 'Phiên đăng nhập đã hết hạn.' };
  if (status === 403 || status === 404) {
    return { status, message: 'Bạn không còn quyền truy cập hoặc phiên chat, tài liệu không còn tồn tại.' };
  }
  if (status === 429) {
    return {
      status,
      message: 'Đã đạt giới hạn yêu cầu. Vui lòng thử lại sau.',
      retryAt: retryAfter && retryAfter > 0 ? Date.now() + retryAfter * 1000 : undefined,
    };
  }
  return { status, message };
}

function mergeSessions(previous: ChatSession[], incoming: ChatSession[]): ChatSession[] {
  const byId = new Map(previous.map((session) => [session.id, session]));
  for (const session of incoming) {
    const old = byId.get(session.id);
    if (!old || session.lastMessageAt >= old.lastMessageAt) byId.set(session.id, session);
  }
  return [...byId.values()].sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt) || b.id.localeCompare(a.id));
}

export function useAiChat(initialDocumentId?: string) {
  const router = useRouter();
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [sessionCursor, setSessionCursor] = useState<string | null>(null);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsIssue, setSessionsIssue] = useState<ChatIssue>();
  const [session, setSession] = useState<ChatSession>();
  const [documentId, setDocumentId] = useState(initialDocumentId ?? '');
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messageCursor, setMessageCursor] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyIssue, setHistoryIssue] = useState<ChatIssue>();
  const [turnIssue, setTurnIssue] = useState<ChatIssue>();
  const [attempt, setAttempt] = useState<ChatAttempt>();
  const [busy, setBusy] = useState(false);
  const sessionRead = useRef<AbortController | null>(null);
  const historyRead = useRef<AbortController | null>(null);
  const operation = useRef<AbortController | null>(null);
  const deletedSessions = useRef(new Set<string>());

  const handleError = useCallback((error: unknown) => {
    const issue = toIssue(error);
    if (issue.status === 401 && !getAuthToken()) {
      const redirect = window.location.pathname + window.location.search;
      router.replace(`${ROUTES.LOGIN}?redirect=${encodeURIComponent(redirect)}`);
    }
    return issue;
  }, [router]);

  const loadSessions = useCallback(async (cursor?: string) => {
    if (sessionRead.current) return;
    const controller = new AbortController();
    sessionRead.current = controller;
    setSessionsLoading(true);
    setSessionsIssue(undefined);
    try {
      const page = await aiChatApi.listSessions(cursor, controller.signal);
      if (controller.signal.aborted) return;
      setSessions((current) => mergeSessions(current, page.items.filter(({ id }) => !deletedSessions.current.has(id))));
      setSessionCursor(page.nextCursor);
    } catch (error) {
      if (!controller.signal.aborted) setSessionsIssue(handleError(error));
    } finally {
      if (sessionRead.current === controller) {
        sessionRead.current = null;
        setSessionsLoading(false);
      }
    }
  }, [handleError]);

  useEffect(() => {
    // Defer the fetch so the initial route paint and Strict Mode cleanup can finish.
    const start = window.setTimeout(() => void loadSessions(), 0);
    return () => {
      window.clearTimeout(start);
      sessionRead.current?.abort();
      historyRead.current?.abort();
      operation.current?.abort();
      sessionRead.current = null;
      historyRead.current = null;
      operation.current = null;
    };
  }, [loadSessions]);

  async function loadHistory(sessionId: string, cursor?: string) {
    historyRead.current?.abort();
    const controller = new AbortController();
    historyRead.current = controller;
    setHistoryLoading(true);
    setHistoryIssue(undefined);
    try {
      const page = await aiChatApi.listMessages(sessionId, cursor, controller.signal);
      if (controller.signal.aborted) return;
      setMessages((current) => mergeMessages(current, page.items));
      setMessageCursor(page.nextCursor);
    } catch (error) {
      if (controller.signal.aborted) return;
      const issue = handleError(error);
      setHistoryIssue(issue);
      if (issue.status === 403 || issue.status === 404) {
        setMessages([]);
        setMessageCursor(null);
      }
    } finally {
      if (historyRead.current === controller) {
        historyRead.current = null;
        setHistoryLoading(false);
      }
    }
  }

  function selectSession(next?: ChatSession) {
    if (operation.current) return;
    historyRead.current?.abort();
    historyRead.current = null;
    setSession(next);
    setDocumentId(next?.documentId ?? '');
    setDraft('');
    setMessages([]);
    setMessageCursor(null);
    setHistoryLoading(false);
    setHistoryIssue(undefined);
    setTurnIssue(undefined);
    setAttempt(undefined);
    if (next) void loadHistory(next.id);
  }

  async function deleteSession(target: ChatSession) {
    await aiChatApi.deleteSession(target.id).catch((error: unknown) => {
      handleError(error);
      throw error;
    });
    deletedSessions.current.add(target.id);
    setSessions((current) => current.filter(({ id }) => id !== target.id));
    if (session?.id === target.id) selectSession();
  }

  async function send(content: string, request?: SendChatMessage) {
    if (operation.current || historyRead.current || !content.trim() || content.trim().length > 4000) return;
    if (turnIssue?.retryAt && turnIssue.retryAt > Date.now()) return;
    const controller = new AbortController();
    operation.current = controller;
    const active = () => operation.current === controller;
    setBusy(true);
    setTurnIssue(undefined);
    let submitted = request;
    let target = session;
    let partial = '';
    let frame: number | undefined;
    let ids: ChatStreamIds | undefined;
    const createdAt = new Date().toISOString();

    try {
      if (!target) {
        const created = await aiChatApi.createSession(documentId ? { documentId } : {}, controller.signal);
        if (!active()) return;
        target = created;
        setSession(created);
        setSessions((current) => mergeSessions(current, [created]));
      }
      const payload = submitted ?? createChatTurn(target.id, content);
      submitted = payload;
      setDraft('');
      setAttempt({ request: payload, stage: 'sending', content: '', createdAt });
      const result = await aiChatApi.streamMessage(payload, controller.signal, (event) => {
        if (!active()) return;
        if (event.name === 'meta') {
          ids = event.data;
          return;
        }
        partial += event.data.content;
        frame ??= window.requestAnimationFrame(() => {
          frame = undefined;
          if (active()) setAttempt((current) => current && { ...current, content: partial });
        });
      });
      if (!active()) return;
      const { userMessageId } = result;
      const assistantTimestamp = Date.parse(result.createdAt);
      const userMessage: ChatMessage[] = userMessageId ? [{
        id: userMessageId, clientMessageId: payload.clientMessageId, content: payload.content,
        role: 'user', status: 'completed', citations: [],
        createdAt: Number.isFinite(assistantTimestamp) ? new Date(assistantTimestamp - 1).toISOString() : createdAt,
      }] : [];
      setMessages((current) => mergeMessages(current, [
        ...userMessage.filter((message) => !current.some(({ id }) => id === message.id)), result,
      ]));
      setAttempt(result.status === 'completed' ? undefined : {
        request: payload, stage: result.status === 'cancelled' ? 'stopped' : 'failed', content: '', createdAt,
      });
    } catch (error) {
      if (!active()) return;
      const stopped = controller.signal.aborted;
      const issue = stopped ? undefined : handleError(error);
      setTurnIssue(issue);
      if (!submitted) return;
      if (issue?.status === 401 || issue?.status === 403 || issue?.status === 404) {
        setAttempt(undefined);
        setMessages([]);
        setMessageCursor(null);
        setHistoryIssue(issue);
        setTurnIssue(undefined);
        setDraft(submitted.content);
        return;
      }

      const payload = submitted;
      const stage = stopped ? 'stopped' : issue?.status === 422 ? 'failed' : 'interrupted';
      setAttempt({ request: payload, stage, content: partial, createdAt });

      // Even after aborting the stream, the server may have already committed the turn.
      const sync = new AbortController();
      historyRead.current = sync;
      try {
        const page = await aiChatApi.listMessages(payload.sessionId, undefined, sync.signal);
        if (!active() || sync.signal.aborted) return;
        setMessages((current) => mergeMessages(current, page.items));
        setMessageCursor((current) => current ?? page.nextCursor);
        const saved = page.items.find((message) =>
          message.role === 'assistant' &&
          (message.id === ids?.assistantMessageId || message.clientMessageId === payload.clientMessageId));
        if (saved?.status === 'completed') {
          setAttempt(undefined);
          setTurnIssue(undefined);
        } else if (completedOrTerminal(saved?.status)) {
          setAttempt({
            request: payload,
            stage: saved?.status === 'cancelled' ? 'stopped' : 'failed',
            content: partial,
            createdAt,
          });
        }
      } catch (syncError) {
        if (!active() || sync.signal.aborted) return;
        const syncIssue = handleError(syncError);
        if (syncIssue.status === 401 || syncIssue.status === 403 || syncIssue.status === 404) {
          setMessages([]);
          setMessageCursor(null);
          setAttempt(undefined);
          setDraft(payload.content);
          setHistoryIssue(syncIssue);
          setTurnIssue(undefined);
        }
      } finally {
        if (historyRead.current === sync) historyRead.current = null;
      }
    } finally {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      if (active()) {
        operation.current = null;
        setBusy(false);
        if (target && submitted) {
          const updated = { ...target, lastMessageAt: new Date().toISOString() };
          setSessions((current) => mergeSessions(current, [updated]));
        }
      }
    }
  }

  function stop() {
    if (attempt?.stage !== 'sending') return;
    setAttempt({ ...attempt, stage: 'stopping' });
    operation.current?.abort();
  }

  return {
    sessions, sessionCursor, sessionsLoading, sessionsIssue, loadSessions, selectSession, deleteSession,
    session, documentId, setDocumentId, draft, setDraft, messages, messageCursor, historyLoading,
    historyIssue, loadHistory, attempt, turnIssue, busy, send, stop,
  };
}
