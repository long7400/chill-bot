'use client'

import { AnimatePresence, motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Key,
  CheckCircle2,
  XCircle,
  Loader2,
  RefreshCw,
  Cloud,
  HardDrive,
  Server,
  Star,
  Layers,
  Boxes,
  Sparkles,
  Plus,
  Brain,
  GitCompare,
  X,
  MoreHorizontal,
  Activity,
  Zap,
  Settings2,
  Gauge,
  Percent,
  AlertTriangle,
} from 'lucide-react'
import { BarChart, Bar, ResponsiveContainer, Cell, Tooltip } from 'recharts'
import { useProviders, useModels } from '@/lib/api/hooks/use-models'
import { useModelUsageChart } from '@/lib/api/hooks/use-overview'
import { useAdminStore } from '@/lib/admin-store'
import { Card, CardContent, CardDescription } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Checkbox } from '@/components/ui/checkbox'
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
import { Sparkline } from '@/components/admin/sparkline'
import { ModelComparisonDrawer } from '@/components/admin/model-comparison-drawer'

type ProviderStatus = 'configured' | 'running' | 'not-configured'
type ProviderType = 'cloud' | 'local' | 'custom'
type ModelStatus = 'active' | 'available'

const providerStatusIcon: Record<ProviderStatus, React.ReactNode> = {
  configured: <CheckCircle2 className="size-3.5 text-state-ok" />,
  running: <Loader2 className="size-3.5 text-state-info animate-spin" />,
  'not-configured': <XCircle className="size-3.5 text-state-error" />,
}

const providerStatusBadge: Record<ProviderStatus, string> = {
  configured: 'bg-state-ok/15 text-state-ok border-state-ok/20',
  running: 'bg-state-info/15 text-state-info border-state-info/20',
  'not-configured': 'bg-state-error/15 text-state-error border-state-error/20',
}

const providerTypeMeta: Record<
  ProviderType,
  { icon: React.ElementType; label: string; className: string }
> = {
  cloud: { icon: Cloud, label: 'Cloud', className: 'text-sky-400' },
  local: { icon: HardDrive, label: 'Local', className: 'text-emerald-400' },
  custom: { icon: Server, label: 'Custom', className: 'text-amber-400' },
}

const modelStatusBadge: Record<ModelStatus, string> = {
  active: 'bg-state-ok/15 text-state-ok border-state-ok/20',
  available: 'bg-muted text-muted-foreground border-border',
}

// Provider brand identity by id (OpenAI=orange, Anthropic=purple, Ollama=blue, Custom=gray)
const providerBrand: Record<
  number,
  { initial: string; bg: string; text: string; ring: string; chart: string }
