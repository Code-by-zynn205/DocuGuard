/**
 * constants/index.ts
 *
 * Hằng số dùng trong frontend DocuGuard.
 * Bao gồm ROUTES, NAV_ITEMS và bảng ánh xạ màu sắc Cybersecurity SaaS (Tailwind CSS v4).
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
    allowedRoles: ['admin', 'reviewer', 'auditor'],
  },
  {
    label: 'Cảnh báo & Sự cố',
    href: ROUTES.INCIDENTS,
    icon: 'AlertTriangle',
    description: 'Xử lý cảnh báo chỉnh sửa trái phép & quá hạn',
    section: 'security',
    allowedRoles: ['admin', 'reviewer', 'auditor'],
  },
  {
    label: 'Khôi phục dữ liệu',
    href: ROUTES.RECOVERY,
    icon: 'RotateCcw',
    description: 'Khôi phục bản gốc an toàn & duyệt qua Email',
    section: 'security',
    allowedRoles: ['admin', 'reviewer', 'auditor'],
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
    description: 'Lịch sử thao tác và kiểm toán hệ thống',
    section: 'operations',
    allowedRoles: ['admin', 'reviewer', 'auditor'],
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
// CYBERSECURITY SAAS STATUS & SEVERITY COLORS (Tailwind v4)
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

/**
 * Ánh xạ màu sắc trạng thái theo phong cách Cybersecurity SaaS hiện đại:
 * Nền bán trong suốt, viền sắc nét, độ tương phản cao trên cả Light & Dark mode.
 */
export const STATUS_COLORS: Record<StatusColorKey, string> = {
  // Health Status — Muted Eye-Friendly Tones (Zero Neon Glare)
  healthy:
    'bg-[#E6F2EC] dark:bg-[#1E332A] text-[#21634A] dark:text-[#86CFAF] border border-[#C2DFD0] dark:border-[#2E4D40]',
  warning:
    'bg-[#F7EFE0] dark:bg-[#332A1D] text-[#8F5312] dark:text-[#E2B474] border border-[#E6D4B2] dark:border-[#4F402A]',
  critical:
    'bg-[#F7E7E9] dark:bg-[#362125] text-[#9E3542] dark:text-[#E2939D] border border-[#E5C2C7] dark:border-[#523238]',
  unknown:
    'bg-[#EAE7E0] dark:bg-[#2A2D33] text-[#57534E] dark:text-[#A8A49B] border border-[#D8D4CA] dark:border-[#3D424D]',

  // Integrity Status
  intact:
    'bg-[#E6F2EC] dark:bg-[#1E332A] text-[#21634A] dark:text-[#86CFAF] border border-[#C2DFD0] dark:border-[#2E4D40]',
  tampered:
    'bg-[#F7E7E9] dark:bg-[#362125] text-[#9E3542] dark:text-[#E2939D] border border-[#E5C2C7] dark:border-[#523238]',
  missing:
    'bg-[#F7E7E9] dark:bg-[#362125] text-[#9E3542] dark:text-[#E2939D] border border-[#E5C2C7] dark:border-[#523238]',

  // Document Status
  active:
    'bg-[#E6EEF6] dark:bg-[#222D3D] text-[#2E4A73] dark:text-[#96B8E5] border border-[#C6D6E8] dark:border-[#33445C]',
  archived:
    'bg-[#EAE7E0] dark:bg-[#2A2D33] text-[#57534E] dark:text-[#A8A49B] border border-[#D8D4CA] dark:border-[#3D424D]',
  deleted:
    'bg-[#EAE7E0] dark:bg-[#2A2D33] text-[#78716C] dark:text-[#8F8B82] border border-[#D8D4CA] dark:border-[#3D424D]',

  // Incident Status
  open:
    'bg-[#F7EFE0] dark:bg-[#332A1D] text-[#8F5312] dark:text-[#E2B474] border border-[#E6D4B2] dark:border-[#4F402A]',
  in_progress:
    'bg-[#E6EEF6] dark:bg-[#222D3D] text-[#2E4A73] dark:text-[#96B8E5] border border-[#C6D6E8] dark:border-[#33445C]',
  resolved:
    'bg-[#E6F2EC] dark:bg-[#1E332A] text-[#21634A] dark:text-[#86CFAF] border border-[#C2DFD0] dark:border-[#2E4D40]',
  closed:
    'bg-[#EAE7E0] dark:bg-[#2A2D33] text-[#57534E] dark:text-[#A8A49B] border border-[#D8D4CA] dark:border-[#3D424D]',

  // Recovery Status
  pending_approval:
    'bg-[#F7EFE0] dark:bg-[#332A1D] text-[#8F5312] dark:text-[#E2B474] border border-[#E6D4B2] dark:border-[#4F402A]',
  approved:
    'bg-[#E6EEF6] dark:bg-[#222D3D] text-[#2E4A73] dark:text-[#96B8E5] border border-[#C6D6E8] dark:border-[#33445C]',
  rejected:
    'bg-[#F7E7E9] dark:bg-[#362125] text-[#9E3542] dark:text-[#E2939D] border border-[#E5C2C7] dark:border-[#523238]',
  executing:
    'bg-[#EAE9F5] dark:bg-[#272638] text-[#45417A] dark:text-[#ABA7DC] border border-[#CECCE6] dark:border-[#3D3B57]',
  completed:
    'bg-[#E6F2EC] dark:bg-[#1E332A] text-[#21634A] dark:text-[#86CFAF] border border-[#C2DFD0] dark:border-[#2E4D40]',
  failed:
    'bg-[#F7E7E9] dark:bg-[#362125] text-[#9E3542] dark:text-[#E2939D] border border-[#E5C2C7] dark:border-[#523238]',

  // Automation Workflow & Audit Status
  idle:
    'bg-[#EAE7E0] dark:bg-[#2A2D33] text-[#57534E] dark:text-[#A8A49B] border border-[#D8D4CA] dark:border-[#3D424D]',
  running:
    'bg-[#E6EEF6] dark:bg-[#222D3D] text-[#2E4A73] dark:text-[#96B8E5] border border-[#C6D6E8] dark:border-[#33445C]',
  success:
    'bg-[#E6F2EC] dark:bg-[#1E332A] text-[#21634A] dark:text-[#86CFAF] border border-[#C2DFD0] dark:border-[#2E4D40]',
  stuck:
    'bg-[#F7EBE0] dark:bg-[#36271C] text-[#9A4E1A] dark:text-[#E2A578] border border-[#E8CEB8] dark:border-[#523B2A]',
  retrying:
    'bg-[#EAE9F5] dark:bg-[#272638] text-[#45417A] dark:text-[#ABA7DC] border border-[#CECCE6] dark:border-[#3D3B57]',
  failure:
    'bg-[#F7E7E9] dark:bg-[#362125] text-[#9E3542] dark:text-[#E2939D] border border-[#E5C2C7] dark:border-[#523238]',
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
  healthy: 'bg-[#2E7D5E]',
  warning: 'bg-[#B87323]',
  critical: 'bg-[#B84A58]',
  unknown: 'bg-[#8A857C]',
  intact: 'bg-[#2E7D5E]',
  tampered: 'bg-[#B84A58]',
  missing: 'bg-[#B84A58]',
  active: 'bg-[#3F6396]',
  archived: 'bg-[#8A857C]',
  deleted: 'bg-[#8A857C]',
  open: 'bg-[#B87323]',
  in_progress: 'bg-[#3F6396]',
  resolved: 'bg-[#2E7D5E]',
  closed: 'bg-[#8A857C]',
  pending_approval: 'bg-[#B87323]',
  approved: 'bg-[#3F6396]',
  rejected: 'bg-[#B84A58]',
  executing: 'bg-[#5B5696]',
  completed: 'bg-[#2E7D5E]',
  failed: 'bg-[#B84A58]',
  idle: 'bg-[#8A857C]',
  running: 'bg-[#3F6396]',
  success: 'bg-[#2E7D5E]',
  stuck: 'bg-[#B5652E]',
  retrying: 'bg-[#5B5696]',
  failure: 'bg-[#B84A58]',
} as const;

