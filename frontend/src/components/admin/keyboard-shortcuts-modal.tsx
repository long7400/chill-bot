'use client'

import { useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { useAdminStore } from '@/lib/admin-store'
import { useTheme } from 'next-themes'
import { buildShortcuts, type Shortcut } from '@/hooks/use-keyboard-shortcuts'
import { Search, Keyboard, Command, CornerDownLeft, X } from 'lucide-react'

const kbdClassName =
  'pointer-events-none inline-flex h-5 min-w-[1.25rem] select-none items-center justify-center gap-0.5 rounded border border-white/15 bg-white/[0.06] px-1.5 font-mono text-[10px] font-semibold text-white/80 shadow-[0_1px_0_0_rgba(255,255,255,0.04)_inset,0_1.5px_0_-1px_rgba(0,0,0,0.4)]'

function KbdRow({ keys }: { keys: string[] }) {
  return (
    <div className="flex items-center gap-1">
      {keys.map((k, i) => (
        <span key={`${k}-${i}`} className={kbdClassName}>
          {k}
        </span>
      ))}
    </div>
  )
}

function ShortcutRow({ shortcut }: { shortcut: Shortcut }) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.15 }}
      className="group flex items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 hover:bg-white/[0.04] transition-colors"
    >
      <span className="text-[12px] text-white/75 leading-tight">
        {shortcut.description}
      </span>
      <KbdRow keys={shortcut.display} />
    </motion.div>
  )
}

const categoryMeta: Record<
  Shortcut['category'],
  { label: string; icon: React.ElementType; accent: string }
> = {
  Navigation: {
    label: 'Navigation',
    icon: Command,
    accent: 'from-orange-500/30 to-orange-500/0',
  },
  Actions: {
    label: 'Actions',
    icon: Keyboard,
    accent: 'from-sky-500/30 to-sky-500/0',
  },
}

export function KeyboardShortcutsModal() {
  const open = useAdminStore((s) => s.shortcutsModalOpen)
  const setOpen = useAdminStore((s) => s.setShortcutsModalOpen)
  const setActiveArea = useAdminStore((s) => s.setActiveArea)
  const setCommandPaletteOpen = useAdminStore((s) => s.setCommandPaletteOpen)
  const { theme, setTheme } = useTheme()
  const [query, setQuery] = useState('')

  const allShortcuts = useMemo(
    () =>
      buildShortcuts({
        setActiveArea,
        setCommandPaletteOpen,
        setShortcutsModalOpen: setOpen,
        theme,
        setTheme,
      }),
    [setActiveArea, setCommandPaletteOpen, setOpen, theme, setTheme],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return allShortcuts
    return allShortcuts.filter(
      (s) =>
        s.description.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.display.join(' ').toLowerCase().includes(q),
    )
  }, [allShortcuts, query])

  const navShortcuts = filtered.filter((s) => s.category === 'Navigation')
  const actionShortcuts = filtered.filter((s) => s.category === 'Actions')

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        showCloseButton={false}
        className="max-w-2xl gap-0 overflow-hidden rounded-xl border border-white/10 bg-[oklch(0.16_0_0)] p-0 text-white shadow-2xl dark"
      >
        {/* Gradient border glow */}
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
                    <div className="flex size-9 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04]">
                      <Keyboard className="size-4 text-orange-400" />
                    </div>
                    <div>
                      <DialogTitle className="text-base font-semibold tracking-tight text-white">
                        Keyboard Shortcuts
                      </DialogTitle>
                      <DialogDescription className="text-xs text-white/50 mt-0.5">
                        Master the console without leaving your keyboard.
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

                {/* Search */}
                <div className="relative mt-4">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-white/40" />
                  <Input
                    autoFocus
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter shortcuts…"
                    className="h-9 border-white/10 bg-white/[0.04] pl-9 pr-9 text-sm text-white placeholder:text-white/35 focus-visible:border-orange-500/50 focus-visible:ring-orange-500/20"
                  />
                  {query && (
                    <button
                      onClick={() => setQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white transition-colors"
                      aria-label="Clear filter"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Body — two columns */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-px bg-white/[0.06] border-y border-white/[0.06]">
                {([
                  ['Navigation', navShortcuts],
                  ['Actions', actionShortcuts],
                ] as const).map(([category, items]) => {
                  const meta = categoryMeta[category]
                  const Icon = meta.icon
                  return (
                    <div
                      key={category}
                      className="relative bg-[oklch(0.16_0_0)] p-3"
                    >
                      <div
                        aria-hidden
                        className={`pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r ${meta.accent}`}
                      />
                      <div className="flex items-center gap-2 px-2.5 py-1.5">
                        <Icon className="size-3.5 text-white/55" />
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
                          {meta.label}
                        </span>
                        <span className="ml-auto text-[10px] tabular-nums text-white/30">
                          {items.length}
                        </span>
                      </div>
                      <div className="mt-1 space-y-0.5">
                        <AnimatePresence mode="popLayout">
                          {items.length === 0 ? (
                            <motion.div
                              key="empty"
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              className="px-2.5 py-6 text-center text-xs text-white/35"
                            >
                              No shortcuts match
                            </motion.div>
                          ) : (
                            items.map((s) => (
                              <ShortcutRow key={`${s.category}-${s.description}`} shortcut={s} />
                            ))
                          )}
                        </AnimatePresence>
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between gap-3 px-6 py-3.5">
                <div className="flex items-center gap-2 text-[11px] text-white/45">
                  <CornerDownLeft className="size-3" />
                  <span>
                    Tip: shortcuts are disabled while typing in inputs.
                  </span>
                </div>
                <Button
                  size="sm"
                  onClick={() => setOpen(false)}
                  className="h-8 gap-1.5 bg-orange-500 text-white hover:bg-orange-600"
                >
                  Got it
                  <kbd className="pointer-events-none ml-1 inline-flex h-4 select-none items-center rounded border border-white/20 bg-white/10 px-1 font-mono text-[9px] font-semibold text-white/80">
                    ↵
                  </kbd>
                </Button>
              </div>
        </motion.div>
      </DialogContent>
    </Dialog>
  )
}
