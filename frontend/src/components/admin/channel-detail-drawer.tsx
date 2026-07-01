'use client'

import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Send,
  Hash,
  MessageCircle,
  Smartphone,
  Phone,
  CircleDot,
  CheckCircle2,
  AlertTriangle,
  PowerOff,
  Zap,
  Settings,
  Activity,
  Link2,
  Unlink,
  MessageSquare,
  Clock,
  Gauge,
  Percent,
  Timer,
  ArrowUp,
  ArrowDown,
} from 'lucide-react'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
} from 'recharts'
import { useAdminStore, type ChannelItem } from '@/lib/admin-store'
import { useChannels } from '@/lib/api/hooks'
import { Sparkline } from '@/components/admin/sparkline'

// ---------------------------------------------------------------------------
// Channel type + status config (mirrors area-channels.tsx brand tokens)
// ---------------------------------------------------------------------------
type ChannelType = 'telegram' | 'discord' | 'slack' | 'whatsapp' | 'sms'
type ChannelStatus = 'connected' | 'online' | 'not-configured' | 'offline'

const channelIcon: Record<ChannelType, React.ElementType> = {
  telegram: Send,
  discord: Hash,
  slack: MessageCircle,
  whatsapp: Smartphone,
  sms: Phone,
}

const channelBrand: Record<
  ChannelType,
  { bg: string; text: string; ring: string }
> = {
  telegram: {
    bg: 'bg-blue-500/15',
    text: 'text-blue-400',
    ring: 'ring-blue-500/25',
  },
  discord: {
    bg: 'bg-indigo-500/15',
    text: 'text-indigo-400',
    ring: 'ring-indigo-500/25',
  },
  slack: {
    bg: 'bg-purple-500/15',
    text: 'text-purple-400',
    ring: 'ring-purple-500/25',
  },
  whatsapp: {
    bg: 'bg-emerald-500/15',
    text: 'text-emerald-400',
    ring: 'ring-emerald-500/25',
  },
  sms: {
    bg: 'bg-zinc-500/15',
    text: 'text-zinc-400',
    ring: 'ring-zinc-500/25',
  },
}

const typeLabel: Record<ChannelType, string> = {
  telegram: 'Telegram Bot',
  discord: 'Discord Webhook',
  slack: 'Slack App',
  whatsapp: 'WhatsApp Business',
  sms: 'SMS Gateway',
}

// Drawer status: maps raw status onto the 3-bucket model (active / idle / error)
// active  = connected | online (green)
// idle    = not-configured (amber) — setup incomplete
// error   = offline (red) — currently unreachable
type DrawerStatus = 'active' | 'idle' | 'error'

const drawerStatusConfig: Record<
  DrawerStatus,
  {
    icon: React.ElementType
    label: string
    badge: string
    dot: string
    text: string
  }
> = {
  active: {
    icon: CheckCircle2,
    label: 'Active',
    badge: 'bg-state-ok/15 text-state-ok border-state-ok/20',
    dot: 'bg-state-ok',
    text: 'text-state-ok',
  },
  idle: {
    icon: AlertTriangle,
    label: 'Idle',
    badge: 'bg-state-warn/15 text-state-warn border-state-warn/20',
    dot: 'bg-state-warn',
    text: 'text-state-warn',
  },
  error: {
    icon: PowerOff,
    label: 'Error',
    badge: 'bg-state-error/15 text-state-error border-state-error/20',
    dot: 'bg-state-error',
    text: 'text-state-error',
  },
}

function toDrawerStatus(s: ChannelStatus): DrawerStatus {
  if (s === 'connected' || s === 'online') return 'active'
  if (s === 'not-configured') return 'idle'
  return 'error'
}

// ---------------------------------------------------------------------------
// Deterministic per-channel health metrics (latency, success, uptime, sparkline)
// ---------------------------------------------------------------------------
interface ChannelHealth {
  latencyMs: number
  latencyDelta: number // signed delta vs 7d avg (ms). +slower (red), -faster (green)
  successRate: number // 0-100
  uptime: number // 0-100
  lastIncident: string
  sparkline: number[] // 12 recent message-volume points
}

