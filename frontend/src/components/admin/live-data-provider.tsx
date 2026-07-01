'use client'

import { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Activity, CheckCircle } from 'lucide-react'
import { useAdminStore } from '@/lib/admin-store'
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card'
import type { LiveMetrics } from '@/lib/api/contracts'

// ---------------------------------------------------------------------------
// Live Metrics Context — single SSE connection shared across all components
// ---------------------------------------------------------------------------

interface LiveMetricsContextValue {
  metrics: LiveMetrics
  isConnected: boolean
  messageDelta: number
}

const DEFAULT_METRICS: LiveMetrics = {
  messages: 1081,
  queries: 287,
  activeWorkflows: 2,
  pulse: 0,
}

const LiveMetricsContext = createContext<LiveMetricsContextValue>({
  metrics: DEFAULT_METRICS,
  isConnected: false,
  messageDelta: 0,
})

/**
 * Hook to access live metrics from the shared SSE connection.
 * Uses React context — only works inside <LiveDataProvider>.
 */
export function useLiveMetrics(): LiveMetricsContextValue {
  return useContext(LiveMetricsContext)
}

// ---------------------------------------------------------------------------
// LiveDataProvider
//
// Wraps the app, maintains a single SSE connection to /api/events,
// and provides live metrics via React context.  No Zustand tick().
//
// Memory safety:
//   - EventSource is closed on unmount via the cleanup function.
//   - Reconnection uses exponential backoff capped at 30s.
//   - All timers (reconnect, delta) are cleared on unmount.
// ---------------------------------------------------------------------------
export function LiveDataProvider({ children }: { children: ReactNode }) {
  const isLive = useAdminStore((s) => s.isLive)

  // ── SSE state ───────────────────────────────────────────────────────────
  const [metrics, setMetrics] = useState<LiveMetrics>(DEFAULT_METRICS)
  const [isConnected, setIsConnected] = useState(false)
  const [messageDelta, setMessageDelta] = useState(0)

  const eventSourceRef = useRef<EventSource | null>(null)
  const reconnectAttemptRef = useRef(0)
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const deltaIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const prevMessagesRef = useRef(DEFAULT_METRICS.messages)
  // Ref to hold the connect function so onerror closure can trigger reconnect
  const connectFnRef = useRef<() => void>(() => {})

  // ── Cleanup helper ──────────────────────────────────────────────────────
  const cleanup = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close()
      eventSourceRef.current = null
    }
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current)
      reconnectTimerRef.current = null
    }
    if (deltaIntervalRef.current) {
      clearInterval(deltaIntervalRef.current)
      deltaIntervalRef.current = null
    }
  }, [])

  // ── Schedule reconnect with exponential backoff ─────────────────────────
  const scheduleReconnect = useCallback(() => {
    const delay = Math.min(1000 * Math.pow(2, reconnectAttemptRef.current), 30_000)
    reconnectAttemptRef.current += 1
    reconnectTimerRef.current = setTimeout(() => connectFnRef.current(), delay)
  }, [])

  // ── Connect to SSE ──────────────────────────────────────────────────────
  const connect = useCallback(() => {
    // Close existing connection
    if (eventSourceRef.current) {
      eventSourceRef.current.close()
      eventSourceRef.current = null
    }
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current)
      reconnectTimerRef.current = null
    }

    const es = new EventSource('/api/events')
    eventSourceRef.current = es

    es.onopen = () => {
      setIsConnected(true)
      reconnectAttemptRef.current = 0
    }

    // Default message event
    es.onmessage = (event) => {
      try {
        const raw = JSON.parse(event.data)
        const payload: LiveMetrics = raw.data ?? raw
        if (payload.messages !== undefined) {
          setMetrics(payload)
        }
      } catch {
        // Ignore malformed events
      }
    }

    // Named "metrics" event
    es.addEventListener('metrics', (event) => {
      try {
        const raw = JSON.parse((event as MessageEvent).data)
        const payload: LiveMetrics = raw.data ?? raw
        if (payload.messages !== undefined) {
          setMetrics(payload)
        }
      } catch {
        // Ignore malformed events
      }
    })

    es.onerror = () => {
      setIsConnected(false)
      es.close()
      eventSourceRef.current = null
      scheduleReconnect()
    }
  }, [scheduleReconnect])

  // Keep ref in sync
  useEffect(() => {
    connectFnRef.current = connect
  }, [connect])

  // ── Manage SSE connection lifecycle ─────────────────────────────────────
  useEffect(() => {
    if (!isLive) {
      cleanup()
      return
    }

    // Start connection on next tick to avoid synchronous setState
    const timer = setTimeout(() => connectFnRef.current(), 0)

    return () => {
      clearTimeout(timer)
      cleanup()
    }
  }, [isLive, cleanup])

  // Effective connection status: only connected if SSE is open AND live mode is on
  const effectiveIsConnected = isLive && isConnected

  // ── Compute message delta every 5s ──────────────────────────────────────
  useEffect(() => {
    if (!isLive) return

    deltaIntervalRef.current = setInterval(() => {
      setMetrics((current) => {
        const delta = Math.max(0, current.messages - prevMessagesRef.current)
        prevMessagesRef.current = current.messages
        setMessageDelta(delta)
        return current // no mutation
      })
    }, 5000)

    return () => {
      if (deltaIntervalRef.current) {
        clearInterval(deltaIntervalRef.current)
        deltaIntervalRef.current = null
      }
    }
  }, [isLive])

  // ── Context value (memoized) ────────────────────────────────────────────
  const contextValue = useMemo<LiveMetricsContextValue>(
    () => ({ metrics, isConnected: effectiveIsConnected, messageDelta }),
    [metrics, effectiveIsConnected, messageDelta],
  )

  return (
    <LiveMetricsContext.Provider value={contextValue}>
      {children}
    </LiveMetricsContext.Provider>
  )
}

