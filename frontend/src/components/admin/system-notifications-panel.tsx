'use client'

import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  AlertTriangle,
  XCircle,
  CheckCircle2,
  Gauge,
  BookOpen,
  Sparkles,
  UserPlus,
  Download,
  Bell,
  Moon,
  Mail,
  Send,
  Inbox,
  RotateCcw,
  Save,
  ChevronDown,
  Clock,
  Smartphone,
  Webhook,
  Megaphone,
} from 'lucide-react'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'

// ---------- Types ----------
type ChannelKey = 'inApp' | 'email' | 'push' | 'webhook'

interface ChannelMatrixRow {
  inApp: boolean
  email: boolean
  push: boolean
  webhook: boolean
}

interface QuietHoursState {
  enabled: boolean
  from: string
  to: string
  days: boolean[] // Mon-Sun, length 7
}

interface DigestState {
  dailyEnabled: boolean
  dailyTime: string
  dailyChannels: { email: boolean; slack: boolean; inApp: boolean }
  weeklyEnabled: boolean
  weeklyDay: number // 0-6 Mon-Sun
  weeklyTime: string
  monthlyEnabled: boolean
  monthlyDay: number // 1-31
}

interface RoutingState {
  defaultChannel: ChannelKey
  escalationEnabled: boolean
  repeatEveryMin: number
  escalateEmailMin: number
  escalateSmsMin: number
  autoResolveHours: number
}

interface NotificationState {
  channels: Record<string, ChannelMatrixRow>
  quietHours: QuietHoursState
  digest: DigestState
  routing: RoutingState
}

// ---------- Configs ----------
const eventConfig: {
  key: string
  label: string
  icon: typeof AlertTriangle
  color: string
  bg: string
}[] = [
  { key: 'channelOffline', label: 'Channel offline', icon: AlertTriangle, color: 'text-state-warn', bg: 'bg-state-warn/10 border-state-warn/20' },
  { key: 'workflowFailed', label: 'Workflow failed', icon: XCircle, color: 'text-state-error', bg: 'bg-state-error/10 border-state-error/20' },
  { key: 'workflowCompleted', label: 'Workflow completed', icon: CheckCircle2, color: 'text-state-ok', bg: 'bg-state-ok/10 border-state-ok/20' },
  { key: 'apiRateLimitNear', label: 'API rate limit near', icon: Gauge, color: 'text-state-warn', bg: 'bg-state-warn/10 border-state-warn/20' },
  { key: 'knowledgeIndexComplete', label: 'Knowledge index complete', icon: BookOpen, color: 'text-state-info', bg: 'bg-state-info/10 border-state-info/20' },
  { key: 'systemUpdateAvailable', label: 'System update available', icon: Sparkles, color: 'text-primary', bg: 'bg-primary/10 border-primary/20' },
  { key: 'newTeamMemberJoined', label: 'New team member joined', icon: UserPlus, color: 'text-state-info', bg: 'bg-state-info/10 border-state-info/20' },
  { key: 'auditLogExported', label: 'Audit log exported', icon: Download, color: 'text-muted-foreground', bg: 'bg-muted border-border' },
]

const channelColumns: { key: ChannelKey; label: string; icon: typeof Bell }[] = [
  { key: 'inApp', label: 'In-App', icon: Inbox },
  { key: 'email', label: 'Email', icon: Mail },
  { key: 'push', label: 'Push', icon: Smartphone },
  { key: 'webhook', label: 'Webhook', icon: Webhook },
]

const dayOfWeekLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const fullDayLabels = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

const digestChannelConfig: {
  key: keyof DigestState['dailyChannels']
  label: string
  icon: typeof Mail
}[] = [
  { key: 'email', label: 'Email', icon: Mail },
  { key: 'slack', label: 'Slack', icon: Send },
  { key: 'inApp', label: 'In-App Digest', icon: Inbox },
]

