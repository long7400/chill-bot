import { NextRequest, NextResponse } from 'next/server'
import { checkRateLimit } from '@/lib/api/rate-limit'

// Development mode: skip auth to allow easy testing with mock API
const isDev = process.env.NODE_ENV === 'development'

export function middleware(request: NextRequest) {
  // Skip auth for login/token endpoints and SSE
  if (request.nextUrl.pathname.startsWith('/api/auth/token') ||
      request.nextUrl.pathname === '/api/events') {
    return NextResponse.next()
  }

  // --- Rate limiting ---
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  const authHeader = request.headers.get('authorization') || ''
  const rateLimitKey = `${ip}:${authHeader}`
  const rateLimit = checkRateLimit(rateLimitKey)

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please try again later.',
        },
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(Math.ceil((rateLimit.resetAt - Date.now()) / 1000)),
          'X-RateLimit-Remaining': '0',
          'X-RateLimit-Reset': String(rateLimit.resetAt),
        },
      },
    )
  }

  // --- Auth guard (skip in development for easier testing) ---
  if (!isDev) {
    if (!authHeader) {
      return NextResponse.json(
        { success: false, error: { code: 'UNAUTHORIZED', message: 'Missing authorization header' } },
        { status: 401 },
      )
    }

    // Validate Bearer token or API key format
    const isBearer = authHeader.startsWith('Bearer ')
    const isApiKey = authHeader.startsWith('ApiKey ')

    if (!isBearer && !isApiKey) {
      return NextResponse.json(
        { success: false, error: { code: 'UNAUTHORIZED', message: 'Invalid authorization format. Use Bearer <token> or ApiKey <key>' } },
        { status: 401 },
      )
    }
  }

  // Attach rate-limit headers to the response for compliant clients
  const response = NextResponse.next()
  response.headers.set('X-RateLimit-Remaining', String(rateLimit.remaining))
  response.headers.set('X-RateLimit-Reset', String(rateLimit.resetAt))
  return response
}

export const config = {
  matcher: '/api/:path*',
}
