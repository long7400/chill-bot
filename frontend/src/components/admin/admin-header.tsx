'use client'

import { useEffect, useState } from 'react'
import { Bell, Search, Moon, Sun, Check, X, AlertTriangle, CheckCircle2, Info, Keyboard, LogOut, User, Settings as SettingsIcon, KeyRound, Loader2, History, Sparkles, ListChecks, Circle } from 'lucide-react'
import { toast } from 'sonner'
import { useTheme } from 'next-themes'
import { useAdminStore, type AreaKey } from '@/lib/admin-store'
import { useNotifications, useDismissNotification, useMarkAllRead, useAuditLog } from '@/lib/api/hooks'
import { useLiveMetrics } from '@/components/admin/live-data-provider'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip'
import { LiveIndicator } from '@/components/admin/live-data-provider'
import { onboardingSteps } from '@/lib/admin-data'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'

const areaLabels: Record<AreaKey, string> = {
  overview: 'Overview',
  models: 'Models & Providers',
  channels: 'Channels',
  tools: 'Tools & Integrations',
  knowledge: 'Knowledge & Memory',
  workflows: 'Workflows',
  system: 'System',
}

const notifConfig = {
  error: { icon: AlertTriangle, color: 'text-state-error', bg: 'bg-state-error/10', border: 'border-state-error/20' },
  warn: { icon: AlertTriangle, color: 'text-state-warn', bg: 'bg-state-warn/10', border: 'border-state-warn/20' },
  ok: { icon: CheckCircle2, color: 'text-state-ok', bg: 'bg-state-ok/10', border: 'border-state-ok/20' },
  info: { icon: Info, color: 'text-state-info', bg: 'bg-state-info/10', border: 'border-state-info/20' },
}

