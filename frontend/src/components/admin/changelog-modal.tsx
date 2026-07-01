'use client'

import { motion } from 'framer-motion'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useAdminStore } from '@/lib/admin-store'
import { Sparkles, X, CheckCircle2 } from 'lucide-react'

// ---------------------------------------------------------------------------
// Hardcoded changelog data
// ---------------------------------------------------------------------------
const changelog = [
  {
    version: '2.4.1',
    date: '2025-06-23',
    highlights: [
      'Drag-and-drop workflow reordering',
      'Activity audit log panel',
      'System metrics real-time gauges',
      'CSV/JSON data export',
      'Premium card spotlight effects',
    ],
  },
  {
    version: '2.4.0',
    date: '2025-06-22',
    highlights: [
      'Keyboard shortcuts system (⌘K, 1-7, ?)',
      'CRUD modals with form validation',
      'Live data simulation engine',
      'Bulk workflow selection & delete',
    ],
  },
  {
    version: '2.3.0',
    date: '2025-06-21',
    highlights: [
      'Tools area redesign with Recharts',
      'MCP server status indicators',
      'Skills per-icon accent bars',
      'Plugin management workflow',
    ],
  },
  {
    version: '2.2.0',
    date: '2025-06-20',
    highlights: [
      'Activity heatmap in Overview',
      'AnimatedNumber count-up component',
      'Form validation in System Preferences',
      'Dark/light theme transition animation',
    ],
  },
]

// ---------------------------------------------------------------------------
// ChangelogModal
// ---------------------------------------------------------------------------
export function ChangelogModal() {
  const open = useAdminStore((s) => s.changelogOpen)
  const setOpen = useAdminStore((s) => s.setChangelogOpen)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        showCloseButton={false}
        className="max-w-lg gap-0 overflow-hidden rounded-xl border border-white/10 bg-[oklch(0.16_0_0)] p-0 text-white shadow-2xl dark"
      >
        {/* Gradient border glow (matching keyboard-shortcuts-modal pattern) */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-xl"
          style={{
            background:
              'linear-gradient(135deg, oklch(0.7 0.24 41 / 0.6), oklch(0.6 0.16 240 / 0.2) 50%, transparent 80%)',
            padding: 1,
            WebkitMask:
              'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
            WebkitMaskComposite: 'xor',
            maskComposite: 'exclude',
          }}
        />
        {/* Top glow accent */}
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 left-1/2 h-48 w-[120%] -translate-x-1/2 rounded-[100%] opacity-60 blur-3xl"
          style={{
            background:
              'radial-gradient(ellipse at center, oklch(0.7 0.24 41 / 0.25), transparent 70%)',
          }}
        />

        <motion.div
          initial={{ opacity: 0, y: 8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="relative"
        >
          {/* Header */}
          <div className="relative px-6 pt-6 pb-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex size-9 items-center justify-center rounded-lg border border-white/10 bg-primary/10">
                  <Sparkles className="size-4 text-orange-400" />
                </div>
                <div>
                  <DialogTitle className="text-base font-semibold tracking-tight text-white">
                    What&apos;s New
                  </DialogTitle>
                  <DialogDescription className="text-xs text-white/50 mt-0.5">
                    Latest updates and improvements
                  </DialogDescription>
                </div>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="flex size-8 items-center justify-center rounded-md text-white/40 hover:text-white hover:bg-white/[0.06] transition-colors"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>

          {/* Body — scrollable changelog entries */}
          <ScrollArea className="max-h-[400px]">
            <div className="px-6 pb-6 space-y-0">
              {changelog.map((entry, index) => (
                <div key={entry.version}>
                  {/* Version header */}
                  <div className="flex items-center gap-2 mb-2.5">
                    <span className="inline-flex items-center gap-1.5 rounded bg-primary/10 px-1.5 py-0.5 font-mono text-xs text-primary tabular-nums">
                      v{entry.version}
                    </span>
                    {index === 0 && (
                      <span className="inline-flex items-center rounded bg-primary px-1.5 py-0.5 text-[9px] font-bold text-primary-foreground uppercase tracking-wider">
                        NEW
                      </span>
                    )}
                    <span className="text-[11px] text-white/40 tabular-nums ml-auto">
                      {entry.date}
                    </span>
                  </div>

                  {/* Highlights list */}
                  <ul className="space-y-1.5 mb-1">
                    {entry.highlights.map((highlight) => (
                      <li
                        key={highlight}
                        className="flex items-start gap-2 text-xs text-white/75"
                      >
                        <CheckCircle2 className="size-3.5 text-state-ok shrink-0 mt-0.5" />
                        <span>{highlight}</span>
                      </li>
                    ))}
                  </ul>

                  {/* Separator between versions */}
                  {index < changelog.length - 1 && (
                    <div className="border-t border-white/[0.06] my-3" />
                  )}
                </div>
              ))}
            </div>
          </ScrollArea>
        </motion.div>
      </DialogContent>
    </Dialog>
  )
}