// ---------- Default state factory ----------
function makeDefaultState(): NotificationState {
  return {
    channels: {
      channelOffline:           { inApp: true,  email: true,  push: true,  webhook: true  },
      workflowFailed:           { inApp: true,  email: true,  push: true,  webhook: true  },
      workflowCompleted:        { inApp: true,  email: true,  push: false, webhook: false },
      apiRateLimitNear:         { inApp: true,  email: true,  push: false, webhook: false },
      knowledgeIndexComplete:   { inApp: true,  email: true,  push: false, webhook: false },
      systemUpdateAvailable:    { inApp: true,  email: false, push: false, webhook: false },
      newTeamMemberJoined:      { inApp: true,  email: true,  push: false, webhook: false },
      auditLogExported:         { inApp: true,  email: false, push: false, webhook: false },
    },
    quietHours: {
      enabled: false,
      from: '22:00',
      to: '07:00',
      days: [true, true, true, true, true, false, false],
    },
    digest: {
      dailyEnabled: false,
      dailyTime: '09:00',
      dailyChannels: { email: true, slack: false, inApp: true },
      weeklyEnabled: false,
      weeklyDay: 0,
      weeklyTime: '09:00',
      monthlyEnabled: false,
      monthlyDay: 1,
    },
    routing: {
      defaultChannel: 'inApp',
      escalationEnabled: false,
      repeatEveryMin: 15,
      escalateEmailMin: 30,
      escalateSmsMin: 60,
      autoResolveHours: 24,
    },
  }
}

// ---------- Helpers ----------
function cloneState(s: NotificationState): NotificationState {
  return JSON.parse(JSON.stringify(s)) as NotificationState
}

function statesEqual(a: NotificationState, b: NotificationState): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

