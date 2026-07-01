'use client'

import { useEffect, useRef, useCallback, useState } from 'react'
import { io, Socket } from 'socket.io-client'

// ---------------------------------------------------------------------------
// Types — mirrors the WS service event payloads
// ---------------------------------------------------------------------------

export interface WorkflowStepUpdate {
  workflowId: string
  stepIndex: number
  stepName: string
  status: 'running' | 'completed' | 'failed' | 'skipped'
  output?: string
  timestamp: number
}

export interface WorkflowExecutionEnded {
  workflowId: string
  status: 'success' | 'failed'
  timestamp: number
}

export interface NotificationPush {
  id: number
  type: 'error' | 'warn' | 'ok' | 'info'
  title: string
  message: string
  area: string
  timestamp: number
}

export interface ChannelStatusUpdate {
  channelId: number
  status: 'connected' | 'online' | 'offline' | 'not-configured'
  latency?: number
  timestamp: number
}

interface UseWebSocketReturn {
  isConnected: boolean
  workflowSteps: WorkflowStepUpdate[]
  latestStep: WorkflowStepUpdate | null
  notifications: NotificationPush[]
  channelStatuses: Map<number, ChannelStatusUpdate>
  runWorkflow: (workflowId: string) => void
}

// ---------------------------------------------------------------------------
// Singleton socket manager to prevent multiple connections
// ---------------------------------------------------------------------------

let socketInstance: Socket | null = null
let connectionCount = 0

function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io('/?XTransformPort=3003', {
      transports: ['websocket', 'polling'],
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 30000,
    })
  }
  return socketInstance
}

// ---------------------------------------------------------------------------
// Hook — useWebSocket
//
// Connects to the Row-Bot WebSocket service and provides:
//   - Workflow step updates
//   - Notification push
//   - Channel status heartbeat
//   - runWorkflow() action
//
// Memory safety:
//   - Singleton socket shared across hook instances
//   - Event listeners cleaned up on unmount
//   - Bounded arrays (max 50 workflow steps, 20 notifications)
// ---------------------------------------------------------------------------
export function useWebSocket(): UseWebSocketReturn {
  const [isConnected, setIsConnected] = useState(false)
  const [workflowSteps, setWorkflowSteps] = useState<WorkflowStepUpdate[]>([])
  const [latestStep, setLatestStep] = useState<WorkflowStepUpdate | null>(null)
  const [notifications, setNotifications] = useState<NotificationPush[]>([])
  const [channelStatuses, setChannelStatuses] = useState<Map<number, ChannelStatusUpdate>>(new Map())

  const socketRef = useRef<Socket | null>(null)

  // ── Initialize connection ───────────────────────────────────────────────
  useEffect(() => {
    const socket = getSocket()
    socketRef.current = socket

    connectionCount++

    // Connect if not already connected
    if (!socket.connected) {
      socket.connect()
    }

    // ── Event handlers ──────────────────────────────────────────────────
    const onConnect = () => setIsConnected(true)
    const onDisconnect = () => setIsConnected(false)

    const onWorkflowStep = (update: WorkflowStepUpdate) => {
      setLatestStep(update)
      setWorkflowSteps((prev) => [...prev.slice(-49), update]) // Cap at 50
    }

    const onWorkflowEnded = (_data: WorkflowExecutionEnded) => {
      // Could use this to clear step state
    }

    const onNotificationPush = (notification: NotificationPush) => {
      setNotifications((prev) => [notification, ...prev.slice(0, 19)]) // Cap at 20
    }

    const onChannelStatus = (update: ChannelStatusUpdate) => {
      setChannelStatuses((prev) => {
        const next = new Map(prev)
        next.set(update.channelId, update)
        return next
      })
    }

    // ── Register handlers ──────────────────────────────────────────────
    socket.on('connect', onConnect)
    socket.on('disconnect', onDisconnect)
    socket.on('workflow:step-update', onWorkflowStep)
    socket.on('workflow:execution-ended', onWorkflowEnded)
    socket.on('notification:push', onNotificationPush)
    socket.on('channel:status', onChannelStatus)

    // ── Cleanup on unmount ─────────────────────────────────────────────
    return () => {
      socket.off('connect', onConnect)
      socket.off('disconnect', onDisconnect)
      socket.off('workflow:step-update', onWorkflowStep)
      socket.off('workflow:execution-ended', onWorkflowEnded)
      socket.off('notification:push', onNotificationPush)
      socket.off('channel:status', onChannelStatus)

      connectionCount--
      // Only disconnect if no more consumers
      if (connectionCount <= 0) {
        socket.disconnect()
        socketInstance = null
        connectionCount = 0
      }
    }
  }, [])

  // ── runWorkflow action ──────────────────────────────────────────────────
  const runWorkflow = useCallback((workflowId: string) => {
    if (socketRef.current?.connected) {
      socketRef.current.emit('workflow:run', { workflowId })
    }
  }, [])

  return {
    isConnected,
    workflowSteps,
    latestStep,
    notifications,
    channelStatuses,
    runWorkflow,
  }
}
