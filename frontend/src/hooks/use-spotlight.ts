'use client'

import { useCallback } from 'react'

/**
 * Returns an onMouseMove handler that updates CSS custom properties --mx and --my
 * on the hovered element, enabling the .spotlight-card cursor-follow effect.
 *
 * Usage:
 *   <Card onMouseMove={useSpotlight()} className="spotlight-card">...</Card>
 */
export function useSpotlight() {
  return useCallback((e: React.MouseEvent<HTMLElement>) => {
    const target = e.currentTarget
    const rect = target.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * 100
    const y = ((e.clientY - rect.top) / rect.height) * 100
    target.style.setProperty('--mx', `${x}%`)
    target.style.setProperty('--my', `${y}%`)
  }, [])
}
