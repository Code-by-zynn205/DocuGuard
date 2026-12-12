'use client';

import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Copy,
  Globe,
  KeyRound,
  Plus,
  Save,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCog,
  Users,
} from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ROLE_COLORS, ROLE_LABELS } from '@/constants';
import { useToast } from '@/hooks/useToast';
import { apiClient, normalizeApiError } from '@/lib/api';
import { getAuthUser } from '@/lib/auth';
import type { AutomationWorkflow, UserRole } from '@/types';

type SettingsTab = 'general' | 'security' | 'integrations' | 'users';

interface ManagedUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  department?: string;
  isActive: boolean;
  lastLoginAt?: string;
}

interface ApiKeyEntry {
  id: string;
  name: string;
  maskedKey: string;
  scope: 'read:all' | 'write:vault' | 'admin:soc';
  createdAt: string;
  lastUsedAt: string;
}

interface DocuGuardSettings {
  organizationName: string;
  organizationCode: string;
  timezone: string;
  auditRetentionDays: number;
  autoQuarantineRiskThreshold: number;
  require2FA: boolean;
  requireCisoApproval: boolean;
  autoCreateIncidentOnTamper: boolean;
  autoRecoverOnTamper: boolean;
  sessionTimeoutMinutes: number;
  n8nHealthScanWebhook: string;
  n8nIncidentWebhook: string;
  apiKeys?: ApiKeyEntry[];
}

const SETTINGS_STORAGE_KEY = 'docuguard_frontend_settings';

const DEFAULT_SETTINGS: DocuGuardSettings = {
  organizationName: 'DocuGuard Enterprise Security',
  organizationCode: 'DG-SOC-VN01',
  timezone: 'Asia/Ho_Chi_Minh',
  auditRetentionDays: 365,
  autoQuarantineRiskThreshold: 60,
  require2FA: true,
  requireCisoApproval: true,
  autoCreateIncidentOnTamper: true,
  autoRecoverOnTamper: false,
  sessionTimeoutMinutes: 60,
  n8nHealthScanWebhook: 'http://localhost:5678/webhook/document-health-scan',
  n8nIncidentWebhook: 'http://localhost:5678/webhook/incident-resolution',
  apiKeys: [],
};

