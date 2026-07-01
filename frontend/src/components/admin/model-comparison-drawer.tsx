'use client'

import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  GitCompare,
  Download,
  Star,
  X,
  Sparkles,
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
import { Progress } from '@/components/ui/progress'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useAdminStore } from '@/lib/admin-store'
import { models } from '@/lib/admin-data'
import { exportToCsv } from '@/lib/export-utils'

// ---------------------------------------------------------------------------
// Deterministic per-model comparison metrics (latency / cost / 24h requests /
// usage %). Keyed by model name so the values stay stable across renders
// and match what users see on the Models tab distribution bar.
// ---------------------------------------------------------------------------
interface ModelMetric {
  latencyMs: number
  costPer1k: number // USD per 1K tokens
  requests24h: number
  usagePercent: number
}

const modelMetrics: Record<string, ModelMetric> = {
  'gpt-4o': { latencyMs: 245, costPer1k: 0.005, requests24h: 1247, usagePercent: 68 },
  'gpt-4o-mini': { latencyMs: 180, costPer1k: 0.0004, requests24h: 3892, usagePercent: 12 },
  'claude-3.5-sonnet': { latencyMs: 312, costPer1k: 0.003, requests24h: 892, usagePercent: 22 },
  'o1-preview': { latencyMs: 1240, costPer1k: 0.015, requests24h: 156, usagePercent: 3 },
  'llama3.1:8b': { latencyMs: 95, costPer1k: 0, requests24h: 487, usagePercent: 7 },
  'mistral:7b': { latencyMs: 112, costPer1k: 0, requests24h: 218, usagePercent: 3 },
}

type ModelStatus = 'active' | 'available'

const modelStatusBadge: Record<ModelStatus, string> = {
  active: 'bg-state-ok/15 text-state-ok border-state-ok/20',
  available: 'bg-muted text-muted-foreground border-border',
}

// ---------------------------------------------------------------------------
// Provider brand badge — small chip next to model name in the comparison table
// (mirrors providerBrand from area-models.tsx so the colors stay in sync).
// ---------------------------------------------------------------------------
const providerBrand: Record<string, { bg: string; text: string }> = {
  OpenAI: { bg: 'bg-orange-500/15', text: 'text-orange-400' },
  Anthropic: { bg: 'bg-purple-500/15', text: 'text-purple-400' },
  Ollama: { bg: 'bg-blue-500/15', text: 'text-blue-400' },
  'Custom Endpoint': { bg: 'bg-zinc-500/15', text: 'text-zinc-400' },
}

// ---------------------------------------------------------------------------
// Framer Motion variants — stagger matches the channel-detail-drawer pattern
// (parent 0.05, children inline `transition={{ duration: 0.3, ease: [...] }}`).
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

