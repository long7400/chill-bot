'use client'

import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Send,
  MessageCircle,
  Hash,
  Phone,
  Smartphone,
  Wifi,
  WifiOff,
  CircleDot,
  Star,
  TrendingUp,
  Settings,
  MoreVertical,
  CheckCircle2,
  AlertTriangle,
  PowerOff,
  Activity,
  Plus,
  Radio,
  Eye,
  X,
} from 'lucide-react'
import { BarChart, Bar, ResponsiveContainer, Tooltip } from 'recharts'
import { useChannels, useDeleteChannel } from '@/lib/api/hooks/use-channels'
import type { ChannelItem } from '@/lib/api/contracts'
import { useAdminStore } from '@/lib/admin-store'
import { AnimatedNumber } from '@/components/admin/animated-number'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ExportMenu } from '@/components/admin/export-menu'
import { ImportMenu } from '@/components/admin/import-menu'
import { EmptyState } from '@/components/admin/empty-state'
import { ChannelDetailDrawer } from '@/components/admin/channel-detail-drawer'

type ChannelType = 'telegram' | 'discord' | 'slack' | 'whatsapp' | 'sms'
type ChannelStatus = 'connected' | 'online' | 'not-configured' | 'offline'

// ---------------------------------------------------------------------------
// Quick filter chip values + labels
// ---------------------------------------------------------------------------
const TYPE_CHIPS = ['all', 'telegram', 'discord', 'slack', 'whatsapp', 'sms'] as const
type TypeChipValue = (typeof TYPE_CHIPS)[number]
const TYPE_LABELS: Record<TypeChipValue, string> = {
  all: 'All',
  telegram: 'Telegram',
  discord: 'Discord',
  slack: 'Slack',
  whatsapp: 'WhatsApp',
  sms: 'SMS',
}

const STATUS_CHIPS = ['all', 'active', 'idle', 'error'] as const
type StatusChipValue = (typeof STATUS_CHIPS)[number]
const STATUS_LABELS: Record<StatusChipValue, string> = {
  all: 'All',
  active: 'Active',
  idle: 'Idle',
  error: 'Error',
}

// Maps a raw channel status onto the 3-bucket drawer status model.
// active  = connected | online (green)
// idle    = not-configured (amber)
// error   = offline (red)
function toDrawerStatus(s: ChannelStatus): 'active' | 'idle' | 'error' {
  if (s === 'connected' || s === 'online') return 'active'
  if (s === 'not-configured') return 'idle'
  return 'error'
}

const channelIcon: Record<ChannelType, React.ElementType> = {
  telegram: Send,
  discord: Hash,
  slack: MessageCircle,
  whatsapp: Smartphone,
  sms: Phone,
}

// Channel-specific brand colors as accent on the icon background
const channelBrand: Record<
  ChannelType,
  { bg: string; text: string; ring: string; chart: string; glow: string }
> = {
  telegram: {
    bg: 'bg-blue-500/15',
    text: 'text-blue-400',
    ring: 'ring-blue-500/25',
    chart: '#3B82F6',
    glow: 'shadow-[0_0_24px_-6px_rgba(59,130,246,0.45)]',
  },
  discord: {
    bg: 'bg-indigo-500/15',
    text: 'text-indigo-400',
    ring: 'ring-indigo-500/25',
    chart: '#6366F1',
    glow: 'shadow-[0_0_24px_-6px_rgba(99,102,241,0.45)]',
  },
  slack: {
    bg: 'bg-purple-500/15',
    text: 'text-purple-400',
    ring: 'ring-purple-500/25',
    chart: '#A855F7',
    glow: 'shadow-[0_0_24px_-6px_rgba(168,85,247,0.45)]',
  },
  whatsapp: {
    bg: 'bg-emerald-500/15',
    text: 'text-emerald-400',
    ring: 'ring-emerald-500/25',
    chart: '#10B981',
    glow: 'shadow-[0_0_24px_-6px_rgba(16,185,129,0.45)]',
  },
  sms: {
    bg: 'bg-zinc-500/15',
    text: 'text-zinc-400',
    ring: 'ring-zinc-500/25',
    chart: '#9CA3AF',
    glow: 'shadow-[0_0_24px_-6px_rgba(156,163,175,0.4)]',
  },
}

const statusMeta: Record<
  ChannelStatus,
  { icon: React.ElementType; badge: string; dot: string; label: string; iconColor: string }
