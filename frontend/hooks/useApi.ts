/**
 * hooks/useApi.ts
 *
 * Custom React Hook quản lý gọi API GET từ Client Component.
 * Tích hợp In-Memory SWR Cache (cô lập tuyệt đối theo tài khoản), In-Flight Deduplication,
 * phân tách `loading` (tải lần đầu) với `isRefreshing` (cập nhật nền không nháy skeleton),
 * và tự động xóa sạch cache khi đăng xuất / đổi tài khoản.
 */

'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  apiClient,
  normalizeApiError,
  type QueryParamValue,
} from '@/lib/api';
import {
  clearApiCache,
  deleteApiInFlight,
  getApiCacheEntry,
  getApiCacheEpoch,
  getApiInFlight,
  setApiCacheEntry,
  setApiInFlight,
  subscribeApiCacheClear,
  subscribeApiCacheKey,
  type ApiInFlightEntry,
} from '@/lib/api-cache';
import {
  AUTH_CHANGE_EVENT,
  getAuthToken,
  getAuthUser,
} from '@/lib/auth';

export { clearApiCache } from '@/lib/api-cache';

const DEFAULT_STALE_TIME_MS = 20_000;
const FORCED_DEDUP_WINDOW_MS = 250;
const SERVER_AUTH_SCOPE = 'anon:none';

let authListenerBound = false;
let lastObservedUserId: string | null = null;

function ensureAuthCacheGuard(): void {
  if (authListenerBound || typeof window === 'undefined') return;
  authListenerBound = true;
  lastObservedUserId = getAuthUser()?._id ?? null;

  window.addEventListener(AUTH_CHANGE_EVENT, () => {
    const token = getAuthToken();
    const nextUserId = getAuthUser()?._id ?? null;
    if (!token || (lastObservedUserId && nextUserId !== lastObservedUserId)) {
      clearApiCache();
    }
    lastObservedUserId = nextUserId;
  });
}

function buildAuthScope(overrideToken?: string): string {
  if (typeof window === 'undefined') return SERVER_AUTH_SCOPE;
  const userId = getAuthUser()?._id ?? 'anon';
  const activeToken = overrideToken ?? getAuthToken();
  const tokenTail = activeToken ? activeToken.slice(-16) : 'none';
  return `${userId}:${tokenTail}`;
}

function extractUserIdFromScope(scope: string): string {
  const sepIndex = scope.indexOf(':');
  return sepIndex === -1 ? scope : scope.slice(0, sepIndex);
}

function subscribeAuthChange(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(AUTH_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener(AUTH_CHANGE_EVENT, callback);
  };
}

export interface UseApiOptions<T> {
  /** Bật/tắt tự động gọi API khi mount hoặc dependencies thay đổi (mặc định: true) */
  enabled?: boolean;
  /** Dữ liệu khởi tạo trước khi có response */
  initialData?: T | null;
  /** Query parameters nối vào URL */
  params?: Record<string, QueryParamValue>;
  /** Bearer token ghi đè cho request này */
  token?: string;
  /** Giữ tương thích ngược chữ ký tham số (luôn dùng dữ liệu thật) */
  mockFallback?: boolean;
  /** Timeout cho request tính theo ms */
  timeoutMs?: number;
  /** Thời gian coi cache là còn mới (mặc định 20.000ms) */
  staleTimeMs?: number;
  /** Callback chạy khi fetch thành công */
  onSuccess?: (data: T) => void;
  /** Callback chạy khi fetch thất bại */
  onError?: (error: string) => void;
}

export interface UseApiResult<T> {
  data: T | null;
  loading: boolean;
  isRefreshing: boolean;
  error: string | null;
  isMock: boolean;
  refetch: () => Promise<T | null>;
}

/**
 * Custom hook fetch dữ liệu type-safe với SWR cache, in-flight dedup và chống chớp skeleton.
 */