// ---------------------------------------------------------------------------
// ModelComparisonDrawer — premium dark Sheet with side-by-side comparison
// table. Columns = attributes, rows = selected models. The "best" value in
// each comparable column is highlighted with bg-state-ok/10 text-state-ok.
// ---------------------------------------------------------------------------
export function ModelComparisonDrawer() {
  const open = useAdminStore((s) => s.modelCompareOpen)
  const setOpen = useAdminStore((s) => s.setModelCompareOpen)
  const modelCompareIds = useAdminStore((s) => s.modelCompareIds)
  const clearModelCompare = useAdminStore((s) => s.clearModelCompare)

  // Resolve selected model objects (filter out stale indices defensively).
  const selectedModels = useMemo(
    () =>
      modelCompareIds
        .map((idx) => models[idx])
        .filter((m): m is (typeof models)[number] => Boolean(m)),
    [modelCompareIds],
  )

  // Compute "best" values for highlight — lowest latency, lowest cost,
  // highest usage %, most 24h requests. Only highlight when ≥ 2 models
  // (otherwise the single row would be "best" by default which is noisy).
  const best = useMemo(() => {
    if (selectedModels.length < 2) {
      return { latency: null as number | null, cost: null as number | null, usage: null as number | null, requests: null as number | null }
    }
    return {
      latency: Math.min(...selectedModels.map((m) => modelMetrics[m.name]?.latencyMs ?? 0)),
      cost: Math.min(...selectedModels.map((m) => modelMetrics[m.name]?.costPer1k ?? Infinity)),
      usage: Math.max(...selectedModels.map((m) => modelMetrics[m.name]?.usagePercent ?? 0)),
      requests: Math.max(...selectedModels.map((m) => modelMetrics[m.name]?.requests24h ?? 0)),
    }
  }, [selectedModels])

  const handleClearAll = () => {
    clearModelCompare()
    toast.info('Selection cleared')
  }

  const handleExport = () => {
    const rows = selectedModels.map((m) => {
      const metric = modelMetrics[m.name] ?? {
        latencyMs: 0,
        costPer1k: 0,
        requests24h: 0,
        usagePercent: 0,
      }
      return {
        Model: m.name,
        Provider: m.provider,
        'Context Window': m.context,
        Status: m.status,
        'Usage %': metric.usagePercent,
        'Avg Latency (ms)': metric.latencyMs,
        'Cost / 1K tokens (USD)': metric.costPer1k,
        '24h Requests': metric.requests24h,
        Default: m.isDefault ? 'Yes' : 'No',
      }
    })
    exportToCsv('model-comparison.csv', rows)
    toast.success('Comparison exported', {
      description: `${rows.length} model${rows.length === 1 ? '' : 's'} exported to model-comparison.csv`,
    })
  }

  const setOpenSafe = (v: boolean) => setOpen(v)

  const showEmptyState = selectedModels.length < 2

  return (
    <Sheet open={open} onOpenChange={setOpenSafe}>
      <SheetContent
        side="right"
        className="w-[95vw] sm:max-w-3xl p-0 gap-0 border-border/60 bg-popover/95 backdrop-blur-xl flex flex-col"
      >
        {/* Gradient top accent bar — matches channel-detail-drawer pattern */}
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

        {/* Header — GitCompare icon chip + title + subtitle + Clear all */}
        <SheetHeader className="relative px-4 pt-4 pb-3 border-b border-border/60 shrink-0">
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 ring-1 ring-primary/25">
              <GitCompare className="size-5 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <SheetTitle className="text-lg font-semibold tracking-tight">
                  Compare Models
                </SheetTitle>
                <Badge
                  variant="secondary"
                  className="text-[10px] tabular-nums h-5"
                >
                  {selectedModels.length} selected
                </Badge>
              </div>
              <SheetDescription className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
                Side-by-side comparison of {selectedModels.length}{' '}
                {selectedModels.length === 1 ? 'model' : 'models'} · max 4
              </SheetDescription>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1.5 text-[11px] text-muted-foreground hover:text-foreground shrink-0"
              onClick={handleClearAll}
              disabled={selectedModels.length === 0}
            >
              <X className="size-3" />
              Clear all
            </Button>
          </div>
        </SheetHeader>

        {/* Body (scrollable) */}
        <div className="relative flex-1 min-h-0">
          <ScrollArea className="h-full max-h-[calc(100vh-220px)]">
            {showEmptyState ? (
              <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
                <GitCompare className="size-12 text-muted-foreground/30 mb-3" />
                <p className="text-sm font-medium text-foreground">
                  Select at least 2 models to compare
                </p>
                <p className="text-[11px] text-muted-foreground mt-1 max-w-xs">
                  Use the checkboxes on the Models tab to pick up to 4 models
                  for a side-by-side comparison.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-4 h-8 gap-1.5 text-xs"
                  onClick={() => setOpen(false)}
                >
                  <Sparkles className="size-3.5" />
                  Browse models
                </Button>
              </div>
            ) : (
              <motion.div
                variants={containerVariants}
                initial="hidden"
                animate="show"
                className="px-4 py-4"
              >
                <motion.div variants={itemVariants}>
                  <div className="rounded-lg border border-border/60 overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent border-border/60">
                          <TableHead className="pl-4 text-[10px] uppercase tracking-wider">
                            Model
                          </TableHead>
                          <TableHead className="text-[10px] uppercase tracking-wider">
                            Context
                          </TableHead>
                          <TableHead className="text-[10px] uppercase tracking-wider">
                            Status
                          </TableHead>
                          <TableHead className="text-[10px] uppercase tracking-wider min-w-[120px]">
                            Usage
                          </TableHead>
                          <TableHead className="text-[10px] uppercase tracking-wider">
                            Avg Latency
                          </TableHead>
                          <TableHead className="text-[10px] uppercase tracking-wider">
                            Cost / 1K
                          </TableHead>
                          <TableHead className="text-[10px] uppercase tracking-wider">
                            24h Requests
                          </TableHead>
                          <TableHead className="pr-4 text-[10px] uppercase tracking-wider text-center">
                            Default
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {selectedModels.map((model) => {
                          const metric =
                            modelMetrics[model.name] ?? {
                              latencyMs: 0,
                              costPer1k: 0,
                              requests24h: 0,
                              usagePercent: 0,
                            }
                          const brand =
                            providerBrand[model.provider] ?? providerBrand['Custom Endpoint']
                          const isBestLatency =
                            best.latency !== null &&
                            metric.latencyMs === best.latency
                          const isBestCost =
                            best.cost !== null &&
                            metric.costPer1k === best.cost
                          const isBestUsage =
                            best.usage !== null &&
                            metric.usagePercent === best.usage
                          const isBestRequests =
                            best.requests !== null &&
                            metric.requests24h === best.requests
                          const bestCell =
                            'bg-state-ok/10 text-state-ok'

                          return (
                            <TableRow
                              key={model.id}
                              className="transition-colors border-border/60"
                            >
                              {/* Model + provider badge */}
                              <TableCell className="pl-4 py-3">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-xs font-medium">
                                    {model.name}
                                  </span>
                                  <Badge
                                    variant="outline"
                                    className={`text-[9px] h-4 px-1.5 gap-0.5 ${brand.bg} ${brand.text} border-transparent`}
                                  >
                                    {model.provider}
                                  </Badge>
                                </div>
                              </TableCell>
                              {/* Context */}
                              <TableCell className="py-3">
                                <span className="text-xs text-muted-foreground tabular-nums">
                                  {model.context}
                                </span>
                              </TableCell>
                              {/* Status */}
                              <TableCell className="py-3">
                                <Badge
                                  variant="outline"
                                  className={`text-[10px] capitalize ${modelStatusBadge[model.status as ModelStatus]}`}
                                >
                                  {model.status}
                                </Badge>
                              </TableCell>
                              {/* Usage % with progress bar */}
                              <TableCell className="py-3 min-w-[120px]">
                                <div className="flex items-center gap-2">
                                  <Progress
                                    value={metric.usagePercent}
                                    className={`h-1.5 w-16 ${isBestUsage ? '[&>[data-slot=progress-indicator]]:bg-state-ok' : ''}`}
                                  />
                                  <span
                                    className={`text-[11px] tabular-nums ${isBestUsage ? bestCell + ' rounded px-1' : 'text-muted-foreground'}`}
                                  >
                                    {metric.usagePercent}%
                                  </span>
                                </div>
                              </TableCell>
                              {/* Avg latency */}
                              <TableCell className="py-3">
                                <span
                                  className={`text-xs tabular-nums ${isBestLatency ? bestCell + ' rounded px-1' : 'text-foreground'}`}
                                >
                                  {metric.latencyMs}ms
                                </span>
                              </TableCell>
                              {/* Cost / 1K */}
                              <TableCell className="py-3">
                                <span
                                  className={`text-xs tabular-nums ${isBestCost ? bestCell + ' rounded px-1' : 'text-foreground'}`}
                                >
                                  {metric.costPer1k === 0
                                    ? 'Free'
                                    : `$${metric.costPer1k.toFixed(metric.costPer1k < 0.01 ? 4 : 3)}`}
                                </span>
                              </TableCell>
                              {/* 24h requests */}
                              <TableCell className="py-3">
                                <span
                                  className={`text-xs tabular-nums ${isBestRequests ? bestCell + ' rounded px-1' : 'text-foreground'}`}
                                >
                                  {metric.requests24h.toLocaleString()}
                                </span>
                              </TableCell>
                              {/* Default star */}
                              <TableCell className="pr-4 py-3 text-center">
                                {model.isDefault ? (
                                  <Star className="size-3.5 text-primary fill-primary inline-block" />
                                ) : (
                                  <span className="text-muted-foreground text-xs">—</span>
                                )}
                              </TableCell>
                            </TableRow>
                          )
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </motion.div>

                {/* Legend explaining best-value highlighting */}
                <motion.div variants={itemVariants} className="mt-3 flex items-center gap-2">
                  <span className="inline-block size-2.5 rounded bg-state-ok/20 border border-state-ok/30" />
                  <span className="text-[10px] text-muted-foreground">
                    Highlighted cells = best value per column (lowest latency, lowest cost, highest usage, most requests)
                  </span>
                </motion.div>
              </motion.div>
            )}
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
              onClick={handleExport}
              disabled={selectedModels.length === 0}
            >
              <Download className="size-3.5" />
              Export comparison
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