/**
 * Ánh xạ màu sắc mức độ nghiêm trọng sự cố — dịu mắt, rõ ràng.
 */
export const SEVERITY_COLORS: Record<IncidentSeverity, string> = {
  low: 'bg-[#E6EEF6] dark:bg-[#222D3D] text-[#2E4A73] dark:text-[#96B8E5] border border-[#C6D6E8] dark:border-[#33445C]',
  medium:
    'bg-[#F7EFE0] dark:bg-[#332A1D] text-[#8F5312] dark:text-[#E2B474] border border-[#E6D4B2] dark:border-[#4F402A]',
  high: 'bg-[#F7EBE0] dark:bg-[#36271C] text-[#9A4E1A] dark:text-[#E2A578] border border-[#E8CEB8] dark:border-[#523B2A]',
  critical:
    'bg-[#F7E7E9] dark:bg-[#362125] text-[#9E3542] dark:text-[#E2939D] border border-[#E5C2C7] dark:border-[#523238]',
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
export const AUTH_USER_STORAGE_KEY = 'docuguard_user';
export const AUTH_COOKIE_NAME = 'docuguard_token';
export const AUTH_ROLE_COOKIE_NAME = 'docuguard_role';

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  auditor: 'Auditor',
  reviewer: 'Reviewer',
  viewer: 'Viewer',
};

export const ROLE_COLORS: Record<UserRole, string> = {
  admin:
    'bg-[#F7E7E9] dark:bg-[#362125] text-[#9E3542] dark:text-[#E2939D] border border-[#E5C2C7] dark:border-[#523238]',
  auditor:
    'bg-[#EAE9F5] dark:bg-[#272638] text-[#45417A] dark:text-[#ABA7DC] border border-[#CECCE6] dark:border-[#3D3B57]',
  reviewer:
    'bg-[#E6EEF6] dark:bg-[#222D3D] text-[#2E4A73] dark:text-[#96B8E5] border border-[#C6D6E8] dark:border-[#33445C]',
  viewer:
    'bg-[#EAE7E0] dark:bg-[#2A2D33] text-[#57534E] dark:text-[#A8A49B] border border-[#D8D4CA] dark:border-[#3D424D]',
};
