import { useAuthStore } from "@/store/useAuthStore";
import { getCurrentLocale } from "@/lib/currentLocale";

export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  code?: string;
  errors?: Record<string, string[]>;
}

export class ApiError extends Error {
  // Only ever set on a 429 — the backend's rate limiter reports how many seconds until its
  // window resets. Requires the backend to expose this header via CORS (see
  // WithExposedHeaders("Retry-After") in Program.cs) or it's always null on a cross-origin call.
  public readonly retryAfterSeconds: number | null;

  constructor(
    public readonly status: number,
    public readonly problem: ProblemDetails,
    retryAfterSeconds: number | null = null,
  ) {
    super(problem.detail ?? problem.title ?? `Request failed with status ${status}`);
    this.name = "ApiError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    // FluentValidation failures (400s) carry their actual per-field messages in `errors` —
    // `detail` is empty and `title` is just ASP.NET's generic "One or more validation errors
    // occurred.", which told the user nothing about what to fix (e.g. a weak password).
    if (err.problem.errors) {
      const messages = Object.values(err.problem.errors).flat();
      if (messages.length > 0) {
        return messages.join(" ");
      }
    }
    if (err.problem.detail || err.problem.title) {
      return err.message;
    }
  }
  return fallback;
}

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

// Where /auth/* goes. In production it's "/api" on this site, forwarded to the API by proxy.ts, so
// the refresh cookie belongs to the frontend's own domain — a cookie of the API's domain would be
// a third-party cookie, which Safari blocks. Everything else goes to the API directly.
export const AUTH_API_BASE_URL = process.env.NEXT_PUBLIC_AUTH_API_URL ?? API_BASE_URL;

// Plain concatenation, not new URL(path, base): the base may be relative ("/api") or carry a path.
function apiUrl(path: string): string {
  return `${path.startsWith("/auth/") ? AUTH_API_BASE_URL : API_BASE_URL}${path}`;
}

const AUTH_ENDPOINTS_EXEMPT_FROM_REFRESH = ["/auth/login", "/auth/register", "/auth/refresh"];

let refreshPromise: Promise<string> | null = null;

export function refreshSession(): Promise<string> {
  if (!refreshPromise) {
    refreshPromise = performRefresh().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

async function performRefresh(): Promise<string> {
  const run = async (): Promise<string> => {
    const response = await fetch(apiUrl("/auth/refresh"), {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "Accept-Language": getCurrentLocale(),
        // Not a CORS-safelisted header — forces a preflight, which the backend's strict origin
        // allowlist then rejects for any site but this one. /auth/refresh authenticates via an
        // ambient cookie rather than a bearer token, so without this it'd be a plain CSRF target.
        "X-Requested-With": "XMLHttpRequest",
      },
    });

    if (!response.ok) {
      throw new Error("Refresh failed");
    }

    const tokens: { accessToken: string; expiresAt: string } = await response.json();
    useAuthStore.getState().setAccessToken(tokens.accessToken);
    return tokens.accessToken;
  };

  if (typeof navigator !== "undefined" && "locks" in navigator) {
    return navigator.locks.request("secretspots-refresh-token", run);
  }
  return run();
}

function parseRetryAfter(response: Response): number | null {
  const header = response.headers.get("Retry-After");
  if (!header) return null;
  const seconds = Number(header);
  return Number.isFinite(seconds) ? seconds : null;
}

async function doFetch(path: string, options: RequestInit = {}, isRetry = false): Promise<Response> {
  if (!API_BASE_URL) {
    throw new Error("NEXT_PUBLIC_API_URL is not set");
  }

  const isFormData = options.body instanceof FormData;
  const accessToken = useAuthStore.getState().accessToken;

  const response = await fetch(apiUrl(path), {
    ...options,
    credentials: "include",
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      "Accept-Language": getCurrentLocale(),
      // See the matching comment in performRefresh above — /auth/logout is the other
      // cookie-authenticated endpoint this protects. Harmless to send on every request.
      "X-Requested-With": "XMLHttpRequest",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...options.headers,
    },
  });

  if (response.status === 401 && accessToken && !isRetry && !AUTH_ENDPOINTS_EXEMPT_FROM_REFRESH.includes(path)) {
    try {
      await refreshSession();
    } catch {
      useAuthStore.getState().clearSession();
      const problem: ProblemDetails = await response.json().catch(() => ({}));
      throw new ApiError(response.status, problem, parseRetryAfter(response));
    }
    return doFetch(path, options, true);
  }

  if (!response.ok) {
    const problem: ProblemDetails = await response.json().catch(() => ({}));
    throw new ApiError(response.status, problem, parseRetryAfter(response));
  }

  return response;
}

// Mirrors PagedResponse<T> on the backend: every paged endpoint returns this shape.
export interface PagedResponse<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
}

// The raw response, for bodies read incrementally (server-sent events). Same auth, refresh and
// error handling as apiFetch: a non-2xx status still throws ApiError before any body is read.
export function apiFetchResponse(path: string, options: RequestInit = {}): Promise<Response> {
  return doFetch(path, options);
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await doFetch(path, options);
  return response.json() as Promise<T>;
}

export async function apiFetchVoid(path: string, options: RequestInit = {}): Promise<void> {
  await doFetch(path, options);
}

export interface HealthResponse {
  status: string;
}

export function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return apiFetch<HealthResponse>("/health", { signal });
}
