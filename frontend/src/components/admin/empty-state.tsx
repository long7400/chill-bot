'use client'

import { motion } from 'framer-motion'
import { Button } from '@/components/ui/button'

interface EmptyStateProps {
  icon: React.ElementType
  title: string
  description: string
  action?: { label: string; onClick: () => void }
}

export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.1, duration: 0.3, ease: [0.22, 1, 0.36, 1] as const }}
      className="flex flex-col items-center justify-center py-16 px-4"
    >
      <div className="flex size-14 items-center justify-center rounded-2xl bg-muted/30 border border-border/50 mb-4">
        <Icon className="size-6 text-muted-foreground/40" />
      </div>
      <h3 className="text-sm font-medium text-center">{title}</h3>
      <p className="text-xs text-muted-foreground mt-1 text-center max-w-[280px]">
        {description}
      </p>
      {action && (
        <Button
          size="sm"
          className="mt-4 h-8 gap-1.5 glow-primary"
          onClick={action.onClick}
        >
          {action.label}
        </Button>
      )}
    </motion.div>
  )
}