> = {
  1: {
    initial: 'O',
    bg: 'bg-orange-500/15',
    text: 'text-orange-400',
    ring: 'ring-orange-500/25',
    chart: '#FF6A00',
  },
  2: {
    initial: 'A',
    bg: 'bg-purple-500/15',
    text: 'text-purple-400',
    ring: 'ring-purple-500/25',
    chart: '#A855F7',
  },
  3: {
    initial: 'O',
    bg: 'bg-blue-500/15',
    text: 'text-blue-400',
    ring: 'ring-blue-500/25',
    chart: '#0866FF',
  },
  4: {
    initial: 'C',
    bg: 'bg-zinc-500/15',
    text: 'text-zinc-400',
    ring: 'ring-zinc-500/25',
    chart: '#9CA3AF',
  },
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

// Compute per-model usage value: use real data if available, otherwise fall back
function getModelUsageValue(modelName: string, chart: { name: string; value: number }[]): number {
  const found = chart.find((m) => m.name === modelName)
  return found ? found.value : Math.max(2, Math.round(Math.random() * 8) + 2)
}

// ---------------------------------------------------------------------------
// Deterministic per-provider health metrics (mirrors channel-detail-drawer
// pattern). Keyed by provider id so the values stay stable across renders.
//   OpenAI   → 412ms latency, 99.9% uptime, 2 errors (healthy)
//   Anthropic → 298ms latency, 99.8% uptime, 1 error (healthy)
//   Ollama   → 124ms latency, 98.5% uptime, 7 errors (warn — degraded)
//   Custom   → "Not configured" muted state (all zeros)
// ---------------------------------------------------------------------------
interface ProviderHealth {
  latencyMs: number
  uptime: number // 0-100
  errors: number // 24h error count
  sparkline: number[] // 12 recent request-volume points
  notConfigured?: boolean
  warn?: boolean
}

const providerHealth: Record<number, ProviderHealth> = {
  1: {
    // OpenAI — configured, healthy
    latencyMs: 412,
    uptime: 99.9,
    errors: 2,
    sparkline: [28, 32, 38, 35, 42, 48, 45, 52, 58, 54, 62, 68],
  },
  2: {
    // Anthropic — configured, healthy
    latencyMs: 298,
    uptime: 99.8,
    errors: 1,
    sparkline: [12, 14, 18, 22, 19, 25, 28, 24, 30, 34, 31, 36],
  },
  3: {
    // Ollama — running but degraded (warn color on Errors)
    latencyMs: 124,
    uptime: 98.5,
    errors: 7,
    warn: true,
    sparkline: [8, 6, 10, 14, 12, 9, 16, 18, 14, 11, 13, 15],
  },
  4: {
    // Custom Endpoint — not configured (all zeros, muted "Not configured")
    latencyMs: 0,
    uptime: 0,
    errors: 0,
    notConfigured: true,
    sparkline: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
}

function ProviderChartTooltip({ active, payload }: any) {
  if (!active || !payload || !payload.length) return null
  const p = payload[0]
  return (
    <div className="rounded-md border border-border bg-popover/95 backdrop-blur-sm px-2 py-1 shadow-md">
      <p className="text-[10px] font-mono text-muted-foreground">{p.payload.name}</p>
      <p className="text-[11px] font-semibold tabular-nums">{p.value}%</p>
    </div>
  )
}



export function AreaModels() {
  // Data from TanStack Query (API layer)
  const { data: providersData, isLoading: providersLoading } = useProviders()
  const { data: modelsData, isLoading: modelsLoading } = useModels()
  const { data: modelUsageChartData } = useModelUsageChart()

  const providers = providersData ?? []
  const models = modelsData ?? []
  const modelUsageChart = modelUsageChartData ?? []

  // UI-only state from Zustand store
  const openModal = useAdminStore((s) => s.openModal)
  const importProviders = useAdminStore((s) => s.importProviders)
  // model compare drawer state
  const modelCompareIds = useAdminStore((s) => s.modelCompareIds)
  const toggleModelCompare = useAdminStore((s) => s.toggleModelCompare)
  const setModelCompareOpen = useAdminStore((s) => s.setModelCompareOpen)
  const clearModelCompare = useAdminStore((s) => s.clearModelCompare)
  const totalProviders = providers.length
  const totalModels = models.length
  const activeModels = models.filter((m) => m.status === 'active').length
  const defaultModel = models.find((m) => m.isDefault)

  const isLoading = providersLoading || modelsLoading

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full rounded-xl" />
        <div className="space-y-3">
          <Skeleton className="h-10 w-64 rounded-lg" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-72 rounded-xl" />
            ))}
          </div>
        </div>
      </div>
    )
  }

  const handleRefresh = () => {
    toast.promise(
      new Promise((r) => setTimeout(r, 800)),
      {
        loading: 'Refreshing model catalog…',
        success: 'Model catalog refreshed',
        description: `${totalModels} models found across ${totalProviders} providers.`,
        error: 'Failed to refresh catalog',
      },
    )
  }

  // Provider actions dropdown handlers (per-card menu)
  const handleProviderViewHealth = (name: string) => {
    toast.info('Opening health dashboard…', { description: name })
  }
  const handleProviderTestConnection = (name: string) => {
    toast.promise(
      new Promise((r) => setTimeout(r, 900)),
      {
        loading: `Pinging ${name} endpoint…`,
        success: `${name} connection OK`,
        description: 'Latency within normal range',
        error: `${name} unreachable`,
      },
    )
  }
  const handleProviderConfigure = (name: string) => {
    toast.info('Opening provider configuration', { description: name })
  }
  const handleProviderSetDefault = (name: string) => {
    toast.success('Default provider updated', { description: name })
  }

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="show"
      className="space-y-4"
    >
      {/* Header summary stats — unified horizontal strip */}
      <motion.div variants={itemVariants}>
        <Card className="gradient-border relative overflow-hidden">
          <div className="flex items-stretch">
            {/* Section: Total Providers */}
            <div className="flex-1 px-4 py-3 flex items-center gap-3 min-w-0">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 border border-primary/20 text-primary">
                <Layers className="size-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Total Providers</div>
                <div className="text-lg font-bold tracking-tight tabular-nums">{totalProviders}</div>
                <p className="text-[10px] text-muted-foreground truncate">3 configured, 1 pending</p>
              </div>
            </div>

            {/* Divider */}
            <div className="w-px self-stretch bg-border" />

            {/* Section: Active Models */}
            <div className="flex-1 px-4 py-3 flex items-center gap-3 min-w-0">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-state-ok/10 border border-state-ok/20 text-state-ok">
                <Boxes className="size-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Active Models</div>
                <div className="text-lg font-bold tracking-tight tabular-nums">{totalModels}</div>
                <p className="text-[10px] text-muted-foreground truncate">{activeModels} active, {totalModels - activeModels} available</p>
              </div>
            </div>

            {/* Divider */}
            <div className="w-px self-stretch bg-border" />

            {/* Section: Default Model */}
            <div className="flex-1 px-4 py-3 flex items-center gap-3 min-w-0">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-orange-500/10 border border-orange-500/20 text-orange-400">
                <Sparkles className="size-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Default Model</div>
                <div className="text-lg font-bold tracking-tight tabular-nums truncate">{defaultModel?.name ?? '—'}</div>
                <p className="text-[10px] text-muted-foreground truncate">{defaultModel?.provider ?? ''} · {defaultModel?.context ?? ''}</p>
              </div>
            </div>

            {/* Divider */}
            <div className="w-px self-stretch bg-border" />

            {/* Action buttons */}
            <div className="px-4 flex items-center gap-2 shrink-0">
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
                onClick={handleRefresh}
              >
                <RefreshCw className="size-3.5" />
                <span className="hidden sm:inline">Refresh Catalog</span>
              </Button>
              <Button
                size="sm"
                className="gap-1.5 glow-primary"
                onClick={() => openModal('provider')}
              >
                <Plus className="size-3.5" />
                <span className="hidden sm:inline">Add Provider</span>
              </Button>
            </div>
          </div>
        </Card>
      </motion.div>

      <Tabs defaultValue="providers" className="space-y-4">
        <TabsList>
          <TabsTrigger value="providers">Providers</TabsTrigger>
          <TabsTrigger value="models">Models</TabsTrigger>
        </TabsList>

        <TabsContent value="providers">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold tracking-tight">Providers</h3>
              <Badge variant="secondary" className="text-[10px] tabular-nums">
                {providers.length} total
              </Badge>
            </div>
            <div className="flex items-center gap-1">
              <ImportMenu
                entityType="provider"
                onImport={importProviders}
              />
              <ExportMenu
                filename="providers"
                data={providers}
                entityLabel="providers"
              />
            </div>
          </div>
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="show"
            className="grid grid-cols-1 md:grid-cols-2 gap-4"
          >
            {providers.length === 0 ? (
              <div className="col-span-full">
                <EmptyState
                  icon={Brain}
                  title="No providers configured"
                  description="Add an LLM provider to get started with AI models"
                />
              </div>
            ) : providers.map((provider) => {
              const brand = providerBrand[provider.id]
              const TypeIcon = providerTypeMeta[provider.type as ProviderType].icon
              const typeMeta = providerTypeMeta[provider.type as ProviderType]
              const chartData = provider.models.map((m) => ({
                name: m,
                value: getModelUsageValue(m, modelUsageChart),
                color: brand.chart,
              }))
              const maxVal = chartData.length
                ? Math.max(...chartData.map((d) => d.value))
                : 1
              // resolve per-provider health (fall back to "not configured" zeros)
              const health: ProviderHealth = providerHealth[provider.id] ?? providerHealth[4]

              return (
                <motion.div key={provider.id} variants={itemVariants}>
                  <Card className="gradient-border relative overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-primary/10 group h-full">
                    <div className="absolute inset-0 bg-radial-fade opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
                    <CardContent className="p-5 relative space-y-4">
                      {/* Header row */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`flex size-11 items-center justify-center rounded-xl ${brand.bg} ring-1 ${brand.ring} shrink-0`}
                          >
                            <span className={`text-lg font-bold ${brand.text}`}>
                              {brand.initial}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold tracking-tight truncate">
                              {provider.name}
                            </h3>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <TypeIcon className={`size-3 ${typeMeta.className}`} />
                              <span className={`text-[11px] font-medium ${typeMeta.className}`}>
                                {typeMeta.label}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-start gap-2 shrink-0">
                          <div className="flex flex-col items-end gap-1.5">
                            <Badge
                              variant="outline"
                              className={`text-[10px] gap-1 ${providerStatusBadge[provider.status]}`}
                            >
                              {providerStatusIcon[provider.status]}
                              <span className="capitalize">
                                {provider.status.replace('-', ' ')}
                              </span>
                            </Badge>
                            <Badge
                              variant="secondary"
                              className="text-[10px] tabular-nums"
                            >
                              {provider.models.length}{' '}
                              {provider.models.length === 1 ? 'model' : 'models'}
                            </Badge>
                          </div>
                          {/* Per-provider actions dropdown */}
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-7 text-muted-foreground hover:text-foreground hover:bg-muted/60"
                                aria-label={`${provider.name} actions`}
                              >
                                <MoreHorizontal className="size-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-44">
                              <DropdownMenuItem
                                className="text-xs gap-2"
                                onClick={() => handleProviderViewHealth(provider.name)}
                              >
                                <Activity className="size-3.5 text-state-info" />
                                View health
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                className="text-xs gap-2"
                                onClick={() => handleProviderTestConnection(provider.name)}
                              >
                                <Zap className="size-3.5 text-state-warn" />
                                Test connection
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                className="text-xs gap-2"
                                onClick={() => handleProviderConfigure(provider.name)}
                              >
                                <Settings2 className="size-3.5 text-muted-foreground" />
                                Configure
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-xs gap-2"
                                onClick={() => handleProviderSetDefault(provider.name)}
                              >
                                <Star className="size-3.5 text-primary" />
                                Set as default
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>

                      {/* API key line */}
                      <div className="flex items-center gap-2 text-[11px]">
                        <Key className="size-3 text-muted-foreground shrink-0" />
                        <span className="text-muted-foreground font-mono truncate">
                          {provider.apiKey ?? 'No API key required'}
                        </span>
                      </div>

                      {/* Distribution chart */}
                      {provider.models.length > 0 ? (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                              Usage Distribution
                            </span>
                            <span className="text-[10px] tabular-nums text-muted-foreground">
                              peak {maxVal}%
                            </span>
                          </div>
                          <div className="h-10 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart
                                data={chartData}
                                margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
                                barCategoryGap="20%"
                              >
                                <Tooltip
                                  cursor={{ fill: 'oklch(1 0 0 / 0.04)' }}
                                  content={<ProviderChartTooltip />}
                                />
                                <Bar dataKey="value" radius={[3, 3, 0, 0]}>
                                  {chartData.map((entry, i) => (
                                    <Cell key={i} fill={entry.color} />
                                  ))}
                                </Bar>
                              </BarChart>
                            </ResponsiveContainer>
                          </div>
                          {/* Model chips */}
                          <div className="flex flex-wrap gap-1.5">
                            {provider.models.map((model) => (
                              <Badge
                                key={model}
                                variant="outline"
                                className="text-[10px] font-mono py-0 h-5"
                              >
                                {model}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <CardDescription className="text-xs italic text-muted-foreground">
                          No models configured
                        </CardDescription>
                      )}

                      {/* Health mini-section — 3-col metric grid + sparkline */}
                      <div className="rounded-lg border border-border/60 bg-muted/20 p-3 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                            <Activity className="size-3 text-primary" />
                            Health (24h)
                          </span>
                          {health.notConfigured ? (
                            <span className="text-[10px] text-muted-foreground italic">
                              Not configured
                            </span>
                          ) : (
                            <Sparkline
                              data={health.sparkline}
                              width={80}
                              height={20}
                              color={health.warn ? 'oklch(0.78 0.18 85)' : 'oklch(0.7 0.24 41)'}
                            />
                          )}
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {/* Avg Latency */}
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                              <Gauge className="size-2.5" />
                              Avg Latency
                            </div>
                            <div className="text-sm font-semibold tabular-nums">
                              {health.notConfigured ? (
                                <span className="text-muted-foreground/60">—</span>
                              ) : (
                                `${health.latencyMs}ms`
                              )}
                            </div>
                          </div>
                          {/* Uptime 24h */}
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                              <Percent className="size-2.5" />
                              Uptime 24h
                            </div>
                            <div
                              className={`text-sm font-semibold tabular-nums ${
                                health.notConfigured
                                  ? 'text-muted-foreground/60'
                                  : health.uptime >= 99.5
                                    ? 'text-state-ok'
                                    : 'text-state-warn'
                              }`}
                            >
                              {health.notConfigured
                                ? '—'
                                : `${health.uptime.toFixed(1)}%`}
                            </div>
                          </div>
                          {/* Errors 24h */}
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                              <AlertTriangle className="size-2.5" />
                              Errors 24h
                            </div>
                            <div
                              className={`text-sm font-semibold tabular-nums ${
                                health.notConfigured
                                  ? 'text-muted-foreground/60'
                                  : health.errors > 0
                                    ? 'text-state-error'
                                    : 'text-state-ok'
                              }`}
                            >
                              {health.notConfigured ? '—' : health.errors}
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
        </TabsContent>

        <TabsContent value="models">
          <motion.div variants={itemVariants} className="space-y-3">
            {/* Models tab header — title + count + Refresh + Compare (secondary trigger) */}
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold tracking-tight">Models</h3>
                <Badge variant="secondary" className="text-[10px] tabular-nums">
                  {models.length} total
                </Badge>
                {modelCompareIds.length > 0 && (
                  <Badge
                    variant="outline"
                    className="text-[10px] tabular-nums border-primary/30 bg-primary/10 text-primary"
                  >
                    {modelCompareIds.length} selected
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1.5 text-[11px] text-muted-foreground hover:text-foreground"
                  onClick={handleRefresh}
                >
                  <RefreshCw className="size-3" />
                  Refresh
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1.5 text-[11px] text-muted-foreground hover:text-foreground hover:bg-primary/5 hover:text-primary disabled:opacity-50 disabled:cursor-not-allowed"
                  onClick={() => setModelCompareOpen(true)}
                  disabled={modelCompareIds.length === 0}
                >
                  <GitCompare className="size-3" />
                  Compare
                  {modelCompareIds.length > 0 && (
                    <span className="ml-0.5 inline-flex items-center justify-center min-w-[1rem] h-4 px-1 rounded-full bg-primary/20 text-primary text-[9px] font-semibold tabular-nums">
                      {modelCompareIds.length}
                    </span>
                  )}
                </Button>
              </div>
            </div>

            {/* Floating bulk-selection bar — slides in when 1+ models selected */}
            <AnimatePresence>
              {modelCompareIds.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] as const }}
                  className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 backdrop-blur-sm"
                >
                  <span className="text-xs font-medium tabular-nums">
                    {modelCompareIds.length} selected
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    · max 4 for comparison
                  </span>
                  <div className="ml-auto flex flex-wrap items-center gap-2">
                    <Button
                      variant="default"
                      size="sm"
                      className="h-7 gap-1.5 text-[11px] glow-primary"
                      onClick={() => setModelCompareOpen(true)}
                      disabled={modelCompareIds.length < 2}
                    >
                      <GitCompare className="size-3" />
                      Compare
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 gap-1.5 text-[11px] text-muted-foreground"
                      onClick={() => {
                        clearModelCompare()
                        toast.info('Selection cleared')
                      }}
                    >
                      <X className="size-3" />
                      Clear
                    </Button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <Card className="gradient-border relative overflow-hidden">
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent border-border">
                      <TableHead className="w-[40px] pl-3">
                        <span className="sr-only">Select for comparison</span>
                      </TableHead>
                      <TableHead className="pl-1 text-[10px] uppercase tracking-wider">
                        Name
                      </TableHead>
                      <TableHead className="text-[10px] uppercase tracking-wider">
                        Provider
                      </TableHead>
                      <TableHead className="text-[10px] uppercase tracking-wider">
                        Context Window
                      </TableHead>
                      <TableHead className="text-[10px] uppercase tracking-wider">
                        Default
                      </TableHead>
                      <TableHead className="pr-5 text-[10px] uppercase tracking-wider text-right">
                        Status
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {models.map((model, modelIndex) => {
                      const isSelected = modelCompareIds.includes(modelIndex)
                      return (
                        <TableRow
                          key={model.id}
                          className={`transition-colors group ${
                            isSelected
                              ? 'bg-primary/5 hover:bg-primary/[0.07]'
                              : model.isDefault
                                ? 'bg-primary/[0.04] hover:bg-primary/[0.07]'
                                : 'hover:bg-muted/40'
                          }`}
                        >
                          <TableCell className="pl-3 py-3">
                            <Checkbox
                              checked={isSelected}
                              onCheckedChange={() => toggleModelCompare(modelIndex)}
                              aria-label={`Select ${model.name} for comparison`}
                              className="data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                            />
                          </TableCell>
                          <TableCell className="pl-1 py-3">
                            <div className="flex items-center gap-2">
                              {model.isDefault && (
                                <Star className="size-3.5 text-primary fill-primary" />
                              )}
                              <span className="font-mono text-xs font-medium">
                                {model.name}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="py-3">
                            <span className="text-xs text-muted-foreground">
                              {model.provider}
                            </span>
                          </TableCell>
                          <TableCell className="py-3">
                            <span className="text-xs text-muted-foreground tabular-nums">
                              {model.context}
                            </span>
                          </TableCell>
                          <TableCell className="py-3">
                            {model.isDefault ? (
                              <Badge className="text-[10px] bg-primary/15 text-primary border border-primary/20 hover:bg-primary/15 gap-1">
                                <Star className="size-2.5 fill-primary" />
                                Default
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground text-xs">—</span>
                            )}
                          </TableCell>
                          <TableCell className="pr-5 py-3 text-right">
                            <Badge
                              variant="outline"
                              className={`text-[10px] capitalize ${modelStatusBadge[model.status as ModelStatus]}`}
                            >
                              {model.status}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </motion.div>
        </TabsContent>
      </Tabs>

      {/* Model comparison drawer (rendered once at the bottom of AreaModels) */}
      <ModelComparisonDrawer />
    </motion.div>
  )
}