export default function SettingsPage() {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [settings, setSettings] =
    useState<DocuGuardSettings>(DEFAULT_SETTINGS);
  const [apiKeys, setApiKeys] = useState<ApiKeyEntry[]>([]);

  const [saving, setSaving] = useState(false);
  const [automationRules, setAutomationRules] = useState<AutomationWorkflow[]>([]);
  const [rulesLoading, setRulesLoading] = useState(false);
  const [togglingRuleId, setTogglingRuleId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: 'success' | 'info';
    text: string;
  } | null>(null);

  // Create API Key Modal
  const [createKeyModalOpen, setCreateKeyModalOpen] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyScope, setNewKeyScope] =
    useState<ApiKeyEntry['scope']>('write:vault');
  const [generatedRawKey, setGeneratedRawKey] = useState<string | null>(null);

  // RBAC User Management State
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const currentUser = getAuthUser();

  const loadUsers = async () => {
    setUsersLoading(true);
    try {
      const res = await apiClient.get<ManagedUser[]>('/auth/users', {
        mockFallback: false,
      });
      setUsers(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      toast.error('Không tải được danh sách tài khoản', normalizeApiError(err));
    } finally {
      setUsersLoading(false);
    }
  };

  const handleChangeUserRole = async (userId: string, role: UserRole) => {
    setUpdatingUserId(userId);
    try {
      await apiClient.patch(
        `/auth/users/${userId}/role`,
        { role },
        { mockFallback: false },
      );
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, role } : u)),
      );
      toast.success('Đã cập nhật phân quyền', `Vai trò mới: ${ROLE_LABELS[role]}`);
    } catch (err) {
      toast.error('Không thể đổi quyền', normalizeApiError(err));
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleToggleUserActive = async (userId: string) => {
    setUpdatingUserId(userId);
    try {
      const res = await apiClient.patch<{ isActive: boolean; message: string }>(
        `/auth/users/${userId}/toggle`,
        {},
        { mockFallback: false },
      );
      setUsers((prev) =>
        prev.map((u) =>
          u.id === userId ? { ...u, isActive: res.data.isActive } : u,
        ),
      );
      toast.success('Cập nhật trạng thái', res.data.message);
    } catch (err) {
      toast.error('Không thể cập nhật trạng thái', normalizeApiError(err));
    } finally {
      setUpdatingUserId(null);
    }
  };

  useEffect(() => {
    let mounted = true;
    const loadSettings = async () => {
      if (typeof window !== 'undefined') {
        const saved = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
        if (saved && mounted) {
          try {
            const parsed = JSON.parse(saved) as Partial<DocuGuardSettings>;
            setSettings((prev) => ({ ...prev, ...parsed }));
          } catch {
            // Bỏ qua nếu JSON lưu cục bộ không hợp lệ
          }
        }
      }

      try {
        const res = await apiClient.get<Partial<DocuGuardSettings>>('/settings', {
          mockFallback: false,
        });
        if (mounted && res.data && typeof res.data === 'object') {
          if (Array.isArray(res.data.apiKeys)) {
            setApiKeys(res.data.apiKeys);
          }
          setSettings((prev) => {
            const next = { ...prev, ...res.data };
            if (typeof window !== 'undefined') {
              window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
            }
            return next;
          });
        }
      } catch (err) {
        if (mounted) {
          toast.error('Không tải được cấu hình hệ thống', normalizeApiError(err));
        }
      }
    };

    void loadSettings();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);

    try {
      const payload = { ...settings, apiKeys };
      await apiClient.put('/settings', payload, { mockFallback: false });
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(payload));
      }
      toast.success(
        'Đã lưu cấu hình hệ thống',
        'Các thiết lập bảo mật và quy tắc vận hành đã được áp dụng.',
      );
      setBanner({
        type: 'success',
        text: 'Đã lưu cấu hình hệ thống DocuGuard thành công.',
      });
    } catch (err) {
      toast.error('Lưu cấu hình thất bại', normalizeApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const loadAutomationRules = async () => {
    setRulesLoading(true);
    try {
      const res = await apiClient.get<AutomationWorkflow[]>('/automation', {
        mockFallback: false,
      });
      setAutomationRules(Array.isArray(res.data) ? res.data : []);
    } catch {
      // Bỏ qua nếu chưa có dữ liệu quy tắc
    } finally {
      setRulesLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'integrations' && automationRules.length === 0) {
      void loadAutomationRules();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const handleToggleRule = async (rule: AutomationWorkflow) => {
    const nextActive = !rule.isActive;
    setTogglingRuleId(rule._id);
    try {
      await apiClient.patch(
        `/automation/${rule._id}`,
        { isActive: nextActive },
        { mockFallback: false },
      );
      setAutomationRules((prev) =>
        prev.map((item) =>
          item._id === rule._id ? { ...item, isActive: nextActive } : item,
        ),
      );
      toast.success(
        nextActive ? 'Đã bật quy tắc tự động' : 'Đã tạm dừng quy tắc',
        rule.workflowName,
      );
    } catch (err) {
      toast.error('Không thể thay đổi trạng thái', normalizeApiError(err));
    } finally {
      setTogglingRuleId(null);
    }
  };

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) return;

    const randomHex = Math.random().toString(16).slice(2, 10);
    const tailHex = Math.random().toString(16).slice(2, 6);
    const rawKey = `dg_live_${randomHex}${tailHex}`;

    const newEntry: ApiKeyEntry = {
      id: `key_${Date.now()}`,
      name: newKeyName.trim(),
      maskedKey: `dg_live_••••••••••••${tailHex}`,
      scope: newKeyScope,
      createdAt: new Date().toISOString().slice(0, 10),
      lastUsedAt: 'Vừa tạo',
    };

    const nextKeys = [newEntry, ...apiKeys];
    try {
      await apiClient.put(
        '/settings',
        { apiKeys: nextKeys },
        { mockFallback: false },
      );
      setApiKeys(nextKeys);
      setGeneratedRawKey(rawKey);
      setNewKeyName('');
      toast.success('Đã tạo & lưu API Key mới', newEntry.name);
    } catch (err) {
      toast.error('Không thể lưu API Key', normalizeApiError(err));
    }
  };

  const handleRevokeKey = async (id: string) => {
    const nextKeys = apiKeys.filter((k) => k.id !== id);
    try {
      await apiClient.put(
        '/settings',
        { apiKeys: nextKeys },
        { mockFallback: false },
      );
      setApiKeys(nextKeys);
      toast.warning('Đã thu hồi khóa API', 'Khóa này không còn hiệu lực trên hệ thống.');
      setBanner({
        type: 'info',
        text: 'Đã thu hồi khóa API khỏi hệ thống.',
      });
    } catch (err) {
      toast.error('Không thể thu hồi khóa API', normalizeApiError(err));
    }
  };

  const tabs: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    {
      id: 'general',
      label: 'Thông tin chung',
      icon: <Building2 className="h-4 w-4" />,
    },
    {
      id: 'security',
      label: 'Bảo mật & Ngưỡng',
      icon: <Shield className="h-4 w-4" />,
    },
    {
      id: 'integrations',
      label: 'Quy tắc tự động & API',
      icon: <KeyRound className="h-4 w-4" />,
    },
    {
      id: 'users',
      label: 'Phân quyền RBAC',
      icon: <Users className="h-4 w-4" />,
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Cài đặt hệ thống
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Cấu hình thông tin tổ chức, ngưỡng bảo mật, quy tắc xử lý tự động và phân quyền thành viên.
          </p>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          role="status"
          className={[
            'flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm',
            banner.type === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300',
          ].join(' ')}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-medium opacity-75 hover:opacity-100 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Tab Navigation */}
      <div
        role="tablist"
        aria-label="Nhóm cài đặt hệ thống"
        className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                if (tab.id === 'users' && activeTab !== 'users') void loadUsers();
                setActiveTab(tab.id);
              }}
              className={[
                'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-all cursor-pointer',
                active
                  ? 'bg-cyan-600 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800',
              ].join(' ')}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Form Container */}
      <form onSubmit={handleSaveSettings} className="space-y-6">
        {/* TAB 1: GENERAL */}
        {activeTab === 'general' && (
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-6 shadow-xs space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Thông tin tổ chức &amp; Vận hành
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Thiết lập định danh đơn vị, múi giờ chuẩn hóa nhật ký và chính sách lưu trữ.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Tên tổ chức
                </label>
                <input
                  type="text"
                  required
                  value={settings.organizationName}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      organizationName: e.target.value,
                    }))
                  }
                  className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-white focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Mã định danh hệ thống (Tenant ID)
                </label>
                <input
                  type="text"
                  value={settings.organizationCode}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      organizationCode: e.target.value,
                    }))
                  }
                  className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm text-slate-900 dark:text-white focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
                />
              </div>

              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <Globe className="h-3.5 w-3.5 text-slate-400" />
                  Múi giờ hệ thống
                </label>
                <select
                  value={settings.timezone}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, timezone: e.target.value }))
                  }
                  className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-white focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
                >
                  <option value="Asia/Ho_Chi_Minh">
                    Asia/Ho_Chi_Minh (GMT+07:00)
                  </option>
                  <option value="Asia/Singapore">
                    Asia/Singapore (GMT+08:00)
                  </option>
                  <option value="Asia/Tokyo">Asia/Tokyo (GMT+09:00)</option>
                  <option value="UTC">UTC (GMT+00:00)</option>
                  <option value="America/New_York">
                    America/New_York (GMT-05:00)
                  </option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Thời gian lưu giữ Audit Log (ngày)
                </label>
                <input
                  type="number"
                  min={30}
                  max={3650}
                  value={settings.auditRetentionDays}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      auditRetentionDays: Number(e.target.value) || 365,
                    }))
                  }
                  className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm text-slate-900 dark:text-white focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
                />
              </div>
            </div>
          </section>
        )}

        {/* TAB 2: SECURITY & THRESHOLDS */}
        {activeTab === 'security' && (
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-6 shadow-xs space-y-6">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Bảo mật &amp; Ngưỡng phản ứng tự động
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Điều chỉnh ngưỡng điểm rủi ro để tự động cách ly tài liệu và chính sách xác thực quản trị.
              </p>
            </div>

            {/* Auto-Quarantine Risk Threshold */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Ngưỡng điểm rủi ro tự động cách ly (Auto-Quarantine)
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Tài liệu có điểm rủi ro từ mức này trở lên sẽ tự động bị cô lập khỏi truy cập thông thường.
                  </p>
                </div>
                <Badge status="critical" size="md">
                  Risk ≥ {settings.autoQuarantineRiskThreshold}/100
                </Badge>
              </div>

              <div className="flex items-center gap-4">
                <input
                  type="range"
                  min={20}
                  max={95}
                  step={5}
                  value={settings.autoQuarantineRiskThreshold}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      autoQuarantineRiskThreshold: Number(e.target.value),
                    }))
                  }
                  className="h-2 flex-1 cursor-pointer accent-cyan-600"
                />
                <input
                  type="number"
                  min={20}
                  max={95}
                  value={settings.autoQuarantineRiskThreshold}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      autoQuarantineRiskThreshold: Math.min(
                        95,
                        Math.max(20, Number(e.target.value) || 60),
                      ),
                    }))
                  }
                  className="h-9 w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-center font-mono text-sm font-bold text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {/* Toggle Controls */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
              {[
                {
                  key: 'require2FA' as const,
                  title: 'Bắt buộc xác thực 2 yếu tố (2FA)',
                  desc: 'Yêu cầu mã OTP/TOTP cho mọi tài khoản Admin và Reviewer khi đăng nhập hoặc thực hiện Safe Recovery.',
                },
                {
                  key: 'requireCisoApproval' as const,
                  title: 'Phê duyệt 2 lớp cho tài liệu Tối mật',
                  desc: 'Các tài liệu gắn nhãn Confidential phải được Trưởng phòng / CISO duyệt trước khi khôi phục ghi đè.',
                },
                {
                  key: 'autoCreateIncidentOnTamper' as const,
                  title: 'Tự động tạo Incident khi sai lệch SHA-256',
                  desc: 'Tự động tạo cảnh báo khẩn cấp và gửi email thông báo ngay khi phát hiện tệp bị chỉnh sửa trái phép.',
                },
                {
                  key: 'autoRecoverOnTamper' as const,
                  title: 'Tự động khôi phục tức thì (Auto-Heal) khi lệch SHA-256',
                  desc: 'Khi TẮT (mặc định): sự cố giữ trạng thái ĐANG MỞ để chủ sở hữu chủ động chọn Khôi phục 1-Click hoặc Chấp nhận bản sửa. Khi BẬT: hệ thống tự ghi đè bản gốc ngay lập tức.',
                },
              ].map((toggle) => {
                const checked = settings[toggle.key];
                return (
                  <div
                    key={toggle.key}
                    className="flex items-center justify-between gap-4 px-4 py-4"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {toggle.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {toggle.desc}
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={checked}
                      onClick={() =>
                        setSettings((s) => ({
                          ...s,
                          [toggle.key]: !s[toggle.key],
                        }))
                      }
                      className={[
                        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer',
                        checked
                          ? 'bg-cyan-600'
                          : 'bg-slate-300 dark:bg-slate-700',
                      ].join(' ')}
                    >
                      <span
                        className={[
                          'inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform',
                          checked ? 'translate-x-6' : 'translate-x-1',
                        ].join(' ')}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* TAB 3: AUTOMATION RULES & API KEYS */}
        {activeTab === 'integrations' && (
          <div className="space-y-6">
            {/* Native Automation Rules Toggle Panel */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-6 shadow-xs space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
                    <Sparkles className="h-4 w-4 text-cyan-500" />
                    Quy tắc bảo vệ &amp; xử lý tự động
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Bật hoặc tắt các tác vụ thông minh chạy nền giúp giám sát tài liệu, cảnh báo sự cố và nhắc hạn hợp đồng.
                  </p>
                </div>
              </div>

              {rulesLoading ? (
                <p className="py-4 text-xs text-slate-500">Đang tải danh sách quy tắc...</p>
              ) : automationRules.length === 0 ? (
                <p className="py-4 text-xs text-slate-500">
                  Các quy tắc bảo vệ mặc định đang hoạt động ổn định.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                  {automationRules.map((rule) => (
                    <div
                      key={rule._id}
                      className="flex items-center justify-between gap-4 px-4 py-3.5"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-medium text-slate-900 dark:text-white">
                          {rule.workflowName.replace(/^DocuGuard\s*[—-]\s*/i, '')}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {rule.description || 'Vận hành tự động theo chính sách an toàn tài liệu.'}
                        </p>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={rule.isActive}
                        disabled={togglingRuleId === rule._id}
                        aria-label={`Bật hoặc tắt ${rule.workflowName}`}
                        onClick={() => void handleToggleRule(rule)}
                        className={[
                          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50',
                          rule.isActive
                            ? 'bg-cyan-600'
                            : 'bg-slate-300 dark:bg-slate-700',
                        ].join(' ')}
                      >
                        <span
                          className={[
                            'inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform',
                            rule.isActive ? 'translate-x-6' : 'translate-x-1',
                          ].join(' ')}
                        />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* API Keys Management */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Quản lý khóa API (API Keys)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Cấp phát và thu hồi khóa xác thực cho tiện ích mở rộng hoặc ứng dụng nội bộ kết nối vào kho tài liệu.
                  </p>
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setGeneratedRawKey(null);
                    setCreateKeyModalOpen(true);
                  }}
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                >
                  Tạo API Key mới
                </Button>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                {apiKeys.map((keyItem) => (
                  <div
                    key={keyItem.id}
                    className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {keyItem.name}
                        </span>
                        <Badge status="active">{keyItem.scope}</Badge>
                      </div>
                      <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        {keyItem.maskedKey} • Tạo ngày {keyItem.createdAt} • Dùng gần nhất: {keyItem.lastUsedAt}
                      </p>
                    </div>

                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRevokeKey(keyItem.id)}
                      leftIcon={<Trash2 className="h-3.5 w-3.5 text-rose-500" />}
                    >
                      Thu hồi
                    </Button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* TAB 4: RBAC USER & ROLE MANAGEMENT */}
        {activeTab === 'users' && (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c111d] p-6 space-y-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                  <UserCog className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Quản lý tài khoản &amp; Phân quyền RBAC
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Tài khoản Google mới mặc định là Viewer. Admin cấp quyền Reviewer hoặc Admin tại đây.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={usersLoading}
                onClick={() => void loadUsers()}
              >
                Làm mới
              </Button>
            </div>

            {usersLoading ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Đang tải danh sách tài khoản...
              </div>
            ) : users.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Chưa có tài khoản nào trong hệ thống.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {users.map((u) => {
                  const isSelf = u.email === currentUser?.email;
                  return (
                    <div
                      key={u.id}
                      className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-white">
                            {u.fullName}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${ROLE_COLORS[u.role] ?? ROLE_COLORS.viewer}`}
                          >
                            {ROLE_LABELS[u.role] ?? u.role}
                          </span>
                          {!u.isActive && (
                            <Badge status="critical" size="sm">
                              Đã khóa
                            </Badge>
                          )}
                          {isSelf && (
                            <span className="rounded bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] text-cyan-600 dark:text-cyan-400">
                              Bạn
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                          {u.email} {u.department ? `• ${u.department}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          aria-label={`Chọn vai trò cho ${u.email}`}
                          disabled={isSelf || updatingUserId === u.id}
                          value={u.role}
                          onChange={(e) =>
                            void handleChangeUserRole(
                              u.id,
                              e.target.value as UserRole,
                            )
                          }
                          className="h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 disabled:opacity-50"
                        >
                          <option value="viewer">Viewer (Chỉ xem)</option>
                          <option value="reviewer">Reviewer (Giám sát &amp; Duyệt)</option>
                          {u.email.toLowerCase() === 'vyltn.23ite@vku.udn.vn' && (
                            <option value="admin">Admin (Toàn quyền)</option>
                          )}
                        </select>

                        <Button
                          type="button"
                          variant={u.isActive ? 'secondary' : 'primary'}
                          size="sm"
                          disabled={isSelf || updatingUserId === u.id}
                          onClick={() => void handleToggleUserActive(u.id)}
                        >
                          {u.isActive ? 'Khóa' : 'Mở khóa'}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Sticky Save Footer */}
        {activeTab !== 'users' && (
          <div className="flex items-center justify-end gap-3 border-t border-slate-200 dark:border-slate-800 pt-4">
            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={saving}
              leftIcon={<Save className="h-4 w-4" />}
            >
              Lưu cấu hình
            </Button>
          </div>
        )}
      </form>

      {/* Create API Key Modal */}
      <Modal
        isOpen={createKeyModalOpen}
        onClose={() => setCreateKeyModalOpen(false)}
        title="Tạo API Key mới"
        description="API Key chỉ hiển thị đầy đủ một lần duy nhất ngay sau khi khởi tạo."
        size="md"
      >
        {generatedRawKey ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-4 w-4" />
                API Key đã được tạo thành công
              </div>
              <code className="block break-all rounded-lg border border-emerald-500/20 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-emerald-300">
                {generatedRawKey}
              </code>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => void navigator.clipboard.writeText(generatedRawKey)}
                leftIcon={<Copy className="h-4 w-4" />}
              >
                Sao chép Key
              </Button>
              <Button
                variant="primary"
                onClick={() => setCreateKeyModalOpen(false)}
              >
                Hoàn tất
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleCreateApiKey} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Tên gợi nhớ
              </label>
              <input
                type="text"
                required
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                placeholder="Ví dụ: SIEM Log Forwarder"
                className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-white focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Phạm vi quyền (Scope)
              </label>
              <select
                value={newKeyScope}
                onChange={(e) =>
                  setNewKeyScope(e.target.value as ApiKeyEntry['scope'])
                }
                className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-white focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
              >
                <option value="read:all">read:all (Chỉ đọc báo cáo)</option>
                <option value="write:vault">
                  write:vault (Tải lên &amp; quét tài liệu)
                </option>
                <option value="admin:soc">
                  admin:soc (Toàn quyền vận hành SOC)
                </option>
              </select>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 dark:border-slate-800 pt-4">
              <Button
                variant="secondary"
                onClick={() => setCreateKeyModalOpen(false)}
              >
                Hủy
              </Button>
              <Button type="submit" variant="primary">
                Khởi tạo Key
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
