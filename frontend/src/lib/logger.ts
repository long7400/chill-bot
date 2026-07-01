/**
 * Structured logger — wraps console with log levels and JSON output in production.
 */

type LogLevel = 'debug' | 'info' | 'warn' | 'error'

const LOG_LEVELS: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
}

const currentLevel: LogLevel = (typeof process !== 'undefined' && process.env.LOG_LEVEL as LogLevel) || 'info'

function shouldLog(level: LogLevel): boolean {
  return LOG_LEVELS[level] >= LOG_LEVELS[currentLevel]
}

function formatMessage(level: LogLevel, message: string, data?: Record<string, unknown>): string {
  const timestamp = new Date().toISOString()
  if (process.env.NODE_ENV === 'production') {
    return JSON.stringify({ timestamp, level, message, ...data })
  }
  const prefix = `[${timestamp}] [${level.toUpperCase()}]`
  return data ? `${prefix} ${message} ${JSON.stringify(data)}` : `${prefix} ${message}`
}

export const logger = {
  debug: (message: string, data?: Record<string, unknown>) => {
    if (shouldLog('debug')) console.debug(formatMessage('debug', message, data))
  },
  info: (message: string, data?: Record<string, unknown>) => {
    if (shouldLog('info')) console.info(formatMessage('info', message, data))
  },
  warn: (message: string, data?: Record<string, unknown>) => {
    if (shouldLog('warn')) console.warn(formatMessage('warn', message, data))
  },
  error: (message: string, data?: Record<string, unknown>) => {
    if (shouldLog('error')) console.error(formatMessage('error', message, data))
  },
}