const channelHealth: Record<number, ChannelHealth> = {
  1: {
    // Telegram — connected, healthy
    latencyMs: 42,
    latencyDelta: -8,
    successRate: 99.2,
    uptime: 99.8,
    lastIncident: '2d ago',
    sparkline: [32, 28, 35, 42, 38, 47, 52, 48, 56, 62, 58, 65],
  },
  2: {
    // Discord — online, slight latency degradation
    latencyMs: 156,
    latencyDelta: 24,
    successRate: 97.4,
    uptime: 98.5,
    lastIncident: '5h ago',
    sparkline: [4, 6, 8, 12, 18, 22, 16, 14, 20, 26, 22, 18],
  },
  3: {
    // Slack — not configured
    latencyMs: 0,
    latencyDelta: 0,
    successRate: 0,
    uptime: 0,
    lastIncident: 'Never configured',
    sparkline: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  4: {
    // WhatsApp — offline (business API pending)
    latencyMs: 0,
    latencyDelta: 0,
    successRate: 0,
    uptime: 0,
    lastIncident: 'Channel offline',
    sparkline: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  5: {
    // SMS — offline (Twilio not linked)
    latencyMs: 0,
    latencyDelta: 0,
    successRate: 0,
    uptime: 0,
    lastIncident: 'Channel offline',
    sparkline: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
}

// ---------------------------------------------------------------------------
// Deterministic per-channel 24-hour message volume (24 hourly data points).
//
// Distribution is a weighted sum of two sinusoids (afternoon + evening peak)
// seeded by the channel id so the curve is stable across renders. The 24
// points are scaled so the integral approximately equals `messages24h`.
// Inactive channels return an all-zero array (chart renders as a flat line).
// ---------------------------------------------------------------------------
const HOUR_LABELS = Array.from(
  { length: 24 },
  (_, h) => `${String(h).padStart(2, '0')}:00`,
)

function getChannelMessageVolume(channelId: number, messages24h: number) {
  if (messages24h <= 0) {
    return HOUR_LABELS.map((hour) => ({ hour, v: 0 }))
  }
  // Per-channel phase variation, deterministic from id
  const phase = (channelId * 0.7) % (Math.PI * 2)
  const weights = HOUR_LABELS.map((_, h) => {
    const t = h / 24
    const afternoon = Math.max(0, Math.sin(t * Math.PI * 2 - Math.PI / 2 + phase))
    const evening = Math.max(
      0,
      Math.sin(t * Math.PI * 2 - Math.PI / 1.4 + phase * 0.6),
    )
    return afternoon * 0.7 + evening * 0.5
  })
  const sum = weights.reduce((a, b) => a + b, 0) || 1
  return HOUR_LABELS.map((hour, h) => ({
    hour,
    v: Math.round((weights[h] / sum) * messages24h),
  }))
}

// ---------------------------------------------------------------------------
// Deterministic per-channel recent activity log (5-8 entries)
// ---------------------------------------------------------------------------
type ActivityType = 'message' | 'error' | 'connect' | 'disconnect'

interface ChannelActivity {
  time: string // absolute or relative timestamp
  type: ActivityType
  message: string
}

const activityTypeConfig: Record<
  ActivityType,
  { icon: React.ElementType; bg: string; border: string; text: string }
> = {
  message: {
    icon: MessageSquare,
    bg: 'bg-state-info/10',
    border: 'border-state-info/20',
    text: 'text-state-info',
  },
  error: {
    icon: AlertTriangle,
    bg: 'bg-state-error/10',
    border: 'border-state-error/20',
    text: 'text-state-error',
  },
  connect: {
    icon: Link2,
    bg: 'bg-state-ok/10',
    border: 'border-state-ok/20',
    text: 'text-state-ok',
  },
  disconnect: {
    icon: Unlink,
    bg: 'bg-state-warn/10',
    border: 'border-state-warn/20',
    text: 'text-state-warn',
  },
}

const channelActivityLog: Record<number, ChannelActivity[]> = {
  1: [
    { time: '12:48:21', type: 'message', message: 'Inbound message from @user_4821' },
    { time: '12:47:55', type: 'message', message: 'Bot response sent (1,240 tokens)' },
    { time: '12:45:03', type: 'connect', message: 'Webhook handshake refreshed — token valid 24h' },
    { time: '12:33:18', type: 'message', message: 'Inbound message from @user_2891' },
    { time: '12:21:44', type: 'error', message: 'Rate limit warning — 28/30 requests in 10s window' },
    { time: '12:18:02', type: 'message', message: 'Bot response sent (820 tokens)' },
    { time: '12:05:30', type: 'message', message: 'Inbound message from @user_7741' },
    { time: '11:58:14', type: 'connect', message: 'Health probe OK — latency 42ms' },
  ],
  2: [
    { time: '12:46:10', type: 'message', message: 'New message in #general from @member_42' },
    { time: '12:42:55', type: 'error', message: 'Latency spike — 487ms (above 450ms threshold)' },
    { time: '12:38:20', type: 'message', message: 'Bot reply sent — 1.4s response time' },
    { time: '12:25:14', type: 'disconnect', message: 'Gateway reconnect — resumed after 2s dropout' },
    { time: '12:18:33', type: 'message', message: 'Slash command /help dispatched' },
    { time: '12:05:47', type: 'connect', message: 'Heartbeat OK — gateway stable' },
  ],
  3: [
    { time: '—', type: 'disconnect', message: 'Webhook URL not configured — channel idle' },
  ],
  4: [
    { time: '—', type: 'disconnect', message: 'Business API pending approval — channel offline' },
  ],
  5: [
    { time: '—', type: 'disconnect', message: 'Twilio account not linked — channel offline' },
  ],
}

// ---------------------------------------------------------------------------
// Framer Motion variants — stagger matches project pattern
// ---------------------------------------------------------------------------
const containerVariants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.05 },
  },
}