export function useApi<T>(
  path: string | null,
  options: UseApiOptions<T> = {},
): UseApiResult<T> {
  const {
    enabled = true,
    initialData = null,
    params,
    token,
    mockFallback = false,
    timeoutMs,
    staleTimeMs = DEFAULT_STALE_TIME_MS,
    onSuccess,
    onError,
  } = options;

  const paramsKey = JSON.stringify(params ?? {});
  const authScope = useSyncExternalStore(
    subscribeAuthChange,
    () => buildAuthScope(token),
    () => SERVER_AUTH_SCOPE,
  );
  const resourceKey = path
    ? `${path}|${paramsKey}|${mockFallback ? 'm1' : 'm0'}`
    : null;
  const cacheKey = useMemo(
    () => (resourceKey ? `${authScope}|${resourceKey}` : null),
    [authScope, resourceKey],
  );

  const initialCached = cacheKey ? getApiCacheEntry<T>(cacheKey) : undefined;

  const [data, setData] = useState<T | null>(
    initialCached ? initialCached.data : initialData,
  );
  const [loading, setLoading] = useState<boolean>(
    Boolean(path && enabled && !initialCached),
  );
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isMock, setIsMock] = useState<boolean>(
    initialCached ? initialCached.isMock : false,
  );

  const mountedRef = useRef(true);
  const initialDataRef = useRef<T | null>(initialData);
  const currentKeyRef = useRef<string | null>(cacheKey);
  const hadAuthenticatedScopeRef = useRef<boolean>(
    authScope !== SERVER_AUTH_SCOPE,
  );
  const lastLoadedMetaRef = useRef<{
    userId: string;
    resourceKey: string;
  } | null>(
    initialCached && resourceKey
      ? { userId: extractUserIdFromScope(authScope), resourceKey }
      : null,
  );
  const activeInFlightRef = useRef<{
    key: string;
    entry: ApiInFlightEntry<T>;
  } | null>(null);
  const callbacksRef = useRef({ onSuccess, onError });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    initialDataRef.current = initialData;
  }, [initialData]);

  useEffect(() => {
    callbacksRef.current = { onSuccess, onError };
  }, [onSuccess, onError]);

  const releaseSubscription = useCallback(() => {
    const active = activeInFlightRef.current;
    if (!active) return;
    activeInFlightRef.current = null;

    active.entry.subscribers = Math.max(0, active.entry.subscribers - 1);
    if (active.entry.subscribers === 0) {
      active.entry.controller.abort();
      deleteApiInFlight(active.key, active.entry);
    }
  }, []);

  const executeFetch = useCallback(
    async (opts?: { force?: boolean }): Promise<T | null> => {
      if (!path || !cacheKey || !resourceKey) {
        return null;
      }

      ensureAuthCacheGuard();
      const targetKey = cacheKey;
      const targetUserId = extractUserIdFromScope(authScope);
      const isForced = Boolean(opts?.force);
      const cached = getApiCacheEntry<T>(targetKey);
      const sameUserSameResource =
        lastLoadedMetaRef.current !== null &&
        lastLoadedMetaRef.current.userId === targetUserId &&
        targetUserId !== 'anon' &&
        lastLoadedMetaRef.current.resourceKey === resourceKey;
      const hasDisplayableData = Boolean(cached) || sameUserSameResource;

      if (cached && mountedRef.current) {
        setData(cached.data);
        setIsMock(cached.isMock);
        lastLoadedMetaRef.current = { userId: targetUserId, resourceKey };
      }

      if (mountedRef.current) {
        setError(null);
        if (hasDisplayableData) {
          setLoading(false);
          setIsRefreshing(true);
        } else {
          setLoading(true);
          setIsRefreshing(false);
        }
      }

      // Kiểm tra in-flight dedup:
      // - Request thường: dùng chung mọi request đang bay cùng cacheKey.
      // - Request force (refetch / DOCUGUARD_SYNC_EVENT): dùng chung nếu request force vừa khởi tạo trong 250ms.
      let inFlight = getApiInFlight<T>(targetKey);
      const canReuseInFlight =
        Boolean(inFlight) &&
        !inFlight!.controller.signal.aborted &&
        (!isForced ||
          (inFlight!.forced &&
            Date.now() - inFlight!.createdAt < FORCED_DEDUP_WINDOW_MS));

      if (!canReuseInFlight) {
        const controller = new AbortController();
        const epoch = getApiCacheEpoch();
        const requestStartedAt = Date.now();
        const parsedParams = JSON.parse(paramsKey) as Record<
          string,
          QueryParamValue
        >;

        const createdEntry: ApiInFlightEntry<T> = {
          promise: Promise.resolve({ data: null as T, isMock: false }),
          controller,
          subscribers: 0,
          epoch,
          createdAt: requestStartedAt,
          forced: isForced,
        };

        createdEntry.promise = apiClient
          .get<T>(path, {
            params: parsedParams,
            token,
            mockFallback,
            timeoutMs,
            signal: controller.signal,
          })
          .then((response) => {
            const normalized = {
              data: response.data,
              isMock: Boolean(response.isMock),
            };
            if (!controller.signal.aborted) {
              setApiCacheEntry(
                targetKey,
                {
                  data: normalized.data,
                  isMock: normalized.isMock,
                  updatedAt: Date.now(),
                  requestStartedAt,
                },
                epoch,
              );
            }
            return normalized;
          })
          .finally(() => {
            deleteApiInFlight(targetKey, createdEntry);
          });

        setApiInFlight(targetKey, createdEntry);
        inFlight = createdEntry;
      }

      releaseSubscription();
      const subscribedEntry = inFlight!;
      subscribedEntry.subscribers += 1;
      activeInFlightRef.current = { key: targetKey, entry: subscribedEntry };

      try {
        const result = await subscribedEntry.promise;
        if (
          !mountedRef.current ||
          currentKeyRef.current !== targetKey ||
          subscribedEntry.epoch !== getApiCacheEpoch()
        ) {
          return null;
        }

        lastLoadedMetaRef.current = { userId: targetUserId, resourceKey };
        setData(result.data);
        setIsMock(result.isMock);
        setLoading(false);
        setIsRefreshing(false);
        callbacksRef.current.onSuccess?.(result.data);
        return result.data;
      } catch (err) {
        if (
          subscribedEntry.controller.signal.aborted ||
          !mountedRef.current ||
          currentKeyRef.current !== targetKey ||
          subscribedEntry.epoch !== getApiCacheEpoch()
        ) {
          return null;
        }

        const message = normalizeApiError(err);
        setError(message);
        setLoading(false);
        setIsRefreshing(false);
        callbacksRef.current.onError?.(message);
        return null;
      } finally {
        if (activeInFlightRef.current?.entry === subscribedEntry) {
          subscribedEntry.subscribers = Math.max(
            0,
            subscribedEntry.subscribers - 1,
          );
          activeInFlightRef.current = null;
        }
      }
    },
    [
      path,
      cacheKey,
      resourceKey,
      authScope,
      paramsKey,
      token,
      mockFallback,
      timeoutMs,
      releaseSubscription,
    ],
  );

  // Lắng nghe cập nhật cùng cacheKey từ component khác + xóa cache khi đổi phiên
  useEffect(() => {
    ensureAuthCacheGuard();
    const targetUserId = extractUserIdFromScope(authScope);

    const unsubClear = subscribeApiCacheClear(() => {
      if (!mountedRef.current) return;
      lastLoadedMetaRef.current = null;
      setData(initialDataRef.current);
      setIsMock(false);
      setError(null);
      setLoading(false);
      setIsRefreshing(false);
    });

    const unsubKey =
      cacheKey && resourceKey
        ? subscribeApiCacheKey(cacheKey, (entry) => {
            if (!mountedRef.current || currentKeyRef.current !== cacheKey) {
              return;
            }
            lastLoadedMetaRef.current = { userId: targetUserId, resourceKey };
            setData(entry.data as T);
            setIsMock(entry.isMock);
            setLoading(false);
            setIsRefreshing(false);
          })
        : undefined;

    return () => {
      unsubClear();
      unsubKey?.();
      releaseSubscription();
    };
  }, [cacheKey, resourceKey, authScope, releaseSubscription]);

  // Đồng bộ khi cacheKey hoặc enabled thay đổi + SWR revalidate êm trong nền
  useEffect(() => {
    currentKeyRef.current = cacheKey;
    let active = true;

    if (authScope !== SERVER_AUTH_SCOPE) {
      hadAuthenticatedScopeRef.current = true;
    }

    // Đang đăng xuất (chuyển từ phiên đã xác thực về ẩn danh) -> không bắn request thừa gây 401
    const isLoggingOut =
      authScope === SERVER_AUTH_SCOPE && hadAuthenticatedScopeRef.current;

    if (!path || !enabled || !cacheKey || !resourceKey || isLoggingOut) {
      void Promise.resolve().then(() => {
        if (!active || !mountedRef.current) return;
        setLoading(false);
        setIsRefreshing(false);
      });
      return () => {
        active = false;
        releaseSubscription();
      };
    }

    const targetUserId = extractUserIdFromScope(authScope);

    void Promise.resolve().then(() => {
      if (!active || !mountedRef.current) return;

      const cached = getApiCacheEntry<T>(cacheKey);
      if (cached) {
        lastLoadedMetaRef.current = { userId: targetUserId, resourceKey };
        setData(cached.data);
        setIsMock(cached.isMock);
        setLoading(false);

        // Trong TTL (staleTimeMs): hiển thị cache tức thì & revalidate êm trong nền không chớp skeleton
        const isFresh = Date.now() - cached.updatedAt < staleTimeMs;
        void executeFetch({ force: !isFresh });
      } else {
        const sameUserSameResource =
          lastLoadedMetaRef.current !== null &&
          lastLoadedMetaRef.current.userId === targetUserId &&
          targetUserId !== 'anon' &&
          lastLoadedMetaRef.current.resourceKey === resourceKey;

        if (!sameUserSameResource) {
          lastLoadedMetaRef.current = null;
          setData(initialDataRef.current);
          setLoading(true);
        }
        void executeFetch();
      }
    });

    return () => {
      active = false;
      releaseSubscription();
    };
  }, [
    path,
    enabled,
    cacheKey,
    resourceKey,
    authScope,
    staleTimeMs,
    executeFetch,
    releaseSubscription,
  ]);

  const refetch = useCallback(
    () => executeFetch({ force: true }),
    [executeFetch],
  );

  return {
    data,
    loading,
    isRefreshing,
    error,
    isMock,
    refetch,
  };
}
