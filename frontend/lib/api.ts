/**
 * lib/api.ts
 *
 * Type-Safe API Client cho DocuGuard Frontend (Next.js 16 App Router).
 * Chỉ sử dụng dữ liệu thật từ Backend API — không fallback dữ liệu giả.
 */

import {
  clearAuthSession,
  getAuthToken,
  getAuthUser,
  getRefreshToken,
  setAuthSession,
} from "@/lib/auth";
export { clearAuthToken, getAuthToken, setAuthToken } from "@/lib/auth";

let activeRefreshPromise: Promise<string | null> | null = null;

async function tryRefreshAccessToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const refreshToken = getRefreshToken();
  if (!refreshToken) return null;

  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        data?: { accessToken?: string; refreshToken?: string };
        accessToken?: string;
        refreshToken?: string;
      };
      const payload = json.data ?? json;
      const nextAccess = payload.accessToken;
      if (!nextAccess) return null;

      const currentUser = getAuthUser();
      if (currentUser) {
        setAuthSession(nextAccess, currentUser, payload.refreshToken ?? refreshToken);
      }
      return nextAccess;
    } catch {
      return null;
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

const RAW_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
const DEFAULT_BASE_URL = RAW_BASE_URL.replace(/\/+$/, "");
const DEFAULT_TIMEOUT_MS = 10_000;

/**
 * Tự động chọn base URL cho API:
 * - Truy cập qua tên miền công khai / Reverse Proxy (VD: https://*.trycloudflare.com, http://localhost:8080):
 *   dùng same-origin (`window.location.origin`) để đi qua Nginx gateway `/api/*` (không CORS, không cần rebuild).
 * - Truy cập trực tiếp local dev (`http://localhost:3000` hoặc `http://127.0.0.1:3000`):
 *   dùng `NEXT_PUBLIC_API_URL` (mặc định `http://localhost:3001`).
 */
export function getApiBaseUrl(): string {
  if (typeof window !== "undefined") {
    const { hostname, port, origin } = window.location;
    const isDirectLocalDev =
      (hostname === "localhost" || hostname === "127.0.0.1") && port === "3000";
    if (!isDirectLocalDev) {
      return origin.replace(/\/+$/, "");
    }
  }
  return DEFAULT_BASE_URL;
}

// ─────────────────────────────────────────────────────────────
// RESPONSE & ERROR TYPES
// ─────────────────────────────────────────────────────────────

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  timestamp: string;
  isMock?: boolean;
}

export interface ApiError {
  success: false;
  statusCode: number;
  message: string | string[];
  timestamp?: string;
  path?: string;
}

export type QueryParamValue = string | number | boolean | undefined | null;

export interface RequestOptions extends Omit<RequestInit, "body" | "method"> {
  params?: Record<string, QueryParamValue>;
  token?: string;
  timeoutMs?: number;
  mockFallback?: boolean;
}

export class ApiException extends Error {
  public readonly statusCode: number;
  public readonly path?: string;
  public readonly timestamp?: string;
  public readonly details?: unknown;

  constructor(
    statusCode: number,
    message: string,
    options?: { path?: string; timestamp?: string; details?: unknown },
  ) {
    super(message);
    this.name = "ApiException";
    this.statusCode = statusCode;
    this.path = options?.path;
    this.timestamp = options?.timestamp;
    this.details = options?.details;
  }
}

export function normalizeApiError(error: unknown): string {
  if (error instanceof ApiException) {
    return error.message;
  }
  if (error instanceof Error) {
    if (error.name === "AbortError") {
      return "Yêu cầu quá thời gian phản hồi từ máy chủ.";
    }
    return error.message || "Đã xảy ra lỗi không xác định.";
  }
  return "Đã xảy ra lỗi kết nối đến máy chủ.";
}

// ─────────────────────────────────────────────────────────────
// CORE FETCH WRAPPER
// ─────────────────────────────────────────────────────────────