> = {
  connected: {
    icon: Wifi,
    badge: 'bg-state-ok/15 text-state-ok border-state-ok/20',
    dot: 'bg-state-ok',
    label: 'Connected',
    iconColor: 'text-state-ok',
  },
  online: {
    icon: CheckCircle2,
    badge: 'bg-state-ok/15 text-state-ok border-state-ok/20',
    dot: 'bg-state-ok',
    label: 'Online',
    iconColor: 'text-state-ok',
  },
  'not-configured': {
    icon: AlertTriangle,
    badge: 'bg-state-warn/15 text-state-warn border-state-warn/20',
    dot: 'bg-state-warn',
    label: 'Not Configured',
    iconColor: 'text-state-warn',
  },
  offline: {
    icon: PowerOff,
    badge: 'bg-muted text-muted-foreground border-border',
    dot: 'bg-muted-foreground/40',
    label: 'Offline',
    iconColor: 'text-muted-foreground',
  },
}

// Status detail pills — contextual info below the status badge
const statusDetail: Record<ChannelStatus, { text: string; style: string }> = {
  connected: { text: 'Latency: 42ms', style: 'text-state-ok bg-state-ok/5 border-state-ok/10' },
  online: { text: 'Active now', style: 'text-state-ok bg-state-ok/5 border-state-ok/10' },
  'not-configured': { text: 'Setup incomplete', style: 'text-state-warn bg-state-warn/5 border-state-warn/10' },
  offline: { text: 'Last seen 2h ago', style: 'text-muted-foreground bg-muted/30 border-border' },
}

// Channel-specific overrides for not-configured detail text
const notConfiguredDetail: Partial<Record<ChannelType, string>> = {
  telegram: 'Bot token required',
  discord: 'Webhook URL needed',
}

const containerVariants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.06 },
  },
}

const itemVariants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.25, ease: 'easeOut' as const } },
}

// Deterministic 7-day trend per channel, scaled to its 24h message volume
function getChannelTrend(channelId: number, messages24h: number) {
  if (messages24h <= 0) return []
  const base = messages24h / 7
  const points: { day: string; v: number }[] = []
  const labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
  for (let i = 0; i < 7; i++) {
    const variation = (Math.sin(channelId * 1.7 + i * 1.3) + 1) / 2 // 0..1
    points.push({
      day: labels[i],
      v: Math.max(1, Math.round(base * (0.5 + variation * 0.9))),
    })
  }
  return points
}

function ChannelChartTooltip({ active, payload }: any) {
  if (!active || !payload || !payload.length) return null
  const p = payload[0]
  return (
    <div className="rounded-md border border-border bg-popover/95 backdrop-blur-sm px-2 py-1 shadow-md">
      <p className="text-[10px] text-muted-foreground">Day {p.payload.day}</p>
      <p className="text-[11px] font-semibold tabular-nums">{p.value} msgs</p>
    </div>
  )
}

interface HeaderStatProps {
  icon: React.ElementType
  label: string
  value: string
  hint: string
  accent: string
}

function HeaderStat({ icon: Icon, label, value, hint, accent }: HeaderStatProps) {
  return (
    <motion.div variants={itemVariants}>
      <Card className="gradient-border relative overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/5 group">
        <div className="absolute inset-0 bg-radial-fade opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
        <CardContent className="p-4 relative">
          <div className="flex items-center justify-between mb-2">
            <div className={`flex size-8 items-center justify-center rounded-lg ${accent}`}>
              <Icon className="size-4" />
            </div>
            <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              {label}
            </span>
          </div>
          <div className="text-2xl font-bold tracking-tight">
            <AnimatedNumber value={value} />
          </div>
          <p className="text-[11px] text-muted-foreground mt-0.5">{hint}</p>
        </CardContent>
      </Card>
    </motion.div>
  )
}

