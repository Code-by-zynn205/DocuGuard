/**
 * constants/index.ts
 *
 * Hằng số dùng trong frontend DocuGuard.
 * Bao gồm ROUTES, NAV_ITEMS và bảng ánh xạ màu sắc Warm Matte Paper Semantic Tokens (Tailwind CSS v4).
 */

import type {
  DocumentCategory,
  DocumentStatus,
  HealthStatus,
  IncidentSeverity,
  IncidentStatus,
  IntegrityStatus,
  RecoveryStatus,
  UserRole,
  WorkflowExecutionStatus,
} from '@/types';

// ─────────────────────────────────────────────────────────────
// ROUTE PATHS
// ─────────────────────────────────────────────────────────────

export const ROUTES = {
  HOME: '/',
  LOGIN: '/login',
  DASHBOARD: '/dashboard',
  DOCUMENTS: '/documents',
  AI_CHAT: '/ai-chat',
  HEALTH_SCANNER: '/health-scanner',
  INCIDENTS: '/incidents',
  RECOVERY: '/recovery',
  AUDIT_LOGS: '/audit-logs',
  AUTOMATION: '/automation',
  DRIVE_CLIPPER: '/drive-clipper',
  SETTINGS: '/settings',
} as const;

export type AppRoute = (typeof ROUTES)[keyof typeof ROUTES];

// ─────────────────────────────────────────────────────────────
// NAVIGATION MENU (kèm icon name tương thích lucide-react)
// ─────────────────────────────────────────────────────────────

export interface NavItem {
  label: string;
  href: AppRoute;
  icon: string;
  description: string;
  section: 'overview' | 'security' | 'operations';
  allowedRoles?: readonly UserRole[];
}

export const NAV_ITEMS: readonly NavItem[] = [
  {
    label: 'Tổng quan',
    href: ROUTES.DASHBOARD,
    icon: 'LayoutDashboard',
    description: 'Tổng quan tình trạng tài liệu & bảo mật',
    section: 'overview',
  },
  {
    label: 'Kho tài liệu',
    href: ROUTES.DOCUMENTS,
    icon: 'FileText',
    description: 'Lưu trữ, xem, phân loại AI & kiểm toán tài liệu',
    section: 'overview',
  },
  {
    label: 'Trợ lý AI',
    href: ROUTES.AI_CHAT,
    icon: 'MessagesSquare',
    description: 'Hỏi đáp thông minh trên tài liệu của bạn',
    section: 'overview',
  },
  {
    label: 'Kiểm tra an toàn',
    href: ROUTES.HEALTH_SCANNER,
    icon: 'ShieldCheck',
    description: 'Quét toàn vẹn tệp & theo dõi hạn hợp đồng',
    section: 'security',
  },
  {
    label: 'Cảnh báo & Sự cố',
    href: ROUTES.INCIDENTS,
    icon: 'AlertTriangle',
    description: 'Xử lý cảnh báo chỉnh sửa trái phép & quá hạn',
    section: 'security',
  },
  {
    label: 'Khôi phục dữ liệu',
    href: ROUTES.RECOVERY,
    icon: 'RotateCcw',
    description: 'Khôi phục bản gốc an toàn & duyệt qua Email',
    section: 'security',
  },
  {
    label: 'Google Drive & Lưu web',
    href: ROUTES.DRIVE_CLIPPER,
    icon: 'Cloud',
    description: 'Đồng bộ Google Drive & lưu nội dung web thông minh',
    section: 'operations',
  },
  {
    label: 'Nhật ký hoạt động',
    href: ROUTES.AUDIT_LOGS,
    icon: 'ScrollText',
    description: 'Lịch sử thao tác và kiểm toán tài liệu của bạn',
    section: 'operations',
  },
  {
    label: 'Cài đặt',
    href: ROUTES.SETTINGS,
    icon: 'Settings',
    description: 'Quy tắc tự động, bảo mật & phân quyền',
    section: 'operations',
    allowedRoles: ['admin'],
  },
] as const;

// ─────────────────────────────────────────────────────────────
// SEMANTIC STATUS & SEVERITY COLORS (Warm Matte Paper Tokens)
// ─────────────────────────────────────────────────────────────

export type StatusColorKey =
  | HealthStatus
  | IntegrityStatus
  | DocumentStatus
  | IncidentStatus
  | RecoveryStatus
  | WorkflowExecutionStatus
  | 'success'
  | 'failure';

const TONE_SUCCESS =
  'bg-success-soft text-success-text border border-success-border';
const TONE_WARNING =
  'bg-warning-soft text-warning-text border border-warning-border';
const TONE_DANGER =
  'bg-danger-soft text-danger-text border border-danger-border';
const TONE_BRAND =
  'bg-brand-soft text-brand-text border border-brand-border';
const TONE_MUTED =
  'bg-surface-muted text-ink-secondary border border-border-subtle';
const TONE_HIGH =
  'bg-high-soft text-high-text border border-high-border';
const TONE_PROCESS =
  'bg-process-soft text-process-text border border-process-border';

/**
 * Ánh xạ màu sắc trạng thái theo hệ Semantic Tokens Warm Matte Paper:
 * Nền mềm dịu mắt, viền rõ nét, độ tương phản đạt WCAG AA trên cả Light & Dark Mode.
 */
