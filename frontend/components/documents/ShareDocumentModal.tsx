'use client';

import React, { useEffect, useState } from 'react';
import {
  Globe,
  Lock,
  Mail,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/ui/Button';
import { apiClient, normalizeApiError } from '@/lib/api';
import { useToast } from '@/hooks/useToast';
import type {
  Document,
  DocumentShareEntry,
  DocumentVisibility,
  SharePermission,
} from '@/types';

interface LookupUser {
  id: string;
  email: string;
  fullName: string;
  department: string;
}

export interface ShareDocumentModalProps {
  document: Document | null;
  onClose: () => void;
  onUpdated?: () => void;
}

export function ShareDocumentModal({
  document: doc,
  onClose,
  onUpdated,
}: ShareDocumentModalProps) {
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [visibility, setVisibility] = useState<DocumentVisibility>('private');
  const [sharedWith, setSharedWith] = useState<DocumentShareEntry[]>([]);
  const [ownerEmail, setOwnerEmail] = useState<string>('');

  const [emailInput, setEmailInput] = useState('');
  const [permissionInput, setPermissionInput] = useState<SharePermission>('view');
  const [suggestions, setSuggestions] = useState<LookupUser[]>([]);

  const loadShares = async (docId: string) => {
    setLoading(true);
    try {
      const res = await apiClient.get<{
        visibility: DocumentVisibility;
        ownerEmail?: string;
        sharedWith: DocumentShareEntry[];
      }>(`/documents/${docId}/shares`);
      setVisibility(res.data?.visibility ?? 'private');
      setOwnerEmail(res.data?.ownerEmail ?? doc?.ownerEmail ?? '');
      setSharedWith(Array.isArray(res.data?.sharedWith) ? res.data.sharedWith : []);
    } catch (err) {
      toast.error('Không thể tải danh sách chia sẻ', normalizeApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const docId = doc?._id;
    if (!docId) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      setEmailInput('');
      setPermissionInput('view');
      void loadShares(docId);
      apiClient
        .get<LookupUser[]>('/auth/users/lookup')
        .then((res) => {
          if (!cancelled) {
            setSuggestions(Array.isArray(res.data) ? res.data : []);
          }
        })
        .catch(() => {
          if (!cancelled) setSuggestions([]);
        });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?._id]);

  const handleAddShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doc?._id) return;
    const email = emailInput.trim().toLowerCase();
    if (!email) {
      toast.warning('Thiếu email', 'Vui lòng nhập địa chỉ email người nhận.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiClient.post<{
        visibility: DocumentVisibility;
        sharedWith: DocumentShareEntry[];
      }>(`/documents/${doc._id}/shares`, {
        email,
        permission: permissionInput,
      });
      setSharedWith(res.data?.sharedWith ?? []);
      setEmailInput('');
      toast.success(
        'Đã chia sẻ tài liệu',
        `${email} có quyền ${permissionInput === 'edit' ? 'Xem & Chỉnh sửa' : 'Chỉ xem'}.`,
      );
      onUpdated?.();
    } catch (err) {
      toast.error('Chia sẻ thất bại', normalizeApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleChangePermission = async (
    targetEmail: string,
    nextPerm: SharePermission,
  ) => {
    if (!doc?._id) return;
    setSaving(true);
    try {
      const res = await apiClient.patch<{ sharedWith: DocumentShareEntry[] }>(
        `/documents/${doc._id}/shares/${encodeURIComponent(targetEmail)}`,
        { permission: nextPerm },
      );
      setSharedWith(res.data?.sharedWith ?? []);
      toast.success(
        'Đã đổi quyền truy cập',
        `${targetEmail} → ${nextPerm === 'edit' ? 'Chỉnh sửa' : 'Chỉ xem'}`,
      );
      onUpdated?.();
    } catch (err) {
      toast.error('Không thể đổi quyền', normalizeApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async (targetEmail: string) => {
    if (!doc?._id) return;
    setSaving(true);
    try {
      const res = await apiClient.delete<{ sharedWith: DocumentShareEntry[] }>(
        `/documents/${doc._id}/shares/${encodeURIComponent(targetEmail)}`,
      );
      setSharedWith(res.data?.sharedWith ?? []);
      toast.info('Đã thu hồi quyền', `${targetEmail} không còn nhìn thấy tài liệu này.`);
      onUpdated?.();
    } catch (err) {
      toast.error('Không thể thu hồi quyền', normalizeApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleVisibility = async (nextVis: DocumentVisibility) => {
    if (!doc?._id || nextVis === visibility) return;
    setSaving(true);
    try {
      await apiClient.patch(`/documents/${doc._id}/visibility`, {
        visibility: nextVis,
      });
      setVisibility(nextVis);
      toast.success(
        'Đã cập nhật quyền riêng tư',
        nextVis === 'shared_org'
          ? 'Mọi tài khoản trong tổ chức hiện có thể xem tài liệu này.'
          : 'Tài liệu đã chuyển về Riêng tư (chỉ chủ sở hữu & người được chia sẻ).',
      );
      onUpdated?.();
    } catch (err) {
      toast.error('Không thể cập nhật chế độ hiển thị', normalizeApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const filteredSuggestions = suggestions.filter((u) => {
    const alreadyShared = sharedWith.some(
      (s) => s.email.toLowerCase() === u.email.toLowerCase(),
    );
    if (alreadyShared) return false;
    if (!emailInput.trim()) return true;
    const q = emailInput.trim().toLowerCase();
    return u.email.toLowerCase().includes(q) || u.fullName.toLowerCase().includes(q);
  });

  return (
    <Modal
      isOpen={Boolean(doc)}
      onClose={onClose}
      title={doc ? `Chia sẻ: ${doc.title}` : 'Chia sẻ tài liệu'}
      description="Tài liệu mặc định ở chế độ Riêng tư — chỉ những người được bạn thêm bên dưới mới có thể xem hoặc chỉnh sửa."
      size="lg"
    >
      {doc && (
        <div className="space-y-5">
          {/* Form thêm người chia sẻ */}
          <form onSubmit={handleAddShare} className="space-y-3">
            <label className="block text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Thêm người được phép truy cập
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="Nhập email người nhận (VD: colleague@gmail.com)"
                  className="h-10 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </div>

              <select
                value={permissionInput}
                onChange={(e) => setPermissionInput(e.target.value as SharePermission)}
                aria-label="Quyền chia sẻ"
                className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm font-medium text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
              >
                <option value="view">Chỉ xem</option>
                <option value="edit">Chỉnh sửa</option>
              </select>

              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={saving}
                leftIcon={<UserPlus className="h-4 w-4" />}
              >
                Chia sẻ
              </Button>
            </div>

            {/* Gợi ý nhanh tài khoản hiện có */}
            {filteredSuggestions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-xs text-ink-muted">Gợi ý nhanh:</span>
                {filteredSuggestions.slice(0, 4).map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setEmailInput(u.email)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-surface-subtle px-2.5 py-1 text-xs font-medium text-ink-secondary hover:border-brand hover:text-brand-text cursor-pointer transition-colors"
                  >
                    <span>{u.fullName}</span>
                    <span className="font-mono text-[11px] text-ink-muted">({u.email})</span>
                  </button>
                ))}
              </div>
            )}
          </form>

          {/* Danh sách người có quyền truy cập */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Những người có quyền truy cập ({1 + sharedWith.length})
            </h4>

            <div className="divide-y divide-border-subtle rounded-xl border border-border-subtle bg-surface">
              {/* Chủ sở hữu */}
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">
                    {ownerEmail || doc.ownerEmail || 'Chủ sở hữu tài liệu'}
                  </p>
                  <p className="text-xs text-ink-muted">
                    Toàn quyền xem, chỉnh sửa, chia sẻ &amp; khôi phục
                  </p>
                </div>
                <span className="shrink-0 rounded-full border border-brand-border bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-text">
                  Chủ sở hữu
                </span>
              </div>

              {/* Người được chia sẻ */}
              {loading ? (
                <p className="px-4 py-4 text-center text-xs text-ink-muted">
                  Đang tải danh sách chia sẻ...
                </p>
              ) : sharedWith.length === 0 ? (
                <div className="flex items-center gap-2 px-4 py-3.5 text-xs text-ink-muted">
                  <Users className="h-4 w-4 shrink-0" />
                  Chưa chia sẻ trực tiếp cho tài khoản nào khác.
                </div>
              ) : (
                sharedWith.map((entry) => (
                  <div
                    key={entry.email}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">
                        {entry.fullName || entry.email}
                      </p>
                      <p className="truncate font-mono text-xs text-ink-muted">
                        {entry.email}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={entry.permission}
                        disabled={saving}
                        onChange={(e) =>
                          void handleChangePermission(
                            entry.email,
                            e.target.value as SharePermission,
                          )
                        }
                        aria-label={`Quyền của ${entry.email}`}
                        className="h-8 rounded-lg border border-border-strong bg-surface-subtle px-2.5 text-xs font-medium text-ink focus:border-brand focus:outline-none"
                      >
                        <option value="view">Chỉ xem</option>
                        <option value="edit">Chỉnh sửa</option>
                      </select>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleRevoke(entry.email)}
                        title="Thu hồi quyền truy cập"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-danger-border bg-danger-soft text-danger-text hover:opacity-85 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Chế độ hiển thị chung */}
          <div className="rounded-xl border border-border-subtle bg-surface-subtle p-4 space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Quyền truy cập chung
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleToggleVisibility('private')}
                className={[
                  'flex items-start gap-2.5 rounded-lg border p-3 text-left transition-all cursor-pointer',
                  visibility === 'private'
                    ? 'border-brand bg-surface ring-1 ring-brand/25'
                    : 'border-border-subtle bg-transparent hover:bg-surface-hover',
                ].join(' ')}
              >
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-brand-text" />
                <div>
                  <p className="text-xs font-semibold text-ink">
                    Riêng tư (Mặc định)
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    Chỉ chủ sở hữu và người được chia sẻ mới thấy.
                  </p>
                </div>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleToggleVisibility('shared_org')}
                className={[
                  'flex items-start gap-2.5 rounded-lg border p-3 text-left transition-all cursor-pointer',
                  visibility === 'shared_org'
                    ? 'border-success-border bg-surface ring-1 ring-success-dot/30'
                    : 'border-border-subtle bg-transparent hover:bg-surface-hover',
                ].join(' ')}
              >
                <Globe className="mt-0.5 h-4 w-4 shrink-0 text-success-text" />
                <div>
                  <p className="text-xs font-semibold text-ink">
                    Chia sẻ toàn tổ chức
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    Mọi tài khoản trong hệ thống đều có thể xem.
                  </p>
                </div>
              </button>
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <Button variant="secondary" onClick={onClose}>
              Xong
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