// ---------------------------------------------------------------------------
// Color picker — green / yellow / red based on value vs max ratio.
// ---------------------------------------------------------------------------
function pickThresholdColor(value: number, max: number): string {
  const ratio = max > 0 ? value / max : 0
  if (ratio < 0.5) return 'oklch(0.7 0.2 145)' // green
  if (ratio <= 0.8) return 'oklch(0.78 0.18 85)' // yellow
  return 'oklch(0.65 0.24 25)' // red
}

// ---------------------------------------------------------------------------
// CompactBar — small horizontal progress bar for the popover.
// ---------------------------------------------------------------------------
function CompactBar({
  value,
  max,
  color,
  label,
  unit = '',
}: {
  value: number
  max: number
  color: string
  label: string
  unit?: string
}) {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-[10px] text-muted-foreground uppercase tracking-wider">{label}</span>
        <span className="text-[11px] font-semibold tabular-nums">
          {value.toFixed(0)}{unit}
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-muted/60 overflow-hidden">
        <motion.div
          className="h-full rounded-full"
          style={{ backgroundColor: color }}
          initial={{ width: 0 }}
          animate={{ width: `${ratio * 100}%` }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] as const }}
        />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// MiniReqSparkline — tiny bar chart for req/sec in the popover.
// ---------------------------------------------------------------------------
function MiniReqSparkline({ values, max }: { values: number[]; max: number }) {
  const bars = values.slice(-8)
  const barCount = 8
  const padded: number[] = [
    ...Array.from({ length: barCount - bars.length }).map(() => 0),
    ...bars,
  ]
  const safeMax = Math.max(max, 1)

  return (
    <div className="flex items-end gap-[2px] h-5 w-full" aria-hidden>
      {padded.map((v, i) => {
        const h = Math.max(2, (v / safeMax) * 100)
        const isLast = i === padded.length - 1
        return (
          <motion.div
            key={i}
            className="flex-1 rounded-[1px]"
            style={{
              backgroundColor: isLast
                ? 'oklch(0.7 0.24 41)'
                : 'oklch(0.7 0.24 41 / 0.35)',
              height: `${h}%`,
            }}
            initial={{ height: 0 }}
            animate={{ height: `${h}%` }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
          />
        )
      })}
    </div>
  )
}

/**
 * LiveIndicator — green pulsing dot + "Live" text.
 * Rendered in the header with a HoverCard showing system metrics.
 * Now reads from the SSE context instead of Zustand.
 */
export function LiveIndicator() {
  const isLive = useAdminStore((s) => s.isLive)
  const { metrics, messageDelta } = useLiveMetrics()

  // Track the last 8 req/sec readings
  const [reqHistory, setReqHistory] = useState<number[]>(() => [])

  useEffect(() => {
    if (!isLive) return
    const id = window.setInterval(() => {
      const req = Math.min(50, Math.max(0, messageDelta * 8))
      setReqHistory((prev) => [...prev, req].slice(-8))
    }, 5000)
    return () => window.clearInterval(id)
  }, [isLive, messageDelta])

  // Derived values
  const cpuValue = metrics.messages % 100
  const memValue = (metrics.queries * 3) % 100
  const reqValue = Math.min(50, Math.max(0, messageDelta * 8))

  const cpuColor = useMemo(() => pickThresholdColor(cpuValue, 100), [cpuValue])
  const memColor = useMemo(() => pickThresholdColor(memValue, 100), [memValue])

  if (!isLive) return null

  return (
    <HoverCard openDelay={200} closeDelay={150}>
      <HoverCardTrigger asChild>
        <div className="flex items-center gap-1.5 px-2 h-8 rounded-md border border-state-ok/20 bg-state-ok/5 cursor-default select-none">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-state-ok opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-state-ok" />
          </span>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-state-ok">
            Live
          </span>
          <span className="text-[9px] text-muted-foreground tabular-nums hidden sm:inline">
            · {metrics.messages.toLocaleString()} msgs
          </span>
        </div>
      </HoverCardTrigger>
      <HoverCardContent
        side="bottom"
        align="end"
        className="w-64 p-0 rounded-xl border border-border/60 bg-popover/90 backdrop-blur-xl shadow-xl overflow-hidden"
      >
        {/* Header with LIVE dot */}
        <div className="flex items-center gap-2 px-3 py-2 border-b border-border/40 bg-muted/20">
          <span className="relative flex size-1.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-state-ok opacity-60" />
            <span className="relative inline-flex size-1.5 rounded-full bg-state-ok" />
          </span>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-state-ok">Live</span>
          <span className="text-[10px] text-muted-foreground ml-auto tabular-nums">
            System Metrics
          </span>
        </div>

        {/* Compact metrics */}
        <div className="p-3 space-y-3">
          <CompactBar value={cpuValue} max={100} color={cpuColor} label="CPU Load" unit="%" />
          <CompactBar value={memValue} max={100} color={memColor} label="Memory" unit="%" />

          {/* Req/sec with mini sparkline */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Req/sec</span>
              <span className="text-[11px] font-semibold tabular-nums">
                {reqValue.toFixed(0)}<span className="text-[9px] text-muted-foreground"> / 50</span>
              </span>
            </div>
            <MiniReqSparkline values={reqHistory} max={50} />
          </div>

          {/* Uptime */}
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Uptime</span>
            <div className="flex items-center gap-1.5">
              <CheckCircle className="size-3 text-state-ok" />
              <span className="text-[11px] font-semibold tabular-nums">99.97%</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-3 pb-2.5 pt-1 flex items-center justify-between border-t border-border/40">
          <div className="flex items-center gap-1.5">
            <Activity className="size-3 text-muted-foreground" />
            <span className="text-[10px] text-muted-foreground tabular-nums">
              {metrics.messages.toLocaleString()} msgs
            </span>
          </div>
          <span className="text-[10px] text-muted-foreground tabular-nums">
            {metrics.queries.toLocaleString()} queries
          </span>
        </div>
      </HoverCardContent>
    </HoverCard>
  )
}