const itemVariants = {
  hidden: { opacity: 0, y: 10 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] as const },
  },
}

// Recharts tooltip for the 24h volume chart
function VolumeTooltip({ active, payload, label }: any) {
  if (!active || !payload || !payload.length) return null
  return (
    <div className="rounded-md border border-border bg-popover/95 backdrop-blur-sm px-2 py-1 shadow-md">
      <p className="text-[10px] text-muted-foreground tabular-nums">{label}</p>
      <p className="text-[11px] font-semibold tabular-nums">
        {Number(payload[0].value).toLocaleString()} msgs
      </p>
    </div>
  )
}

// ---------------------------------------------------------------------------
// StatCard — 2x2 grid cell for the live-metrics block
// ---------------------------------------------------------------------------
interface StatCardProps {
  icon: React.ElementType
  iconBg: string
  iconColor: string
  label: string
  value: string
  children?: React.ReactNode
}

function StatCard({
  icon: Icon,
  iconBg,
  iconColor,
  label,
  value,
  children,
}: StatCardProps) {
  return (
    <Card className="gradient-border relative overflow-hidden bg-card/60">
      <CardContent className="p-3 space-y-2">
        <div className="flex items-center gap-2">
          <div
            className={`flex size-6 items-center justify-center rounded-md border ${iconBg} ${iconColor}`}
          >
            <Icon className="size-3" />
          </div>
          <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            {label}
          </span>
        </div>
        <div className="text-xl font-bold tracking-tight tabular-nums">
          {value}
        </div>
        {children && <div className="pt-0.5">{children}</div>}
      </CardContent>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// ChannelDetailDrawer
// ---------------------------------------------------------------------------
export function ChannelDetailDrawer() {
  const open = useAdminStore((s) => s.channelDetailOpen)
  const channelId = useAdminStore((s) => s.channelDetailId)
  const setChannelDetail = useAdminStore((s) => s.setChannelDetail)
  const { data: channels = [] } = useChannels()

  const channel: ChannelItem | null = useMemo(
    () =>
      channelId
        ? (channels.find((c) => String(c.id) === channelId) ?? null)
        : null,
    [channelId, channels],
  )

  // Resolve health, volume, and activity (deterministic, keyed by channel id).
  // Falls back to id=1's health when an unknown id somehow appears so the
  // drawer never renders with null metrics.
  const health = channel
    ? (channelHealth[channel.id] ?? channelHealth[1])
    : null

  const volume = useMemo(
    () => (channel ? getChannelMessageVolume(channel.id, channel.messages24h) : []),
    [channel],
  )

  const activity = channel
    ? (channelActivityLog[channel.id] ?? [])
    : []

  const setOpen = (v: boolean) => {
    if (!v) setChannelDetail(null)
  }

  const handleTest = () => {
    toast.success('Connection test started', {
      description: channel ? `Pinging "${channel.name}" endpoint…` : undefined,
    })
  }
  const handleConfigure = () => {
    toast.info('Opening channel configuration', {
      description: channel?.name,
    })
  }

  // Render an empty Sheet when there's no resolved channel so the open/close
  // transition still animates smoothly without throwing on null access.
  if (!channel || !health) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="right"
          className="w-[92vw] sm:max-w-lg p-0 gap-0 border-border/60 bg-popover/95 backdrop-blur-xl"
        />
      </Sheet>
    )
  }

  const Icon = channelIcon[channel.type as ChannelType] || CircleDot
  const brand = channelBrand[channel.type as ChannelType]
  const drawerStatus = toDrawerStatus(channel.status as ChannelStatus)
  const statusConf = drawerStatusConfig[drawerStatus]
  const isActive = drawerStatus === 'active'
  const latencyDeltaPositive = health.latencyDelta > 0 // slower than avg → red
  const latencyDeltaZero = health.latencyDelta === 0

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        side="right"
        className="w-[92vw] sm:max-w-lg p-0 gap-0 border-border/60 bg-popover/95 backdrop-blur-xl flex flex-col"
      >
        {/* Gradient top accent bar — matches audit-log-panel pattern */}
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

        {/* Header — channel icon chip + name + status badge + subtitle */}
        <SheetHeader className="relative px-4 pt-4 pb-3 border-b border-border/60 shrink-0">
          <div className="flex items-start gap-3">
            <div
              className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${brand.bg} ring-1 ${brand.ring}`}
            >
              <Icon className={`size-5 ${brand.text}`} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <SheetTitle className="text-lg font-semibold tracking-tight">
                  {channel.name}
                </SheetTitle>
                <Badge
                  variant="outline"
                  className={`gap-1 ${statusConf.badge} text-[9px] uppercase tracking-wider`}
                >
                  <span className={`size-1.5 rounded-full ${statusConf.dot}`} />
                  {statusConf.label}
                </Badge>
              </div>
              <SheetDescription className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1.5">
                <span className="shrink-0">
                  {typeLabel[channel.type as ChannelType]}
                </span>
                <span className="text-muted-foreground/40">·</span>
                <span className="truncate">{channel.details}</span>
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>

        {/* Body (scrollable) */}
        <div className="relative flex-1 min-h-0">
          <ScrollArea className="h-full max-h-[calc(100vh-200px)]">
            <motion.div
              variants={containerVariants}
              initial="hidden"
              animate="show"
              className="px-4 py-4 space-y-5"
            >
              {/* Live metrics grid (2x2) */}
              <motion.div
                variants={itemVariants}
                className="grid grid-cols-2 gap-3"
              >
                <StatCard
                  icon={MessageSquare}
                  iconBg="bg-primary/10 border-primary/20"
                  iconColor="text-primary"
                  label="Messages (24h)"
                  value={channel.messages24h.toLocaleString()}
                >
                  {isActive ? (
                    <Sparkline
                      data={health.sparkline}
                      width={140}
                      height={24}
                      color="oklch(0.7 0.24 41)"
                    />
                  ) : (
                    <p className="text-[10px] text-muted-foreground italic">
                      No activity
                    </p>
                  )}
                </StatCard>

                <StatCard
                  icon={Gauge}
                  iconBg="bg-state-info/10 border-state-info/20"
                  iconColor="text-state-info"
                  label="Latency"
                  value={isActive ? `${health.latencyMs}ms` : '—'}
                >
                  {isActive && !latencyDeltaZero ? (
                    <div
                      className={`flex items-center gap-1 text-[10px] tabular-nums ${
                        latencyDeltaPositive
                          ? 'text-state-error'
                          : 'text-state-ok'
                      }`}
                    >
                      {latencyDeltaPositive ? (
                        <ArrowUp className="size-2.5" />
                      ) : (
                        <ArrowDown className="size-2.5" />
                      )}
                      {Math.abs(health.latencyDelta)}ms vs 7d avg
                    </div>
                  ) : (
                    <p className="text-[10px] text-muted-foreground italic">
                      No data
                    </p>
                  )}
                </StatCard>

                <StatCard
                  icon={Percent}
                  iconBg="bg-state-ok/10 border-state-ok/20"
                  iconColor="text-state-ok"
                  label="Success Rate"
                  value={isActive ? `${health.successRate.toFixed(1)}%` : '—'}
                >
                  {isActive ? (
                    <Progress value={health.successRate} className="h-1.5" />
                  ) : (
                    <p className="text-[10px] text-muted-foreground italic">
                      No data
                    </p>
                  )}
                </StatCard>

                <StatCard
                  icon={Timer}
                  iconBg="bg-state-warn/10 border-state-warn/20"
                  iconColor="text-state-warn"
                  label="Uptime (24h)"
                  value={isActive ? `${health.uptime.toFixed(1)}%` : '—'}
                >
                  <p className="text-[10px] text-muted-foreground">
                    {isActive
                      ? `Last incident: ${health.lastIncident}`
                      : 'Channel inactive'}
                  </p>
                </StatCard>
              </motion.div>

              {/* Message volume chart (24h) */}
              <motion.div variants={itemVariants}>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Activity className="size-3.5 text-primary" />
                    Message Volume (24h)
                  </h3>
                  <span className="text-[10px] text-muted-foreground tabular-nums">
                    {channel.messages24h.toLocaleString()} total
                  </span>
                </div>
                <Card className="gradient-border bg-card/40">
                  <CardContent className="p-3">
                    <ResponsiveContainer width="100%" height={120}>
                      <AreaChart
                        data={volume}
                        margin={{ top: 4, right: 4, bottom: 0, left: 4 }}
                      >
                        <defs>
                          <linearGradient
                            id="channel-volume-grad"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="0%"
                              stopColor="oklch(0.7 0.24 41)"
                              stopOpacity={0.5}
                            />
                            <stop
                              offset="100%"
                              stopColor="oklch(0.7 0.24 41)"
                              stopOpacity={0}
                            />
                          </linearGradient>
                        </defs>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="oklch(1 0 0 / 0.06)"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="hour"
                          interval={3}
                          tick={{
                            fill: 'oklch(0.6 0 0)',
                            fontSize: 9,
                          }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <RechartsTooltip
                          cursor={{
                            stroke: 'oklch(0.7 0.24 41)',
                            strokeWidth: 1,
                            strokeDasharray: '3 3',
                          }}
                          content={<VolumeTooltip />}
                        />
                        <Area
                          type="monotone"
                          dataKey="v"
                          stroke="oklch(0.7 0.24 41)"
                          strokeWidth={1.5}
                          fill="url(#channel-volume-grad)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              </motion.div>

              {/* Recent activity list */}
              <motion.div variants={itemVariants}>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Clock className="size-3.5 text-primary" />
                    Recent Activity
                  </h3>
                  <span className="text-[10px] text-muted-foreground tabular-nums">
                    {activity.length} {activity.length === 1 ? 'event' : 'events'}
                  </span>
                </div>
                <Card className="gradient-border bg-card/40 overflow-hidden">
                  <CardContent className="p-0">
                    <ScrollArea className="max-h-[200px]">
                      <div className="divide-y divide-border/60">
                        {activity.map((entry, idx) => {
                          const conf = activityTypeConfig[entry.type]
                          const EIcon = conf.icon
                          return (
                            <motion.div
                              key={`${entry.time}-${idx}`}
                              initial={{ opacity: 0, x: 8 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={{
                                duration: 0.25,
                                delay: idx * 0.04,
                                ease: [0.22, 1, 0.36, 1],
                              }}
                              className="flex items-start gap-2.5 px-3 py-2 hover:bg-muted/40 transition-colors"
                            >
                              <div
                                className={`flex size-6 shrink-0 items-center justify-center rounded-md border ${conf.bg} ${conf.border}`}
                              >
                                <EIcon className={`size-3 ${conf.text}`} />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-[11px] leading-snug text-foreground">
                                  {entry.message}
                                </p>
                                <p className="text-[10px] tabular-nums text-muted-foreground mt-0.5">
                                  {entry.time}
                                </p>
                              </div>
                            </motion.div>
                          )
                        })}
                      </div>
                    </ScrollArea>
                  </CardContent>
                </Card>
              </motion.div>
            </motion.div>
          </ScrollArea>
        </div>

        {/* Footer (sticky) */}
        <div className="shrink-0 border-t border-border/60 bg-muted/20 px-4 py-3">
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="h-8 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => setOpen(false)}
            >
              Close
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={handleConfigure}
            >
              <Settings className="size-3.5" />
              Configure
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={handleTest}
            >
              <Zap className="size-3.5" />
              Test connection
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
