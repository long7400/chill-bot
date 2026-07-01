/**
 * Simple in-memory rate limiter using sliding window.
 * Tracks requests per IP + token combination.
 */

interface RateLimitEntry {
  timestamps: number[]
}

const store = new Map<string, RateLimitEntry>()
const WINDOW_MS = 60_000 // 1 minute
const MAX_REQUESTS = 100 // per minute

export function checkRateLimit(key: string): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now()
  const entry = store.get(key)

  if (!entry) {
    store.set(key, { timestamps: [now] })
    return { allowed: true, remaining: MAX_REQUESTS - 1, resetAt: now + WINDOW_MS }
  }

  // Remove timestamps outside the window
  entry.timestamps = entry.timestamps.filter(t => now - t < WINDOW_MS)

  if (entry.timestamps.length >= MAX_REQUESTS) {
    const oldestInWindow = entry.timestamps[0]
    return { allowed: false, remaining: 0, resetAt: oldestInWindow + WINDOW_MS }
  }

  entry.timestamps.push(now)
  return { allowed: true, remaining: MAX_REQUESTS - entry.timestamps.length, resetAt: now + WINDOW_MS }
}

// Cleanup stale entries every 5 minutes
if (typeof setInterval !== 'undefined') {
  setInterval(() => {
    const now = Date.now()
    for (const [key, entry] of store) {
      entry.timestamps = entry.timestamps.filter(t => now - t < WINDOW_MS)
      if (entry.timestamps.length === 0) store.delete(key)
    }
  }, 5 * 60_000)
}
