'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { NAV_ITEMS } from '@/constants';
import { apiClient, getAuthToken } from '@/lib/api';
import {
  AUTH_CHANGE_EVENT,
  clearAuthSession,
  getAuthUser,
  setAuthSession,
  type AuthSessionUser,
} from '@/lib/auth';
import type { UserRole } from '@/types';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

export interface AuthContextValue {
  user: AuthSessionUser | null;
  status: AuthStatus;
  refreshProfile: () => Promise<void>;
}

interface ProfileResponse {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  department?: string;
}

export function getRoleTitle(role: UserRole): string {
  if (role === 'admin') return 'Quản trị bảo mật';
  if (role === 'reviewer' || role === 'auditor') return 'Kiểm duyệt viên';
  return 'Thành viên';
}

export function canRoleAccessPath(role: UserRole, pathname: string): boolean {
  const matchedNav = NAV_ITEMS.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );
  if (!matchedNav || !matchedNav.allowedRoles) {
    return true;
  }
  return matchedNav.allowedRoles.includes(role);
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthSessionUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  const verifiedTokenRef = useRef<string | null>(null);
  const inFlightVerifyRef = useRef<Promise<void> | null>(null);
  const inFlightTokenRef = useRef<string | null>(null);
  const requestEpochRef = useRef<number>(0);
  const suppressAuthEventRef = useRef<boolean>(false);
  const statusRef = useRef<AuthStatus>('loading');
  const userRef = useRef<AuthSessionUser | null>(null);
  const mountedRef = useRef<boolean>(true);

  const commitState = useCallback(
    (nextStatus: AuthStatus, nextUser: AuthSessionUser | null) => {
      statusRef.current = nextStatus;
      userRef.current = nextUser;
      if (!mountedRef.current) return;
      setStatus(nextStatus);
      setUser(nextUser);
    },
    [],
  );

  const verifyProfile = useCallback(
    async (options?: { force?: boolean; silent?: boolean }): Promise<void> => {
      const token = getAuthToken();
      if (!token) {
        requestEpochRef.current += 1;
        verifiedTokenRef.current = null;
        inFlightTokenRef.current = null;
        commitState('unauthenticated', null);
        return;
      }

      if (
        !options?.force &&
        verifiedTokenRef.current === token &&
        statusRef.current === 'authenticated'
      ) {
        return;
      }

      if (
        !options?.force &&
        inFlightVerifyRef.current &&
        inFlightTokenRef.current === token
      ) {
        return inFlightVerifyRef.current;
      }

      if (!options?.silent && statusRef.current !== 'authenticated') {
        statusRef.current = 'loading';
        if (mountedRef.current) {
          setStatus('loading');
        }
      }

      const epoch = ++requestEpochRef.current;
      inFlightTokenRef.current = token;

      const task = (async () => {
        try {
          const res = await apiClient.get<ProfileResponse>('/auth/profile', {
            mockFallback: false,
          });
          if (!mountedRef.current || requestEpochRef.current !== epoch) return;

          const profile = res.data;
          if (!profile || !profile.role) {
            throw new Error('Hồ sơ phiên đăng nhập không hợp lệ.');
          }

          // Không khôi phục phiên nếu người dùng vừa đăng xuất trong lúc chờ phản hồi
          const activeToken = getAuthToken();
          if (!activeToken) {
            verifiedTokenRef.current = null;
            commitState('unauthenticated', null);
            return;
          }

          const syncedUser: AuthSessionUser = {
            _id: profile.id,
            email: profile.email,
            fullName: profile.fullName,
            role: profile.role,
            department: profile.department ?? 'Không gian làm việc DocuGuard',
            title: getRoleTitle(profile.role),
          };

          verifiedTokenRef.current = activeToken;

          suppressAuthEventRef.current = true;
          try {
            setAuthSession(activeToken, syncedUser);
          } finally {
            suppressAuthEventRef.current = false;
          }

          commitState('authenticated', syncedUser);
        } catch {
          if (!mountedRef.current || requestEpochRef.current !== epoch) return;
          verifiedTokenRef.current = null;

          suppressAuthEventRef.current = true;
          try {
            clearAuthSession();
          } finally {
            suppressAuthEventRef.current = false;
          }

          commitState('unauthenticated', null);
        }
      })();

      inFlightVerifyRef.current = task;
      try {
        await task;
      } finally {
        if (requestEpochRef.current === epoch) {
          inFlightVerifyRef.current = null;
          inFlightTokenRef.current = null;
        }
      }
    },
    [commitState],
  );

  const refreshProfile = useCallback(async () => {
    await verifyProfile({
      force: true,
      silent: statusRef.current === 'authenticated',
    });
  }, [verifyProfile]);

  useEffect(() => {
    mountedRef.current = true;

    // Xác thực 1 lần khi mở ứng dụng (bất đồng bộ qua microtask để tránh cascading render)
    const initialTimer = window.setTimeout(() => {
      if (mountedRef.current) {
        void verifyProfile();
      }
    }, 0);

    const handleAuthChange = () => {
      if (!mountedRef.current || suppressAuthEventRef.current) return;

      const currentToken = getAuthToken();
      if (!currentToken) {
        requestEpochRef.current += 1;
        verifiedTokenRef.current = null;
        inFlightTokenRef.current = null;
        commitState('unauthenticated', null);
        return;
      }

      if (verifiedTokenRef.current === currentToken) {
        return;
      }

      const storedUser = getAuthUser();
      const isSameAuthenticatedSession =
        statusRef.current === 'authenticated' &&
        Boolean(userRef.current) &&
        Boolean(storedUser) &&
        storedUser?._id === userRef.current?._id;

      if (isSameAuthenticatedSession) {
        // Silent JWT Refresh chỉ xoay vòng accessToken của cùng 1 phiên -> giữ nguyên khung ứng dụng không chớp
        verifiedTokenRef.current = currentToken;
        return;
      }

      // Đăng nhập mới hoặc chuyển sang tài khoản khác -> vô hiệu hóa yêu cầu cũ & xác thực lại /auth/profile
      requestEpochRef.current += 1;
      verifiedTokenRef.current = null;
      statusRef.current = 'loading';
      setStatus('loading');
      void verifyProfile({ force: true, silent: false });
    };

    window.addEventListener(AUTH_CHANGE_EVENT, handleAuthChange);

    return () => {
      mountedRef.current = false;
      window.clearTimeout(initialTimer);
      window.removeEventListener(AUTH_CHANGE_EVENT, handleAuthChange);
    };
  }, [verifyProfile, commitState]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      refreshProfile,
    }),
    [user, status, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

const FALLBACK_AUTH: AuthContextValue = {
  user: null,
  status: 'unauthenticated',
  refreshProfile: async () => {},
};

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  return context ?? FALLBACK_AUTH;
}