export function AreaChannels() {
  // Data from TanStack Query (API layer)
  const { data: channelsData, isLoading: channelsLoading } = useChannels()
  const deleteChannelMutation = useDeleteChannel()

  const channels = channelsData ?? []

  // UI-only state from Zustand store
  const openModal = useAdminStore((s) => s.openModal)
  const openDelete = useAdminStore((s) => s.openDelete)
  const importChannels = useAdminStore((s) => s.importChannels)
  const setChannelDetail = useAdminStore((s) => s.setChannelDetail)

  // Quick-filter chip state (type + status). 'all' = no filter on that axis.
  const [activeTypeFilter, setActiveTypeFilter] = useState<TypeChipValue>('all')
  const [activeStatusFilter, setActiveStatusFilter] =
    useState<StatusChipValue>('all')

  const connectedCount = channels.filter(
    (c) => c.status === 'connected' || c.status === 'online'
  ).length
  const attentionCount = channels.filter((c) => c.status === 'not-configured').length
  const inactiveCount = channels.filter((c) => c.status === 'offline').length
  const totalMessages = channels.reduce((s, c) => s + c.messages24h, 0)

  // Filtered channel list — chips narrow the visible card grid.
  const filteredChannels = useMemo(() => {
    return (channelsData ?? []).filter((c) => {
      if (activeTypeFilter !== 'all' && c.type !== activeTypeFilter) return false
      if (
        activeStatusFilter !== 'all' &&
        toDrawerStatus(c.status) !== activeStatusFilter
      )
        return false
      return true
    })
  }, [channelsData, activeTypeFilter, activeStatusFilter])

  const hasActiveFilters =
    activeTypeFilter !== 'all' || activeStatusFilter !== 'all'

  const handleTypeFilter = (t: TypeChipValue) => {
    setActiveTypeFilter(t)
    const count = channels.filter((c) => {
      if (t !== 'all' && c.type !== t) return false
      if (
        activeStatusFilter !== 'all' &&
        toDrawerStatus(c.status) !== activeStatusFilter
      )
        return false
      return true
    }).length
    toast.info('Filter applied', {
      description: `Showing ${count} of ${channels.length} channels`,
    })
  }

  const handleStatusFilter = (s: StatusChipValue) => {
    setActiveStatusFilter(s)
    const count = channels.filter((c) => {
      if (activeTypeFilter !== 'all' && c.type !== activeTypeFilter) return false
      if (s !== 'all' && toDrawerStatus(c.status) !== s) return false
      return true
    }).length
    toast.info('Filter applied', {
      description: `Showing ${count} of ${channels.length} channels`,
    })
  }

  const clearFilters = () => {
    setActiveTypeFilter('all')
    setActiveStatusFilter('all')
    toast.info('Filters cleared', {
      description: `Showing all ${channels.length} channels`,
    })
  }

  const handleConfigure = (channel: ChannelItem) => {
    openModal('channel', channel)
  }

  const handleRemoveChannel = (channel: ChannelItem) => {
    openDelete('channel', channel.name, () => {
      deleteChannelMutation.mutate(channel.id)
    })
  }

  const handlePause = (channel: ChannelItem) => {
    toast.warning(`Channel "${channel.name}" paused`, {
      description: 'It will stop receiving messages until resumed.',
    })
  }

  if (channelsLoading) {
    return (
      <div className="space-y-4">
        <div className="flex items-end justify-between gap-4 flex-wrap">
          <div>
            <Skeleton className="h-7 w-32 rounded-lg" />
            <Skeleton className="h-4 w-56 rounded mt-2" />
          </div>
          <Skeleton className="h-8 w-32 rounded-lg" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-72 rounded-xl" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="show"
      className="space-y-4"
    >
      {/* Header with Add Channel button */}
      <motion.div
        variants={itemVariants}
        className="flex items-end justify-between gap-4 flex-wrap"
      >
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-semibold tracking-tight">Channels</h2>
            <Badge className="bg-primary/10 text-primary border border-primary/20 hover:bg-primary/10 text-[10px] tabular-nums">
              {channels.length}
            </Badge>
            <ImportMenu
              entityType="channel"
              onImport={importChannels}
            />
            <ExportMenu
              filename="channels"
              data={channels}
              entityLabel="channels"
            />
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Connect and manage messaging platforms
          </p>
        </div>
        <Button
          size="sm"
          className="h-8 gap-1.5 glow-primary"
          onClick={() => openModal('channel')}
        >
          <Plus className="size-3.5" />
          Add Channel
        </Button>
      </motion.div>

      {/* Header summary stats */}
      <motion.div
        variants={containerVariants}
        initial="hidden"
        animate="show"
        className="grid grid-cols-1 sm:grid-cols-3 gap-3"
      >
        <HeaderStat
          icon={Wifi}
          label="Connected"
          value={String(connectedCount)}
          hint={`${totalMessages.toLocaleString()} messages (24h)`}
          accent="bg-state-ok/10 border border-state-ok/20 text-state-ok"
        />
        <HeaderStat
          icon={AlertTriangle}
          label="Needs Attention"
          value={String(attentionCount)}
          hint="Action required to activate"
          accent="bg-state-warn/10 border border-state-warn/20 text-state-warn"
        />
        <HeaderStat
          icon={PowerOff}
          label="Inactive"
          value={String(inactiveCount)}
          hint="Not currently linked"
          accent="bg-muted border border-border text-muted-foreground"
        />
      </motion.div>

      {/* Quick filter chips — type + status, with clear button */}
      {channels.length > 0 && (
        <motion.div
          variants={containerVariants}
          initial="hidden"
          animate="show"
          className="space-y-2"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mr-1">
              Type
            </span>
            {TYPE_CHIPS.map((t) => {
              const count =
                t === 'all'
                  ? channels.length
                  : channels.filter((c) => c.type === t).length
              const isActive = activeTypeFilter === t
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleTypeFilter(t)}
                  aria-pressed={isActive}
                  className={`h-7 px-2.5 rounded-full text-[11px] font-medium transition-colors inline-flex items-center gap-1.5 border ${
                    isActive
                      ? 'bg-primary text-primary-foreground border-primary/40'
                      : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground border-transparent'
                  }`}
                >
                  {TYPE_LABELS[t]}
                  <span className="tabular-nums opacity-80">({count})</span>
                </button>
              )
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mr-1">
              Status
            </span>
            {STATUS_CHIPS.map((s) => {
              const count =
                s === 'all'
                  ? channels.length
                  : channels.filter((c) => toDrawerStatus(c.status) === s).length
              const isActive = activeStatusFilter === s
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => handleStatusFilter(s)}
                  aria-pressed={isActive}
                  className={`h-7 px-2.5 rounded-full text-[11px] font-medium transition-colors inline-flex items-center gap-1.5 border ${
                    isActive
                      ? 'bg-primary text-primary-foreground border-primary/40'
                      : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground border-transparent'
                  }`}
                >
                  {STATUS_LABELS[s]}
                  <span className="tabular-nums opacity-80">({count})</span>
                </button>
              )
            })}
            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 ml-auto text-[11px] gap-1 text-muted-foreground hover:text-foreground px-2"
                onClick={clearFilters}
              >
                <X className="size-3" />
                Clear filters
              </Button>
            )}
          </div>
        </motion.div>
      )}

      {/* Channel cards grid */}
      {channels.length === 0 ? (
        <EmptyState
          icon={Radio}
          title="No channels connected"
          description="Connect a messaging platform to start receiving messages"
          action={{ label: 'Add Channel', onClick: () => openModal('channel') }}
        />
      ) : filteredChannels.length === 0 ? (
        <EmptyState
          icon={Radio}
          title="No channels match your filters"
          description="Try adjusting or clearing the active filters to see more channels."
          action={{ label: 'Clear filters', onClick: clearFilters }}
        />
      ) : (
      <motion.div
        variants={containerVariants}
        initial="hidden"
        animate="show"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
      >
        {filteredChannels.map((channel) => {
          const Icon = channelIcon[channel.type as ChannelType] || CircleDot
          const brand = channelBrand[channel.type as ChannelType]
          const status = statusMeta[channel.status as ChannelStatus]
          const StatusIcon = status.icon
          const isActive =
            channel.status === 'connected' || channel.status === 'online'
          const trend = getChannelTrend(channel.id, channel.messages24h)
          const detail = statusDetail[channel.status as ChannelStatus]
          const detailText =
            channel.status === 'not-configured'
              ? (notConfiguredDetail[channel.type as ChannelType] ?? detail.text)
              : detail.text

          return (
            <motion.div key={channel.id} variants={itemVariants}>
              <Card
                onClick={() => setChannelDetail(String(channel.id))}
                className={`accent-bar-top gradient-border relative overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-primary/10 hover:bg-muted/30 cursor-pointer group h-full ${
                  channel.isPrimary ? 'glow-primary' : ''
                }`}
              >
                <div className="absolute inset-0 bg-radial-fade opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />

                {/* Primary ribbon */}
                {channel.isPrimary && (
                  <div className="absolute top-0 right-0 z-10">
                    <div className="bg-gradient-to-r from-primary/0 via-primary/15 to-primary/30 px-3 py-1 rounded-bl-lg flex items-center gap-1 border-b border-l border-primary/30">
                      <Star className="size-2.5 text-primary fill-primary" />
                      <span className="text-[9px] font-semibold uppercase tracking-wider text-primary">
                        Primary
                      </span>
                    </div>
                  </div>
                )}

                <CardContent className="p-5 relative space-y-4">
                  {/* Header row */}
                  <div className="flex items-start gap-3">
                    <div
                      className={`flex size-11 items-center justify-center rounded-xl ${brand.bg} ring-1 ${brand.ring} shrink-0 transition-transform duration-300 group-hover:scale-105`}
                    >
                      <Icon className={`size-5 ${brand.text}`} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-semibold tracking-tight truncate">
                        {channel.name}
                      </h3>
                      <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                        {channel.details}
                      </p>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7 shrink-0 text-muted-foreground hover:text-foreground hover:bg-muted/60"
                          aria-label="Channel actions"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <MoreVertical className="size-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-44">
                        <DropdownMenuItem
                          className="text-xs gap-2 cursor-pointer"
                          onClick={() => setChannelDetail(String(channel.id))}
                        >
                          <Eye className="size-3.5" />
                          View details
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="text-xs gap-2 cursor-pointer"
                          onClick={() =>
                            toast.info(`Analytics for "${channel.name}"`, {
                              description: `${channel.messages24h.toLocaleString()} messages in last 24h.`,
                            })
                          }
                        >
                          <Activity className="size-3.5" />
                          View analytics
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="text-xs gap-2 cursor-pointer"
                          onClick={() => handleConfigure(channel)}
                        >
                          <Settings className="size-3.5" />
                          Configure
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-xs gap-2 text-state-warn focus:text-state-warn cursor-pointer"
                          onClick={() => handlePause(channel)}
                        >
                          <WifiOff className="size-3.5" />
                          Pause channel
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="text-xs gap-2 text-state-error focus:text-state-error cursor-pointer"
                          onClick={() => handleRemoveChannel(channel)}
                        >
                          <PowerOff className="size-3.5" />
                          Remove channel
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  {/* Status badge */}
                  <div className="flex items-center justify-between">
                    <Badge
                      variant="outline"
                      className={`text-[10px] gap-1 ${status.badge}`}
                    >
                      <span className={`size-1.5 rounded-full ${status.dot}`} />
                      {status.label}
                    </Badge>
                    {isActive && (
                      <span className="text-[10px] text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                        <Activity className="size-3" />
                        Live
                      </span>
                    )}
                  </div>

                  {/* Status detail pill */}
                  <span className={`inline-flex items-center text-[9px] rounded border px-1.5 py-0.5 ${detail.style}`}>
                    {detailText}
                  </span>

                  {/* Mini 7-day trend chart for active channels */}
                  {isActive && trend.length > 0 && (
                    <div className="flex items-end justify-between gap-3 pt-1">
                      <div className="flex flex-col">
                        <span className="text-[9px] text-muted-foreground uppercase tracking-wider mb-1">
                          7-day trend
                        </span>
                        <div className="h-5 w-[60px]">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                              data={trend}
                              margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
                              barCategoryGap="15%"
                            >
                              <Tooltip
                                cursor={{ fill: 'oklch(1 0 0 / 0.04)' }}
                                content={<ChannelChartTooltip />}
                              />
                              <Bar dataKey="v" fill={brand.chart} radius={[2, 2, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                      <div className="flex flex-col items-end">
                        <span className="text-[9px] text-muted-foreground uppercase tracking-wider mb-1">
                          Messages (24h)
                        </span>
                        <div className="flex items-center gap-1">
                          <span className="text-base font-bold tabular-nums">
                            <AnimatedNumber value={channel.messages24h} />
                          </span>
                          <TrendingUp className="size-3 text-state-ok" />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Inactive state */}
                  {!isActive && (
                    <div className="flex items-center justify-between pt-1 border-t border-border">
                      <span className="text-[10px] text-muted-foreground uppercase tracking-wider">
                        Messages (24h)
                      </span>
                      <span className="text-[11px] italic text-muted-foreground">
                        No activity
                      </span>
                    </div>
                  )}

                  {/* Configure action */}
                  <div className="pt-1 border-t border-border flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-[11px] gap-1.5 flex-1 hover:bg-muted/60 hover:text-foreground"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleConfigure(channel)
                      }}
                    >
                      <Settings className="size-3" />
                      Configure
                    </Button>
                    <StatusIcon className={`size-3.5 ${status.iconColor}`} />
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )
        })}
      </motion.div>
      )}

      {/* Channel health detail drawer (right-side Sheet) */}
      <ChannelDetailDrawer />
    </motion.div>
  )
}
