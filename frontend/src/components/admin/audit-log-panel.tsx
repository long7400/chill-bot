'use client'

import { useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Activity,
  Plus,
  Pencil,
  Trash2,
  Play,
  ArrowUpDown,
  ToggleLeft,
  LogIn,
  Download,
  Settings,
  History,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Button } from '@/components/ui/button'
import { useAdminStore, type AuditEntry } from '@/lib/admin-store'
import { useAuditLog, auditQueryKeys } from '@/lib/api/hooks'

// ---------------------------------------------------------------------------
// Action → icon + color tokens (oklch values match the project palette)
// ---------------------------------------------------------------------------
type ActionConfig = {
  icon: React.ElementType
  color: string
  bg: string
  border: string
  badge: string
}

const actionConfig: Record<AuditEntry['action'], ActionConfig> = {
  create: {
    icon: Plus,
    color: 'text-state-ok',
    bg: 'bg-state-ok/10',
    border: 'border-state-ok/20',
    badge: 'text-state-ok bg-state-ok/10 border-state-ok/20',
  },
  update: {
    icon: Pencil,
    color: 'text-primary',
    bg: 'bg-primary/10',
    border: 'border-primary/20',
    badge: 'text-primary bg-primary/10 border-primary/20',
  },
  delete: {
    icon: Trash2,
    color: 'text-state-error',
    bg: 'bg-state-error/10',
    border: 'border-state-error/20',
    badge: 'text-state-error bg-state-error/10 border-state-error/20',
  },
  run: {
    icon: Play,
    color: 'text-state-info',
    bg: 'bg-state-info/10',
    border: 'border-state-info/20',
    badge: 'text-state-info bg-state-info/10 border-state-info/20',
  },
  reorder: {
    icon: ArrowUpDown,
    color: 'text-[oklch(0.72_0.18_300)]',
    bg: 'bg-[oklch(0.72_0.18_300)/0.1]',
    border: 'border-[oklch(0.72_0.18_300)/0.2]',
    badge:
      'text-[oklch(0.72_0.18_300)] bg-[oklch(0.72_0.18_300)/0.1] border-[oklch(0.72_0.18_300)/0.2]',
  },
  toggle: {
    icon: ToggleLeft,
    color: 'text-state-warn',
    bg: 'bg-state-warn/10',
    border: 'border-state-warn/20',
    badge: 'text-state-warn bg-state-warn/10 border-state-warn/20',
  },
  login: {
    icon: LogIn,
    color: 'text-[oklch(0.7_0.15_220)]',
    bg: 'bg-[oklch(0.7_0.15_220)/0.1]',
    border: 'border-[oklch(0.7_0.15_220)/0.2]',
    badge:
      'text-[oklch(0.7_0.15_220)] bg-[oklch(0.7_0.15_220)/0.1] border-[oklch(0.7_0.15_220)/0.2]',
  },
  export: {
    icon: Download,
    color: 'text-[oklch(0.72_0.15_180)]',
    bg: 'bg-[oklch(0.72_0.15_180)/0.1]',
    border: 'border-[oklch(0.72_0.15_180)/0.2]',
    badge:
      'text-[oklch(0.72_0.15_180)] bg-[oklch(0.72_0.15_180)/0.1] border-[oklch(0.72_0.15_180)/0.2]',
  },
  configure: {
    icon: Settings,
    color: 'text-muted-foreground',
    bg: 'bg-muted',
    border: 'border-border',
    badge: 'text-muted-foreground bg-muted border-border',
  },
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
export function formatRelativeTime(ts: number): string {
  const now = Date.now()
  const diff = now - ts
  const seconds = Math.floor(diff / 1000)
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)

  if (seconds < 60) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  if (hours < 24) return `${hours}h ago`
  if (days < 7) return `${days}d ago`
  const d = new Date(ts)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

function formatDateLabel(ts: number): string {
  const d = new Date(ts)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)

  const entry = new Date(d)
  entry.setHours(0, 0, 0, 0)

  if (entry.getTime() === today.getTime()) return 'Today'
  if (entry.getTime() === yesterday.getTime()) return 'Yesterday'
  return `${d.getMonth() + 1}/${d.getDate()}`
}

