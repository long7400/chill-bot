'use client'

import { useState } from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Search,
  Sparkles,
  Link2,
  Server,
  Puzzle,
  Activity,
  CheckCircle2,
  ExternalLink,
  TrendingUp,
  TrendingDown,
  Settings2,
  RefreshCw,
  Stethoscope,
  Download,
  ArrowUpRight,
  Globe,
  Code2,
  FileText,
  Brain,
  Languages,
  AlertCircle,
  Route,
  Clock,
  Zap,
  Loader2,
  ChevronDown,
  Plus,
  type LucideIcon,
} from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip as RechartsTooltipComponent, XAxis, YAxis } from 'recharts'
import { useTools, useToggleSkill, useTogglePlugin, type ToolsData, queryKeys as toolsQueryKeys } from '@/lib/api/hooks/use-tools'
import { useQueryClient } from '@tanstack/react-query'
import { useAdminStore } from '@/lib/admin-store'
import { Skeleton } from '@/components/ui/skeleton'
import { Sparkline } from '@/components/admin/sparkline'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose,
} from '@/components/ui/dialog'
import { Tabs as TabsComponent, TabsContent as TabsContentC, TabsList as TabsListC, TabsTrigger as TabsTriggerC } from '@/components/ui/tabs'

// --- Status config maps ---
const accountStatusConfig: Record<string, { color: string; bg: string; label: string }> = {
  connected: { color: 'text-state-ok', bg: 'bg-state-ok/10 border-state-ok/20', label: 'Connected' },
  expired: { color: 'text-state-warn', bg: 'bg-state-warn/10 border-state-warn/20', label: 'Expired' },
}

const mcpStatusConfig: Record<string, { color: string; bg: string; label: string }> = {
  active: { color: 'text-state-ok', bg: 'bg-state-ok/10 border-state-ok/20', label: 'Active' },
  error: { color: 'text-state-error', bg: 'bg-state-error/10 border-state-error/20', label: 'Error' },
}

const searchStatusConfig: Record<string, { color: string; bg: string; label: string }> = {
  active: { color: 'text-state-ok', bg: 'bg-state-ok/10 border-state-ok/20', label: 'Active' },
  inactive: { color: 'text-muted-foreground', bg: 'bg-muted border-border', label: 'Inactive' },
}

const categoryColors: Record<string, string> = {
  routing: 'bg-state-info/10 text-state-info border-state-info/20',
  analysis: 'bg-chart-4/10 text-chart-4 border-chart-4/20',
  generation: 'bg-state-ok/10 text-state-ok border-state-ok/20',
  processing: 'bg-state-warn/10 text-state-warn border-state-warn/20',
}

// Colored left accent bar per skill category
const categoryAccentBar: Record<string, string> = {
  routing: 'bg-state-info',
  analysis: 'bg-chart-4',
  generation: 'bg-state-ok',
  processing: 'bg-state-warn',
}

// Skill icon mapping — one icon per skill
const skillIcon: Record<string, LucideIcon> = {
  'Smart Router': Route,
  'Sentiment Analyzer': Brain,
  'Code Generator': Code2,
  'Summarizer': FileText,
  'Translator': Languages,
  'Escalation Handler': AlertCircle,
}

// Service-specific visual treatment (icon + accent)
const serviceVisuals: Record<string, { ring: string; chip: string; initial: string; bg: string }> = {
  GitHub: {
    ring: 'border-foreground/20',
    chip: 'bg-foreground/10 text-foreground',
    initial: 'GH',
    bg: 'bg-foreground/10',
  },
  Google: {
    ring: 'border-state-info/30',
    chip: 'bg-state-info/10 text-state-info',
    initial: 'G',
    bg: 'bg-state-info/10',
  },
  'X (Twitter)': {
    ring: 'border-muted-foreground/30',
    chip: 'bg-muted text-muted-foreground',
    initial: 'X',
    bg: 'bg-muted',
  },
}

// --- Search tool per-tool config (DIFFERENT trend data + colors per card) ---
// Web = orange (primary), Code = blue (state-info), Doc = green (state-ok)
const searchVisualConfig: Record<
  number,
  {
    label: string
    color: string
    gradientId: string
    trendData: number[]
    changePct: string
    trendDirection: 'up' | 'down' | 'flat'
    Icon: LucideIcon
    accentText: string
    accentBg: string
  }
> = {
  1: {
    label: 'Web',
    color: 'oklch(0.65 0.24 41)',
    gradientId: 'grad-web-search',
    trendData: [8, 12, 15, 18, 22, 28, 35, 42, 38, 45, 52, 48, 55, 60, 58, 65, 72, 68, 75, 82, 78, 85, 92, 88],
    changePct: '+18%',
    trendDirection: 'up',
    Icon: Globe,
    accentText: 'text-primary',
    accentBg: 'bg-primary/10 border-primary/20',
  },
  2: {
    label: 'Code',
    color: 'oklch(0.65 0.16 240)',
    gradientId: 'grad-code-search',
    trendData: [5, 8, 6, 10, 12, 8, 15, 18, 14, 20, 22, 18, 25, 28, 24, 30, 32, 28, 35, 38, 34, 40, 42, 38],
    changePct: '+12%',
    trendDirection: 'up',
    Icon: Code2,
    accentText: 'text-state-info',
    accentBg: 'bg-state-info/10 border-state-info/20',
  },
  3: {
    label: 'Doc',
    color: 'oklch(0.7 0.2 145)',
    gradientId: 'grad-doc-search',
    trendData: [12, 15, 18, 14, 20, 22, 18, 25, 28, 24, 30, 32, 28, 35, 38, 34, 40, 42, 38, 45, 48, 44, 50, 52],
    changePct: '+8%',
    trendDirection: 'up',
    Icon: FileText,
    accentText: 'text-state-ok',
    accentBg: 'bg-state-ok/10 border-state-ok/20',
  },
}

// Plugin download counts (demo data — not in admin-data.ts)
const pluginDownloads: Record<number, string> = {
  1: '12.4k',
  2: '8.2k',
  3: '15.7k',
  4: '3.1k',
}

// --- Usage Analytics — Top Tools by Usage (24h, deterministic) ---
const topToolsData = [
  { name: 'Smart Router', calls: 1247 },
  { name: 'Code Generator', calls: 892 },
  { name: 'Summarizer', calls: 634 },
  { name: 'Sentiment Analyzer', calls: 421 },
  { name: 'Translator', calls: 287 },
]
const maxTopTool = Math.max(...topToolsData.map((t) => t.calls))

// --- Usage Analytics — 24h Activity (sinusoidal, peaks at midday, 40-180 range) ---
const hourlyActivity = [
  { hour: '00:00', calls: 62 },
  { hour: '01:00', calls: 54 },
  { hour: '02:00', calls: 47 },
  { hour: '03:00', calls: 41 },
  { hour: '04:00', calls: 46 },
  { hour: '05:00', calls: 58 },
  { hour: '06:00', calls: 73 },
  { hour: '07:00', calls: 92 },
  { hour: '08:00', calls: 115 },
  { hour: '09:00', calls: 138 },
  { hour: '10:00', calls: 156 },
  { hour: '11:00', calls: 168 },
  { hour: '12:00', calls: 175 },
  { hour: '13:00', calls: 172 },
  { hour: '14:00', calls: 164 },
  { hour: '15:00', calls: 152 },
  { hour: '16:00', calls: 138 },
  { hour: '17:00', calls: 122 },
  { hour: '18:00', calls: 104 },
  { hour: '19:00', calls: 89 },
  { hour: '20:00', calls: 76 },
  { hour: '21:00', calls: 68 },
  { hour: '22:00', calls: 59 },
  { hour: '23:00', calls: 52 },
]
const totalCalls24h = hourlyActivity.reduce((sum, p) => sum + p.calls, 0)

// --- Usage Analytics — Health Summary tiles ---
const healthTiles = [
  {
    label: 'Avg Latency',
    value: '142ms',
    delta: '-12ms vs 7d',
    deltaColor: 'text-state-ok',
    Icon: Zap,
    iconBg: 'bg-state-ok/10',
    iconColor: 'text-state-ok',
    DeltaIcon: TrendingDown as LucideIcon | null,
  },
  {
    label: 'Success Rate',
    value: '98.4%',
    delta: '+0.3%',
    deltaColor: 'text-state-ok',
    Icon: CheckCircle2,
    iconBg: 'bg-state-ok/10',
    iconColor: 'text-state-ok',
    DeltaIcon: TrendingUp as LucideIcon | null,
  },
  {
    label: 'Active Tools',
    value: '11/14',
    delta: '3 disabled',
    deltaColor: 'text-muted-foreground',
    Icon: Activity,
    iconBg: 'bg-primary/10',
    iconColor: 'text-primary',
    DeltaIcon: null,
  },
  {
    label: 'Errors (24h)',
    value: '7',
    delta: '+2 vs 7d',
    deltaColor: 'text-state-error',
    Icon: AlertCircle,
    iconBg: 'bg-state-error/10',
    iconColor: 'text-state-error',
    DeltaIcon: TrendingUp as LucideIcon | null,
  },
]

// --- Per-skill usage metrics (deterministic, by skill id) ---
const skillUsageMetrics: Record<number, { calls: number; successRate: number; avgLatency: number }> = {
  1: { calls: 1247, successRate: 99.1, avgLatency: 89 }, // Smart Router
  2: { calls: 421, successRate: 97.8, avgLatency: 156 },  // Sentiment Analyzer
  3: { calls: 892, successRate: 96.2, avgLatency: 312 },  // Code Generator
  4: { calls: 634, successRate: 98.9, avgLatency: 124 },  // Summarizer
  5: { calls: 287, successRate: 94.1, avgLatency: 198 },  // Translator
  6: { calls: 89, successRate: 91.0, avgLatency: 245 },   // Escalation Handler
}

// 12-point sparkline data per skill (deterministic call-volume trend)
const skillSparklineData: Record<number, number[]> = {
  1: [42, 58, 51, 67, 74, 69, 82, 91, 88, 96, 105, 112],
  2: [12, 18, 15, 22, 19, 25, 28, 24, 31, 27, 35, 32],
  3: [28, 35, 42, 38, 45, 52, 48, 55, 62, 58, 65, 72],
  4: [22, 25, 28, 24, 30, 27, 33, 36, 32, 38, 35, 41],
  5: [10, 12, 15, 13, 18, 16, 20, 17, 22, 19, 24, 21],
  6: [3, 5, 4, 6, 7, 5, 8, 6, 9, 7, 10, 8],
}

