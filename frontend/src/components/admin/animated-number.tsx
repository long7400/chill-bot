'use client'

import { useEffect, useRef, useMemo } from 'react'

interface AnimatedNumberProps {
  value: number | string
  className?: string
  duration?: number
}

export function AnimatedNumber({ value, className = '', duration = 800 }: AnimatedNumberProps) {
  const frameRef = useRef<number>(0)
  const fromRef = useRef(0)
  const displayRef = useRef<HTMLSpanElement>(null)

  const numericValue = useMemo(() => {
    const n = Number(String(value).replace(/,/g, ''))
    return isNaN(n) ? null : n
  }, [value])

  useEffect(() => {
    if (numericValue === null) return

    const from = fromRef.current
    const to = numericValue
    fromRef.current = to

    if (from === to) return

    const el = displayRef.current
    if (!el) return

    const start = performance.now()
    const animate = (now: number) => {
      const elapsed = now - start
      const progress = Math.min(elapsed / duration, 1)
      const eased = 1 - Math.pow(1 - progress, 3)
      const current = Math.round(from + (to - from) * eased)
      el.textContent = current.toLocaleString()
      if (progress < 1) {
        frameRef.current = requestAnimationFrame(animate)
      }
    }
    frameRef.current = requestAnimationFrame(animate)

    return () => {
      if (frameRef.current) cancelAnimationFrame(frameRef.current)
    }
  }, [numericValue, duration])

  return (
    <span ref={displayRef} className={`tabular-nums ${className}`}>
      {numericValue !== null ? numericValue.toLocaleString() : String(value)}
    </span>
  )
}
