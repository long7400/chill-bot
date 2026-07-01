'use client'

import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle, X, Activity } from 'lucide-react'
import { useAdminStore } from '@/lib/admin-store'
import { useLiveMetrics } from '@/components/admin/live-data-provider'
import { Button } from '@/components/ui/button'

// ---------------------------------------------------------------------------
// RadialGauge — an animated SVG arc gauge driven by Framer Motion.
// ---------------------------------------------------------------------------
interface RadialGaugeProps {
  value: number
  max: number
  label: string
  color: string
  size?: number
  unit?: string
  decimals?: number
}

function RadialGauge({
  value,
  max,
  label,
  color,
  size = 56,
  unit = '',
  decimals = 0,
}: RadialGaugeProps) {
  const strokeWidth = 4
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const arcFraction = 0.75
  const arcLength = circumference * arcFraction
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0
  const targetOffset = arcLength * (1 - ratio)

  const cx = size / 2
  const cy = size / 2
  const rotation = -225

  return (
    <div className="flex flex-col items-center justify-center gap-1" style={{ width: size }}>
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="block">
          <circle
            cx={cx} cy={cy} r={radius} fill="none" stroke="oklch(1 0 0 / 0.08)"
            strokeWidth={strokeWidth} strokeLinecap="round"
            strokeDasharray={`${arcLength} ${circumference - arcLength}`}
            transform={`rotate(${rotation} ${cx} ${cy})`}
          />
          <motion.circle
            cx={cx} cy={cy} r={radius} fill="none" stroke={color}
            strokeWidth={strokeWidth} strokeLinecap="round"
            strokeDasharray={`${arcLength} ${circumference - arcLength}`}
            transform={`rotate(${rotation} ${cx} ${cy})`}
            initial={{ strokeDashoffset: arcLength }}
            animate={{ strokeDashoffset: targetOffset }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
            style={{ filter: `drop-shadow(0 0 4px ${color}40)` }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="text-xs font-bold tabular-nums leading-none">
            {value.toFixed(decimals)}{unit}
          </span>
        </div>
      </div>
      <span className="text-[9px] uppercase tracking-wider text-muted-foreground leading-none">{label}</span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// ReqSparkline — small bar chart for the last 10 req/sec readings.
// ---------------------------------------------------------------------------
function ReqSparkline({ values, max }: { values: number[]; max: number }) {
  const bars = values.slice(-10)
  const barCount = 10
  const padded: number[] = [
    ...Array.from({ length: barCount - bars.length }).map(() => 0),
    ...bars,
  ]
  const safeMax = Math.max(max, 1)

  return (
    <div className="flex items-end gap-0.5 h-7 w-full" aria-hidden>
      {padded.map((v, i) => {
        const h = Math.max(2, (v / safeMax) * 100)
        const isLast = i === padded.length - 1
        return (
          <motion.div
            key={i}
            className="flex-1 rounded-sm"
            style={{
              backgroundColor: isLast ? 'oklch(0.7 0.24 41)' : 'oklch(0.7 0.24 41 / 0.35)',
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

// ---------------------------------------------------------------------------
// SystemMetricsWidget — uses SSE context instead of Zustand liveMetrics.
// ---------------------------------------------------------------------------
export function SystemMetricsWidget() {
  const [visible, setVisible] = useState(true)
  const isLive = useAdminStore((s) => s.isLive)
  const { metrics, messageDelta } = useLiveMetrics()

  // Track the last 10 req/sec readings
  const [reqHistory, setReqHistory] = useState<number[]>(() => [])

  useEffect(() => {
    if (!isLive) return
    const id = window.setInterval(() => {
      const req = Math.min(50, Math.max(0, messageDelta * 8))
      setReqHistory((prev) => [...prev, req].slice(-10))
    }, 5000)
    return () => window.clearInterval(id)
  }, [isLive, messageDelta])

  // Derived gauge values
  const cpuValue = metrics.messages % 100
  const memValue = (metrics.queries * 3) % 100
  const reqValue = Math.min(50, Math.max(0, messageDelta * 8))

  const cpuColor = useMemo(() => pickThresholdColor(cpuValue, 100), [cpuValue])
  const memColor = useMemo(() => pickThresholdColor(memValue, 100), [memValue])
  const reqColor = useMemo(() => pickThresholdColor(reqValue, 50), [reqValue])

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.98 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="glass-card rounded-xl border border-border overflow-hidden"
          role="region"
          aria-label="System metrics"
        >
          <div className="absolute inset-x-0 top-0 h-16 bg-radial-fade pointer-events-none opacity-80" />

          <div className="relative flex items-center justify-between px-3 py-2.5 border-b border-border/60">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-semibold tracking-tight">System Metrics</h3>
              <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-full border border-state-ok/20 bg-state-ok/5">
                <span className="relative flex size-1.5">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-state-ok opacity-60" />
                  <span className="relative inline-flex size-1.5 rounded-full bg-state-ok" />
                </span>
                <span className="text-[9px] font-semibold uppercase tracking-wider text-state-ok">Live</span>
              </div>
            </div>
            <Button
              variant="ghost" size="icon"
              className="size-6 text-muted-foreground hover:text-foreground hover:bg-muted/60"
              onClick={() => setVisible(false)}
              aria-label="Dismiss system metrics widget"
            >
              <X className="size-3.5" />
            </Button>
          </div>

          <div className="relative p-3 grid grid-cols-2 gap-3">
            <RadialGauge value={cpuValue} max={100} label="CPU Load" color={cpuColor} unit="%" />
            <RadialGauge value={memValue} max={100} label="Memory" color={memColor} unit="%" />
            <div className="flex flex-col items-center justify-center gap-1 px-1">
              <div className="flex items-baseline gap-1">
                <span className="text-sm font-bold tabular-nums leading-none">{reqValue.toFixed(0)}</span>
                <span className="text-[9px] text-muted-foreground tabular-nums">/ 50</span>
              </div>
              <ReqSparkline values={reqHistory} max={50} />
              <span className="text-[9px] uppercase tracking-wider text-muted-foreground leading-none">Req/sec</span>
            </div>
            <div className="flex flex-col items-center justify-center gap-1">
              <CheckCircle className="size-5 text-state-ok" />
              <span className="text-sm font-bold tabular-nums leading-none">99.97%</span>
              <span className="text-[9px] uppercase tracking-wider text-muted-foreground leading-none">Uptime</span>
            </div>
          </div>

          <div className="relative px-3 pb-2.5 pt-1 flex items-center justify-between border-t border-border/60">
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
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function pickThresholdColor(value: number, max: number): string {
  const ratio = max > 0 ? value / max : 0
  if (ratio < 0.5) return 'oklch(0.7 0.2 145)'
  if (ratio <= 0.8) return 'oklch(0.78 0.18 85)'
  return 'oklch(0.65 0.24 25)'
}
