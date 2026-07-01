'use client'

import { motion } from 'framer-motion'
import type { AreaKey } from '@/lib/admin-store'

// ----- SkeletonCard -----
export function SkeletonCard({ className = '' }: { className?: string }) {
  return (
    <div
      className={`skeleton-shimmer rounded-xl h-[120px] border border-border/50 p-5 flex flex-col justify-center gap-3 ${className}`}
    >
      <div className="skeleton-shimmer h-3 w-1/2 rounded" />
      <div className="skeleton-shimmer h-5 w-3/4 rounded" />
      <div className="skeleton-shimmer h-3 w-2/3 rounded" />
    </div>
  )
}

// ----- SkeletonTable -----
export function SkeletonTable({ rows = 4, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="rounded-xl border border-border/50 overflow-hidden">
      {/* Header row */}
      <div className="flex gap-4 px-5 py-3 border-b border-border/30">
        {Array.from({ length: cols }).map((_, i) => (
          <div key={`h-${i}`} className="skeleton-shimmer h-3 flex-1 rounded" />
        ))}
      </div>
      {/* Data rows */}
      {Array.from({ length: rows }).map((_, r) => (
        <div
          key={`r-${r}`}
          className="flex gap-4 px-5 py-4 border-b border-border/20 last:border-b-0"
        >
          {Array.from({ length: cols }).map((_, c) => (
            <div key={`c-${c}`} className="skeleton-shimmer h-3 flex-1 rounded" />
          ))}
        </div>
      ))}
    </div>
  )
}

// ----- Wide skeleton (for chart area) -----
function SkeletonWide() {
  return (
    <div className="skeleton-shimmer rounded-xl h-[200px] border border-border/50" />
  )
}

// ----- Small skeleton card (for channel grid items) -----
function SkeletonSmallCard() {
  return (
    <div className="skeleton-shimmer rounded-xl h-[180px] border border-border/50 p-4 flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <div className="skeleton-shimmer size-11 rounded-xl" />
        <div className="flex-1 space-y-2">
          <div className="skeleton-shimmer h-3 w-3/4 rounded" />
          <div className="skeleton-shimmer h-2 w-1/2 rounded" />
        </div>
      </div>
      <div className="skeleton-shimmer h-6 w-24 rounded-md" />
      <div className="skeleton-shimmer h-4 w-full rounded mt-auto" />
    </div>
  )
}

// ----- AreaSkeleton -----
const containerVariants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.06 },
  },
}

const itemVariants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] as const } },
}

export function AreaSkeleton({ areaKey }: { areaKey: AreaKey }) {
  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="show"
      className="space-y-5"
    >
      {areaKey === 'overview' && (
        <>
          <motion.div variants={itemVariants} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </motion.div>
          <motion.div variants={itemVariants}>
            <SkeletonWide />
          </motion.div>
        </>
      )}

      {areaKey === 'models' && (
        <motion.div variants={itemVariants}>
          <SkeletonTable rows={4} cols={4} />
        </motion.div>
      )}

      {areaKey === 'channels' && (
        <>
          <motion.div variants={itemVariants} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </motion.div>
          <motion.div variants={itemVariants} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <SkeletonSmallCard />
            <SkeletonSmallCard />
            <SkeletonSmallCard />
            <SkeletonSmallCard />
            <SkeletonSmallCard />
            <SkeletonSmallCard />
          </motion.div>
        </>
      )}

      {areaKey === 'tools' && (
        <motion.div variants={itemVariants}>
          <SkeletonTable rows={4} cols={4} />
        </motion.div>
      )}

      {areaKey === 'knowledge' && (
        <motion.div variants={itemVariants}>
          <SkeletonTable rows={4} cols={5} />
        </motion.div>
      )}

      {areaKey === 'workflows' && (
        <motion.div variants={itemVariants}>
          <SkeletonTable rows={4} cols={6} />
        </motion.div>
      )}

      {areaKey === 'system' && (
        <motion.div variants={itemVariants}>
          <SkeletonTable rows={4} cols={4} />
        </motion.div>
      )}
    </motion.div>
  )
}