// Success rate color: >=95 green, 85-94 amber, <85 red
function successRateColor(rate: number) {
  if (rate >= 95) return 'text-state-ok'
  if (rate >= 85) return 'text-state-warn'
  return 'text-state-error'
}

// --- Per-plugin usage metrics (deterministic, by plugin id) ---
// calls=0 → "Not used yet" in text-state-warn
const pluginUsageMetrics: Record<number, { calls: number; lastUsed: string | null }> = {
  1: { calls: 234, lastUsed: '2h ago' },
  2: { calls: 1023, lastUsed: '5m ago' },
  3: { calls: 45, lastUsed: '1d ago' },
  4: { calls: 0, lastUsed: null },
}

// --- Skill category filter chip definitions (counts derived from seed data) ---
const skillCategoryChips = [
  { key: 'all', label: 'All' },
  { key: 'routing', label: 'Routing' },
  { key: 'analysis', label: 'Analysis' },
  { key: 'generation', label: 'Generation' },
  { key: 'processing', label: 'Processing' },
] as const

// --- Dialog state type ---
type DialogType = 'view-tool' | 'configure-tool' | 'configure-skill' | 'add-skill' | 'manage-account' | 'view-mcp-tools' | 'configure-plugin' | 'add-plugin'

// --- Mock data for dialogs ---
const recentQueriesByTool: Record<number, { timestamp: string; query: string; latency: string; status: 'success' | 'error' }[]> = {
  1: [
    { timestamp: '14:32:08', query: 'best practices for React server components', latency: '142ms', status: 'success' },
    { timestamp: '14:28:44', query: 'Next.js 16 app router migration guide', latency: '198ms', status: 'success' },
    { timestamp: '14:15:22', query: 'prisma schema best practices 2025', latency: '167ms', status: 'success' },
    { timestamp: '13:58:11', query: 'tailwind css dark mode configuration', latency: '134ms', status: 'success' },
    { timestamp: '13:45:03', query: 'typescript generic constraints examples', latency: '221ms', status: 'error' },
    { timestamp: '13:30:55', query: 'docker compose networking setup', latency: '156ms', status: 'success' },
  ],
  2: [
    { timestamp: '14:30:12', query: 'search repos: framer-motion animations', latency: '89ms', status: 'success' },
    { timestamp: '14:22:05', query: 'find code: useAdminStore hook', latency: '112ms', status: 'success' },
    { timestamp: '14:10:38', query: 'search: prisma middleware examples', latency: '95ms', status: 'success' },
    { timestamp: '13:55:44', query: 'find: WebSocket reconnection logic', latency: '78ms', status: 'success' },
    { timestamp: '13:40:22', query: 'search: zod validation schemas', latency: '134ms', status: 'success' },
  ],
  3: [
    { timestamp: '14:35:01', query: 'internal-docs: API rate limiting policy', latency: '67ms', status: 'success' },
    { timestamp: '14:20:33', query: 'wiki: deployment rollback procedure', latency: '54ms', status: 'success' },
    { timestamp: '14:05:17', query: 'docs: environment variable configuration', latency: '72ms', status: 'success' },
    { timestamp: '13:50:45', query: 'knowledge-base: incident response playbook', latency: '89ms', status: 'error' },
    { timestamp: '13:35:22', query: 'internal: monitoring alert thresholds', latency: '61ms', status: 'success' },
  ],
}

const mcpToolsByServer: Record<number, { name: string; description: string; status: 'active' | 'inactive' }[]> = {
  1: [
    { name: 'get_weather', description: 'Fetch current weather data for a location', status: 'inactive' },
    { name: 'get_forecast', description: 'Get 5-day weather forecast', status: 'inactive' },
    { name: 'get_alerts', description: 'Retrieve weather alerts for a region', status: 'inactive' },
  ],
  2: [
    { name: 'query_sql', description: 'Execute SQL queries against the database', status: 'active' },
    { name: 'list_tables', description: 'List all database tables and schemas', status: 'active' },
    { name: 'describe_table', description: 'Get column info for a specific table', status: 'active' },
    { name: 'insert_row', description: 'Insert a new row into a table', status: 'active' },
    { name: 'export_csv', description: 'Export query results as CSV', status: 'active' },
  ],
  3: [
    { name: 'read_file', description: 'Read file contents from the workspace', status: 'active' },
    { name: 'write_file', description: 'Write content to a file', status: 'active' },
    { name: 'list_dir', description: 'List directory contents', status: 'active' },
    { name: 'search_files', description: 'Search files by name pattern', status: 'active' },
    { name: 'delete_file', description: 'Delete a file from the workspace', status: 'inactive' },
    { name: 'move_file', description: 'Move or rename a file', status: 'active' },
    { name: 'get_info', description: 'Get file metadata and permissions', status: 'active' },
    { name: 'create_dir', description: 'Create a new directory', status: 'active' },
  ],
}

const accountPermissions: Record<string, string[]> = {
  GitHub: ['repo:read', 'repo:write', 'issues:read', 'pull_requests:write', 'webhooks:manage'],
  Google: ['gmail:read', 'calendar:read', 'drive:read', 'drive:write', 'contacts:read'],
  'X (Twitter)': ['tweets:read', 'tweets:write', 'users:read', 'dm:read'],
}

const accountOAuthInfo: Record<string, { lastRefreshed: string; expiresAt: string }> = {
  GitHub: { lastRefreshed: '2025-02-28 09:15', expiresAt: '2025-05-28 09:15' },
  Google: { lastRefreshed: '2025-03-01 14:22', expiresAt: '2025-06-01 14:22' },
  'X (Twitter)': { lastRefreshed: '2025-01-15 08:30', expiresAt: '2025-02-15 08:30' },
}

// --- Framer Motion variants ---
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

// --- Header summary stats ---
const summaryStats = [
  {
    label: 'Search Tools',
    value: '3',
    subtext: 'all active',
    icon: Search,
    accent: 'text-state-ok',
    bg: 'bg-state-ok/10 border-state-ok/20',
  },
  {
    label: 'Skills Enabled',
    value: '5/6',
    subtext: '1 disabled',
    icon: Sparkles,
    accent: 'text-primary',
    bg: 'bg-primary/10 border-primary/20',
  },
  {
    label: 'Accounts Connected',
    value: '2/3',
    subtext: '1 expired',
    icon: Link2,
    accent: 'text-state-warn',
    bg: 'bg-state-warn/10 border-state-warn/20',
  },
  {
    label: 'MCP Servers',
    value: '2',
    subtext: '1 in error',
    icon: Server,
    accent: 'text-state-error',
    bg: 'bg-state-error/10 border-state-error/20',
  },
]

// Tab count badges — moved inside AreaTools() to use query data

// --- Mini Area Chart (Recharts) for 24h search query trend ---
function MiniAreaChart({
  data,
  color,
  gradientId,
}: {
  data: number[]
  color: string
  gradientId: string
}) {
  const chartData = data.map((v, i) => ({ i, v }))
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={chartData} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.45} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <YAxis hide domain={['dataMin - 2', 'dataMax + 2']} />
        <Area
          type="monotone"
          dataKey="v"
          stroke={color}
          strokeWidth={2}
          fill={`url(#${gradientId})`}
          isAnimationActive
          animationDuration={900}
          dot={false}
          activeDot={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}

// --- Section header — icon + title + count badge ---
function SectionHeader({
  icon: Icon,
  title,
  count,
  accentBg,
  accentText,
  description,
  action,
}: {
  icon: LucideIcon
  title: string
  count: number
  accentBg: string
  accentText: string
  description?: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex items-center justify-between mb-4">
      <div className="flex items-center gap-2.5">
        <div className={`flex size-7 items-center justify-center rounded-md border ${accentBg}`}>
          <Icon className={`size-3.5 ${accentText}`} />
        </div>
        <h3 className="text-sm font-semibold tracking-tight">{title}</h3>
        <Badge variant="secondary" className="h-5 min-w-5 px-1.5 text-[10px] tabular-nums">
          {count}
        </Badge>
      </div>
      <div className="flex items-center gap-2">
        {description ? (
          <p className="text-[11px] text-muted-foreground hidden sm:block">{description}</p>
        ) : null}
        {action}
      </div>
    </div>
  )
}

// --- Custom tooltip for the 24h Activity chart (reuses area-overview pattern) ---
function AnalyticsTooltip({ active, payload, label }: any) {
  if (!active || !payload || !payload.length) return null
  return (
    <div className="rounded-lg border border-border bg-popover/95 backdrop-blur-sm p-2.5 shadow-lg">
      <p className="text-[10px] text-muted-foreground mb-1.5 font-medium uppercase tracking-wider tabular-nums">
        {label}
      </p>
      <div className="flex items-center gap-2">
        <span
          className="size-2 rounded-full"
          style={{ backgroundColor: 'oklch(0.7 0.24 41)' }}
        />
        <span className="text-[10px] text-muted-foreground">calls:</span>
        <span className="text-[10px] font-semibold tabular-nums">
          {payload[0]?.value?.toLocaleString?.() ?? payload[0]?.value}
        </span>
      </div>
    </div>
  )
}

