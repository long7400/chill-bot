'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import type { LiveMetrics } from '@/lib/api/contracts'

// ---------------------------------------------------------------------------
// SSE hook — connects to /api/events EventSource
// ---------------------------------------------------------------------------

interface UseSSEMetricsReturn {
  metrics: LiveMetrics | null
  isConnected: boolean
  reconnect: () => void
}

export function useSSEMetrics(): UseSSEMetricsReturn {
  const [metrics, setMetrics] = useState<LiveMetrics | null>(null)
  const [isConnected, setIsConnected] = useState(false)
  const eventSourceRef = useRef<EventSource | null>(null)
  const reconnectAttemptRef = useRef(0)
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Use a ref to hold the connect function so the onerror closure can call it
  const connectFnRef = useRef<() => void>(() => {})

  const scheduleReconnect = useCallback(() => {
    const delay = Math.min(1000 * Math.pow(2, reconnectAttemptRef.current), 30_000)
    reconnectAttemptRef.current += 1
    reconnectTimerRef.current = setTimeout(() => {
      connectFnRef.current()
    }, delay)
  }, [])

  const connect = useCallback(() => {
    // Clean up any existing connection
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

    es.onmessage = (event) => {
      try {
        const raw = JSON.parse(event.data)
        // SSE events may wrap payload in { type, data } or send directly
        const payload: LiveMetrics = raw.data ?? raw
        if (payload.messages !== undefined) {
          setMetrics(payload)
        }
      } catch {
        // Ignore malformed events
      }
    }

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

  // Keep the ref in sync via an effect (avoids updating ref during render)
  useEffect(() => {
    connectFnRef.current = connect
  }, [connect])

  const reconnect = useCallback(() => {
    reconnectAttemptRef.current = 0
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current)
      reconnectTimerRef.current = null
    }
    connect()
  }, [connect])

  useEffect(() => {
    // Schedule connection on next tick to avoid synchronous setState in effect
    const timer = setTimeout(() => {
      connectFnRef.current()
    }, 0)

    return () => {
      clearTimeout(timer)
      if (eventSourceRef.current) {
        eventSourceRef.current.close()
        eventSourceRef.current = null
      }
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current)
        reconnectTimerRef.current = null
      }
    }
  }, [])

  return { metrics, isConnected, reconnect }
}