export function AdminHeader() {
  const activeArea = useAdminStore((s) => s.activeArea)
  const setCommandPaletteOpen = useAdminStore((s) => s.setCommandPaletteOpen)
  const setActiveArea = useAdminStore((s) => s.setActiveArea)
  const setShortcutsModalOpen = useAdminStore((s) => s.setShortcutsModalOpen)
  const setChangelogOpen = useAdminStore((s) => s.setChangelogOpen)
  // Notifications via TanStack Query (not Zustand)
  const { data: notifications = [] } = useNotifications()
  const dismissNotifMutation = useDismissNotification()
  const markAllReadMutation = useMarkAllRead()
  // Live pulse via SSE context
  const { metrics } = useLiveMetrics()
  const pulse = metrics.pulse
  const setAuditPanelOpen = useAdminStore((s) => s.setAuditPanelOpen)
  // Audit log via TanStack Query
  const { data: auditLog = [] } = useAuditLog()
  const latestAuditTs = auditLog[0]?.timestamp ?? 0
  const { setTheme, resolvedTheme } = useTheme()
  const [mounted, setMounted] = useState(false)
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  useEffect(() => { setMounted(true) }, [])
  const theme = mounted ? resolvedTheme : 'dark'
  const unreadCount = notifications.filter((n) => !n.read).length
  const hasRecentAudit = latestAuditTs > 0 && Date.now() - latestAuditTs < 5 * 60 * 1000

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    toast.success(`Theme changed to ${next}`, {
      description: `Console is now in ${next} mode.`,
    })
  }

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background/80 backdrop-blur-xl px-4 sticky top-0 z-30">
      <SidebarTrigger className="-ml-1 mr-2" />
      <Breadcrumb className="flex-1">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbPage className="text-muted-foreground text-sm">Row-Bot</BreadcrumbPage>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage className="text-sm font-medium">{areaLabels[activeArea]}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <div className="flex items-center gap-1">
        <div className="hidden md:block mr-1">
          <LiveIndicator />
        </div>

        {/* Onboarding indicator */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 text-muted-foreground hover:text-foreground hover:bg-muted/60"
              onClick={() => setOnboardingOpen(true)}
            >
              <OnboardingRing />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Setup Progress</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-2 text-muted-foreground hover:text-foreground hover:bg-muted/60"
              onClick={() => setCommandPaletteOpen(true)}
            >
              <Search className="size-4" />
              <span className="hidden sm:inline text-xs">Search</span>
              <kbd className="hidden sm:inline-flex h-5 items-center gap-0.5 rounded border border-border bg-muted px-1.5 text-[10px] font-mono text-muted-foreground">
                <span className="text-[9px]">⌘</span>K
              </kbd>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Search (⌘K)</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="size-8 text-muted-foreground hover:text-foreground hover:bg-muted/60"
              onClick={() => setShortcutsModalOpen(true)}
              aria-label="Keyboard shortcuts"
            >
              <Keyboard className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Keyboard shortcuts (?)</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="relative size-8 text-muted-foreground hover:text-foreground hover:bg-muted/60"
              onClick={() => setAuditPanelOpen(true)}
              aria-label="Activity log"
            >
              <History className="size-4" />
              <AnimatePresence>
                {hasRecentAudit && (
                  <motion.span
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0, opacity: 0 }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-primary ring-2 ring-background"
                  />
                )}
              </AnimatePresence>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Activity log</TooltipContent>
        </Tooltip>

        {/* Notification Center */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="size-8 relative hover:bg-muted/60">
              <motion.span
                key={`bell-${pulse}`}
                initial={pulse > 0 ? { rotate: [0, -12, 10, -8, 6, 0] } : false}
                animate={{ rotate: 0 }}
                transition={{ duration: 0.6, ease: 'easeInOut' }}
                className="inline-flex"
              >
                <Bell className="size-4 text-muted-foreground" />
              </motion.span>
              <AnimatePresence>
                {unreadCount > 0 && (
                  <motion.div
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    exit={{ scale: 0 }}
                    className="absolute -top-0.5 -right-0.5 size-4 rounded-full bg-state-error flex items-center justify-center text-[9px] font-bold text-white border-2 border-background"
                  >
                    {unreadCount}
                  </motion.div>
                )}
              </AnimatePresence>
              <span className="sr-only">Notifications</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80 p-0">
            <div className="flex items-center justify-between px-3 py-2.5 border-b border-border">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold">Notifications</span>
                {unreadCount > 0 && (
                  <Badge className="text-[9px] bg-state-error/15 text-state-error border-0 hover:bg-state-error/15">
                    {unreadCount} new
                  </Badge>
                )}
              </div>
              {unreadCount > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 text-[10px] text-muted-foreground hover:text-foreground px-2"
                  onClick={() => markAllReadMutation.mutate()}
                >
                  <Check className="size-3 mr-1" />
                  Mark all read
                </Button>
              )}
            </div>
            <ScrollArea className="h-[320px]">
              {notifications.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-32 gap-2 text-muted-foreground">
                  <Bell className="size-6 opacity-30" />
                  <span className="text-xs">No notifications</span>
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {notifications.map((notif) => {
                    const conf = notifConfig[notif.type]
                    const Icon = conf.icon
                    return (
                      <div
                        key={notif.id}
                        className={`group relative px-3 py-2.5 hover:bg-muted/40 cursor-pointer transition-colors ${
                          !notif.read ? 'bg-primary/[0.02]' : ''
                        }`}
                        onClick={() => setActiveArea(notif.area)}
                      >
                        <div className="flex gap-2.5">
                          <div className={`flex size-7 shrink-0 items-center justify-center rounded-md ${conf.bg} border ${conf.border}`}>
                            <Icon className={`size-3.5 ${conf.color}`} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-medium leading-tight">{notif.title}</span>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation()
                                  dismissNotifMutation.mutate(notif.id)
                                  toast.success('Notification dismissed')
                                }}
                                className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-foreground shrink-0"
                              >
                                <X className="size-3" />
                              </button>
                            </div>
                            <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                              {notif.message}
                            </p>
                            <p className="text-[10px] text-muted-foreground/70 mt-1">{notif.time}</p>
                          </div>
                          {!notif.read && (
                            <span className="absolute right-2 top-3 size-1.5 rounded-full bg-primary" />
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </ScrollArea>
          </DropdownMenuContent>
        </DropdownMenu>

        <Button
          variant="ghost"
          size="icon"
          className="size-8 hover:bg-muted/60"
          onClick={toggleTheme}
        >
          <AnimatePresence mode="wait">
            {theme === 'dark' ? (
              <motion.div
                key="sun"
                initial={{ rotate: -90, opacity: 0 }}
                animate={{ rotate: 0, opacity: 1 }}
                exit={{ rotate: 90, opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                <Sun className="size-4 text-muted-foreground" />
              </motion.div>
            ) : (
              <motion.div
                key="moon"
                initial={{ rotate: 90, opacity: 0 }}
                animate={{ rotate: 0, opacity: 1 }}
                exit={{ rotate: -90, opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                <Moon className="size-4 text-muted-foreground" />
              </motion.div>
            )}
          </AnimatePresence>
          <span className="sr-only">Toggle theme</span>
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="size-8 rounded-full hover:bg-muted/60">
              <Avatar className="size-7 ring-1 ring-border">
                <AvatarFallback className="bg-primary text-primary-foreground text-xs font-semibold">
                  RB
                </AvatarFallback>
              </Avatar>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel className="font-normal p-2">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">Row Bot Admin</span>
                <span className="text-xs text-muted-foreground">admin@rowbot.dev</span>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-xs cursor-pointer gap-2">
              <User className="size-3.5 text-muted-foreground" />
              Profile
            </DropdownMenuItem>
            <DropdownMenuItem className="text-xs cursor-pointer gap-2">
              <SettingsIcon className="size-3.5 text-muted-foreground" />
              Preferences
            </DropdownMenuItem>
            <DropdownMenuItem className="text-xs cursor-pointer gap-2">
              <KeyRound className="size-3.5 text-muted-foreground" />
              API Keys
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-xs cursor-pointer gap-2"
              onClick={() => setChangelogOpen(true)}
            >
              <Sparkles className="size-3.5 text-muted-foreground" />
              What&apos;s New
              <span className="ml-auto inline-flex items-center rounded bg-primary px-1.5 py-0.5 text-[9px] font-bold text-primary-foreground uppercase tracking-wider">
                NEW
              </span>
            </DropdownMenuItem>
            <DropdownMenuItem
              className="text-xs cursor-pointer gap-2"
              onClick={() => setShortcutsModalOpen(true)}
            >
              <Keyboard className="size-3.5 text-muted-foreground" />
              Keyboard Shortcuts
              <kbd className="ml-auto inline-flex h-4 items-center rounded border border-border bg-muted px-1 font-mono text-[9px] font-medium text-muted-foreground">
                ?
              </kbd>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" className="text-xs cursor-pointer gap-2">
              <LogOut className="size-3.5" />
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <OnboardingDialog open={onboardingOpen} onOpenChange={setOnboardingOpen} />
    </header>
  )
}

/**
 * OnboardingRing — shows progress as a small colored ring with fraction text.
 * Pulses subtly when incomplete, shows a green checkmark when complete.
 */
function OnboardingRing() {
  const completedSteps = onboardingSteps.filter((s) => s.done).length
  const totalSteps = onboardingSteps.length
  const allComplete = completedSteps === totalSteps
  const pct = Math.round((completedSteps / totalSteps) * 100)

  // SVG circular progress ring
  const radius = 7
  const circumference = 2 * Math.PI * radius
  const offset = circumference * (1 - pct / 100)

  if (allComplete) {
    return (
      <div className="flex items-center gap-1.5">
        <div className="flex size-5 items-center justify-center rounded-full bg-state-ok/15">
          <CheckCircle2 className="size-3 text-state-ok" />
        </div>
        <span className="text-[10px] font-semibold text-state-ok hidden sm:inline">Done</span>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-1.5">
      <div className="relative size-5">
        <svg width="20" height="20" viewBox="0 0 20 20" className="block -rotate-90">
          {/* Background track */}
          <circle
            cx="10"
            cy="10"
            r={radius}
            fill="none"
            stroke="oklch(1 0 0 / 0.1)"
            strokeWidth="2"
          />
          {/* Progress arc */}
          <motion.circle
            cx="10"
            cy="10"
            r={radius}
            fill="none"
            stroke="oklch(0.7 0.2 41)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] as const }}
          />
        </svg>
        {/* Subtle pulse when incomplete */}
        <span className="absolute inset-0 rounded-full animate-ping bg-primary/10 opacity-40" />
      </div>
      <span className="text-[10px] font-semibold tabular-nums hidden sm:inline">
        {completedSteps}/{totalSteps}
      </span>
    </div>
  )
}

/**
 * OnboardingDialog — rendered as a sibling to the header so the Dialog
 * portal works correctly. Connected via the onboardingOpen state in AdminHeader.
 */
export function OnboardingDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const completedSteps = onboardingSteps.filter((s) => s.done).length
  const totalSteps = onboardingSteps.length
  const allComplete = completedSteps === totalSteps
  const progressPercent = Math.round((completedSteps / totalSteps) * 100)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-popover/90 backdrop-blur-xl border-border/60 shadow-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ListChecks className="size-4 text-primary" />
            Setup Progress
          </DialogTitle>
          <DialogDescription>
            Complete these steps to finish configuring your Row-Bot instance.
          </DialogDescription>
        </DialogHeader>

        {/* Progress bar */}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-bold tabular-nums">
              {completedSteps}
              <span className="text-sm text-muted-foreground font-normal">/{totalSteps}</span>
            </span>
            <span className="text-[11px] text-muted-foreground">steps complete</span>
          </div>
          <Progress value={progressPercent} className="h-1.5" />
        </div>

        {/* Step list */}
        <ul className="space-y-2.5 mt-1">
          {onboardingSteps.map((step, i) => (
            <motion.li
              key={step.id}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.04, ease: [0.22, 1, 0.36, 1] as const }}
              className="flex items-center gap-2.5"
            >
              {step.done ? (
                <div className="flex size-5 items-center justify-center rounded-full bg-state-ok/15">
                  <CheckCircle2 className="size-3.5 text-state-ok" />
                </div>
              ) : (
                <div className="flex size-5 items-center justify-center rounded-full bg-muted/60">
                  <Circle className="size-3.5 text-muted-foreground/50" />
                </div>
              )}
              <span className={`text-sm ${step.done ? 'text-foreground' : 'text-muted-foreground'}`}>
                {step.label}
              </span>
              {step.done && (
                <span className="ml-auto text-[10px] font-medium text-state-ok">Done</span>
              )}
            </motion.li>
          ))}
        </ul>

        {/* CTA */}
        {!allComplete && (
          <DialogFooter>
            <Button
              className="gap-2 bg-primary text-primary-foreground hover:bg-primary/90"
              onClick={() => onOpenChange(false)}
            >
              <Sparkles className="size-3.5" />
              Complete setup
            </Button>
          </DialogFooter>
        )}
        {allComplete && (
          <div className="flex items-center gap-2 rounded-lg border border-state-ok/30 bg-state-ok/5 px-3 py-2.5">
            <CheckCircle2 className="size-4 text-state-ok shrink-0" />
            <span className="text-sm font-medium text-state-ok">All setup steps complete!</span>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
