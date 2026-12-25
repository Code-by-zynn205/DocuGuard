import {
  AUTH_COOKIE_NAME,
  AUTH_REFRESH_TOKEN_STORAGE_KEY,
  AUTH_ROLE_COOKIE_NAME,
  AUTH_TOKEN_STORAGE_KEY,
  AUTH_USER_STORAGE_KEY,
} from '@/constants';
import { clearApiCache } from '@/lib/api-cache';
import type { UserRole } from '@/types';

let inMemoryToken: string | null = null;
let inMemoryRefreshToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
  if (typeof window === 'undefined') return;
  if (token) window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
  else window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
}

export function getAuthToken(): string | null {
  if (inMemoryToken || typeof window === 'undefined') return inMemoryToken;
  inMemoryToken = window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
  return inMemoryToken;
}

export function setRefreshToken(token: string | null): void {
  inMemoryRefreshToken = token;
  if (typeof window === 'undefined') return;
  if (token) window.localStorage.setItem(AUTH_REFRESH_TOKEN_STORAGE_KEY, token);
  else window.localStorage.removeItem(AUTH_REFRESH_TOKEN_STORAGE_KEY);
}

export function getRefreshToken(): string | null {
  if (inMemoryRefreshToken || typeof window === 'undefined') return inMemoryRefreshToken;
  inMemoryRefreshToken = window.localStorage.getItem(AUTH_REFRESH_TOKEN_STORAGE_KEY);
  return inMemoryRefreshToken;
}

export function clearAuthToken(): void {
  setAuthToken(null);
  setRefreshToken(null);
}

export interface AuthSessionUser {
  _id: string;
  email: string;
  fullName: string;
  role: UserRole;
  department: string;
  title: string;
}

export const AUTH_CHANGE_EVENT = 'docuguard:auth-change';
export const DOCUGUARD_SYNC_EVENT = 'docuguard:data-sync';

export function emitDataSync(reason = 'update'): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DOCUGUARD_SYNC_EVENT, { detail: { reason, at: Date.now() } }));
  }
}

const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24; // 24 giờ

export function setAuthSession(
  token: string,
  user: AuthSessionUser,
  refreshToken?: string | null,
): void {
  const previousUser = getAuthUser();
  if (previousUser?._id && previousUser._id !== user._id) {
    // Đổi sang tài khoản khác -> xóa sạch toàn bộ cache API của tài khoản cũ
    clearApiCache();
  }

  setAuthToken(token);
  if (refreshToken !== undefined) {
    setRefreshToken(refreshToken);
  }

  if (typeof window !== 'undefined') {
    window.localStorage.setItem(AUTH_USER_STORAGE_KEY, JSON.stringify(user));
    document.cookie = `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}; path=/; max-age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax`;
    document.cookie = `${AUTH_ROLE_COOKIE_NAME}=${encodeURIComponent(user.role)}; path=/; max-age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax`;
    window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
  }
}

export function getAuthUser(): AuthSessionUser | null {
  if (typeof window === 'undefined') return null;
  const raw = window.localStorage.getItem(AUTH_USER_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthSessionUser;
  } catch {
    return null;
  }
}

export function clearAuthSession(): void {
  clearApiCache();
  clearAuthToken();

  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(AUTH_USER_STORAGE_KEY);
    document.cookie = `${AUTH_COOKIE_NAME}=; path=/; max-age=0; SameSite=Lax`;
    document.cookie = `${AUTH_ROLE_COOKIE_NAME}=; path=/; max-age=0; SameSite=Lax`;
    window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
  }
}

export function getUserInitials(fullName?: string): string {
  if (!fullName) return 'DG';
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
