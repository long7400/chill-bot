/**
 * Authentication token management for the Row-Bot Admin Console.
 *
 * Stores API keys / JWT tokens in localStorage and attaches them to every
 * request via the API client layer.  All localStorage access is wrapped in
 * try/catch so the module is safe to import during SSR.
 */

import type { AuthToken } from "@/lib/api/contracts";

const STORAGE_KEY = "rowbot_auth_token";

/** Custom event name dispatched when the auth state changes. */
const AUTH_CHANGE_EVENT = "rowbot:auth-change";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Dispatch a `rowbot:auth-change` CustomEvent so reactive consumers can update. */
function dispatchAuthChange(): void {
  if (typeof window === "undefined") return;

  try {
    window.dispatchEvent(new CustomEvent(AUTH_CHANGE_EVENT));
  } catch {
    // Swallow — event dispatch is best-effort.
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Retrieve the stored auth token.
 * Returns `null` when no token is present or when running on the server.
 */
export function getToken(): AuthToken | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "accessToken" in (parsed as Record<string, unknown>)
    ) {
      return parsed as AuthToken;
    }

    // Corrupt data — clear it out.
    localStorage.removeItem(STORAGE_KEY);
    return null;
  } catch {
    return null;
  }
}

/**
 * Store an auth token and notify listeners.
 */
export function setToken(token: AuthToken): void {
  if (typeof window === "undefined") return;

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(token));
    dispatchAuthChange();
  } catch {
    // localStorage may be full or unavailable — nothing we can do.
  }
}

/**
 * Remove the stored auth token (logout) and notify listeners.
 */
export function removeToken(): void {
  if (typeof window === "undefined") return;

  try {
    localStorage.removeItem(STORAGE_KEY);
    dispatchAuthChange();
  } catch {
    // Swallow — removal failure is non-critical.
  }
}

/**
 * Check whether the current token is expired.
 * Returns `true` if there is no token or the token's `expiresAt` is in the past.
 * A token with `expiresAt === 0` is considered **not** expired (API keys
 * that never expire typically set the field to 0).
 */
export function isTokenExpired(): boolean {
  const token = getToken();
  if (!token) return true;

  // `expiresAt` is a Unix timestamp in milliseconds.  A value of 0 means the
  // token does not expire (e.g. long-lived API keys).
  if (!token.expiresAt) return false;

  return Date.now() >= token.expiresAt;
}

/**
 * Return the `Authorization` header object for the current token.
 * Returns an empty object when no valid token is available.
 */
export function getAuthHeaders(): Record<string, string> {
  const token = getToken();
  if (!token || isTokenExpired()) return {};

  // Map the AuthTokenType to an Authorization scheme.
  // 'jwt' → "Bearer", 'api-key' → "ApiKey"
  const scheme = token.type === "api-key" ? "ApiKey" : "Bearer";
  return { Authorization: `${scheme} ${token.accessToken}` };
}

/**
 * Quick boolean check — does a token exist in storage?
 * Unlike `isTokenExpired` this does **not** check the expiry.
 */
export function hasToken(): boolean {
  return getToken() !== null;
}