function buildUrl(
  path: string,
  params?: Record<string, QueryParamValue>,
): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const apiPath = normalizedPath.startsWith("/api/")
    ? normalizedPath
    : `/api${normalizedPath}`;
  const url = new URL(`${getApiBaseUrl()}${apiPath}`);

  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
  }

  return url.toString();
}

export async function parseErrorResponse(
  response: Response,
  path: string,
): Promise<ApiException> {
  try {
    const json = (await response.json()) as Partial<ApiError>;
    const rawMessage = json.message;
    const message = Array.isArray(rawMessage)
      ? rawMessage.join(", ")
      : rawMessage || `Lỗi HTTP ${response.status}: ${response.statusText}`;

    return new ApiException(json.statusCode ?? response.status, message, {
      path: json.path ?? path,
      timestamp: json.timestamp,
      details: json,
    });
  } catch {
    return new ApiException(
      response.status,
      `Lỗi máy chủ (${response.status} ${response.statusText})`,
      { path },
    );
  }
}

async function request<T>(
  path: string,
  options: RequestOptions & { method?: string; body?: BodyInit | null } = {},
): Promise<ApiResponse<T>> {
  const {
    params,
    token,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    headers: customHeaders,
    signal: externalSignal,
    method = "GET",
    body,
    // Giữ tương thích chữ ký tham số nhưng luôn tắt hoàn toàn mock fallback
    mockFallback: _ignoredMockFallback,
    ...fetchInit
  } = options;
  void _ignoredMockFallback;

  const url = buildUrl(path, params);
  const bearerToken = token ?? getAuthToken();
  const isFormData =
    typeof FormData !== "undefined" && body instanceof FormData;

  const headers = new Headers(customHeaders);
  if (!isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (bearerToken && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${bearerToken}`);
  }

  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => timeoutController.abort(), timeoutMs);

  const onExternalAbort = () => timeoutController.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      timeoutController.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  try {
    const response = await fetch(url, {
      ...fetchInit,
      method,
      body,
      headers,
      signal: timeoutController.signal,
    });

    if (!response.ok) {
      if (
        response.status === 401 &&
        typeof window !== "undefined" &&
        !path.startsWith("/auth/login") &&
        !path.startsWith("/auth/refresh") &&
        !(options as { _retried?: boolean })._retried
      ) {
        const refreshedToken = await tryRefreshAccessToken();
        if (refreshedToken) {
          return request<T>(path, {
            ...options,
            token: refreshedToken,
            ...({ _retried: true } as Record<string, unknown>),
          });
        }
        clearAuthSession();
      }
      throw await parseErrorResponse(response, path);
    }

    if (response.status === 204) {
      return {
        success: true,
        data: undefined as T,
        timestamp: new Date().toISOString(),
        isMock: false,
      };
    }

    const json = (await response.json()) as ApiResponse<T> | T;
    if (
      typeof json === "object" &&
      json !== null &&
      "success" in json &&
      "data" in json
    ) {
      return { ...(json as ApiResponse<T>), isMock: false };
    }

    return {
      success: true,
      data: json as T,
      timestamp: new Date().toISOString(),
      isMock: false,
    };
  } catch (err) {
    if (err instanceof ApiException || externalSignal?.aborted) {
      throw err;
    }

    throw new ApiException(0, normalizeApiError(err), { path });
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

// ─────────────────────────────────────────────────────────────
// PUBLIC TYPE-SAFE API CLIENT
// ─────────────────────────────────────────────────────────────

export const apiClient = {
  get: <T>(path: string, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "GET" }),

  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, {
      ...options,
      method: "POST",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),

  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, {
      ...options,
      method: "PUT",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),

  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, {
      ...options,
      method: "PATCH",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),

  delete: <T>(path: string, options?: RequestOptions) =>
    request<T>(path, { ...options, method: "DELETE" }),

  upload: <T>(path: string, formData: FormData, options?: RequestOptions) =>
    request<T>(path, {
      ...options,
      method: "POST",
      body: formData,
    }),
};
