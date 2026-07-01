/**
 * Production-ready API client for the Row-Bot Admin Console.
 *
 * Features:
 *  - Base URL configuration (defaults to `/api`)
 *  - Automatic Authorization header via the token store
 *  - Request / response interceptors
 *  - Typed error handling (`ApiError`)
 *  - Timeout support (default 30 s)
 *  - Retry logic with exponential back-off for transient failures
 *  - Request deduplication (reuses in-flight promises for identical requests)
 *  - Server-Sent Events (SSE) helper
 *  - Abort / cancel support
 */

import { getAuthHeaders, removeToken } from "@/lib/auth/token";

// ---------------------------------------------------------------------------
// Error types
// ---------------------------------------------------------------------------

type ApiErrorCode =
  | "TIMEOUT"
  | "NETWORK"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION"
  | "SERVER"
  | "UNKNOWN";

export class ApiError extends Error {
  public readonly code: ApiErrorCode;
  public readonly status: number;
  public readonly details?: unknown;
  public readonly isRetryable: boolean;

  constructor(opts: {
    message: string;
    code: ApiErrorCode;
    status: number;
    details?: unknown;
    isRetryable?: boolean;
  }) {
    super(opts.message);
    this.name = "ApiError";
    this.code = opts.code;
    this.status = opts.status;
    this.details = opts.details;
    this.isRetryable = opts.isRetryable ?? false;
  }
}

// ---------------------------------------------------------------------------
// RequestOptions
// ---------------------------------------------------------------------------

export interface RequestOptions {
  /** Extra headers to merge into the request. */
  headers?: Record<string, string>;
  /** Per-request timeout in milliseconds. */
  timeout?: number;
  /** An AbortSignal from the consumer. */
  signal?: AbortSignal;
  /** Max retry attempts for retryable errors (default 2). */
  retry?: number;
  /** Deduplicate identical in-flight requests (default true). */
  dedupe?: boolean;
  /** URL query parameters. */
  params?: Record<string, string>;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Build a URL with optional query parameters. */
function buildUrl(
  baseUrl: string,
  path: string,
  params?: Record<string, string>,
): string {
  const url = new URL(path, baseUrl);
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      url.searchParams.set(key, value);
    });
  }
  return url.toString();
}

/** Derive an `ApiErrorCode` from the HTTP status code. */
function codeFromStatus(status: number): ApiErrorCode {
  if (status === 401) return "UNAUTHORIZED";
  if (status === 403) return "FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 422) return "VALIDATION";
  if (status >= 500) return "SERVER";
  return "UNKNOWN";
}

/** Sleep for `ms` milliseconds. */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Compute the exponential back-off delay for a given attempt (1-indexed). */
function backoffDelay(attempt: number): number {
  return Math.min(1000 * 2 ** (attempt - 1), 16_000);
}

/** Determine whether a request should be retried. */
function isRetryableStatus(status: number): boolean {
  return status >= 500 || status === 429;
}

/** Custom event dispatched when a 401 is received. */
const AUTH_EXPIRED_EVENT = "rowbot:auth-expired";

// ---------------------------------------------------------------------------
// Pending request map — used for deduplication
// ---------------------------------------------------------------------------

interface PendingRequest {
  promise: Promise<unknown>;
  controller: AbortController;
}

// ---------------------------------------------------------------------------
// ApiClient
// ---------------------------------------------------------------------------

export class ApiClient {
  private baseUrl: string;
  private defaultTimeout: number;
  private defaultHeaders: Record<string, string>;
  private abortControllers: Map<string, AbortController>;
  private pendingRequests: Map<string, PendingRequest>;

  constructor(config?: { baseUrl?: string; timeout?: number }) {
    this.baseUrl = config?.baseUrl ?? "/api";
    this.defaultTimeout = config?.timeout ?? 30_000;
    this.defaultHeaders = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    this.abortControllers = new Map();
    this.pendingRequests = new Map();
  }

  // -----------------------------------------------------------------------
  // Public configuration
  // -----------------------------------------------------------------------

  /** Update the base URL at runtime. */
  setBaseUrl(url: string): void {
    this.baseUrl = url;
  }

  // -----------------------------------------------------------------------
  // HTTP verbs
  // -----------------------------------------------------------------------