// ---------- Component ----------
export function SystemNotificationsPanel() {
  const [state, setState] = useState<NotificationState>(() => makeDefaultState())
  const [savedSnapshot, setSavedSnapshot] = useState<NotificationState>(() => makeDefaultState())
  const [advancedOpen, setAdvancedOpen] = useState(false)

  const hasUnsavedChanges = useMemo(
    () => !statesEqual(state, savedSnapshot),
    [state, savedSnapshot],
  )

  // --- Channel matrix handlers ---
  const setChannel = (eventKey: string, channel: ChannelKey, value: boolean) => {
    setState((prev) => ({
      ...prev,
      channels: {
        ...prev.channels,
        [eventKey]: { ...prev.channels[eventKey], [channel]: value },
      },
    }))
  }

  // --- Quiet hours handlers ---
  const setQuietHours = <K extends keyof QuietHoursState>(
    key: K,
    value: QuietHoursState[K],
  ) => {
    setState((prev) => ({
      ...prev,
      quietHours: { ...prev.quietHours, [key]: value },
    }))
  }

  const toggleDay = (idx: number) => {
    setState((prev) => {
      const next = [...prev.quietHours.days]
      next[idx] = !next[idx]
      return { ...prev, quietHours: { ...prev.quietHours, days: next } }
    })
  }

  // --- Digest handlers ---
  const setDigest = <K extends keyof DigestState>(key: K, value: DigestState[K]) => {
    setState((prev) => ({ ...prev, digest: { ...prev.digest, [key]: value } }))
  }
  const toggleDigestChannel = (key: keyof DigestState['dailyChannels']) => {
    setState((prev) => ({
      ...prev,
      digest: {
        ...prev.digest,
        dailyChannels: {
          ...prev.digest.dailyChannels,
          [key]: !prev.digest.dailyChannels[key],
        },
      },
    }))
  }

  // --- Routing handlers ---
  const setRouting = <K extends keyof RoutingState>(key: K, value: RoutingState[K]) => {
    setState((prev) => ({ ...prev, routing: { ...prev.routing, [key]: value } }))
  }

  // --- Footer actions ---
  const handleSave = () => {
    setSavedSnapshot(cloneState(state))
    toast.success('Notification preferences saved', {
      description: 'Changes will take effect immediately.',
    })
  }

  const handleCancel = () => {
    setState(cloneState(savedSnapshot))
    toast.info('Changes discarded')
  }

  const handleResetToDefaults = () => {
    const fresh = makeDefaultState()
    setState(fresh)
    setSavedSnapshot(cloneState(fresh))
    toast.info('Reset to defaults')
  }

  // ---------- Render ----------
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-4"
    >
      {/* ============ Card 1: Notification Channels ============ */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      >
        <Card className="gradient-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Bell className="size-4 text-primary" />
              Notification Channels
            </CardTitle>
            <CardDescription className="text-xs">
              Choose which channels receive each type of event notification
            </CardDescription>
          </CardHeader>
          <CardContent>
            {/* Header row */}
            <div className="grid grid-cols-[1fr_repeat(4,minmax(0,1fr))] sm:grid-cols-[2fr_repeat(4,minmax(0,1fr))] gap-2 pb-3 mb-3 border-b border-border">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground flex items-center">
                Event
              </div>
              {channelColumns.map((col) => {
                const Icon = col.icon
                return (
                  <div
                    key={col.key}
                    className="text-[10px] uppercase tracking-wider text-muted-foreground flex items-center justify-center gap-1"
                  >
                    <Icon className="size-3" />
                    <span className="hidden sm:inline">{col.label}</span>
                  </div>
                )
              })}
            </div>

            {/* Rows */}
            <div className="space-y-1">
              {eventConfig.map((ev) => {
                const Icon = ev.icon
                const row = state.channels[ev.key]
                return (
                  <div
                    key={ev.key}
                    className="grid grid-cols-[1fr_repeat(4,minmax(0,1fr))] sm:grid-cols-[2fr_repeat(4,minmax(0,1fr))] gap-2 items-center rounded-md py-2 px-2 -mx-2 hover:bg-muted/30 transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className={`flex size-7 items-center justify-center rounded-md border shrink-0 ${ev.bg}`}
                      >
                        <Icon className={`size-3.5 ${ev.color}`} />
                      </div>
                      <span className="text-xs font-medium truncate">{ev.label}</span>
                    </div>
                    {channelColumns.map((col) => (
                      <div
                        key={col.key}
                        className="flex items-center justify-center"
                      >
                        <Switch
                          checked={row[col.key]}
                          onCheckedChange={(v) => setChannel(ev.key, col.key, v)}
                          aria-label={`${ev.label} ${col.label}`}
                        />
                      </div>
                    ))}
                  </div>
                )
              })}
            </div>

            {/* Summary footer */}
            <div className="flex items-center justify-end gap-3 pt-3 mt-3 border-t border-border">
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Active routes
              </span>
              <Badge
                variant="secondary"
                className="bg-primary/10 text-primary border-primary/20 text-[10px] tabular-nums"
              >
                {Object.values(state.channels).reduce(
                  (acc, r) =>
                    acc +
                    (r.inApp ? 1 : 0) +
                    (r.email ? 1 : 0) +
                    (r.push ? 1 : 0) +
                    (r.webhook ? 1 : 0),
                  0,
                )}{' '}
                / {eventConfig.length * 4}
              </Badge>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* ============ Card 2: Quiet Hours ============ */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
      >
        <Card className="gradient-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Moon className="size-4 text-primary" />
              Quiet Hours
            </CardTitle>
            <CardDescription className="text-xs">
              Suppress non-critical notifications during your focus time
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between gap-4 pb-3 border-b border-border">
              <div className="flex items-center gap-3">
                <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 border border-primary/20">
                  <Moon className="size-4 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-medium">Enable quiet hours</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Only critical alerts will be delivered during this window
                  </p>
                </div>
              </div>
              <Switch
                checked={state.quietHours.enabled}
                onCheckedChange={(v) => setQuietHours('enabled', v)}
                aria-label="Enable quiet hours"
              />
            </div>

            {state.quietHours.enabled && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-4 pt-1 overflow-hidden"
              >
                {/* Time range */}
                <div className="flex flex-wrap items-end gap-4">
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="quiet-from"
                      className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5"
                    >
                      <Clock className="size-3" />
                      From
                    </Label>
                    <Input
                      id="quiet-from"
                      type="time"
                      value={state.quietHours.from}
                      onChange={(e) => setQuietHours('from', e.target.value)}
                      className="h-9 w-32 text-sm tabular-nums"
                    />
                  </div>
                  <div className="pb-2.5 text-xs text-muted-foreground">→</div>
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="quiet-to"
                      className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5"
                    >
                      <Clock className="size-3" />
                      To
                    </Label>
                    <Input
                      id="quiet-to"
                      type="time"
                      value={state.quietHours.to}
                      onChange={(e) => setQuietHours('to', e.target.value)}
                      className="h-9 w-32 text-sm tabular-nums"
                    />
                  </div>
                </div>

                {/* Day-of-week chips */}
                <div className="space-y-1.5">
                  <Label className="text-[11px] font-medium text-muted-foreground">
                    Active days
                  </Label>
                  <div className="flex flex-wrap gap-1.5">
                    {dayOfWeekLabels.map((d, idx) => {
                      const active = state.quietHours.days[idx]
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => toggleDay(idx)}
                          aria-pressed={active}
                          aria-label={`Toggle ${fullDayLabels[idx]}`}
                          className={`h-8 min-w-8 px-2.5 rounded-md border text-[11px] font-medium tabular-nums transition-all ${
                            active
                              ? 'bg-primary/10 border-primary/30 text-primary'
                              : 'bg-muted/40 border-border text-muted-foreground hover:border-muted-foreground/30 hover:text-foreground'
                          }`}
                        >
                          {d}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  During quiet hours, only critical alerts (Channel offline, Workflow
                  failed) will be delivered.
                </p>
              </motion.div>
            )}
          </CardContent>
        </Card>
      </motion.div>

      {/* ============ Card 3: Digest Preferences ============ */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
      >
        <Card className="gradient-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Megaphone className="size-4 text-primary" />
              Digest Preferences
            </CardTitle>
            <CardDescription className="text-xs">
              Schedule periodic summaries instead of individual alerts
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {/* Daily summary */}
            <div className="space-y-3 pb-3 border-b border-border">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex size-9 items-center justify-center rounded-lg border transition-colors ${
                      state.digest.dailyEnabled
                        ? 'bg-primary/10 border-primary/20'
                        : 'bg-muted border-border'
                    }`}
                  >
                    <Clock
                      className={`size-4 ${state.digest.dailyEnabled ? 'text-primary' : 'text-muted-foreground'}`}
                    />
                  </div>
                  <div>
                    <p className="text-sm font-medium">Daily summary</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      A morning digest of the previous 24h of activity
                    </p>
                  </div>
                </div>
                <Switch
                  checked={state.digest.dailyEnabled}
                  onCheckedChange={(v) => setDigest('dailyEnabled', v)}
                  aria-label="Daily summary"
                />
              </div>
              {state.digest.dailyEnabled && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden pl-12 space-y-3"
                >
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="daily-time"
                      className="text-[11px] font-medium text-muted-foreground"
                    >
                      Delivery time
                    </Label>
                    <Input
                      id="daily-time"
                      type="time"
                      value={state.digest.dailyTime}
                      onChange={(e) => setDigest('dailyTime', e.target.value)}
                      className="h-9 w-32 text-sm tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-[11px] font-medium text-muted-foreground">
                      Delivery channels
                    </Label>
                    <div className="flex flex-wrap gap-1.5">
                      {digestChannelConfig.map((c) => {
                        const Icon = c.icon
                        const active = state.digest.dailyChannels[c.key]
                        return (
                          <button
                            key={c.key}
                            type="button"
                            onClick={() => toggleDigestChannel(c.key)}
                            aria-pressed={active}
                            aria-label={`Toggle ${c.label}`}
                            className={`h-8 px-3 rounded-md border text-[11px] font-medium inline-flex items-center gap-1.5 transition-all ${
                              active
                                ? 'bg-primary/10 border-primary/30 text-primary'
                                : 'bg-muted/40 border-border text-muted-foreground hover:border-muted-foreground/30 hover:text-foreground'
                            }`}
                          >
                            <Icon className="size-3" />
                            {c.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </motion.div>
              )}
            </div>

            {/* Weekly report */}
            <div className="space-y-3 pb-3 border-b border-border">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex size-9 items-center justify-center rounded-lg border transition-colors ${
                      state.digest.weeklyEnabled
                        ? 'bg-state-info/10 border-state-info/20'
                        : 'bg-muted border-border'
                    }`}
                  >
                    <Send
                      className={`size-4 ${state.digest.weeklyEnabled ? 'text-state-info' : 'text-muted-foreground'}`}
                    />
                  </div>
                  <div>
                    <p className="text-sm font-medium">Weekly report</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      A weekly rollup of trends, anomalies, and top workflows
                    </p>
                  </div>
                </div>
                <Switch
                  checked={state.digest.weeklyEnabled}
                  onCheckedChange={(v) => setDigest('weeklyEnabled', v)}
                  aria-label="Weekly report"
                />
              </div>
              {state.digest.weeklyEnabled && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden pl-12 flex flex-wrap items-end gap-4"
                >
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="weekly-day"
                      className="text-[11px] font-medium text-muted-foreground"
                    >
                      Day of week
                    </Label>
                    <Select
                      value={String(state.digest.weeklyDay)}
                      onValueChange={(v) => setDigest('weeklyDay', Number(v))}
                    >
                      <SelectTrigger
                        id="weekly-day"
                        size="sm"
                        className="h-9 w-36 text-sm tabular-nums"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {fullDayLabels.map((d, idx) => (
                          <SelectItem key={d} value={String(idx)} className="text-sm">
                            {d}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="weekly-time"
                      className="text-[11px] font-medium text-muted-foreground"
                    >
                      Delivery time
                    </Label>
                    <Input
                      id="weekly-time"
                      type="time"
                      value={state.digest.weeklyTime}
                      onChange={(e) => setDigest('weeklyTime', e.target.value)}
                      className="h-9 w-32 text-sm tabular-nums"
                    />
                  </div>
                </motion.div>
              )}
            </div>

            {/* Monthly insights */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex size-9 items-center justify-center rounded-lg border transition-colors ${
                      state.digest.monthlyEnabled
                        ? 'bg-state-ok/10 border-state-ok/20'
                        : 'bg-muted border-border'
                    }`}
                  >
                    <Sparkles
                      className={`size-4 ${state.digest.monthlyEnabled ? 'text-state-ok' : 'text-muted-foreground'}`}
                    />
                  </div>
                  <div>
                    <p className="text-sm font-medium">Monthly insights</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      A monthly AI-generated insights summary with recommendations
                    </p>
                  </div>
                </div>
                <Switch
                  checked={state.digest.monthlyEnabled}
                  onCheckedChange={(v) => setDigest('monthlyEnabled', v)}
                  aria-label="Monthly insights"
                />
              </div>
              {state.digest.monthlyEnabled && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden pl-12 space-y-1.5"
                >
                  <Label
                    htmlFor="monthly-day"
                    className="text-[11px] font-medium text-muted-foreground"
                  >
                    Day of month
                  </Label>
                  <Input
                    id="monthly-day"
                    type="number"
                    min={1}
                    max={31}
                    value={state.digest.monthlyDay}
                    onChange={(e) => {
                      const v = Number(e.target.value)
                      if (!Number.isNaN(v)) {
                        setDigest('monthlyDay', Math.min(31, Math.max(1, v)))
                      }
                    }}
                    className="h-9 w-24 text-sm tabular-nums"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Delivered on the {state.digest.monthlyDay}
                    {state.digest.monthlyDay % 10 === 1 && state.digest.monthlyDay !== 11
                      ? 'st'
                      : state.digest.monthlyDay % 10 === 2 && state.digest.monthlyDay !== 12
                        ? 'nd'
                        : state.digest.monthlyDay % 10 === 3 && state.digest.monthlyDay !== 13
                          ? 'rd'
                          : 'th'}{' '}
                    of each month
                  </p>
                </motion.div>
              )}
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* ============ Card 4: Per-Channel Routing Rules (collapsible) ============ */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
      >
        <Collapsible
          open={advancedOpen}
          onOpenChange={setAdvancedOpen}
        >
          <Card className="gradient-border">
            <CollapsibleTrigger asChild>
              <CardHeader className="pb-3 cursor-pointer hover:bg-muted/20 transition-colors">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                      <Webhook className="size-4 text-primary" />
                      Per-Channel Routing Rules
                    </CardTitle>
                    <Badge
                      variant="secondary"
                      className="bg-muted text-muted-foreground border-border text-[10px] uppercase tracking-wider"
                    >
                      Advanced
                    </Badge>
                  </div>
                  <ChevronDown
                    className={`size-4 text-muted-foreground transition-transform duration-200 ${advancedOpen ? 'rotate-180' : ''}`}
                  />
                </div>
                <CardDescription className="text-xs">
                  Configure default delivery and critical alert escalation policies
                </CardDescription>
              </CardHeader>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <CardContent className="space-y-4 pt-3 border-t border-border">
                {/* Default delivery channel */}
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="space-y-1 max-w-md">
                    <Label
                      htmlFor="default-channel"
                      className="text-sm font-medium flex items-center gap-1.5"
                    >
                      <Inbox className="size-3.5 text-muted-foreground" />
                      Default delivery channel
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      Fallback channel used when an event has no explicit channel
                      preference
                    </p>
                  </div>
                  <Select
                    value={state.routing.defaultChannel}
                    onValueChange={(v) => setRouting('defaultChannel', v as ChannelKey)}
                  >
                    <SelectTrigger
                      id="default-channel"
                      size="sm"
                      className="h-9 w-40 text-sm"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="inApp" className="text-sm">In-App</SelectItem>
                      <SelectItem value="email" className="text-sm">Email</SelectItem>
                      <SelectItem value="push" className="text-sm">Push</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Critical alert escalation */}
                <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex size-9 items-center justify-center rounded-lg border transition-colors ${
                          state.routing.escalationEnabled
                            ? 'bg-state-error/10 border-state-error/20'
                            : 'bg-muted border-border'
                        }`}
                      >
                        <AlertTriangle
                          className={`size-4 ${state.routing.escalationEnabled ? 'text-state-error' : 'text-muted-foreground'}`}
                        />
                      </div>
                      <div>
                        <p className="text-sm font-medium">Critical alert escalation</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          Repeat and escalate unacknowledged critical alerts
                        </p>
                      </div>
                    </div>
                    <Switch
                      checked={state.routing.escalationEnabled}
                      onCheckedChange={(v) => setRouting('escalationEnabled', v)}
                      aria-label="Critical alert escalation"
                    />
                  </div>

                  {state.routing.escalationEnabled && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden space-y-3 pt-2"
                    >
                      <EscalationRow
                        icon={RotateCcw}
                        label="Repeat every N minutes until acknowledged"
                        value={state.routing.repeatEveryMin}
                        min={5}
                        max={120}
                        suffix="min"
                        onChange={(v) => setRouting('repeatEveryMin', v)}
                      />
                      <EscalationRow
                        icon={Mail}
                        label="Escalate to email after N minutes"
                        value={state.routing.escalateEmailMin}
                        min={5}
                        max={120}
                        suffix="min"
                        onChange={(v) => setRouting('escalateEmailMin', v)}
                      />
                      <EscalationRow
                        icon={Smartphone}
                        label="Escalate to SMS after N minutes"
                        value={state.routing.escalateSmsMin}
                        min={10}
                        max={240}
                        suffix="min"
                        onChange={(v) => setRouting('escalateSmsMin', v)}
                      />
                    </motion.div>
                  )}
                </div>

                {/* Auto-resolve */}
                <EscalationRow
                  icon={CheckCircle2}
                  label="Auto-resolve after N hours"
                  value={state.routing.autoResolveHours}
                  min={1}
                  max={168}
                  suffix="hr"
                  onChange={(v) => setRouting('autoResolveHours', v)}
                />
              </CardContent>
            </CollapsibleContent>
          </Card>
        </Collapsible>
      </motion.div>

      {/* ============ Sticky Footer ============ */}
      <div className="sticky bottom-0 z-10 -mx-4 px-4 py-3 mt-4 bg-background/80 backdrop-blur-md border-t border-border">
        <div className="flex items-center justify-between gap-2">
          {/* Left: Reset to defaults */}
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={handleResetToDefaults}
          >
            <RotateCcw className="size-3.5" />
            Reset to defaults
          </Button>

          {/* Right: unsaved indicator + cancel + save */}
          <div className="flex items-center gap-2">
            {hasUnsavedChanges && (
              <Badge
                variant="secondary"
                className="bg-primary/10 text-primary border-primary/20 text-[10px] gap-1"
              >
                <span className="size-1.5 rounded-full bg-primary animate-pulse" />
                Unsaved changes
              </Badge>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={handleCancel}
              disabled={!hasUnsavedChanges}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              className="h-8 gap-1.5 glow-primary"
              onClick={handleSave}
              disabled={!hasUnsavedChanges}
            >
              <Save className="size-3.5" />
              Save changes
            </Button>
          </div>
        </div>
      </div>
    </motion.div>
  )
}

// ---------- Escalation row helper ----------
function EscalationRow({
  icon: Icon,
  label,
  value,
  min,
  max,
  suffix,
  onChange,
}: {
  icon: typeof RotateCcw
  label: string
  value: number
  min: number
  max: number
  suffix: string
  onChange: (v: number) => void
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex size-7 items-center justify-center rounded-md bg-muted border border-border shrink-0">
          <Icon className="size-3.5 text-muted-foreground" />
        </div>
        <span className="text-xs font-medium">{label}</span>
      </div>
      <div className="flex items-center gap-2">
        <Input
          type="number"
          min={min}
          max={max}
          value={value}
          onChange={(e) => {
            const v = Number(e.target.value)
            if (!Number.isNaN(v)) {
              onChange(Math.min(max, Math.max(min, v)))
            }
          }}
          className="h-8 w-20 text-sm tabular-nums"
        />
        <span className="text-[11px] text-muted-foreground tabular-nums w-6">{suffix}</span>
      </div>
    </div>
  )
}