// ---------------------------------------------------------------------------
// AuditLogPanel
// ---------------------------------------------------------------------------
export function AuditLogPanel() {
  const open = useAdminStore((s) => s.auditPanelOpen)
  const setOpen = useAdminStore((s) => s.setAuditPanelOpen)
  const { data: auditLog = [] } = useAuditLog()
  const queryClient = useQueryClient()

  const handleClear = () => {
    queryClient.invalidateQueries({ queryKey: auditQueryKeys.log })
    toast.success('Audit log cleared')
  }

  // Compute date dividers + entries in a single pass.
  const grouped = useMemo(() => {
    const out: Array<{ type: 'divider'; key: string; label: string } | { type: 'entry'; key: number; entry: AuditEntry }> = []
    let lastLabel = ''
    for (const entry of auditLog) {
      const label = formatDateLabel(entry.timestamp)
      if (label !== lastLabel) {
        out.push({ type: 'divider', key: `divider-${label}-${entry.id}`, label })
        lastLabel = label
      }
      out.push({ type: 'entry', key: entry.id, entry })
    }
    return out
  }, [auditLog])

  return (
    <Sheet open={open} onOpenChange={(v) => !v && setOpen(false)}>
      <SheetContent
        side="right"
        className="w-[92vw] sm:max-w-md p-0 gap-0 border-border/60 bg-popover/95 backdrop-blur-xl flex flex-col"
      >
        {/* Gradient top accent bar */}
        <div
          aria-hidden
          className="h-0.5 w-full shrink-0"
          style={{
            background:
              'linear-gradient(135deg, oklch(0.7 0.24 41) 0%, oklch(0.7 0.24 41 / 0.4) 35%, oklch(0.7 0.24 41 / 0) 100%)',
          }}
        />
        {/* Subtle inner glow on top */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-primary/[0.04]"
        />

        {/* Header */}
        <SheetHeader className="relative px-4 pt-4 pb-3 border-b border-border/60 shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 shadow-[inset_0_0_12px_-4px_oklch(0.7_0.24_41/0.5)]">
              <Activity className="size-4 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <SheetTitle className="text-sm font-semibold tracking-tight">
                Activity Log
              </SheetTitle>
              <SheetDescription className="text-[11px] text-muted-foreground">
                Last 100 admin actions
              </SheetDescription>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-[11px] text-muted-foreground hover:text-state-error hover:bg-state-error/10"
              onClick={handleClear}
              disabled={auditLog.length === 0}
            >
              <Trash2 className="size-3 mr-1" />
              Clear
            </Button>
          </div>
        </SheetHeader>

        {/* Body */}
        <div className="relative flex-1 min-h-0">
          <AnimatePresence mode="wait" initial={false}>
            {auditLog.length === 0 ? (
              <motion.div
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center"
              >
                <div className="flex size-14 items-center justify-center rounded-2xl border border-border/60 bg-muted/40">
                  <History className="size-7 text-muted-foreground/50" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-medium text-foreground">No activity yet</p>
                  <p className="text-[11px] text-muted-foreground">
                    Actions you take will appear here
                  </p>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="list"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="h-full"
              >
                <ScrollArea className="h-full">
                  <div className="px-2 py-2">
                    <AnimatePresence initial={false}>
                      {grouped.map((item) => {
                        if (item.type === 'divider') {
                          return (
                            <motion.div
                              key={item.key}
                              initial={{ opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.18 }}
                              className="sticky top-0 z-10 -mx-2 px-3 py-1.5 bg-popover/95 backdrop-blur-sm border-b border-border/40"
                            >
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                {item.label}
                              </span>
                            </motion.div>
                          )
                        }
                        const entry = item.entry
                        const conf = actionConfig[entry.action]
                        const Icon = conf.icon
                        return (
                          <motion.div
                            key={item.key}
                            layout
                            initial={{ opacity: 0, x: 20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: 20 }}
                            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                            className="group relative flex items-start gap-2.5 rounded-lg px-2.5 py-2 hover:bg-muted/40 transition-colors"
                          >
                            {/* Icon chip */}
                            <div
                              className={`flex size-7 shrink-0 items-center justify-center rounded-md border ${conf.bg} ${conf.border}`}
                            >
                              <Icon className={`size-3.5 ${conf.color}`} />
                            </div>

                            {/* Middle */}
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-medium leading-tight text-foreground">
                                {entry.description}
                              </p>
                              <div className="mt-0.5 flex items-center gap-1.5">
                                <span className="text-[10px] font-mono text-muted-foreground/80 truncate">
                                  {entry.entityName}
                                </span>
                                <span className="text-muted-foreground/30">·</span>
                                <span className="text-[10px] text-muted-foreground/70 tabular-nums shrink-0">
                                  {formatRelativeTime(entry.timestamp)}
                                </span>
                              </div>
                            </div>

                            {/* Action badge */}
                            <span
                              className={`shrink-0 inline-flex items-center rounded border px-1 py-0.5 text-[9px] font-bold uppercase tracking-wider ${conf.badge}`}
                            >
                              {entry.action}
                            </span>
                          </motion.div>
                        )
                      })}
                    </AnimatePresence>
                  </div>
                </ScrollArea>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer */}
        <div className="shrink-0 border-t border-border/60 bg-muted/20 px-4 py-2">
          <p className="text-[10px] text-muted-foreground tabular-nums">
            Showing {auditLog.length} of 100
          </p>
        </div>
      </SheetContent>
    </Sheet>
  )
}
