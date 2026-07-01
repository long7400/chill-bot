'use client'

import { motion } from 'framer-motion'
import {
  TrendingUp,
  TrendingDown,
  Minus,
  Activity,
  CheckCircle2,
  AlertTriangle,
  Zap,
  MessageSquare,
  GitBranch,
  Database,
  ArrowUpRight,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltipComponent,
  XAxis,
  YAxis,
} from 'recharts'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Sparkline } from '@/components/admin/sparkline'
import { AnimatedNumber } from '@/components/admin/animated-number'
import { useSpotlight } from '@/hooks/use-spotlight'
import { useAdminStore } from '@/lib/admin-store'
import {
  useOverviewMetrics,
  useActivityChart,
  useModelUsageChart,
  useRecentEvents,
  useKpiSparklines,
  useActivityHeatmap,
} from '@/lib/api/hooks/use-overview'
import { useSSEMetrics } from '@/lib/api/hooks/use-live'

const trendIcon = {
  up: TrendingUp,
  neutral: Minus,
  down: TrendingDown,
}

const trendColor = {
  up: 'text-state-ok',
  neutral: 'text-muted-foreground',
  down: 'text-state-error',
}

const trendBg = {
  up: 'bg-state-ok/10',
  neutral: 'bg-muted',
  down: 'bg-state-error/10',
}

const statusDot = {
  ok: 'bg-state-ok',
  warn: 'bg-state-warn',
  error: 'bg-state-error',
  info: 'bg-state-info',
}

const kpiIcons = [MessageSquare, GitBranch, Database, Zap]

const containerVariants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.05 },
  },
}

const itemVariants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] as const } },
}