// --- Usage Analytics — collapsible overview Card shown above the Tabs ---
function UsageAnalytics() {
  const [open, setOpen] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const handleRefresh = () => {
    setRefreshing(true)
    toast.info('Refreshing metrics...', {
      description: 'Fetching latest tool usage from the cluster.',
    })
    setTimeout(() => setRefreshing(false), 1000)
  }

  return (
    <motion.div variants={itemVariants}>
      <Card className="gradient-border relative overflow-hidden transition-all duration-300 hover:shadow-lg hover:shadow-primary/5">
        <div className="absolute inset-0 bg-radial-fade opacity-0 transition-opacity duration-500 pointer-events-none" />
        <CardHeader className="pb-3 relative">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex size-7 items-center justify-center rounded-md border bg-primary/10 border-primary/20 shrink-0">
                <Activity className="size-3.5 text-primary" />
              </div>
              <div className="min-w-0">
                <CardTitle className="text-sm font-semibold">Usage Analytics</CardTitle>
                <CardDescription className="text-xs text-muted-foreground">
                  Tool usage across the last 24 hours
                </CardDescription>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Badge
                variant="secondary"
                className="h-5 px-1.5 text-[10px] tabular-nums gap-1"
              >
                <Clock className="size-2.5" />
                Last 24h
              </Badge>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                onClick={handleRefresh}
                aria-label="Refresh metrics"
              >
                <RefreshCw className={`size-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                onClick={() => setOpen((v) => !v)}
                aria-label={open ? 'Collapse analytics' : 'Expand analytics'}
              >
                <ChevronDown
                  className={`size-3.5 transition-transform duration-300 ${open ? '' : '-rotate-90'}`}
                />
              </Button>
            </div>
          </div>
        </CardHeader>
        {open && (
          <CardContent className="pt-0 relative">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Col 1: Top Tools by Usage — custom horizontal bar chart */}
              <div className="rounded-lg border border-border/50 bg-muted/20 p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Top Tools by Usage
                  </h4>
                  <Badge
                    variant="outline"
                    className="h-4 px-1 text-[9px] tabular-nums text-muted-foreground"
                  >
                    24h
                  </Badge>
                </div>
                <motion.div
                  variants={containerVariants}
                  initial="hidden"
                  animate="show"
                  className="space-y-2.5"
                >
                  {topToolsData.map((t, i) => {
                    const pct = (t.calls / maxTopTool) * 100
                    return (
                      <motion.div
                        key={t.name}
                        variants={itemVariants}
                        className="flex items-center gap-2"
                      >
                        <span className="text-xs font-medium truncate w-24 shrink-0">
                          {t.name}
                        </span>
                        <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                          <motion.div
                            className="h-full rounded-full bg-primary"
                            initial={{ width: 0 }}
                            animate={{ width: `${pct}%` }}
                            transition={{
                              duration: 0.6,
                              ease: [0.22, 1, 0.36, 1] as const,
                              delay: i * 0.05,
                            }}
                          />
                        </div>
                        <span className="text-[10px] tabular-nums text-muted-foreground w-10 text-right shrink-0">
                          {t.calls.toLocaleString()}
                        </span>
                      </motion.div>
                    )
                  })}
                </motion.div>
              </div>

              {/* Col 2: 24h Activity — Recharts AreaChart (wrapped for entrance anim) */}
              <motion.div
                variants={itemVariants}
                className="rounded-lg border border-border/50 bg-muted/20 p-3 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    24h Activity
                  </h4>
                  <span className="text-[10px] tabular-nums text-muted-foreground">
                    {totalCalls24h.toLocaleString()} calls
                  </span>
                </div>
                <div className="h-[120px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={hourlyActivity}
                      margin={{ top: 4, right: 4, bottom: 0, left: 4 }}
                    >
                      <defs>
                        <linearGradient id="tool-activity-grad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="oklch(0.7 0.24 41)" stopOpacity={0.45} />
                          <stop offset="100%" stopColor="oklch(0.7 0.24 41)" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        vertical={false}
                        stroke="oklch(0.3 0 0)"
                        strokeOpacity={0.3}
                      />
                      <XAxis dataKey="hour" hide />
                      <YAxis hide domain={[0, 'dataMax + 20']} />
                      <RechartsTooltipComponent content={<AnalyticsTooltip />} />
                      <Area
                        type="monotone"
                        dataKey="calls"
                        stroke="oklch(0.7 0.24 41)"
                        strokeWidth={2}
                        fill="url(#tool-activity-grad)"
                        isAnimationActive
                        animationDuration={900}
                        dot={false}
                        activeDot={{ r: 3, fill: 'oklch(0.7 0.24 41)' }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </motion.div>

              {/* Col 3: Health Summary — 2x2 mini-grid */}
              <div className="rounded-lg border border-border/50 bg-muted/20 p-3 space-y-2">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Health Summary
                </h4>
                <div className="grid grid-cols-2 gap-2">
                  {healthTiles.map((tile) => (
                    <div
                      key={tile.label}
                      className="rounded-lg border border-border/50 bg-muted/20 p-3"
                    >
                      <div className="flex items-center gap-1.5 mb-1.5">
                        <div
                          className={`flex size-5 items-center justify-center rounded ${tile.iconBg}`}
                        >
                          <tile.Icon className={`size-3 ${tile.iconColor}`} />
                        </div>
                        <span className="text-[9px] uppercase tracking-wider text-muted-foreground">
                          {tile.label}
                        </span>
                      </div>
                      <div className="text-lg font-bold tabular-nums leading-none">
                        {tile.value}
                      </div>
                      <div
                        className={`flex items-center gap-0.5 mt-1.5 text-[10px] tabular-nums ${tile.deltaColor}`}
                      >
                        {tile.DeltaIcon && <tile.DeltaIcon className="size-2.5" />}
                        <span className="truncate">{tile.delta}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </CardContent>
        )}
      </Card>
    </motion.div>
  )
}

export function AreaTools() {
  const openDelete = useAdminStore((s) => s.openDelete)
  const { data: toolsData, isLoading } = useTools()
  const searchTools = toolsData?.searchTools ?? []
  const skills = toolsData?.skills ?? []
  const accounts = toolsData?.accounts ?? []
  const mcpServers = toolsData?.mcpServers ?? []
  const plugins = toolsData?.plugins ?? []

  const toggleSkillMutation = useToggleSkill()
  const togglePluginMutation = useTogglePlugin()
  const queryClient = useQueryClient()

  // Tab count badges — derived from query data
  const tabCounts = {
    search: searchTools.length,
    skills: skills.length,
    accounts: accounts.length,
    mcp: mcpServers.length,
    plugins: plugins.length,
  }

  const [diagnosing, setDiagnosing] = useState<number | null>(null)
  const [installing, setInstalling] = useState<number | null>(null)
  const [skillFilter, setSkillFilter] = useState<string>('all')
  const [detailDialog, setDetailDialog] = useState<{ type: DialogType; id: number } | null>(null)
  const [confirmRevoke, setConfirmRevoke] = useState(false)

  const toggleSkill = (id: number) => {
    const skill = skills.find((s) => s.id === id)
    toggleSkillMutation.mutate(id)
    if (skill) {
      toast.success(`Skill ${skill.enabled ? 'disabled' : 'enabled'}`, {
        description: `"${skill.name}" is now ${skill.enabled ? 'off' : 'on'}.`,
      })
    }
  }

  const handleDiagnose = (name: string, id: number) => {
    setDiagnosing(id)
    toast.info(`Diagnosing "${name}"…`, {
      description: 'Running health checks on the MCP server.',
    })
    setTimeout(() => {
      setDiagnosing(null)
      toast.error(`Diagnosis complete for "${name}"`, {
        description: 'Connection refused — check that the server is running.',
      })
    }, 1400)
  }

  const handleInstall = (plugin: (typeof plugins)[number]) => {
    setInstalling(plugin.id)
    toast.info(`Installing "${plugin.name}"…`, {
      description: `Version ${plugin.version} by ${plugin.author}.`,
    })
    setTimeout(() => {
      queryClient.setQueryData<ToolsData>(toolsQueryKeys.all, (old) => {
        if (!old) return old
        return {
          ...old,
          plugins: old.plugins.map((p) =>
            p.id === plugin.id ? { ...p, installed: true } : p,
          ),
        }
      })
      setInstalling(null)
      toast.success(`Plugin "${plugin.name}" installed`, {
        description: 'You can now configure it from the Plugins tab.',
      })
    }, 1400)
  }

  const handleUninstall = (plugin: (typeof plugins)[number]) => {
    openDelete('plugin', plugin.name, () => {
      togglePluginMutation.mutate(plugin.id)
    })
  }

  const handleReconnect = (service: string) => {
    toast.promise(
      new Promise((r) => setTimeout(r, 1000)),
      {
        loading: `Reconnecting to ${service}…`,
        success: `${service} reconnected`,
        description: 'OAuth token refreshed successfully.',
        error: `Failed to reconnect to ${service}`,
      },
    )
  }

  // --- Skill category filter handler — fires toast with N of M description ---
  const handleSkillFilter = (key: string) => {
    setSkillFilter(key)
    const total = skills.length
    const shown = key === 'all' ? total : skills.filter((s) => s.category === key).length
    toast.info('Filter applied', {
      description: `Showing ${shown} of ${total} skills`,
    })
  }

  // Filtered skills list (driven by skillFilter state)
  const visibleSkills =
    skillFilter === 'all' ? skills : skills.filter((s) => s.category === skillFilter)

  // Loading skeleton
  if (isLoading) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="gradient-border">
              <CardContent className="p-4">
                <div className="flex items-center justify-between mb-2.5">
                  <Skeleton className="size-7 rounded-md" />
                  <Skeleton className="size-3.5 rounded" />
                </div>
                <Skeleton className="h-7 w-16 mb-1" />
                <Skeleton className="h-3 w-20" />
              </CardContent>
            </Card>
          ))}
        </div>
        <Card className="gradient-border">
          <CardContent className="p-6">
            <Skeleton className="h-4 w-32 mb-4" />
            <Skeleton className="h-40 w-full" />
          </CardContent>
        </Card>
        <Card className="gradient-border">
          <CardContent className="p-6">
            <Skeleton className="h-10 w-full mb-4" />
            <Skeleton className="h-60 w-full" />
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="show"
      className="space-y-5"
    >
      {/* Header summary - 4 mini stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {summaryStats.map((stat) => (
          <motion.div key={stat.label} variants={itemVariants}>
            <Card className="gradient-border relative overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/5 group">
              <div className="absolute inset-0 bg-radial-fade opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
              <CardContent className="p-4 relative">
                <div className="flex items-center justify-between mb-2.5">
                  <div className={`flex size-7 items-center justify-center rounded-md border ${stat.bg}`}>
                    <stat.icon className={`size-3.5 ${stat.accent}`} />
                  </div>
                  <ArrowUpRight className="size-3.5 text-muted-foreground/40 group-hover:text-foreground/60 transition-colors" />
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl font-bold tracking-tight tabular-nums">{stat.value}</span>
                  <span className="text-[10px] text-muted-foreground">{stat.subtext}</span>
                </div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-0.5">
                  {stat.label}
                </p>
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>

      {/* Usage Analytics — collapsible overview Card shown above the Tabs */}
      <UsageAnalytics />

      <TabsComponent defaultValue="search">
        <TabsListC>
          <TabsTriggerC value="search" className="gap-1.5">
            <Search className="size-3.5" />
            Search
            <Badge variant="secondary" className="ml-0.5 h-4 min-w-4 px-1 text-[9px] tabular-nums">
              {tabCounts.search}
            </Badge>
          </TabsTriggerC>
          <TabsTriggerC value="skills" className="gap-1.5">
            <Sparkles className="size-3.5" />
            Skills
            <Badge variant="secondary" className="ml-0.5 h-4 min-w-4 px-1 text-[9px] tabular-nums">
              {tabCounts.skills}
            </Badge>
          </TabsTriggerC>
          <TabsTriggerC value="accounts" className="gap-1.5">
            <Link2 className="size-3.5" />
            Accounts
            <Badge variant="secondary" className="ml-0.5 h-4 min-w-4 px-1 text-[9px] tabular-nums">
              {tabCounts.accounts}
            </Badge>
          </TabsTriggerC>
          <TabsTriggerC value="mcp" className="gap-1.5">
            <Server className="size-3.5" />
            MCP
            <Badge variant="secondary" className="ml-0.5 h-4 min-w-4 px-1 text-[9px] tabular-nums">
              {tabCounts.mcp}
            </Badge>
          </TabsTriggerC>
          <TabsTriggerC value="plugins" className="gap-1.5">
            <Puzzle className="size-3.5" />
            Plugins
            <Badge variant="secondary" className="ml-0.5 h-4 min-w-4 px-1 text-[9px] tabular-nums">
              {tabCounts.plugins}
            </Badge>
          </TabsTriggerC>
        </TabsListC>

        {/* ============================================================ */}
        {/* Search Tools — 1-column, full-width horizontal cards w/ mini area charts */}
        {/* ============================================================ */}
        <TabsContentC value="search" className="mt-4">
          <SectionHeader
            icon={Search}
            title="Search Tools"
            count={tabCounts.search}
            accentBg="bg-primary/10 border-primary/20"
            accentText="text-primary"
            description="Last 24 hours"
            action={
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1.5 text-[11px]"
                onClick={() => toast.info('Feature coming soon')}
              >
                <Plus className="size-3" />
                Add Tool
              </Button>
            }
          />
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="show"
            className="grid grid-cols-1 gap-4"
          >
            {searchTools.map((tool) => {
              const statusConf = searchStatusConfig[tool.status] || searchStatusConfig.inactive
              const cfg = searchVisualConfig[tool.id]
              if (!cfg) return null
              const TrendIcon =
                cfg.trendDirection === 'up'
                  ? TrendingUp
                  : cfg.trendDirection === 'down'
                    ? TrendingDown
                    : Activity
              const trendColor =
                cfg.trendDirection === 'up'
                  ? 'text-state-ok'
                  : cfg.trendDirection === 'down'
                    ? 'text-state-error'
                    : 'text-muted-foreground'
              const trendBg =
                cfg.trendDirection === 'up'
                  ? 'bg-state-ok/10'
                  : cfg.trendDirection === 'down'
                    ? 'bg-state-error/10'
                    : 'bg-muted'

              return (
                <motion.div key={tool.id} variants={itemVariants}>
                  <Card className="gradient-border relative overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/5 group">
                    <div className="absolute inset-0 bg-radial-fade opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
                    <CardContent className="p-4 sm:p-5 relative">
                      <div className="flex flex-col lg:flex-row lg:items-center gap-4 lg:gap-6">
                        {/* Left — identity (icon + name + engine + status) */}
                        <div className="flex items-center gap-3 lg:w-[240px] shrink-0">
                          <div
                            className={`flex size-12 items-center justify-center rounded-lg border ${cfg.accentBg}`}
                          >
                            <cfg.Icon className={`size-5 ${cfg.accentText}`} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <CardTitle className="text-sm font-semibold">{tool.name}</CardTitle>
                              <Badge
                                className={`text-[10px] border ${statusConf.bg} ${statusConf.color}`}
                              >
                                {statusConf.label}
                              </Badge>
                            </div>
                            <p className="text-[11px] text-muted-foreground font-mono mt-0.5">
                              {tool.engine}
                            </p>
                          </div>
                        </div>

                        {/* Middle — mini area chart with axis labels */}
                        <div className="flex-1 min-w-0">
                          <div className="h-[60px] w-full">
                            <MiniAreaChart
                              data={cfg.trendData}
                              color={cfg.color}
                              gradientId={cfg.gradientId}
                            />
                          </div>
                          <div className="flex items-center justify-between mt-1 px-0.5">
                            <span className="text-[9px] uppercase tracking-wider text-muted-foreground">
                              24h ago
                            </span>
                            <span className="text-[9px] uppercase tracking-wider text-muted-foreground">
                              now
                            </span>
                          </div>
                        </div>

                        {/* Right — prominent query count + trend + actions */}
                        <div className="lg:w-[210px] shrink-0 flex flex-col gap-2">
                          <div>
                            <p className="text-[9px] uppercase tracking-wider text-muted-foreground">
                              Last 24 hours
                            </p>
                            <div className="flex items-baseline gap-2">
                              <span className="text-2xl font-bold tabular-nums tracking-tight">
                                {tool.queries24h}
                              </span>
                              <span className="text-[10px] text-muted-foreground">queries</span>
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <div
                              className={`flex items-center gap-1 px-1.5 py-0.5 rounded-md ${trendBg}`}
                            >
                              <TrendIcon className={`size-3 ${trendColor}`} />
                              <span
                                className={`text-[10px] font-semibold tabular-nums ${trendColor}`}
                              >
                                {cfg.changePct}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-[11px] gap-1 text-muted-foreground hover:text-foreground"
                                onClick={() => setDetailDialog({ type: 'view-tool', id: tool.id })}
                              >
                                <ExternalLink className="size-3" />
                                View
                              </Button>
                              <Button
                                variant="default"
                                size="sm"
                                className="h-7 px-2.5 text-[11px] gap-1"
                                onClick={() => setDetailDialog({ type: 'configure-tool', id: tool.id })}
                              >
                                <Settings2 className="size-3" />
                                Configure
                              </Button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              )
            })}
          </motion.div>
        </TabsContentC>

        {/* ============================================================ */}
        {/* Skills — distinct cards w/ icon, colored left accent, hover Configure */}
        {/* ============================================================ */}
        <TabsContentC value="skills" className="mt-4">
          <SectionHeader
            icon={Sparkles}
            title="Skills"
            count={tabCounts.skills}
            accentBg="bg-chart-4/10 border-chart-4/20"
            accentText="text-chart-4"
            description="Toggle abilities and configure behavior"
            action={
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1.5 text-[11px]"
                onClick={() => setDetailDialog({ type: 'add-skill', id: 0 })}
              >
                <Plus className="size-3" />
                Add Skill
              </Button>
            }
          />
          {/* Category filter chips — counts derived from skills state */}
          <div className="flex flex-wrap items-center gap-1.5 mb-4">
            {skillCategoryChips.map((chip) => {
              const count =
                chip.key === 'all'
                  ? skills.length
                  : skills.filter((s) => s.category === chip.key).length
              const isActive = skillFilter === chip.key
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => handleSkillFilter(chip.key)}
                  className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border text-[11px] font-medium transition-all duration-200 ${
                    isActive
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                  aria-pressed={isActive}
                >
                  <span>{chip.label}</span>
                  <span className="tabular-nums opacity-80">{count}</span>
                </button>
              )
            })}
          </div>
          <motion.div
            key={skillFilter}
            variants={containerVariants}
            initial="hidden"
            animate="show"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
          >
            {visibleSkills.map((skill) => {
              const SkillIcon = skillIcon[skill.name] || Sparkles
              const accentBar = categoryAccentBar[skill.category] || 'bg-muted-foreground'
              const metrics = skillUsageMetrics[skill.id]
              const sparkData = skillSparklineData[skill.id]
              return (
                <motion.div key={skill.id} variants={itemVariants}>
                  <Card className="gradient-border relative overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/5 group h-full">
                    {/* Colored left accent bar */}
                    <div className={`absolute left-0 top-0 bottom-0 w-1 ${accentBar}`} />
                    <div className="absolute inset-0 bg-radial-fade opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
                    <CardHeader className="pb-2 pl-5 pr-4 pt-4 relative">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div
                            className={`flex size-9 items-center justify-center rounded-lg border ${categoryColors[skill.category] || 'bg-muted text-muted-foreground border-border'} shrink-0`}
                          >
                            <SkillIcon className="size-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <CardTitle className="text-sm font-semibold truncate">
                                {skill.name}
                              </CardTitle>
                              {sparkData && (
                                <Sparkline
                                  data={sparkData}
                                  width={60}
                                  height={20}
                                  color="oklch(0.7 0.24 41)"
                                  className="text-primary shrink-0"
                                />
                              )}
                            </div>
                          </div>
                        </div>
                        <Switch
                          checked={skill.enabled}
                          onCheckedChange={() => toggleSkill(skill.id)}
                          aria-label={`Toggle ${skill.name}`}
                        />
                      </div>
                    </CardHeader>
                    <CardContent className="pl-5 pr-4 pb-4 space-y-3 relative">
                      <CardDescription className="text-xs leading-relaxed min-h-[32px]">
                        {skill.description}
                      </CardDescription>
                      {/* Per-skill usage metrics row — Calls · Success · Avg latency */}
                      {metrics && (
                        <div className="flex items-center gap-2 pt-2 border-t border-border/40 text-[10px] text-muted-foreground tabular-nums flex-wrap">
                          <span>
                            Calls:{' '}
                            <span className="font-medium text-foreground">
                              {metrics.calls.toLocaleString()}
                            </span>
                          </span>
                          <span className="text-muted-foreground/40">·</span>
                          <span>
                            Success:{' '}
                            <span className={`font-medium ${successRateColor(metrics.successRate)}`}>
                              {metrics.successRate.toFixed(1)}%
                            </span>
                          </span>
                          <span className="text-muted-foreground/40">·</span>
                          <span>
                            Avg:{' '}
                            <span className="font-medium text-foreground">
                              {metrics.avgLatency}ms
                            </span>
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between pt-1">
                        <Badge
                          className={`text-[9px] border capitalize ${categoryColors[skill.category] || 'bg-muted text-muted-foreground border-border'}`}
                        >
                          {skill.category}
                        </Badge>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-[11px] gap-1 opacity-0 group-hover:opacity-100 transition-all duration-200 translate-x-1 group-hover:translate-x-0"
                          onClick={() => setDetailDialog({ type: 'configure-skill', id: skill.id })}
                        >
                          <Settings2 className="size-3" />
                          Configure
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              )
            })}
          </motion.div>
          {visibleSkills.length === 0 && (
            <div className="rounded-lg border border-dashed border-border/60 bg-muted/20 px-4 py-8 text-center">
              <p className="text-xs text-muted-foreground">
                No skills match this filter.
              </p>
            </div>
          )}
        </TabsContentC>

        {/* ============================================================ */}
        {/* Accounts */}
        {/* ============================================================ */}
        <TabsContentC value="accounts" className="mt-4">
          <SectionHeader
            icon={Link2}
            title="Connected Accounts"
            count={tabCounts.accounts}
            accentBg="bg-state-info/10 border-state-info/20"
            accentText="text-state-info"
            description="OAuth tokens and external credentials"
            action={
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1.5 text-[11px]"
                onClick={() => toast.info('Feature coming soon')}
              >
                <Plus className="size-3" />
                Add Account
              </Button>
            }
          />
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="show"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
          >
            {accounts.map((account) => {
              const statusConf = accountStatusConfig[account.status]
              const visual = serviceVisuals[account.service] || {
                ring: 'border-border',
                chip: 'bg-muted text-muted-foreground',
                initial: '?',
                bg: 'bg-muted',
              }
              const isExpired = account.status === 'expired'
              return (
                <motion.div key={account.id} variants={itemVariants}>
                  <Card
                    className={`gradient-border relative overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg group h-full ${
                      isExpired ? 'hover:shadow-state-warn/10' : 'hover:shadow-primary/5'
                    }`}
                  >
                    <div className="absolute inset-0 bg-radial-fade opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
                    <CardContent className="p-4 space-y-3 relative">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div
                            className={`flex size-10 items-center justify-center rounded-lg border ${visual.ring} ${visual.bg} font-bold text-xs tracking-tight`}
                          >
                            {visual.initial}
                          </div>
                          <div>
                            <p className="text-sm font-semibold">{account.service}</p>
                            <p className="text-xs text-muted-foreground font-mono">{account.handle}</p>
                          </div>
                        </div>
                        <Badge className={`text-[10px] border ${statusConf.bg} ${statusConf.color}`}>
                          {statusConf.label}
                        </Badge>
                      </div>
                      <div className="flex items-center justify-between pt-1 border-t border-border/50">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`size-1.5 rounded-full ${isExpired ? 'bg-state-warn animate-pulse' : 'bg-state-ok'}`}
                          />
                          <span className="text-[11px] text-muted-foreground">
                            {isExpired ? 'Token expired' : 'Token valid'}
                          </span>
                        </div>
                        {isExpired ? (
                          <Button
                            size="sm"
                            variant="default"
                            className="h-7 gap-1 text-[11px] bg-state-warn hover:bg-state-warn/90 text-state-warn-foreground"
                            onClick={() => handleReconnect(account.service)}
                          >
                            <RefreshCw className="size-3" />
                            Reconnect
                          </Button>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-[11px] gap-1 text-muted-foreground hover:text-foreground"
                            onClick={() => setDetailDialog({ type: 'manage-account', id: account.id })}
                          >
                            <ExternalLink className="size-3" />
                            Manage
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              )
            })}
          </motion.div>
        </TabsContentC>

        {/* ============================================================ */}
        {/* MCP Servers — error state w/ red gradient + pulse, active w/ green pulse */}
        {/* ============================================================ */}
        <TabsContentC value="mcp" className="mt-4">
          <SectionHeader
            icon={Server}
            title="MCP Servers"
            count={tabCounts.mcp}
            accentBg="bg-state-ok/10 border-state-ok/20"
            accentText="text-state-ok"
            description="Model Context Protocol connections"
            action={
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1.5 text-[11px]"
                onClick={() => toast.info('Feature coming soon')}
              >
                <Plus className="size-3" />
                Add MCP Server
              </Button>
            }
          />
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="show"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
          >
            {mcpServers.map((server) => {
              const statusConf = mcpStatusConfig[server.status]
              const isError = server.status === 'error'
              return (
                <motion.div key={server.id} variants={itemVariants}>
                  <Card
                    className={`relative overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg group h-full ${
                      isError
                        ? 'glow-error ring-1 ring-state-error/40 border-state-error/40'
                        : 'gradient-border hover:shadow-primary/5'
                    }`}
                  >
                    {/* Error: red gradient overlay + animated stripe border */}
                    {isError && (
                      <div className="absolute inset-0 bg-gradient-to-br from-state-error/10 via-state-error/5 to-transparent pointer-events-none" />
                    )}
                    <div className="absolute inset-0 bg-radial-fade opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
                    <CardHeader className="pb-2 px-4 pt-4 relative">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`relative flex size-2.5 shrink-0 ${
                              isError ? 'text-state-error' : 'text-state-ok'
                            }`}
                          >
                            {isError ? (
                              <AlertCircle className="size-3.5 text-state-error animate-pulse" />
                            ) : (
                              <>
                                <span className="absolute inline-flex h-full w-full rounded-full bg-state-ok opacity-60 animate-ping" />
                                <span className="relative inline-flex size-2.5 rounded-full bg-state-ok" />
                              </>
                            )}
                          </span>
                          <CardTitle className="text-sm font-semibold truncate">{server.name}</CardTitle>
                        </div>
                        <Badge className={`text-[10px] border ${statusConf.bg} ${statusConf.color}`}>
                          {statusConf.label}
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="px-4 pb-4 space-y-3 relative">
                      <p className="text-[11px] font-mono text-muted-foreground truncate bg-muted/40 rounded px-1.5 py-1">
                        {server.url}
                      </p>
                      <div className="flex items-center justify-between">
                        <Badge
                          variant="outline"
                          className={`text-[10px] gap-1 tabular-nums ${
                            isError
                              ? 'border-state-error/30 text-state-error'
                              : 'border-state-ok/30 text-state-ok'
                          }`}
                        >
                          <Puzzle className="size-3" />
                          {server.tools} tools
                        </Badge>
                        <div className="flex items-center gap-1 text-[10px] text-muted-foreground tabular-nums">
                          <Clock className="size-3" />
                          {server.lastSeen}
                        </div>
                      </div>
                      <div className="pt-2 border-t border-border/50">
                        {isError ? (
                          <Button
                            size="sm"
                            variant="default"
                            className="w-full h-7 gap-1.5 text-[11px] bg-state-error hover:bg-state-error/90 text-state-error-foreground"
                            onClick={() => handleDiagnose(server.name, server.id)}
                            disabled={diagnosing === server.id}
                          >
                            {diagnosing === server.id ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : (
                              <Stethoscope className="size-3" />
                            )}
                            {diagnosing === server.id ? 'Diagnosing…' : 'Diagnose'}
                          </Button>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="w-full h-7 text-[11px] gap-1 text-muted-foreground hover:text-foreground"
                            onClick={() => setDetailDialog({ type: 'view-mcp-tools', id: server.id })}
                          >
                            <Activity className="size-3" />
                            View tools
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              )
            })}
          </motion.div>
        </TabsContentC>

        {/* ============================================================ */}
        {/* Plugins — 2-column layout w/ version, author, downloads */}
        {/* ============================================================ */}
        <TabsContentC value="plugins" className="mt-4">
          <SectionHeader
            icon={Puzzle}
            title="Plugins"
            count={tabCounts.plugins}
            accentBg="bg-primary/10 border-primary/20"
            accentText="text-primary"
            description="Extend Row-Bot with community add-ons"
            action={
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1.5 text-[11px]"
                onClick={() => setDetailDialog({ type: 'add-plugin', id: 0 })}
              >
                <Plus className="size-3" />
                Add Plugin
              </Button>
            }
          />
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="show"
            className="grid grid-cols-1 lg:grid-cols-2 gap-4"
          >
            {plugins.map((plugin) => {
              const downloads = pluginDownloads[plugin.id] || '—'
              const usage = pluginUsageMetrics[plugin.id]
              return (
                <motion.div key={plugin.id} variants={itemVariants}>
                  <Card className="gradient-border relative overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/5 group h-full">
                    <div className="absolute inset-0 bg-radial-fade opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
                    <CardContent className="p-4 sm:p-5 relative">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className={`flex size-10 items-center justify-center rounded-lg border shrink-0 ${
                              plugin.installed
                                ? 'bg-state-ok/10 border-state-ok/20 text-state-ok'
                                : 'bg-primary/10 border-primary/20 text-primary'
                            }`}
                          >
                            <Puzzle className="size-5" />
                          </div>
                          <div className="min-w-0">
                            <CardTitle className="text-sm font-semibold truncate">
                              {plugin.name}
                            </CardTitle>
                            <div className="flex items-center gap-2 mt-1 text-[11px] text-muted-foreground flex-wrap">
                              <span className="font-mono tabular-nums">{plugin.version}</span>
                              <span className="text-muted-foreground/40">·</span>
                              <span>{plugin.author}</span>
                              {!plugin.installed && (
                                <>
                                  <span className="text-muted-foreground/40">·</span>
                                  <span className="flex items-center gap-0.5 tabular-nums">
                                    <Download className="size-3" />
                                    {downloads}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                        {plugin.installed && (
                          <Badge className="text-[10px] gap-1 bg-state-ok/10 text-state-ok border border-state-ok/20 hover:bg-state-ok/10 shrink-0">
                            <CheckCircle2 className="size-3" />
                            Installed
                          </Badge>
                        )}
                      </div>

                      {/* Usage mini-section — INSTALLED plugins only */}
                      {plugin.installed && usage && (
                        <div className="mt-3 rounded-lg border border-border/50 bg-muted/20 px-3 py-2">
                          <div className="flex items-center gap-1.5 mb-1.5">
                            <Activity className="size-3 text-primary" />
                            <span className="text-[9px] uppercase tracking-wider text-muted-foreground font-semibold">
                              Usage
                            </span>
                          </div>
                          {usage.calls === 0 ? (
                            <p className="text-[10px] text-state-warn tabular-nums">
                              Not used yet
                            </p>
                          ) : (
                            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground tabular-nums flex-wrap">
                              <span>
                                Calls:{' '}
                                <span className="font-medium text-foreground">
                                  {usage.calls.toLocaleString()}
                                </span>{' '}
                                (24h)
                              </span>
                              <span className="text-muted-foreground/40">·</span>
                              <span>
                                Last used:{' '}
                                <span className="font-medium text-foreground">
                                  {usage.lastUsed}
                                </span>
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="pt-3 mt-3 border-t border-border/50">
                        {plugin.installed ? (
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                              <CheckCircle2 className="size-3 text-state-ok" />
                              <span className="tabular-nums">{downloads} downloads</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-[11px] gap-1 text-state-error hover:text-state-error hover:bg-state-error/10"
                                onClick={() => handleUninstall(plugin)}
                              >
                                Uninstall
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 px-2.5 text-[11px] gap-1"
                                onClick={() => setDetailDialog({ type: 'configure-plugin', id: plugin.id })}
                              >
                                <Settings2 className="size-3" />
                                Configure
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                              <Download className="size-3" />
                              <span className="tabular-nums">{downloads} downloads</span>
                            </div>
                            <Button
                              variant="default"
                              size="sm"
                              className="h-7 px-3 text-[11px] gap-1"
                              onClick={() => handleInstall(plugin)}
                              disabled={installing === plugin.id}
                            >
                              {installing === plugin.id ? (
                                <Loader2 className="size-3 animate-spin" />
                              ) : (
                                <Download className="size-3" />
                              )}
                              {installing === plugin.id ? 'Installing…' : 'Install'}
                            </Button>
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              )
            })}
          </motion.div>
        </TabsContentC>
      </TabsComponent>

      {/* ============================================================ */}
      {/* Dialogs — View Tool, Configure Tool, Configure Skill, Manage Account, View MCP Tools, Configure Plugin */}
      {/* ============================================================ */}

      {/* --- View Tool Dialog --- */}
      {detailDialog?.type === 'view-tool' && (() => {
        const tool = searchTools.find((t) => t.id === detailDialog.id)
        if (!tool) return null
        const cfg = searchVisualConfig[tool.id]
        const statusConf = searchStatusConfig[tool.status] || searchStatusConfig.inactive
        const recentQueries = recentQueriesByTool[tool.id] || []
        return (
          <Dialog open onOpenChange={() => setDetailDialog(null)}>
            <DialogContent className="sm:max-w-2xl">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  {cfg && <cfg.Icon className={`size-5 ${cfg.accentText}`} />}
                  {tool.name}
                  <Badge className={`text-[10px] border ${statusConf.bg} ${statusConf.color}`}>
                    {statusConf.label}
                  </Badge>
                </DialogTitle>
                <DialogDescription>
                  Search engine: <span className="font-mono text-foreground">{tool.engine}</span> — {tool.queries24h} queries in the last 24 hours
                </DialogDescription>
              </DialogHeader>
              <ScrollArea className="max-h-[60vh]">
                <div className="space-y-5 pr-3">
                  {/* Queries trend chart */}
                  {cfg && (
                    <div className="rounded-lg border border-border/50 bg-muted/20 p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                        Queries Trend (24h)
                      </p>
                      <div className="h-[100px] w-full">
                        <MiniAreaChart
                          data={cfg.trendData}
                          color={cfg.color}
                          gradientId={`${cfg.gradientId}-detail`}
                        />
                      </div>
                      <div className="flex items-center justify-between mt-2">
                        <span className="text-[9px] uppercase tracking-wider text-muted-foreground">24h ago</span>
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-muted-foreground">
                            Queries: <span className="font-semibold text-foreground tabular-nums">{tool.queries24h}</span>
                          </span>
                          <span className="text-xs text-muted-foreground">
                            Trend: <span className={`font-semibold tabular-nums ${cfg.trendDirection === 'up' ? 'text-state-ok' : cfg.trendDirection === 'down' ? 'text-state-error' : 'text-muted-foreground'}`}>{cfg.changePct}</span>
                          </span>
                        </div>
                        <span className="text-[9px] uppercase tracking-wider text-muted-foreground">now</span>
                      </div>
                    </div>
                  )}

                  {/* Recent Queries table */}
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                      Recent Queries
                    </p>
                    <div className="rounded-lg border border-border/50 overflow-hidden">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-muted/40 border-b border-border/50">
                            <th className="text-left py-2 px-3 font-medium text-muted-foreground">Time</th>
                            <th className="text-left py-2 px-3 font-medium text-muted-foreground">Query</th>
                            <th className="text-left py-2 px-3 font-medium text-muted-foreground">Latency</th>
                            <th className="text-left py-2 px-3 font-medium text-muted-foreground">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {recentQueries.map((q, i) => (
                            <tr key={i} className="border-b border-border/30 last:border-0 hover:bg-muted/20 transition-colors">
                              <td className="py-2 px-3 font-mono text-[11px] tabular-nums text-muted-foreground">{q.timestamp}</td>
                              <td className="py-2 px-3 max-w-[280px] truncate">{q.query}</td>
                              <td className="py-2 px-3 font-mono tabular-nums">{q.latency}</td>
                              <td className="py-2 px-3">
                                <Badge className={`text-[9px] border ${q.status === 'success' ? 'bg-state-ok/10 text-state-ok border-state-ok/20' : 'bg-state-error/10 text-state-error border-state-error/20'}`}>
                                  {q.status}
                                </Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </ScrollArea>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="outline" size="sm">Close</Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )
      })()}

      {/* --- Configure Tool Dialog --- */}
      {detailDialog?.type === 'configure-tool' && (() => {
        const tool = searchTools.find((t) => t.id === detailDialog.id)
        if (!tool) return null
        return (
          <Dialog open onOpenChange={() => setDetailDialog(null)}>
            <DialogContent className="sm:max-w-xl">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Settings2 className="size-5 text-muted-foreground" />
                  Configure {tool.name}
                </DialogTitle>
                <DialogDescription>
                  Adjust search engine settings and parameters
                </DialogDescription>
              </DialogHeader>
              <ScrollArea className="max-h-[60vh]">
                <div className="space-y-5 pr-3">
                  {/* Enable/Disable toggle */}
                  <div className="flex items-center justify-between rounded-lg border border-border/50 bg-muted/20 p-3">
                    <div>
                      <Label className="text-sm font-medium">Enabled</Label>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {tool.status === 'active' ? 'This tool is currently active' : 'This tool is currently disabled'}
                      </p>
                    </div>
                    <Switch defaultChecked={tool.status === 'active'} />
                  </div>

                  <Separator />

                  {/* API Endpoint */}
                  <div className="space-y-2">
                    <Label htmlFor={`api-endpoint-${tool.id}`} className="text-sm">API Endpoint</Label>
                    <Input
                      id={`api-endpoint-${tool.id}`}
                      defaultValue={
                        tool.engine === 'searxng' ? 'http://localhost:8888/search' :
                        tool.engine === 'github' ? 'https://api.github.com/search' :
                        'http://localhost:8080/api/search'
                      }
                      className="font-mono text-xs"
                    />
                  </div>

                  {/* Timeout */}
                  <div className="space-y-2">
                    <Label htmlFor={`timeout-${tool.id}`} className="text-sm">Timeout (ms)</Label>
                    <Input
                      id={`timeout-${tool.id}`}
                      type="number"
                      defaultValue={tool.engine === 'searxng' ? 5000 : tool.engine === 'github' ? 3000 : 8000}
                      min={1000}
                      max={30000}
                      className="font-mono text-xs"
                    />
                  </div>

                  {/* Rate Limit */}
                  <div className="space-y-2">
                    <Label htmlFor={`ratelimit-${tool.id}`} className="text-sm">Rate Limit (req/min)</Label>
                    <Input
                      id={`ratelimit-${tool.id}`}
                      type="number"
                      defaultValue={60}
                      min={1}
                      max={1000}
                      className="font-mono text-xs"
                    />
                  </div>

                  {/* Search Depth */}
                  <div className="space-y-2">
                    <Label className="text-sm">Search Depth</Label>
                    <Select defaultValue="standard">
                      <SelectTrigger className="text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="basic">Basic — Faster, less comprehensive</SelectItem>
                        <SelectItem value="standard">Standard — Balanced speed and depth</SelectItem>
                        <SelectItem value="deep">Deep — Thorough, slower response</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </ScrollArea>
              <DialogFooter className="gap-2">
                <DialogClose asChild>
                  <Button variant="outline" size="sm">Cancel</Button>
                </DialogClose>
                <Button
                  size="sm"
                  onClick={() => {
                    toast.success(`${tool.name} configuration saved`, {
                      description: 'Settings will take effect immediately.',
                    })
                    setDetailDialog(null)
                  }}
                >
                  Save Changes
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )
      })()}

      {/* --- Configure Skill Dialog --- */}
      {detailDialog?.type === 'configure-skill' && (() => {
        const skill = skills.find((s) => s.id === detailDialog.id)
        if (!skill) return null
        const metrics = skillUsageMetrics[skill.id]
        const sparkData = skillSparklineData[skill.id]
        const SkillIcon = skillIcon[skill.name] || Sparkles
        return (
          <Dialog open onOpenChange={() => setDetailDialog(null)}>
            <DialogContent className="sm:max-w-xl">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <SkillIcon className="size-5" />
                  {skill.name}
                </DialogTitle>
                <DialogDescription className="flex items-center gap-2">
                  {skill.description}
                  <Badge className={`text-[9px] border capitalize ${categoryColors[skill.category] || 'bg-muted text-muted-foreground border-border'}`}>
                    {skill.category}
                  </Badge>
                </DialogDescription>
              </DialogHeader>
              <ScrollArea className="max-h-[60vh]">
                <div className="space-y-5 pr-3">
                  {/* Enable/Disable toggle */}
                  <div className="flex items-center justify-between rounded-lg border border-border/50 bg-muted/20 p-3">
                    <div>
                      <Label className="text-sm font-medium">Enabled</Label>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {skill.enabled ? 'This skill is currently active' : 'This skill is currently disabled'}
                      </p>
                    </div>
                    <Switch
                      checked={skill.enabled}
                      onCheckedChange={() => toggleSkill(skill.id)}
                    />
                  </div>

                  <Separator />

                  {/* Temperature slider */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <Label className="text-sm">Temperature</Label>
                      <span className="text-xs font-mono tabular-nums text-muted-foreground">0.7</span>
                    </div>
                    <Slider
                      defaultValue={[0.7]}
                      min={0}
                      max={2}
                      step={0.1}
                    />
                    <p className="text-[11px] text-muted-foreground">Higher values produce more creative outputs, lower values are more deterministic</p>
                  </div>

                  {/* Max Tokens */}
                  <div className="space-y-2">
                    <Label htmlFor={`max-tokens-${skill.id}`} className="text-sm">Max Tokens</Label>
                    <Input
                      id={`max-tokens-${skill.id}`}
                      type="number"
                      defaultValue={skill.category === 'generation' ? 2048 : skill.category === 'analysis' ? 1024 : 512}
                      min={64}
                      max={8192}
                      className="font-mono text-xs"
                    />
                  </div>

                  {/* Model Selection */}
                  <div className="space-y-2">
                    <Label className="text-sm">Model</Label>
                    <Select defaultValue={skill.category === 'generation' ? 'gpt-4o' : skill.category === 'analysis' ? 'claude-3.5-sonnet' : 'gpt-4o-mini'}>
                      <SelectTrigger className="text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="gpt-4o">gpt-4o — Best for complex tasks</SelectItem>
                        <SelectItem value="gpt-4o-mini">gpt-4o-mini — Fast and efficient</SelectItem>
                        <SelectItem value="claude-3.5-sonnet">claude-3.5-sonnet — Great for analysis</SelectItem>
                        <SelectItem value="llama3.1:8b">llama3.1:8b — Local inference</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <Separator />

                  {/* Recent Usage */}
                  {metrics && sparkData && (
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">
                        Recent Usage
                      </p>
                      <div className="rounded-lg border border-border/50 bg-muted/20 p-3">
                        <div className="flex items-center gap-4 mb-3">
                          <Sparkline
                            data={sparkData}
                            width={100}
                            height={32}
                            color={skill.category === 'routing' ? 'oklch(0.6 0.16 240)' : skill.category === 'analysis' ? 'oklch(0.65 0.2 300)' : skill.category === 'generation' ? 'oklch(0.7 0.2 145)' : 'oklch(0.7 0.15 75)'}
                          />
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                            <span>
                              Calls: <span className="font-semibold tabular-nums text-foreground">{metrics.calls.toLocaleString()}</span>
                            </span>
                            <span>
                              Success: <span className={`font-semibold tabular-nums ${successRateColor(metrics.successRate)}`}>{metrics.successRate.toFixed(1)}%</span>
                            </span>
                            <span>
                              Avg: <span className="font-semibold tabular-nums text-foreground">{metrics.avgLatency}ms</span>
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </ScrollArea>
              <DialogFooter className="gap-2">
                <DialogClose asChild>
                  <Button variant="outline" size="sm">Cancel</Button>
                </DialogClose>
                <Button
                  size="sm"
                  onClick={() => {
                    toast.success(`Skill "${skill.name}" configuration saved`, {
                      description: 'Settings will take effect on next invocation.',
                    })
                    setDetailDialog(null)
                  }}
                >
                  Save Changes
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )
      })()}

      {/* --- Manage Account Dialog --- */}
      {detailDialog?.type === 'manage-account' && (() => {
        const account = accounts.find((a) => a.id === detailDialog.id)
        if (!account) return null
        const isExpired = account.status === 'expired'
        const statusConf = accountStatusConfig[account.status] || accountStatusConfig.connected
        const visual = serviceVisuals[account.service]
        const permissions = accountPermissions[account.service] || []
        const oauthInfo = accountOAuthInfo[account.service]
        return (
          <Dialog open onOpenChange={() => { setDetailDialog(null); setConfirmRevoke(false) }}>
            <DialogContent className="sm:max-w-xl">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  {visual && (
                    <div className={`flex size-8 items-center justify-center rounded-full border-2 ${visual.ring} ${visual.bg}`}>
                      <span className={`text-[10px] font-bold ${visual.chip}`}>{visual.initial}</span>
                    </div>
                  )}
                  {account.service}
                  <Badge className={`text-[10px] border ${statusConf.bg} ${statusConf.color}`}>
                    {statusConf.label}
                  </Badge>
                </DialogTitle>
                <DialogDescription>
                  Signed in as <span className="font-mono text-foreground">{account.handle}</span>
                </DialogDescription>
              </DialogHeader>
              <ScrollArea className="max-h-[60vh]">
                <div className="space-y-5 pr-3">
                  {/* OAuth Token Info */}
                  {oauthInfo && (
                    <div className="rounded-lg border border-border/50 bg-muted/20 p-3 space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">OAuth Token</p>
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <span className="text-muted-foreground">Last refreshed</span>
                          <p className="font-mono tabular-nums mt-0.5">{oauthInfo.lastRefreshed}</p>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Expires at</span>
                          <p className={`font-mono tabular-nums mt-0.5 ${isExpired ? 'text-state-error' : ''}`}>{oauthInfo.expiresAt}</p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Permissions */}
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                      Permissions
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {permissions.map((perm) => (
                        <Badge key={perm} variant="secondary" className="text-[10px] font-mono">
                          {perm}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  <Separator />

                  {/* Actions */}
                  <div className="space-y-2">
                    <Button
                      className="w-full h-8 gap-2 text-xs"
                      variant={isExpired ? 'default' : 'outline'}
                      onClick={() => {
                        handleReconnect(account.service)
                        setDetailDialog(null)
                      }}
                    >
                      <RefreshCw className="size-3.5" />
                      {isExpired ? 'Reconnect Account' : 'Refresh Token'}
                    </Button>

                    {!confirmRevoke ? (
                      <Button
                        className="w-full h-8 gap-2 text-xs text-state-error hover:text-state-error hover:bg-state-error/10 border-state-error/30"
                        variant="outline"
                        onClick={() => setConfirmRevoke(true)}
                      >
                        Revoke Access
                      </Button>
                    ) : (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] as const }}
                        className="rounded-lg border border-state-error/30 bg-state-error/5 p-3 space-y-2"
                      >
                        <p className="text-xs text-state-error font-medium">
                          Are you sure? This will disconnect your {account.service} account.
                        </p>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            onClick={() => setConfirmRevoke(false)}
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            className="h-7 text-[11px] bg-state-error hover:bg-state-error/90 text-state-error-foreground"
                            onClick={() => {
                              toast.success(`${account.service} access revoked`, {
                                description: 'The account has been disconnected.',
                              })
                              setDetailDialog(null)
                              setConfirmRevoke(false)
                            }}
                          >
                            Confirm Revoke
                          </Button>
                        </div>
                      </motion.div>
                    )}
                  </div>
                </div>
              </ScrollArea>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="outline" size="sm">Close</Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )
      })()}

      {/* --- View MCP Tools Dialog --- */}
      {detailDialog?.type === 'view-mcp-tools' && (() => {
        const server = mcpServers.find((s) => s.id === detailDialog.id)
        if (!server) return null
        const isError = server.status === 'error'
        const statusConf = mcpStatusConfig[server.status] || mcpStatusConfig.active
        const tools = mcpToolsByServer[server.id] || []
        return (
          <Dialog open onOpenChange={() => setDetailDialog(null)}>
            <DialogContent className="sm:max-w-2xl">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Server className="size-5" />
                  {server.name}
                  <Badge className={`text-[10px] border ${statusConf.bg} ${statusConf.color}`}>
                    {statusConf.label}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="flex items-center gap-3">
                  <span className="font-mono text-foreground">{server.url}</span>
                  <span className="text-muted-foreground">·</span>
                  <span>Last seen: {server.lastSeen}</span>
                </DialogDescription>
              </DialogHeader>
              <ScrollArea className="max-h-[60vh]">
                <div className="space-y-4 pr-3">
                  {/* Tools table */}
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                      Available Tools ({tools.length})
                    </p>
                    <div className="rounded-lg border border-border/50 overflow-hidden">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-muted/40 border-b border-border/50">
                            <th className="text-left py-2 px-3 font-medium text-muted-foreground">Tool Name</th>
                            <th className="text-left py-2 px-3 font-medium text-muted-foreground">Description</th>
                            <th className="text-left py-2 px-3 font-medium text-muted-foreground">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {tools.map((t) => (
                            <tr key={t.name} className="border-b border-border/30 last:border-0 hover:bg-muted/20 transition-colors">
                              <td className="py-2 px-3 font-mono text-[11px]">{t.name}</td>
                              <td className="py-2 px-3 text-muted-foreground">{t.description}</td>
                              <td className="py-2 px-3">
                                <Badge className={`text-[9px] border ${t.status === 'active' ? 'bg-state-ok/10 text-state-ok border-state-ok/20' : 'bg-muted text-muted-foreground border-border'}`}>
                                  {t.status}
                                </Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Diagnose button for error servers */}
                  {isError && (
                    <>
                      <Separator />
                      <div className="rounded-lg border border-state-error/30 bg-state-error/5 p-3">
                        <p className="text-xs text-state-error font-medium mb-2">
                          This server is currently unreachable
                        </p>
                        <Button
                          size="sm"
                          className="h-7 gap-1.5 text-[11px] bg-state-error hover:bg-state-error/90 text-state-error-foreground"
                          onClick={() => {
                            handleDiagnose(server.name, server.id)
                            setDetailDialog(null)
                          }}
                          disabled={diagnosing === server.id}
                        >
                          {diagnosing === server.id ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : (
                            <Stethoscope className="size-3" />
                          )}
                          {diagnosing === server.id ? 'Diagnosing…' : 'Run Diagnosis'}
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              </ScrollArea>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="outline" size="sm">Close</Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )
      })()}

      {/* --- Configure Plugin Dialog --- */}
      {detailDialog?.type === 'configure-plugin' && (() => {
        const plugin = plugins.find((p) => p.id === detailDialog.id)
        if (!plugin) return null
        return (
          <Dialog open onOpenChange={() => setDetailDialog(null)}>
            <DialogContent className="sm:max-w-xl">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Puzzle className="size-5 text-muted-foreground" />
                  {plugin.name}
                </DialogTitle>
                <DialogDescription className="flex items-center gap-2">
                  <Badge variant="secondary" className="text-[10px] font-mono">{plugin.version}</Badge>
                  <span className="text-muted-foreground">by {plugin.author}</span>
                  <Badge className={`text-[10px] border ${plugin.installed ? 'bg-state-ok/10 text-state-ok border-state-ok/20' : 'bg-muted text-muted-foreground border-border'}`}>
                    {plugin.installed ? 'Installed' : 'Not Installed'}
                  </Badge>
                </DialogDescription>
              </DialogHeader>
              <ScrollArea className="max-h-[60vh]">
                <div className="space-y-5 pr-3">
                  {/* Auto-update toggle */}
                  <div className="flex items-center justify-between rounded-lg border border-border/50 bg-muted/20 p-3">
                    <div>
                      <Label className="text-sm font-medium">Auto-update</Label>
                      <p className="text-[11px] text-muted-foreground mt-0.5">Automatically install new versions when available</p>
                    </div>
                    <Switch defaultChecked />
                  </div>

                  {/* Notifications toggle */}
                  <div className="flex items-center justify-between rounded-lg border border-border/50 bg-muted/20 p-3">
                    <div>
                      <Label className="text-sm font-medium">Notifications</Label>
                      <p className="text-[11px] text-muted-foreground mt-0.5">Show alerts when this plugin runs or encounters errors</p>
                    </div>
                    <Switch defaultChecked />
                  </div>

                  <Separator />

                  {/* Advanced settings */}
                  <div className="space-y-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Advanced</p>

                    {/* Config file path */}
                    <div className="space-y-2">
                      <Label htmlFor={`config-path-${plugin.id}`} className="text-sm">Config File Path</Label>
                      <Input
                        id={`config-path-${plugin.id}`}
                        defaultValue={`/etc/rowbot/plugins/${plugin.name.toLowerCase().replace(/\s+/g, '-')}.json`}
                        className="font-mono text-xs"
                      />
                    </div>

                    {/* Log level */}
                    <div className="space-y-2">
                      <Label className="text-sm">Log Level</Label>
                      <Select defaultValue="info">
                        <SelectTrigger className="text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="debug">Debug — Verbose output</SelectItem>
                          <SelectItem value="info">Info — Standard logging</SelectItem>
                          <SelectItem value="warn">Warn — Only warnings and errors</SelectItem>
                          <SelectItem value="error">Error — Critical only</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <Separator />

                  {/* Uninstall button */}
                  <div>
                    <Button
                      variant="outline"
                      className="w-full h-8 gap-2 text-xs text-state-error hover:text-state-error hover:bg-state-error/10 border-state-error/30"
                      onClick={() => {
                        handleUninstall(plugin)
                        setDetailDialog(null)
                      }}
                    >
                      Uninstall Plugin
                    </Button>
                  </div>
                </div>
              </ScrollArea>
              <DialogFooter className="gap-2">
                <DialogClose asChild>
                  <Button variant="outline" size="sm">Cancel</Button>
                </DialogClose>
                <Button
                  size="sm"
                  onClick={() => {
                    toast.success(`Plugin "${plugin.name}" configuration saved`, {
                      description: 'Settings will take effect on next restart.',
                    })
                    setDetailDialog(null)
                  }}
                >
                  Save Changes
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )
      })()}

      {/* --- Add Skill Dialog --- */}
      {detailDialog?.type === 'add-skill' && (
        <Dialog open onOpenChange={() => setDetailDialog(null)}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Sparkles className="size-5 text-primary" />
                Add New Skill
              </DialogTitle>
              <DialogDescription>
                Register a new skill to extend Row-Bot&apos;s capabilities.
              </DialogDescription>
            </DialogHeader>
            <ScrollArea className="max-h-[60vh]">
              <div className="space-y-5 pr-3">
                {/* Skill Name */}
                <div className="space-y-2">
                  <Label htmlFor="new-skill-name" className="text-sm">Skill Name</Label>
                  <Input
                    id="new-skill-name"
                    placeholder="e.g. Intent Classifier"
                    className="text-sm"
                  />
                </div>

                {/* Description */}
                <div className="space-y-2">
                  <Label htmlFor="new-skill-desc" className="text-sm">Description</Label>
                  <Textarea
                    id="new-skill-desc"
                    placeholder="Describe what this skill does and when it should be triggered"
                    className="text-sm min-h-[80px]"
                  />
                </div>

                {/* Category */}
                <div className="space-y-2">
                  <Label className="text-sm">Category</Label>
                  <Select defaultValue="routing">
                    <SelectTrigger className="text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="routing">Routing — Direct queries to the right handler</SelectItem>
                      <SelectItem value="analysis">Analysis — Inspect and interpret content</SelectItem>
                      <SelectItem value="generation">Generation — Create new content or code</SelectItem>
                      <SelectItem value="processing">Processing — Transform or summarize data</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <Separator />

                {/* Model */}
                <div className="space-y-2">
                  <Label className="text-sm">Model</Label>
                  <Select defaultValue="gpt-4o-mini">
                    <SelectTrigger className="text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="gpt-4o">gpt-4o — Best for complex tasks</SelectItem>
                      <SelectItem value="gpt-4o-mini">gpt-4o-mini — Fast and efficient</SelectItem>
                      <SelectItem value="claude-3.5-sonnet">claude-3.5-sonnet — Great for analysis</SelectItem>
                      <SelectItem value="llama3.1:8b">llama3.1:8b — Local inference</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Temperature */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm">Temperature</Label>
                    <span className="text-xs font-mono tabular-nums text-muted-foreground">0.7</span>
                  </div>
                  <Slider defaultValue={[0.7]} min={0} max={2} step={0.1} />
                  <p className="text-[11px] text-muted-foreground">Higher values produce more creative outputs, lower values are more deterministic</p>
                </div>

                {/* Max Tokens */}
                <div className="space-y-2">
                  <Label htmlFor="new-skill-tokens" className="text-sm">Max Tokens</Label>
                  <Input
                    id="new-skill-tokens"
                    type="number"
                    defaultValue={512}
                    min={64}
                    max={8192}
                    className="font-mono text-xs"
                  />
                </div>

                {/* Enable on creation */}
                <div className="flex items-center justify-between rounded-lg border border-border/50 bg-muted/20 p-3">
                  <div>
                    <Label className="text-sm font-medium">Enable immediately</Label>
                    <p className="text-[11px] text-muted-foreground mt-0.5">Activate this skill as soon as it&apos;s created</p>
                  </div>
                  <Switch defaultChecked />
                </div>
              </div>
            </ScrollArea>
            <DialogFooter className="gap-2">
              <DialogClose asChild>
                <Button variant="outline" size="sm">Cancel</Button>
              </DialogClose>
              <Button
                size="sm"
                onClick={() => {
                  const nextId = Math.max(...skills.map((s) => s.id), 0) + 1
                  queryClient.setQueryData<ToolsData>(toolsQueryKeys.all, (old) => {
                    if (!old) return old
                    return {
                      ...old,
                      skills: [...old.skills, { id: nextId, name: 'New Skill', description: 'Custom skill', category: 'routing', enabled: true }],
                    }
                  })
                  toast.success('Skill created', {
                    description: 'Your new skill has been registered and is ready to configure.',
                  })
                  setDetailDialog(null)
                }}
              >
                <Plus className="size-3.5 mr-1" />
                Create Skill
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* --- Add Plugin Dialog --- */}
      {detailDialog?.type === 'add-plugin' && (
        <Dialog open onOpenChange={() => setDetailDialog(null)}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Puzzle className="size-5 text-primary" />
                Add New Plugin
              </DialogTitle>
              <DialogDescription>
                Install a community plugin or register a custom extension.
              </DialogDescription>
            </DialogHeader>
            <ScrollArea className="max-h-[60vh]">
              <div className="space-y-5 pr-3">
                {/* Plugin Name */}
                <div className="space-y-2">
                  <Label htmlFor="new-plugin-name" className="text-sm">Plugin Name</Label>
                  <Input
                    id="new-plugin-name"
                    placeholder="e.g. Markdown Formatter"
                    className="text-sm"
                  />
                </div>

                {/* Description */}
                <div className="space-y-2">
                  <Label htmlFor="new-plugin-desc" className="text-sm">Description</Label>
                  <Textarea
                    id="new-plugin-desc"
                    placeholder="Describe what this plugin does and its key features"
                    className="text-sm min-h-[80px]"
                  />
                </div>

                {/* Version */}
                <div className="space-y-2">
                  <Label htmlFor="new-plugin-version" className="text-sm">Version</Label>
                  <Input
                    id="new-plugin-version"
                    placeholder="e.g. v1.0"
                    defaultValue="v1.0"
                    className="font-mono text-xs"
                  />
                </div>

                {/* Author */}
                <div className="space-y-2">
                  <Label htmlFor="new-plugin-author" className="text-sm">Author</Label>
                  <Input
                    id="new-plugin-author"
                    placeholder="e.g. Community"
                    className="text-sm"
                  />
                </div>

                <Separator />

                {/* Source */}
                <div className="space-y-2">
                  <Label className="text-sm">Source</Label>
                  <Select defaultValue="registry">
                    <SelectTrigger className="text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="registry">Plugin Registry — Community marketplace</SelectItem>
                      <SelectItem value="npm">NPM Package — Install from npm</SelectItem>
                      <SelectItem value="local">Local Path — Load from filesystem</SelectItem>
                      <SelectItem value="url">Remote URL — Fetch from endpoint</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Source URL / Path */}
                <div className="space-y-2">
                  <Label htmlFor="new-plugin-source" className="text-sm">Source URL / Path</Label>
                  <Input
                    id="new-plugin-source"
                    placeholder="e.g. https://plugins.rowbot.dev/markdown-formatter"
                    className="font-mono text-xs"
                  />
                </div>

                <Separator />

                {/* Auto-update toggle */}
                <div className="flex items-center justify-between rounded-lg border border-border/50 bg-muted/20 p-3">
                  <div>
                    <Label className="text-sm font-medium">Auto-update</Label>
                    <p className="text-[11px] text-muted-foreground mt-0.5">Automatically install new versions when available</p>
                  </div>
                  <Switch defaultChecked />
                </div>

                {/* Enable notifications */}
                <div className="flex items-center justify-between rounded-lg border border-border/50 bg-muted/20 p-3">
                  <div>
                    <Label className="text-sm font-medium">Notifications</Label>
                    <p className="text-[11px] text-muted-foreground mt-0.5">Show alerts when this plugin runs or encounters errors</p>
                  </div>
                  <Switch defaultChecked />
                </div>
              </div>
            </ScrollArea>
            <DialogFooter className="gap-2">
              <DialogClose asChild>
                <Button variant="outline" size="sm">Cancel</Button>
              </DialogClose>
              <Button
                size="sm"
                onClick={() => {
                  const nextId = Math.max(...plugins.map((p) => p.id), 0) + 1
                  queryClient.setQueryData<ToolsData>(toolsQueryKeys.all, (old) => {
                    if (!old) return old
                    return {
                      ...old,
                      plugins: [...old.plugins, { id: nextId, name: 'New Plugin', version: 'v1.0', author: 'Community', installed: true }],
                    }
                  })
                  toast.success('Plugin installed', {
                    description: 'Your new plugin has been installed and is ready to configure.',
                  })
                  setDetailDialog(null)
                }}
              >
                <Plus className="size-3.5 mr-1" />
                Install Plugin
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </motion.div>
  )
}
