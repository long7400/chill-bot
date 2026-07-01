/**
 * Environment configuration with validation.
 * All env vars are read here — never access process.env directly in app code.
 */

function getEnv(key: string, fallback?: string): string {
  const value = process.env[key] ?? fallback
  if (value === undefined) {
    throw new Error(`Missing required environment variable: ${key}`)
  }
  return value
}

function getOptionalEnv(key: string, fallback: string): string {
  return process.env[key] ?? fallback
}

export const config = {
  // App
  NODE_ENV: getOptionalEnv('NODE_ENV', 'development'),
  isDev: getOptionalEnv('NODE_ENV', 'development') === 'development',
  isProd: getOptionalEnv('NODE_ENV', 'development') === 'production',

  // Database
  DATABASE_URL: getOptionalEnv('DATABASE_URL', 'file:./db/custom.db'),

  // API
  API_BASE_URL: getOptionalEnv('NEXT_PUBLIC_API_BASE_URL', '/api'),
  EXTERNAL_API_BASE_URL: getOptionalEnv('NEXT_PUBLIC_API_BASE_URL', 'http://localhost:8080/api'),

  // Auth
  NEXTAUTH_SECRET: getOptionalEnv('NEXTAUTH_SECRET', 'rowbot-dev-secret-change-in-production'),
  NEXTAUTH_URL: getOptionalEnv('NEXTAUTH_URL', 'http://localhost:3000'),

  // WebSocket
  WS_PORT: parseInt(getOptionalEnv('WS_PORT', '3003'), 10),

  // Rate limiting
  RATE_LIMIT_WINDOW_MS: parseInt(getOptionalEnv('RATE_LIMIT_WINDOW_MS', '60000'), 10),
  RATE_LIMIT_MAX: parseInt(getOptionalEnv('RATE_LIMIT_MAX', '100'), 10),
} as const