export const STATUS_COLORS: Record<StatusColorKey, string> = {
  // Health Status
  healthy: TONE_SUCCESS,
  warning: TONE_WARNING,
  critical: TONE_DANGER,
  unknown: TONE_MUTED,

  // Integrity Status
  intact: TONE_SUCCESS,
  tampered: TONE_DANGER,
  missing: TONE_DANGER,

  // Document Status
  active: TONE_BRAND,
  archived: TONE_MUTED,
  deleted: 'bg-surface-muted text-ink-muted border border-border-subtle',

  // Incident Status
  open: TONE_WARNING,
  in_progress: TONE_BRAND,
  resolved: TONE_SUCCESS,
  closed: TONE_MUTED,

  // Recovery Status
  pending_approval: TONE_WARNING,
  approved: TONE_BRAND,
  rejected: TONE_DANGER,
  executing: TONE_PROCESS,
  completed: TONE_SUCCESS,
  failed: TONE_DANGER,

  // Automation Workflow & Audit Status
  idle: TONE_MUTED,
  running: TONE_BRAND,
  success: TONE_SUCCESS,
  stuck: TONE_HIGH,
  retrying: TONE_PROCESS,
  failure: TONE_DANGER,
} as const;

/** Tương thích ngược với docs/FRONTEND_GUIDE.md */
export const HEALTH_STATUS_COLORS: Record<HealthStatus, string> = {
  healthy: STATUS_COLORS.healthy,
  warning: STATUS_COLORS.warning,
  critical: STATUS_COLORS.critical,
  unknown: STATUS_COLORS.unknown,
} as const;

/**
 * Màu chấm tròn (indicator dot) dịu mắt đi kèm badge trạng thái.
 */
export const STATUS_DOT_COLORS: Record<StatusColorKey, string> = {
  healthy: 'bg-success-dot',
  warning: 'bg-warning-dot',
  critical: 'bg-danger-dot',
  unknown: 'bg-ink-muted',
  intact: 'bg-success-dot',
  tampered: 'bg-danger-dot',
  missing: 'bg-danger-dot',
  active: 'bg-brand',
  archived: 'bg-ink-muted',
  deleted: 'bg-ink-muted',
  open: 'bg-warning-dot',
  in_progress: 'bg-brand',
  resolved: 'bg-success-dot',
  closed: 'bg-ink-muted',
  pending_approval: 'bg-warning-dot',
  approved: 'bg-brand',
  rejected: 'bg-danger-dot',
  executing: 'bg-process-dot',
  completed: 'bg-success-dot',
  failed: 'bg-danger-dot',
  idle: 'bg-ink-muted',
  running: 'bg-brand',
  success: 'bg-success-dot',
  stuck: 'bg-high-dot',
  retrying: 'bg-process-dot',
  failure: 'bg-danger-dot',
} as const;

/**
 * Ánh xạ màu sắc mức độ nghiêm trọng sự cố — dịu mắt, rõ ràng.
 */
export const SEVERITY_COLORS: Record<IncidentSeverity, string> = {
  low: TONE_BRAND,
  medium: TONE_WARNING,
  high: TONE_HIGH,
  critical: TONE_DANGER,
} as const;

// ─────────────────────────────────────────────────────────────
// NHÃN HIỂN THỊ TIẾNG VIỆT (UI LABELS)
// ─────────────────────────────────────────────────────────────

export const STATUS_LABELS: Record<StatusColorKey, string> = {
  healthy: 'Khỏe mạnh',
  warning: 'Cảnh báo',
  critical: 'Nguy hiểm',
  unknown: 'Chưa rõ',
  intact: 'Nguyên vẹn',
  tampered: 'Bị chỉnh sửa',
  missing: 'Thất lạc',
  active: 'Đang hoạt động',
  archived: 'Lưu trữ',
  deleted: 'Đã xóa',
  open: 'Đang mở',
  in_progress: 'Đang xử lý',
  resolved: 'Đã khắc phục',
  closed: 'Đã đóng',
  pending_approval: 'Chờ phê duyệt',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
  executing: 'Đang khôi phục',
  completed: 'Hoàn tất',
  failed: 'Thất bại',
  idle: 'Chờ kích hoạt',
  running: 'Đang chạy',
  success: 'Thành công',
  stuck: 'Bị kẹt',
  retrying: 'Đang thử lại',
  failure: 'Thất bại',
} as const;

export const SEVERITY_LABELS: Record<IncidentSeverity, string> = {
  low: 'Thấp',
  medium: 'Trung bình',
  high: 'Cao',
  critical: 'Nghiêm trọng',
} as const;

export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  contract: 'Hợp đồng',
  financial: 'Tài chính',
  hr: 'Nhân sự',
  legal: 'Pháp chế',
  technical: 'Kỹ thuật',
  operational: 'Vận hành',
  other: 'Khác',
} as const;

// ─────────────────────────────────────────────────────────────
// CẤU HÌNH PHÂN TRANG & AUTH
// ─────────────────────────────────────────────────────────────

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
export const AUTH_TOKEN_STORAGE_KEY = 'docuguard_access_token';
export const AUTH_REFRESH_TOKEN_STORAGE_KEY = 'docuguard_refresh_token';
export const AUTH_USER_STORAGE_KEY = 'docuguard_user';
export const AUTH_COOKIE_NAME = 'docuguard_token';
export const AUTH_ROLE_COOKIE_NAME = 'docuguard_role';

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Quản trị',
  auditor: 'Kiểm toán',
  reviewer: 'Kiểm duyệt',
  viewer: 'Thành viên',
};

export const ROLE_COLORS: Record<UserRole, string> = {
  admin: TONE_DANGER,
  auditor: TONE_PROCESS,
  reviewer: TONE_BRAND,
  viewer: TONE_MUTED,
};