// Custom tooltip for charts
function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload || !payload.length) return null
  return (
    <div className="rounded-lg border border-border bg-popover/95 backdrop-blur-sm p-2.5 shadow-lg">
      <p className="text-[10px] text-muted-foreground mb-1.5 font-medium uppercase tracking-wider">{label}</p>
      <div className="space-y-1">
        {payload.map((entry: any, i: number) => (
          <div key={i} className="flex items-center gap-2">
            <span
              className="size-2 rounded-full"
              style={{ backgroundColor: entry.color || entry.fill }}
            />
            <span className="text-xs text-muted-foreground capitalize">{entry.name}:</span>
            <span className="text-xs font-semibold tabular-nums">{entry.value}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function AreaOverview() {
  const setActiveArea = useAdminStore((s) => s.setActiveArea)
  const spotlight = useSpotlight()

  // Data from TanStack Query (API layer)
  const { data: overviewData, isLoading: metricsLoading } = useOverviewMetrics()
  const { data: activityChartData, isLoading: chartLoading } = useActivityChart()
  const { data: modelUsageChartData } = useModelUsageChart()
  const { data: eventsData, isLoading: eventsLoading } = useRecentEvents()
  const { data: sparklinesData } = useKpiSparklines()
  const { data: heatmapData } = useActivityHeatmap()

  // Real-time metrics via SSE
  const { metrics: liveMetrics } = useSSEMetrics()

  // Derived data
  const systemHealth = overviewData?.systemHealth
  const kpiCards = overviewData?.kpiCards ?? []
  const performanceMetrics = overviewData?.performanceMetrics ?? []
  const activityChart = activityChartData ?? []
  const modelUsageChart = modelUsageChartData ?? []
  const liveEvents = eventsData ?? []
  const kpiSparklines = sparklinesData ?? {}
  const activityHeatmap = heatmapData ?? []

  // Compute health issue counts
  const warnCount = systemHealth?.areas.filter((a) => a.status === 'warn').length ?? 0
  const errorCount = systemHealth?.areas.filter((a) => a.status === 'error').length ?? 0
  const hasIssues = warnCount > 0 || errorCount > 0

  // Live KPI cards — override the "Active Channels" value with live messages count
  const liveKpiCards = kpiCards.map((kpi) => {
    if (kpi.title === 'Active Channels' && liveMetrics) {
      return {
        ...kpi,
        value: liveMetrics.messages.toLocaleString(),
        description: `+${liveMetrics.messages} messages`,
        change: `+${liveMetrics.messages}`,
        trend: 'up' as const,
      }
    }
    if (kpi.title === 'Workflows Running' && liveMetrics) {
      return {
        ...kpi,
        value: String(liveMetrics.activeWorkflows),
      }
    }
    return kpi
  })

  // Loading state — show skeleton while data is loading
  const isLoading = metricsLoading || chartLoading || eventsLoading

  if (isLoading) {
    return (
      <div className="space-y-5">
        <div className="h-48 rounded-xl border border-border bg-muted/20 animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-[120px] rounded-xl border border-border bg-muted/20 animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 h-72 rounded-xl border border-border bg-muted/20 animate-pulse" />
          <div className="h-72 rounded-xl border border-border bg-muted/20 animate-pulse" />
        </div>
      </div>
    )
  }

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="show"
      className="relative space-y-5"
    >
      {/* Premium spotlight gradient overlay — adds a subtle "lit from above"
          feel behind the top sections of the Overview area. */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-primary/[0.04] to-transparent"
        aria-hidden
      />

      {/* ═══ System Health — TOP of page ═══ */}
      <motion.div variants={itemVariants}>
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Zap className="size-4 text-primary" />
                System Health
              </CardTitle>
              {hasIssues ? (
                <div className="flex items-center gap-1.5 rounded-md border border-state-error/30 bg-state-error/15 px-1.5 py-0.5 shrink-0">
                  <span className="relative flex size-1.5 shrink-0">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-state-error opacity-60" />
                    <span className="relative inline-flex size-1.5 rounded-full bg-state-error animate-pulse" />
                  </span>
                  <span className="text-[10px] font-semibold tabular-nums text-state-error whitespace-nowrap">
                    {errorCount > 0 ? `${errorCount} Error${errorCount > 1 ? 's' : ''}` : `${warnCount} Issue${warnCount > 1 ? 's' : ''}`}
                  </span>
                  <span className="text-[10px] text-state-error/70 whitespace-nowrap hidden sm:inline">
                    · {warnCount + errorCount} area{warnCount + errorCount > 1 ? 's' : ''} need attention
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 rounded-md border border-state-ok/30 bg-state-ok/10 px-2 py-0.5 shrink-0">
                  <CheckCircle2 className="size-3 text-state-ok" />
                  <span className="text-[10px] font-semibold text-state-ok whitespace-nowrap">
                    All systems operational
                  </span>
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2">
              {systemHealth?.areas.map((area) => {
                const pct = Math.round((area.ready / area.total) * 100)
                return (
                  <Tooltip key={area.key}>
                    <TooltipTrigger asChild>
                      <button
                        onClick={() => setActiveArea(area.key as any)}
                        className="hover-lift-glow group flex flex-col gap-2 rounded-lg border border-border p-3 text-left transition-all hover:border-primary/30 cursor-pointer"
                      >
                        <div className="flex items-center justify-between">
                          <span className={`size-2 rounded-full ${statusDot[area.status]}`} />
                          <span className="text-[10px] font-medium tabular-nums text-muted-foreground">
                            {area.ready}/{area.total}
                          </span>
                        </div>
                        <span className="text-[11px] font-medium leading-tight group-hover:text-foreground transition-colors">
                          {area.label}
                        </span>
                        <div className="h-0.5 w-full rounded-full bg-muted overflow-hidden">
                          <motion.div
                            className={`h-full rounded-full ${
                              area.status === 'ok'
                                ? 'bg-state-ok'
                                : area.status === 'warn'
                                  ? 'bg-state-warn'
                                  : 'bg-state-error'
                            }`}
                            initial={{ width: 0 }}
                            animate={{ width: `${pct}%` }}
                            transition={{ duration: 0.6, ease: 'easeOut', delay: 0.2 }}
                          />
                        </div>
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="text-[10px]">
                      {area.ready}/{area.total} ready · {pct}% operational
                    </TooltipContent>
                  </Tooltip>
                )
              })}
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* ═══ KPI Cards with Sparklines ═══ */}
      <div className="relative grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {liveKpiCards.map((kpi, idx) => {
          const TrendIcon = trendIcon[kpi.trend]
          const KpiIcon = kpiIcons[idx]
          const sparkData = kpiSparklines[kpi.title] || []
          return (
            <motion.div key={kpi.title} variants={itemVariants}>
              <Card
                onMouseMove={spotlight}
                className="spotlight-card shine-sweep accent-bar-top gradient-border hover-lift-glow relative overflow-hidden group cursor-default transition-transform duration-200 hover:-translate-y-0.5 min-h-[120px] h-full"
              >
                <div className="absolute inset-0 bg-radial-fade opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
                <CardContent className="p-5 relative z-[2] flex flex-col h-full">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 border border-primary/20 transition-transform duration-300 group-hover:scale-110 group-hover:bg-primary/15">
                        <KpiIcon className="size-4 text-primary" />
                      </div>
                      <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                        {kpi.title}
                      </span>
                    </div>
                    <div className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded-md ${trendBg[kpi.trend]} transition-transform duration-300 group-hover:scale-105`}>
                      <TrendIcon className={`size-3 ${trendColor[kpi.trend]}`} />
                      <span className={`text-[10px] font-semibold tabular-nums ${trendColor[kpi.trend]}`}>
                        {kpi.change}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-end justify-between mt-auto">
                    <div>
                      <div className="text-3xl font-bold tracking-tight tabular-nums">
                        <AnimatedNumber value={kpi.value} />
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-1">{kpi.description}</p>
                    </div>
                    <div className="opacity-80 group-hover:opacity-100 transition-opacity duration-300">
                      <Sparkline data={sparkData} width={72} height={32} />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )
        })}
      </div>

      {/* ═══ Activity Chart + Model Usage ═══ */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Activity Chart */}
        <motion.div variants={itemVariants} className="lg:col-span-2">
          <Card className="h-full">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <Activity className="size-4 text-primary" />
                    System Activity
                  </CardTitle>
                  <CardDescription className="text-xs mt-0.5">
                    Messages, queries, and workflow runs over 24 hours
                  </CardDescription>
                </div>
                <div className="flex items-center gap-3 text-[10px]">
                  <div className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full" style={{ backgroundColor: 'oklch(0.7 0.24 41)' }} />
                    <span className="text-muted-foreground">Messages</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full" style={{ backgroundColor: 'oklch(0.75 0.18 145)' }} />
                    <span className="text-muted-foreground">Queries</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full" style={{ backgroundColor: 'oklch(0.78 0.15 80)' }} />
                    <span className="text-muted-foreground">Workflows</span>
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={240}>
                <AreaChart data={activityChart} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
                  <defs>
                    <linearGradient id="grad-messages" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="oklch(0.7 0.24 41)" stopOpacity={0.4} />
                      <stop offset="100%" stopColor="oklch(0.7 0.24 41)" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="grad-queries" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="oklch(0.75 0.18 145)" stopOpacity={0.4} />
                      <stop offset="100%" stopColor="oklch(0.75 0.18 145)" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="grad-workflows" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="oklch(0.78 0.15 80)" stopOpacity={0.4} />
                      <stop offset="100%" stopColor="oklch(0.78 0.15 80)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="oklch(1 0 0 / 0.05)" vertical={false} />
                  <XAxis
                    dataKey="time"
                    stroke="oklch(0.5 0 0)"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    stroke="oklch(0.5 0 0)"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                    width={32}
                  />
                  <RechartsTooltipComponent content={<ChartTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="messages"
                    stroke="oklch(0.7 0.24 41)"
                    strokeWidth={2}
                    fill="url(#grad-messages)"
                  />
                  <Area
                    type="monotone"
                    dataKey="queries"
                    stroke="oklch(0.75 0.18 145)"
                    strokeWidth={2}
                    fill="url(#grad-queries)"
                  />
                  <Area
                    type="monotone"
                    dataKey="workflows"
                    stroke="oklch(0.78 0.15 80)"
                    strokeWidth={2}
                    fill="url(#grad-workflows)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </motion.div>

        {/* Model Usage Donut */}
        <motion.div variants={itemVariants}>
          <Card className="h-full">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <GitBranch className="size-4 text-primary" />
                Model Usage
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                Distribution by request count
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={160}>
                <PieChart>
                  <Pie
                    data={modelUsageChart}
                    cx="50%"
                    cy="50%"
                    innerRadius={42}
                    outerRadius={64}
                    paddingAngle={2}
                    dataKey="value"
                    stroke="none"
                  >
                    {modelUsageChart.map((entry, i) => (
                      <Cell key={i} fill={entry.color} />
                    ))}
                  </Pie>
                  <RechartsTooltipComponent content={<ChartTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-1.5 mt-2">
                {modelUsageChart.map((m) => (
                  <div key={m.name} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="size-2 rounded-full shrink-0" style={{ backgroundColor: m.color }} />
                      <span className="truncate font-mono text-[11px]">{m.name}</span>
                    </div>
                    <span className="font-semibold tabular-nums text-[11px]">{m.value}%</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* ═══ Row 1: Activity Heatmap + Performance (1/3) · Recent Events (2/3) ═══ */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Activity Heatmap + Performance Metrics */}
        <motion.div variants={itemVariants}>
          <Card className="h-full">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Activity className="size-4 text-primary" />
                Activity Heatmap
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                Last 7 weeks of system activity
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Heatmap grid */}
              <div className="space-y-1">
                <div className="flex items-center gap-1 text-[9px] text-muted-foreground uppercase tracking-wider">
                  <span className="w-6" />
                  {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
                    <span key={i} className="w-5 text-center">{d}</span>
                  ))}
                </div>
                {activityHeatmap.map((week, wi) => (
                  <div key={wi} className="flex items-center gap-1">
                    <span className="w-6 text-[9px] text-muted-foreground tabular-nums text-right pr-1">
                      {wi === 0 ? '7w' : wi === 3 ? '4w' : wi === 6 ? '1w' : ''}
                    </span>
                    {week.map((level, di) => {
                      const opacity = level === 0 ? 0.05 : level === 1 ? 0.2 : level === 2 ? 0.4 : level === 3 ? 0.65 : 0.9
                      return (
                        <div
                          key={di}
                          className="w-5 h-5 rounded-[3px] transition-all duration-200 hover:scale-125 hover:ring-1 hover:ring-primary/30 cursor-pointer"
                          style={{
                            backgroundColor: `oklch(0.7 0.24 41 / ${opacity})`,
                          }}
                          title={`Week ${7 - wi}, Day ${di + 1}: Level ${level}`}
                        />
                      )
                    })}
                  </div>
                ))}
                <div className="flex items-center justify-end gap-1 mt-2">
                  <span className="text-[9px] text-muted-foreground">Less</span>
                  {[0, 1, 2, 3, 4].map((level) => {
                    const opacity = level === 0 ? 0.05 : level === 1 ? 0.2 : level === 2 ? 0.4 : level === 3 ? 0.65 : 0.9
                    return (
                      <div
                        key={level}
                        className="w-3 h-3 rounded-[2px]"
                        style={{ backgroundColor: `oklch(0.7 0.24 41 / ${opacity})` }}
                      />
                    )
                  })}
                  <span className="text-[9px] text-muted-foreground">More</span>
                </div>
              </div>

              {/* Performance metrics */}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border">
                {performanceMetrics.map((metric) => (
                  <div key={metric.label} className="flex flex-col gap-0.5 p-2 rounded-md bg-muted/30">
                    <span className="text-[10px] text-muted-foreground uppercase tracking-wider">
                      {metric.label}
                    </span>
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-sm font-bold tabular-nums">{metric.value}</span>
                      <span className={`text-[9px] font-medium tabular-nums ${
                        metric.trend < 0 ? 'text-state-ok' : metric.trend > 0 && metric.label === 'Error Rate' ? 'text-state-warn' : metric.trend > 0 ? 'text-state-warn' : 'text-muted-foreground'
                      }`}>
                        {metric.trend > 0 ? '+' : ''}{metric.trend}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </motion.div>

        {/* Recent Events */}
        <motion.div variants={itemVariants} className="lg:col-span-2">
          <Card className="h-full">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <AlertTriangle className="size-4 text-primary" />
                  Recent Events
                </CardTitle>
                <Button variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground hover:text-foreground gap-1">
                  View all
                  <ArrowUpRight className="size-3" />
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="max-h-[280px] overflow-y-auto scrollbar-thin">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent border-border">
                      <TableHead className="w-[36px] py-2"></TableHead>
                      <TableHead className="py-2 text-[10px] uppercase tracking-wider">Message</TableHead>
                      <TableHead className="w-[72px] py-2 text-[10px] uppercase tracking-wider text-right">Time</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {liveEvents.map((event) => (
                      <TableRow
                        key={event.id}
                        className={`cursor-pointer transition-colors hover:bg-muted/40 group ${event.live ? 'bg-primary/[0.03]' : ''}`}
                        onClick={() => setActiveArea(event.area as any)}
                      >
                        <TableCell className="py-2">
                          <span className={`inline-block size-2 rounded-full ${statusDot[event.type]} ${
                            event.type === 'error' ? 'animate-pulse-glow' : ''
                          } ${event.live ? 'ring-2 ring-primary/30' : ''}`} />
                        </TableCell>
                        <TableCell className="text-xs py-2 max-w-[420px] truncate group-hover:text-foreground transition-colors">
                          {event.message}
                          {event.live && (
                            <span className="ml-2 inline-flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-state-ok">
                              <span className="size-1 rounded-full bg-state-ok animate-pulse" />
                              live
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-[11px] text-muted-foreground py-2 text-right whitespace-nowrap tabular-nums">
                          {event.time}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>

    </motion.div>
  )
}
