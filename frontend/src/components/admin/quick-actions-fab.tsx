'use client'

import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useTheme } from 'next-themes'
import { toast } from 'sonner'
import {
  Zap,
  GitBranch,
  Radio,
  Brain,
  BookOpen,
  Search,
  Sun,
  Moon,
  type LucideIcon,
} from 'lucide-react'
import { useAdminStore } from '@/lib/admin-store'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'

// ---------------------------------------------------------------------------
// QuickActionsFab — floating action button anchored to the bottom-left of the
// viewport. Collapsed state shows a single Zap button; expanded state reveals
// a vertical stack of 6 quick actions with a dim backdrop.
//
// Position is intentionally bottom-LEFT so it never collides with the system
// metrics widget (bottom-right) or the Sonner toaster (bottom-right).
// ---------------------------------------------------------------------------

interface QuickAction {
  id: string
  label: string
  icon: LucideIcon
  run: () => void
}

export function QuickActionsFab() {
  const [expanded, setExpanded] = useState(false)
  const openModal = useAdminStore((s) => s.openModal)
  const setCommandPaletteOpen = useAdminStore((s) => s.setCommandPaletteOpen)

  // next-themes: `theme` is undefined on SSR / first client render. Treat
  // undefined as dark (the default) so the icon is correct on first paint
  // without needing a mounted flag (which would trigger a cascading render).
  const { theme, setTheme } = useTheme()
  const isDark = theme === 'dark' || theme === undefined

  const handleAction = (action: QuickAction) => {
    action.run()
    setExpanded(false)
  }

  const actions: QuickAction[] = [
    {
      id: 'new-workflow',
      label: 'New Workflow',
      icon: GitBranch,
      run: () => {
        openModal('workflow')
        toast.success('Opening new workflow form', {
          description: 'Configure trigger, steps, and schedule.',
        })
      },
    },
    {
      id: 'add-channel',
      label: 'Add Channel',
      icon: Radio,
      run: () => {
        openModal('channel')
        toast.success('Opening new channel form', {
          description: 'Connect a messaging platform.',
        })
      },
    },
    {
      id: 'add-provider',
      label: 'Add Provider',
      icon: Brain,
      run: () => {
        openModal('provider')
        toast.success('Opening new provider form', {
          description: 'Configure an LLM provider.',
        })
      },
    },
    {
      id: 'add-entity',
      label: 'Add Knowledge Entity',
      icon: BookOpen,
      run: () => {
        openModal('entity')
        toast.success('Opening new entity form', {
          description: 'Add a document or entity to the knowledge base.',
        })
      },
    },
    {
      id: 'command-palette',
      label: 'Open Command Palette',
      icon: Search,
      run: () => {
        setCommandPaletteOpen(true)
      },
    },
    {
      id: 'toggle-theme',
      label: 'Toggle Theme',
      icon: isDark ? Sun : Moon,
      run: () => {
        const next = isDark ? 'light' : 'dark'
        setTheme(next)
        toast.info(`Switched to ${next} theme`)
      },
    },
  ]

  return (
    <>
      {/* Backdrop — subtle, dismisses the FAB on click */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setExpanded(false)}
            className="fixed inset-0 z-30 bg-background/20 backdrop-blur-[1px]"
            aria-hidden
          />
        )}
      </AnimatePresence>

      {/* FAB cluster — anchored bottom-left */}
      <div className="fixed bottom-4 left-4 z-40 flex flex-col items-center gap-2.5">
        {/* Expanded action stack (renders ABOVE the main button) */}
        <AnimatePresence>
          {expanded && (
            <motion.div
              className="flex flex-col items-center gap-2.5"
              initial="hidden"
              animate="show"
              exit="hidden"
            >
              {actions.map((action, index) => {
                const Icon = action.icon
                return (
                  <motion.div
                    key={action.id}
                    initial={{ opacity: 0, y: 20, scale: 0.8 }}
                    animate={{ opacity: 1, y: 0, scale: 1, transition: { delay: index * 0.04, duration: 0.22, ease: [0.22, 1, 0.36, 1] } }}
                    exit={{ opacity: 0, y: 20, scale: 0.8, transition: { duration: 0.15, ease: [0.22, 1, 0.36, 1] } }}
                  >
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          onClick={() => handleAction(action)}
                          aria-label={action.label}
                          className="size-10 rounded-full bg-background border border-border shadow-md flex items-center justify-center hover:border-primary hover:text-primary hover:-translate-y-0.5 transition-all group"
                        >
                          <Icon className="size-4" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="right" align="center" className="text-[11px]">
                        {action.label}
                      </TooltipContent>
                    </Tooltip>
                  </motion.div>
                )
              })}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main toggle button — rotates 135° when expanded so the Zap icon
            visually transforms into a "close" gesture. */}
        <motion.button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-label={expanded ? 'Close quick actions' : 'Open quick actions'}
          aria-expanded={expanded}
          animate={{ rotate: expanded ? 135 : 0 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          className="relative size-12 rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 hover:shadow-primary/50 flex items-center justify-center transition-shadow"
        >
          <Zap className="size-5" />
        </motion.button>
      </div>
    </>
  )
}