  async get<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>("GET", path, undefined, options);
  }

  async post<T>(
    path: string,
    body?: unknown,
    options?: RequestOptions,
  ): Promise<T> {
    return this.request<T>("POST", path, body, options);
  }

  async put<T>(
    path: string,
    body?: unknown,
    options?: RequestOptions,
  ): Promise<T> {
    return this.request<T>("PUT", path, body, options);
  }

  async patch<T>(
    path: string,
    body?: unknown,
    options?: RequestOptions,
  ): Promise<T> {
    return this.request<T>("PATCH", path, body, options);
  }

  async delete<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>("DELETE", path, undefined, options);
  }

  // -----------------------------------------------------------------------
  // SSE
  // -----------------------------------------------------------------------

  /**
   * Open a Server-Sent Events connection.
   * Returns the native `EventSource` so the consumer can close it when done.
   */
  createEventSource(
    path: string,
    onMessage: (data: unknown) => void,
    onError?: (error: Error) => void,
  ): EventSource {
    const url = buildUrl(this.baseUrl, path);
    const source = new EventSource(url);

    source.onmessage = (event) => {
      try {
        const parsed: unknown = JSON.parse(event.data);
        onMessage(parsed);
      } catch {
        onMessage(event.data);
      }
    };

    source.onerror = () => {
      const error = new ApiError({
        message: "SSE connection error",
        code: "NETWORK",
        status: 0,
      });
      onError?.(error);
    };

    return source;
  }

  // -----------------------------------------------------------------------
  // Cancel
  // -----------------------------------------------------------------------

  /** Cancel a specific in-flight request by its dedupe key. */
  cancelRequest(key: string): void {
    const controller = this.abortControllers.get(key);
    if (controller) {
      controller.abort();
      this.abortControllers.delete(key);
    }
    const pending = this.pendingRequests.get(key);
    if (pending) {
      pending.controller.abort();
      this.pendingRequests.delete(key);
    }
  }

  /** Cancel all in-flight requests. */
  cancelAll(): void {
    this.abortControllers.forEach((controller) => controller.abort());
    this.abortControllers.clear();
    this.pendingRequests.forEach((pending) => pending.controller.abort());
    this.pendingRequests.clear();
  }

  // -----------------------------------------------------------------------
  // Core request logic
  // -----------------------------------------------------------------------

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    options?: RequestOptions,
  ): Promise<T> {
    const dedupe = options?.dedupe ?? true;
    const dedupeKey = dedupe
      ? this.dedupeKey(method, path, body)
      : undefined;

    // ---- Deduplication ----
    if (dedupeKey) {
      const pending = this.pendingRequests.get(dedupeKey);
      if (pending) {
        return pending.promise as Promise<T>;
      }
    }

    const maxRetries = options?.retry ?? 2;

    const execute = async (attempt: number): Promise<T> => {
      // Build the full URL.
      const url = buildUrl(this.baseUrl, path, options?.params);

      // Merge headers: defaults < auth < per-request.
      const authHeaders = getAuthHeaders();
      const headers: Record<string, string> = {
        ...this.defaultHeaders,
        ...authHeaders,
        ...options?.headers,
      };

      // For requests with a body, ensure Content-Type is set (it may have been
      // overridden by options.headers but we still need a default).
      if (body !== undefined && !headers["Content-Type"]) {
        headers["Content-Type"] = "application/json";
      }

      // Abort controller — combine consumer signal with our own.
      const controller = new AbortController();
      if (dedupeKey) {
        this.abortControllers.set(dedupeKey, controller);
      }
      if (options?.signal) {
        options.signal.addEventListener("abort", () => controller.abort(), {
          once: true,
        });
      }

      // Timeout via setTimeout.
      const timeoutMs = options?.timeout ?? this.defaultTimeout;
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timeoutId = setTimeout(() => {
          controller.abort();
          reject(
            new ApiError({
              message: `Request timed out after ${timeoutMs}ms`,
              code: "TIMEOUT",
              status: 0,
              isRetryable: true,
            }),
          );
        }, timeoutMs);
      });

      try {
        const fetchOptions: RequestInit = {
          method,
          headers,
          signal: controller.signal,
        };

        if (body !== undefined && method !== "GET" && method !== "HEAD") {
          fetchOptions.body = JSON.stringify(body);
        }

        const response = await Promise.race([
          fetch(url, fetchOptions),
          timeoutPromise,
        ]);

        // ---- Success ----
        if (response.ok) {
          return this.parseResponseBody<T>(response);
        }

        // ---- 401 Unauthorized ----
        if (response.status === 401) {
          removeToken();
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
          }
          throw new ApiError({
            message: "Unauthorized — session has expired",
            code: "UNAUTHORIZED",
            status: 401,
            isRetryable: false,
          });
        }

        // ---- 422 Validation ----
        if (response.status === 422) {
          let details: unknown;
          try {
            details = await response.json();
          } catch {
            details = undefined;
          }
          throw new ApiError({
            message: "Validation error",
            code: "VALIDATION",
            status: 422,
            details,
            isRetryable: false,
          });
        }

        // ---- Retryable server errors (5xx, 429) ----
        if (isRetryableStatus(response.status) && attempt < maxRetries) {
          await sleep(backoffDelay(attempt));
          return execute(attempt + 1);
        }

        // ---- Non-retryable client error ----
        let errorBody: unknown;
        try {
          errorBody = await response.json();
        } catch {
          errorBody = undefined;
        }

        throw new ApiError({
          message:
            typeof errorBody === "object" && errorBody !== null
              ? (errorBody as { message?: string }).message ??
                response.statusText
              : response.statusText,
          code: codeFromStatus(response.status),
          status: response.status,
          details: errorBody,
          isRetryable: isRetryableStatus(response.status),
        });
      } catch (error: unknown) {
        // If it's already an ApiError just re-throw (could be from above or timeout).
        if (error instanceof ApiError) {
          throw error;
        }

        // AbortError — cancelled by consumer.
        if (error instanceof DOMException && error.name === "AbortError") {
          throw new ApiError({
            message: "Request was cancelled",
            code: "NETWORK",
            status: 0,
            isRetryable: false,
          });
        }

        // Network error — retry once.
        if (
          error instanceof TypeError &&
          attempt < Math.min(maxRetries, 1)
        ) {
          await sleep(backoffDelay(attempt));
          return execute(attempt + 1);
        }

        throw new ApiError({
          message:
            error instanceof Error ? error.message : "Unknown network error",
          code: "NETWORK",
          status: 0,
          isRetryable: false,
        });
      } finally {
        if (timeoutId !== undefined) {
          clearTimeout(timeoutId);
        }
        if (dedupeKey) {
          this.abortControllers.delete(dedupeKey);
          this.pendingRequests.delete(dedupeKey);
        }
      }
    }; // end execute

    const promise = execute(0);

    // Store in pending map for deduplication.
    if (dedupeKey) {
      const pendingController = this.abortControllers.get(dedupeKey) ?? new AbortController();
      this.pendingRequests.set(dedupeKey, {
        promise,
        controller: pendingController,
      });
    }

    return promise;
  }

  // -----------------------------------------------------------------------
  // Body parsing
  // -----------------------------------------------------------------------

  private async parseResponseBody<T>(response: Response): Promise<T> {
    const contentType = response.headers.get("content-type") ?? "";

    // No content (204, etc.).
    if (response.status === 204 || contentType.length === 0) {
      return undefined as T;
    }

    // JSON.
    if (contentType.includes("application/json")) {
      const text = await response.text();
      if (text.length === 0) return undefined as T;
      return JSON.parse(text) as T;
    }

    // Fallback — return raw text.
    return (await response.text()) as T;
  }

  // -----------------------------------------------------------------------
  // Dedupe key generation
  // -----------------------------------------------------------------------

  private dedupeKey(
    method: string,
    path: string,
    body?: unknown,
  ): string {
    const bodyHash =
      body !== undefined ? JSON.stringify(body) : "";
    return `${method}:${path}:${bodyHash}`;
  }
}

// ---------------------------------------------------------------------------
// Singleton & runtime configuration
// ---------------------------------------------------------------------------

export const apiClient = new ApiClient();

/**
 * Reconfigure the API client at runtime (e.g. when the base URL is resolved
 * from an environment variable or settings panel).
 */
export function configureApi(config: { baseUrl: string }): void {
  apiClient.setBaseUrl(config.baseUrl);
}
