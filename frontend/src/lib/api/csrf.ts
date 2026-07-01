/**
 * CSRF protection using the double-submit cookie pattern.
 *
 * For mutation requests (POST, PUT, DELETE), the client must send a CSRF
 * token both as an httpOnly cookie **and** in a custom header. The server
 * compares the two values — if they match the request is allowed.
 *
 * NOTE: This module provides the utilities only. Full enforcement is not
 * enabled yet — integrate into route handlers or middleware when ready.
 */

import { cookies } from 'next/headers'

const CSRF_COOKIE_NAME = 'rowbot-csrf'
const CSRF_HEADER_NAME = 'x-csrf-token'

/**
 * Generate a cryptographically-random CSRF token (64 hex chars).
 */
export function generateCsrfToken(): string {
  const array = new Uint8Array(32)
  crypto.getRandomValues(array)
  return Array.from(array, b => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Validate that the CSRF token in the request header matches the one in
 * the cookie.  Returns `true` when both values are present and equal.
 */
export async function validateCsrfToken(request: Request): Promise<boolean> {
  const cookieStore = await cookies()
  const cookieToken = cookieStore.get(CSRF_COOKIE_NAME)?.value
  const headerToken = request.headers.get(CSRF_HEADER_NAME)

  if (!cookieToken || !headerToken) return false
  return cookieToken === headerToken
}

/** Cookie name used for the CSRF token. */
export { CSRF_COOKIE_NAME, CSRF_HEADER_NAME }
