/**
 * lib/api-cache.ts
 *
 * Kho đệm SWR trong bộ nhớ trình duyệt (In-Memory Cache + In-Flight Deduplication)
 * tách riêng khỏi auth/api để tránh vòng lặp import, an toàn SSR (chỉ hoạt động trên client)
 * và đảm bảo xóa sạch 100% khi đăng xuất hoặc chuyển đổi tài khoản.
 */

export interface ApiCacheEntry<T = unknown> {
  data: T;
  isMock: boolean;
  updatedAt: number;
  requestStartedAt: number;
}

export interface ApiInFlightEntry<T = unknown> {
  promise: Promise<{ data: T; isMock: boolean }>;
  controller: AbortController;
  subscribers: number;
  epoch: number;
  createdAt: number;
  forced: boolean;
}

type KeyListener = (entry: ApiCacheEntry) => void;
type ClearListener = () => void;

const cacheStore = new Map<string, ApiCacheEntry>();
const inFlightStore = new Map<string, ApiInFlightEntry>();
const keyListeners = new Map<string, Set<KeyListener>>();
const clearListeners = new Set<ClearListener>();

let cacheEpoch = 0;

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

export function getApiCacheEpoch(): number {
  return cacheEpoch;
}

export function getApiCacheEntry<T>(key: string): ApiCacheEntry<T> | undefined {
  if (!isBrowser()) return undefined;
  return cacheStore.get(key) as ApiCacheEntry<T> | undefined;
}

export function setApiCacheEntry<T>(
  key: string,
  entry: ApiCacheEntry<T>,
  epoch: number,
): void {
  if (!isBrowser() || epoch !== cacheEpoch) return;

  // Chống race condition: không để response cũ (khởi chạy sớm hơn) ghi đè response mới hơn
  const existing = cacheStore.get(key);
  if (existing && existing.requestStartedAt > entry.requestStartedAt) {
    return;
  }

  cacheStore.set(key, entry);
  const listeners = keyListeners.get(key);
  if (listeners) {
    listeners.forEach((listener) => listener(entry));
  }
}

export function getApiInFlight<T>(
  key: string,
): ApiInFlightEntry<T> | undefined {
  if (!isBrowser()) return undefined;
  return inFlightStore.get(key) as ApiInFlightEntry<T> | undefined;
}

export function setApiInFlight<T>(
  key: string,
  entry: ApiInFlightEntry<T>,
): void {
  if (!isBrowser()) return;
  inFlightStore.set(key, entry);
}

export function deleteApiInFlight(key: string, entry?: ApiInFlightEntry): void {
  if (!isBrowser()) return;
  if (!entry || inFlightStore.get(key) === entry) {
    inFlightStore.delete(key);
  }
}

export function subscribeApiCacheKey(
  key: string,
  listener: KeyListener,
): () => void {
  let set = keyListeners.get(key);
  if (!set) {
    set = new Set<KeyListener>();
    keyListeners.set(key, set);
  }
  set.add(listener);
  return () => {
    const current = keyListeners.get(key);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      keyListeners.delete(key);
    }
  };
}

export function subscribeApiCacheClear(listener: ClearListener): () => void {
  clearListeners.add(listener);
  return () => {
    clearListeners.delete(listener);
  };
}

/**
 * Xóa toàn bộ dữ liệu đệm & hủy mọi request đang bay.
 * Bắt buộc gọi khi đăng xuất hoặc đổi tài khoản để cam kết 0% rò rỉ dữ liệu chéo.
 */
export function clearApiCache(): void {
  cacheEpoch += 1;
  cacheStore.clear();
  inFlightStore.forEach((entry) => {
    entry.controller.abort();
  });
  inFlightStore.clear();
  clearListeners.forEach((listener) => listener());
}
