'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Play,
  Pencil,
  Clock,
  Webhook,
  ListTodo,
  GitBranch,
  ListChecks,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Timer,
  Plus,
  MoreHorizontal,
  Copy,
  Trash2,
  Power,
  Eye,
  Workflow as WorkflowIcon,
  Activity,
  Loader2,
  GripVertical,
  Search,
  Mail,
  FileText,
  Bell,
  Database,
  Sparkles,
  X,
} from 'lucide-react'
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
} from 'recharts'
import { useWorkflows, useCreateWorkflow, useDeleteWorkflow, useReorderWorkflows, useRunWorkflow } from '@/lib/api/hooks/use-workflows'
import { useAdminStore } from '@/lib/admin-store'
import { Skeleton } from '@/components/ui/skeleton'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Sparkline } from '@/components/admin/sparkline'
import { ExportMenu } from '@/components/admin/export-menu'
import { ImportMenu } from '@/components/admin/import-menu'
import { EmptyState } from '@/components/admin/empty-state'
import { WorkflowExecutionDrawer } from '@/components/admin/workflow-execution-drawer'

// ----- Trigger config -----
export type TriggerKey = 'scheduled' | 'webhook' | 'task'

export const triggerConfig: Record<
  TriggerKey,
  {
    icon: React.ElementType
    label: string
    iconColor: string
    iconBg: string
    badgeBg: string
    badgeText: string
    badgeBorder: string
  }
> = {
  scheduled: {
    icon: GitBranch,
    label: 'Scheduled',
    iconColor: 'text-state-info',
    iconBg: 'bg-state-info/10 border-state-info/20',
    badgeBg: 'bg-state-info/10',
    badgeText: 'text-state-info',
    badgeBorder: 'border-state-info/20',
  },
  webhook: {
    icon: Webhook,
    label: 'Webhook',
    iconColor: 'text-primary',
    iconBg: 'bg-primary/10 border-primary/20',
    badgeBg: 'bg-primary/10',
    badgeText: 'text-primary',
    badgeBorder: 'border-primary/20',
  },
  task: {
    icon: ListTodo,
    label: 'Task',
    iconColor: 'text-chart-4',
    iconBg: 'bg-chart-4/10 border-chart-4/20',
    badgeBg: 'bg-chart-4/10',
    badgeText: 'text-chart-4',
    badgeBorder: 'border-chart-4/20',
  },
}

// ----- Status config -----
export type StatusKey = 'success' | 'failed' | 'pending'

export const statusConfig: Record<
  StatusKey,
  {
    icon: React.ElementType
    label: string
    text: string
    bg: string
    border: string
    dot: string
  }
> = {
  success: {
    icon: CheckCircle2,
    label: 'Success',
    text: 'text-state-ok',
    bg: 'bg-state-ok/10',
    border: 'border-state-ok/20',
    dot: 'bg-state-ok',
  },
  failed: {
    icon: XCircle,
    label: 'Failed',
    text: 'text-state-error',
    bg: 'bg-state-error/10',
    border: 'border-state-error/20',
    dot: 'bg-state-error',
  },
  pending: {
    icon: AlertCircle,
    label: 'Pending',
    text: 'text-state-warn',
    bg: 'bg-state-warn/10',
    border: 'border-state-warn/20',
    dot: 'bg-state-warn',
  },
}

// ----- Stat cards config -----
const totalSpark = [3, 3, 4, 4, 5, 4, 5, 5, 5, 4, 5, 5, 5]
const successSpark = [2, 2, 3, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3]
const failedSpark = [0, 1, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1]
const pendingSpark = [0, 1, 0, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1]

const statCards: {
  title: string
  value: number
  description: string
  icon: React.ElementType
  iconColor: string
  iconBg: string
  spark: number[]
  sparkColor: string
}[] = [
  {
    title: 'Total Workflows',
    value: 5,
    description: '3 scheduled, 2 webhook',
    icon: WorkflowIcon,
    iconColor: 'text-primary',
    iconBg: 'bg-primary/10 border-primary/20',
    spark: totalSpark,
    sparkColor: 'oklch(0.7 0.24 41)',
  },
  {
    title: 'Successful',
    value: 3,
    description: 'Last 24 hours',
    icon: CheckCircle2,
    iconColor: 'text-state-ok',
    iconBg: 'bg-state-ok/10 border-state-ok/20',
    spark: successSpark,
    sparkColor: 'oklch(0.7 0.2 145)',
  },
  {
    title: 'Failed',
    value: 1,
    description: 'Needs attention',
    icon: XCircle,
    iconColor: 'text-state-error',
    iconBg: 'bg-state-error/10 border-state-error/20',
    spark: failedSpark,
    sparkColor: 'oklch(0.65 0.24 25)',
  },
  {
    title: 'Pending',
    value: 1,
    description: 'Awaiting trigger',
    icon: AlertCircle,
    iconColor: 'text-state-warn',
    iconBg: 'bg-state-warn/10 border-state-warn/20',
    spark: pendingSpark,
    sparkColor: 'oklch(0.78 0.18 85)',
  },
]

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

// ----- Workflow templates -----
const workflowTemplates: Array<{
  id: number
  icon: React.ElementType
  name: string
  desc: string
  trigger: TriggerKey
  triggerDetail: string
  steps: number
}> = [
  { id: 1, icon: Mail, name: 'Daily Digest', desc: 'Send a summary of activity every morning at 9 AM', trigger: 'scheduled', triggerDetail: '0 9 * * *', steps: 4 },
  { id: 2, icon: FileText, name: 'Weekly Report', desc: 'Compile weekly metrics into a formatted report', trigger: 'scheduled', triggerDetail: '0 10 * * 1', steps: 6 },
  { id: 3, icon: Webhook, name: 'Webhook Responder', desc: 'Auto-respond to incoming webhook events', trigger: 'webhook', triggerDetail: 'POST /api/hook', steps: 3 },
  { id: 4, icon: Bell, name: 'Notification Blast', desc: 'Broadcast a message to all channels', trigger: 'task', triggerDetail: 'manual', steps: 2 },
  { id: 5, icon: Database, name: 'Data Sync', desc: 'Sync knowledge base with external source', trigger: 'scheduled', triggerDetail: '0 */6 * * *', steps: 5 },
  { id: 6, icon: GitBranch, name: 'Multi-step Pipeline', desc: 'Run a complex multi-stage automation', trigger: 'task', triggerDetail: 'manual', steps: 8 },
]

// ----- Execution history (deterministic, display-only) -----
export const executionHistory: Array<{
  id: number
  workflow: string
  trigger: TriggerKey
  status: StatusKey
  time: string
  desc: string
}> = [
  { id: 1, workflow: 'Daily Report', trigger: 'scheduled', status: 'success', time: '2m ago', desc: 'Completed in 1.2s' },
  { id: 2, workflow: 'Webhook Handler', trigger: 'webhook', status: 'success', time: '8m ago', desc: 'Completed in 340ms' },
  { id: 3, workflow: 'Data Sync', trigger: 'scheduled', status: 'failed', time: '15m ago', desc: 'Failed at step 3: API timeout' },
  { id: 4, workflow: 'Notification Blast', trigger: 'task', status: 'success', time: '32m ago', desc: 'Completed in 2.1s' },
  { id: 5, workflow: 'Weekly Report', trigger: 'scheduled', status: 'pending', time: '1h ago', desc: 'Running step 2 of 6' },
  { id: 6, workflow: 'Daily Report', trigger: 'scheduled', status: 'success', time: '1h ago', desc: 'Completed in 1.1s' },
  { id: 7, workflow: 'Email Summary', trigger: 'task', status: 'success', time: '2h ago', desc: 'Completed in 890ms' },
  { id: 8, workflow: 'Multi-step Pipeline', trigger: 'task', status: 'failed', time: '3h ago', desc: 'Failed at step 5: rate limit' },
]

// Step dot visualization
function StepDots({ steps }: { steps: number }) {
  const max = 8
  const count = Math.min(steps, max)
  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center gap-0.5">
        {Array.from({ length: count }).map((_, i) => (
          <span
            key={i}
            className="size-1.5 rounded-full bg-primary/70"
            style={{ opacity: 1 - i * 0.06 }}
          />
        ))}
        {steps > max && (
          <span className="text-[10px] text-muted-foreground ml-1 tabular-nums">+{steps - max}</span>
        )}
      </div>
      <span className="text-xs tabular-nums text-muted-foreground font-medium">{steps}</span>
    </div>
  )
}

// Custom tooltip
function ChartTooltip({ active, payload }: any) {
  if (!active || !payload || !payload.length) return null
  return (
    <div className="rounded-lg border border-border bg-popover/95 backdrop-blur-sm p-2.5 shadow-lg">
      <div className="space-y-1">
        {payload.map((entry: any, i: number) => (
          <div key={i} className="flex items-center gap-2">
            <span
              className="size-2 rounded-full"
              style={{ backgroundColor: entry.color || entry.fill }}
            />
            <span className="text-xs text-muted-foreground">{entry.name}:</span>
            <span className="text-xs font-semibold tabular-nums">{entry.value}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function AreaWorkflows() {
  const { data: workflows = [], isLoading } = useWorkflows()
  const createWorkflowMutation = useCreateWorkflow()
  const deleteWorkflowMutation = useDeleteWorkflow()
  const reorderWorkflowsMutation = useReorderWorkflows()
  const runWorkflowMutation = useRunWorkflow()
  const openModal = useAdminStore((s) => s.openModal)
  const openDelete = useAdminStore((s) => s.openDelete)
  const setExecutionDetail = useAdminStore((s) => s.setExecutionDetail)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [running, setRunning] = useState<number | null>(null)
  const [dragId, setDragId] = useState<number | null>(null)
  const [dragOverId, setDragOverId] = useState<number | null>(null)
  // Quick-filter chip state — trigger + status. 'all' = no filter on that axis.
  const [activeTriggerFilter, setActiveTriggerFilter] = useState<
    'all' | 'scheduled' | 'webhook' | 'task'
  >('all')
  const [activeStatusFilter, setActiveStatusFilter] = useState<
    'all' | 'success' | 'failed' | 'pending'
  >('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [templateDialogOpen, setTemplateDialogOpen] = useState(false)
  const searchInputRef = useRef<HTMLInputElement>(null)

  // Press "/" anywhere on the page (except inside an input/textarea) to focus the search bar.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (
        e.key === '/' &&
        !(target?.matches?.('input, textarea, [contenteditable="true"]'))
      ) {
        e.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  // Find a workflow id by NAME — used when an Execution History entry is
  // clicked (those records reference workflows by name, not id). When no
  // matching workflow exists in the store (some history entries reference
  // workflows that aren't seeded, e.g. "Webhook Handler", "Data Sync"), the
  // workflow NAME is returned as the id. The drawer's lookup falls through
  // to the history entry for display in that case.
  const findWorkflowIdByName = (name: string): string => {
    const match = workflows.find((w) => w.name === name)
    return match ? String(match.id) : name
  }

  const toggleSelect = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAll = () => {
    setSelected((prev) => {
      if (prev.size === workflows.length) return new Set()
      return new Set(workflows.map((w) => w.id))
    })
  }

  const handleRun = (wf: (typeof workflows)[number]) => {
    setRunning(wf.id)
    toast.info(`Starting "${wf.name}"…`, {
      description: 'Workflow execution initiated.',
    })
    runWorkflowMutation.mutate(wf.id, {
      onSettled: () => setRunning(null),
      onSuccess: () => {
        toast.success(`Workflow "${wf.name}" completed`, {
          description: `Ran ${wf.steps} steps in ${(Math.random() * 4 + 1).toFixed(1)}s.`,
        })
      },
    })
  }

  const handleDelete = (wf: (typeof workflows)[number]) => {
    openDelete('workflow', wf.name, () => {
      deleteWorkflowMutation.mutate(wf.id)
      setSelected((prev) => {
        const next = new Set(prev)
        next.delete(wf.id)
        return next
      })
    })
  }

  const handleBulkDelete = () => {
    const ids = Array.from(selected)
    if (ids.length === 0) return
    openDelete(`${ids.length} workflow${ids.length === 1 ? '' : 's'}`, `${ids.length} selected`, () => {
      ids.forEach((id) => deleteWorkflowMutation.mutate(id))
      setSelected(new Set())
    })
  }

  // ----- Drag-and-drop reordering -----
  const handleDragStart = (e: React.DragEvent<HTMLTableRowElement>, wf: (typeof workflows)[number]) => {
    setDragId(wf.id)
    e.dataTransfer.setData('text/plain', String(wf.id))
    e.dataTransfer.effectAllowed = 'move'
  }

  const handleDragOver = (e: React.DragEvent<HTMLTableRowElement>, wf: (typeof workflows)[number]) => {
    if (dragId === null || dragId === wf.id) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (dragOverId !== wf.id) setDragOverId(wf.id)
  }

  const handleDragLeave = (wf: (typeof workflows)[number]) => {
    if (dragOverId === wf.id) setDragOverId(null)
  }

  const handleDrop = (e: React.DragEvent<HTMLTableRowElement>, target: (typeof workflows)[number]) => {
    e.preventDefault()
    const draggedIdStr = e.dataTransfer.getData('text/plain')
    const draggedId = Number(draggedIdStr)
    setDragOverId(null)
    setDragId(null)
    if (!draggedIdStr || Number.isNaN(draggedId) || draggedId === target.id) return
    const fromIdx = workflows.findIndex((w) => w.id === draggedId)
    const toIdx = workflows.findIndex((w) => w.id === target.id)
    if (fromIdx === -1 || toIdx === -1) return
    const next = [...workflows]
    const [moved] = next.splice(fromIdx, 1)
    next.splice(toIdx, 0, moved)
    reorderWorkflowsMutation.mutate(next.map((w) => w.id))
    toast.success('Workflow reordered', { description: 'New order saved.' })
  }

  const handleDragEnd = () => {
    setDragId(null)
    setDragOverId(null)
  }

  // Filter workflows by trigger chip, status chip, and search query.
  const filteredWorkflows = useMemo(() => {
    let result = workflows
    if (activeTriggerFilter !== 'all') {
      result = result.filter((w) => w.trigger === activeTriggerFilter)
    }
    if (activeStatusFilter !== 'all') {
      result = result.filter((w) => w.status === activeStatusFilter)
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      result = result.filter((w) => w.name.toLowerCase().includes(q))
    }
    return result
  }, [workflows, activeTriggerFilter, activeStatusFilter, searchQuery])

  const hasActiveChipFilters =
    activeTriggerFilter !== 'all' || activeStatusFilter !== 'all'

  const handleTriggerChip = (t: 'all' | 'scheduled' | 'webhook' | 'task') => {
    setActiveTriggerFilter(t)
    const count = workflows.filter((w) => {
      if (t !== 'all' && w.trigger !== t) return false
      if (activeStatusFilter !== 'all' && w.status !== activeStatusFilter) return false
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        if (!w.name.toLowerCase().includes(q)) return false
      }
      return true
    }).length
    toast.info('Filter applied', {
      description: `Showing ${count} of ${workflows.length} workflows`,
    })
  }

  const handleStatusChip = (s: 'all' | 'success' | 'failed' | 'pending') => {
    setActiveStatusFilter(s)
    const count = workflows.filter((w) => {
      if (activeTriggerFilter !== 'all' && w.trigger !== activeTriggerFilter) return false
      if (s !== 'all' && w.status !== s) return false
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        if (!w.name.toLowerCase().includes(q)) return false
      }
      return true
    }).length
    toast.info('Filter applied', {
      description: `Showing ${count} of ${workflows.length} workflows`,
    })
  }

  const clearChipFilters = () => {
    setActiveTriggerFilter('all')
    setActiveStatusFilter('all')
    toast.info('Filters cleared', {
      description: `Showing all ${workflows.length} workflows`,
    })
  }

  // Shared template-apply handler — used by both the templates gallery "Use Template"
  // buttons and the slim "Recommended" banner above the gallery.
  const applyTemplate = (tpl: (typeof workflowTemplates)[number]) => {
    toast.info('Template applied', {
      description: 'A new workflow has been created from this template.',
    })
    openModal('workflow', {
      name: tpl.name,
      trigger: tpl.trigger,
      triggerDetail: tpl.triggerDetail,
      description: tpl.desc,
    })
  }

  const triggerChips: { key: 'all' | 'scheduled' | 'webhook' | 'task'; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'scheduled', label: 'Scheduled' },
    { key: 'webhook', label: 'Webhook' },
    { key: 'task', label: 'Task' },
  ]

  const statusChips: { key: 'all' | 'success' | 'failed' | 'pending'; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'success', label: 'Success' },
    { key: 'failed', label: 'Failed' },
    { key: 'pending', label: 'Pending' },
  ]

  const allSelected = filteredWorkflows.length > 0 && selected.size === filteredWorkflows.length

  // Recompute stat cards + donut based on live workflows
  const total = workflows.length
  const successCount = workflows.filter((w) => w.status === 'success').length
  const failedCount = workflows.filter((w) => w.status === 'failed').length
  const pendingCount = workflows.filter((w) => w.status === 'pending').length

  const liveStatCards = statCards.map((s) => {
    if (s.title === 'Total Workflows') return { ...s, value: total }
    if (s.title === 'Successful') return { ...s, value: successCount }
    if (s.title === 'Failed') return { ...s, value: failedCount }
    if (s.title === 'Pending') return { ...s, value: pendingCount }
    return s
  })

  const liveSuccessData = [
    { name: 'Successful', value: successCount, color: 'oklch(0.7 0.2 145)' },
    { name: 'Failed', value: failedCount, color: 'oklch(0.65 0.24 25)' },
    { name: 'Pending', value: pendingCount, color: 'oklch(0.78 0.18 85)' },
  ]
  const successRate = total > 0 ? Math.round((successCount / total) * 100) : 0

  if (isLoading) {
    return (
      <motion.div
        variants={containerVariants}
        initial="hidden"
        animate="show"
        className="space-y-5"
      >
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-72 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-md" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <motion.div key={i} variants={itemVariants}>
              <Skeleton className="h-[110px] rounded-lg" />
            </motion.div>
          ))}
        </div>
        <Skeleton className="h-[400px] rounded-lg" />
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <Skeleton className="h-[320px] lg:col-span-3 rounded-lg" />
          <Skeleton className="h-[320px] lg:col-span-2 rounded-lg" />
        </div>
      </motion.div>
    )
  }

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="show"
      className="space-y-5"
    >
      {/* Filter bar — search + New Workflow button */}
      <motion.div variants={itemVariants} className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative w-full sm:w-72 flex items-center border border-border rounded-md bg-background focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/20 transition-all">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground pointer-events-none z-10" />
            <Input
              ref={searchInputRef}
              placeholder="Search workflows…  (press /)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`h-8 pl-8 ${searchQuery ? 'pr-16' : 'pr-10'} text-xs border-0 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-0 bg-transparent`}
              aria-label="Search workflows"
            />
            {/* Clear button — appears only when there is text */}
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearchQuery('')
                  searchInputRef.current?.focus()
                }}
                className="absolute right-8 top-1/2 -translate-y-1/2 inline-flex size-5 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors z-10"
              >
                <X className="size-3" />
              </button>
            )}
            {/* kbd "/" hint — always visible */}
            <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex h-4 min-w-4 items-center justify-center rounded border border-border bg-muted/60 px-1 text-[9px] font-mono text-muted-foreground pointer-events-none z-10">
              /
            </kbd>
          </div>
          {/* Result count badge */}
          {searchQuery && (
            <span className="text-[10px] text-muted-foreground tabular-nums whitespace-nowrap">
              {filteredWorkflows.length} result{filteredWorkflows.length === 1 ? '' : 's'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 ml-auto">
          <Button
            size="sm"
            className="h-8 gap-1.5 glow-primary"
            onClick={() => setTemplateDialogOpen(true)}
          >
            <Plus className="size-3.5" />
            New Workflow
          </Button>
        </div>
      </motion.div>

      {/* Bulk action bar */}
      <AnimatePresenceBulkBar
        visible={selected.size > 0}
        count={selected.size}
        onDelete={handleBulkDelete}
        onClear={() => setSelected(new Set())}
      />

      {/* 4 Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 grid-rows-1 gap-4">
        {liveStatCards.map((stat) => {
          const Icon = stat.icon
          return (
            <motion.div key={stat.title} variants={itemVariants}>
              <Card className="gradient-border relative overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/5 group h-full">
                <div className="absolute inset-0 bg-radial-fade opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
                <CardContent className="p-5 relative min-h-[110px]">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <div className={`flex size-8 items-center justify-center rounded-lg border ${stat.iconBg}`}>
                        <Icon className={`size-4 ${stat.iconColor}`} />
                      </div>
                      <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                        {stat.title}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-end justify-between">
                    <div>
                      <div className="text-3xl font-bold tracking-tight tabular-nums">
                        {stat.value}
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-1">{stat.description}</p>
                    </div>
                    <Sparkline data={stat.spark} width={72} height={32} color={stat.sparkColor} />
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )
        })}
      </div>

      {/* Workflow Templates Dialog — opened by "New Workflow" button */}
      <Dialog open={templateDialogOpen} onOpenChange={setTemplateDialogOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="size-4 text-primary" />
              Workflow Templates
            </DialogTitle>
            <DialogDescription>
              Start from a pre-configured template or create a custom workflow from scratch.
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="flex-1 min-h-0 overflow-hidden -mx-6 px-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pb-2">
              {/* Custom Workflow card */}
              <button
                type="button"
                className="border-2 border-dashed border-border rounded-lg p-3 flex flex-col gap-2 items-center justify-center text-center hover:border-primary/50 hover:bg-primary/5 transition-colors min-h-[120px] group cursor-pointer"
                onClick={() => {
                  setTemplateDialogOpen(false)
                  openModal('workflow')
                }}
              >
                <div className="size-10 rounded-lg border-2 border-dashed border-primary/30 bg-primary/5 flex items-center justify-center group-hover:border-primary/50 group-hover:bg-primary/10 transition-colors">
                  <Plus className="size-5 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-semibold">Custom Workflow</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">Start from scratch</p>
                </div>
              </button>
              {/* Template cards */}
              {workflowTemplates.map((tpl) => {
                const Icon = tpl.icon
                const trigger = triggerConfig[tpl.trigger]
                const TriggerIcon = trigger.icon
                return (
                  <div
                    key={tpl.id}
                    className="gradient-border hover-lift-glow group relative overflow-hidden rounded-lg p-3 flex flex-col gap-2 h-full"
                  >
                    <div className="flex items-start justify-between">
                      <div
                        className={`flex size-10 items-center justify-center rounded-lg border ${trigger.iconBg} transition-transform duration-300 group-hover:scale-110`}
                      >
                        <Icon className={`size-5 ${trigger.iconColor}`} />
                      </div>
                      <Badge
                        variant="outline"
                        className={`gap-1 ${trigger.badgeBg} ${trigger.badgeText} ${trigger.badgeBorder} text-[9px] capitalize`}
                      >
                        <TriggerIcon className="size-2.5" />
                        {trigger.label}
                      </Badge>
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-semibold">{tpl.name}</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                        {tpl.desc}
                      </p>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-border/40">
                      <span className="text-[10px] text-muted-foreground tabular-nums">
                        {tpl.steps} steps ·{' '}
                        <span className="font-mono">{tpl.triggerDetail}</span>
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-[11px] gap-1 opacity-100 sm:opacity-0 sm:translate-y-1 sm:group-hover:opacity-100 sm:group-hover:translate-y-0 transition-all duration-300"
                        onClick={() => {
                          setTemplateDialogOpen(false)
                          applyTemplate(tpl)
                        }}
                      >
                        <Plus className="size-3" />
                        Use Template
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>

      {/* Quick filter chips — trigger + status, with clear button */}
      {workflows.length > 0 && (
        <motion.div
          variants={containerVariants}
          initial="hidden"
          animate="show"
          className="space-y-2"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mr-1">
              Trigger
            </span>
            {triggerChips.map((t) => {
              const count =
                t.key === 'all'
                  ? workflows.length
                  : workflows.filter((w) => w.trigger === t.key).length
              const isActive = activeTriggerFilter === t.key
              return (
                <motion.div key={t.key} variants={itemVariants}>
                  <button
                    type="button"
                    onClick={() => handleTriggerChip(t.key)}
                    aria-pressed={isActive}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[11px] font-medium transition-colors ${
                      isActive
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground'
                    }`}
                  >
                    {t.label}
                    <span className="tabular-nums opacity-80">({count})</span>
                  </button>
                </motion.div>
              )
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mr-1">
              Status
            </span>
            {statusChips.map((s) => {
              const count =
                s.key === 'all'
                  ? workflows.length
                  : workflows.filter((w) => w.status === s.key).length
              const isActive = activeStatusFilter === s.key
              return (
                <motion.div key={s.key} variants={itemVariants}>
                  <button
                    type="button"
                    onClick={() => handleStatusChip(s.key)}
                    aria-pressed={isActive}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[11px] font-medium transition-colors ${
                      isActive
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground'
                    }`}
                  >
                    {s.label}
                    <span className="tabular-nums opacity-80">({count})</span>
                  </button>
                </motion.div>
              )
            })}
            {hasActiveChipFilters && (
              <motion.div variants={itemVariants}>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 ml-auto text-[11px] gap-1 text-muted-foreground hover:text-foreground px-2"
                  onClick={clearChipFilters}
                >
                  <X className="size-3" />
                  Clear
                </Button>
              </motion.div>
            )}
          </div>
        </motion.div>
      )}

      {/* Workflows Table (full width) — when no workflows exist, render the rich
          onboarding Card instead of the table. */}
      {workflows.length === 0 ? (
        <motion.div variants={itemVariants}>
          <Card className="gradient-border accent-bar-top overflow-hidden">
            <CardContent className="p-0">
              <div className="grid grid-cols-1 lg:grid-cols-5 gap-0">
                {/* Left: Illustration zone (2/5 width on desktop) */}
                <div className="relative bg-primary/5 lg:col-span-2 p-8 flex items-center justify-center min-h-[260px] overflow-hidden">
                  <GitBranch className="size-16 text-primary/30" strokeWidth={1.5} />
                  {/* Floating mini-icon chips */}
                  <motion.div
                    animate={{ y: [0, -4, 0] }}
                    transition={{ duration: 3, repeat: Infinity, delay: 0, ease: [0.22, 1, 0.36, 1] as const }}
                    className="absolute top-6 left-6 size-8 rounded-lg bg-background border border-border shadow-sm flex items-center justify-center"
                  >
                    <Mail className="size-4 text-primary" />
                  </motion.div>
                  <motion.div
                    animate={{ y: [0, -4, 0] }}
                    transition={{ duration: 3, repeat: Infinity, delay: 0.6, ease: [0.22, 1, 0.36, 1] as const }}
                    className="absolute top-8 right-8 size-8 rounded-lg bg-background border border-border shadow-sm flex items-center justify-center"
                  >
                    <Bell className="size-4 text-primary" />
                  </motion.div>
                  <motion.div
                    animate={{ y: [0, -4, 0] }}
                    transition={{ duration: 3, repeat: Infinity, delay: 1.2, ease: [0.22, 1, 0.36, 1] as const }}
                    className="absolute bottom-8 right-10 size-8 rounded-lg bg-background border border-border shadow-sm flex items-center justify-center"
                  >
                    <Database className="size-4 text-primary" />
                  </motion.div>
                </div>
                {/* Right: Onboarding content (3/5 width on desktop) */}
                <div className="lg:col-span-3 p-6 lg:p-8 flex flex-col gap-4">
                  <div>
                    <h3 className="text-lg font-semibold tracking-tight">Get started with workflows</h3>
                    <p className="text-xs text-muted-foreground leading-relaxed mt-1.5">
                      Automate repetitive tasks, schedule reports, and respond to events in real-time. Most teams set up their first workflow in under 5 minutes.
                    </p>
                  </div>
                  {/* 4-step onboarding checklist */}
                  <div className="space-y-2.5">
                    {/* Step 1: completed */}
                    <div className="flex items-start gap-3">
                      <div className="size-6 rounded-full border-2 border-state-ok bg-state-ok/10 text-state-ok flex items-center justify-center shrink-0">
                        <CheckCircle2 className="size-3.5" />
                      </div>
                      <div className="pt-0.5">
                        <p className="text-xs font-medium">Connect a channel</p>
                        <p className="text-[10px] text-muted-foreground">Link a messaging or comms channel</p>
                      </div>
                    </div>
                    {/* Step 2: completed */}
                    <div className="flex items-start gap-3">
                      <div className="size-6 rounded-full border-2 border-state-ok bg-state-ok/10 text-state-ok flex items-center justify-center shrink-0">
                        <CheckCircle2 className="size-3.5" />
                      </div>
                      <div className="pt-0.5">
                        <p className="text-xs font-medium">Add a knowledge entity</p>
                        <p className="text-[10px] text-muted-foreground">Upload a doc or define an entity</p>
                      </div>
                    </div>
                    {/* Step 3: current */}
                    <div className="flex items-start gap-3">
                      <div className="size-6 rounded-full border-2 border-primary bg-primary/10 text-primary flex items-center justify-center text-[11px] font-semibold tabular-nums shrink-0">
                        3
                      </div>
                      <div className="pt-0.5">
                        <p className="text-xs font-medium">Create your first workflow</p>
                        <p className="text-[10px] text-muted-foreground">Start from scratch or use a template</p>
                      </div>
                    </div>
                    {/* Step 4: pending */}
                    <div className="flex items-start gap-3">
                      <div className="size-6 rounded-full border-2 border-border text-muted-foreground flex items-center justify-center text-[11px] font-semibold tabular-nums shrink-0">
                        4
                      </div>
                      <div className="pt-0.5">
                        <p className="text-xs font-medium text-muted-foreground">Run and monitor</p>
                        <p className="text-[10px] text-muted-foreground">Execute and review the run timeline</p>
                      </div>
                    </div>
                  </div>
                  {/* CTA buttons */}
                  <div className="flex items-center gap-2 mt-1">
                    <Button
                      size="sm"
                      className="h-8 gap-1.5 glow-primary"
                      onClick={() => setTemplateDialogOpen(true)}
                    >
                      <Plus className="size-3.5" />
                      New Workflow
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1.5"
                      onClick={() => setTemplateDialogOpen(true)}
                    >
                      <Sparkles className="size-3.5" />
                      Browse Templates
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      ) : (
        <motion.div variants={itemVariants}>
          <Card className="h-full">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <WorkflowIcon className="size-4 text-primary" />
                    All Workflows
                  </CardTitle>
                  <CardDescription className="text-xs mt-0.5">
                    Configured automation pipelines and their last run status
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="secondary" className="text-[10px] tabular-nums">
                    {filteredWorkflows.length} of {workflows.length}
                  </Badge>
                  <ImportMenu
                    entityType="workflow"
                    onImport={(items) => {
                      items.forEach((raw, idx) => {
                        createWorkflowMutation.mutate({
                          name: String(raw.name ?? `Imported Workflow ${idx + 1}`),
                          trigger: (['scheduled', 'webhook', 'task'].includes(raw.trigger) ? raw.trigger : 'scheduled') as 'scheduled' | 'webhook' | 'task',
                          triggerDetail: String(raw.triggerDetail ?? raw.trigger_detail ?? ''),
                          description: raw.description ? String(raw.description) : undefined,
                          steps: typeof raw.steps === 'number' ? raw.steps : 1,
                          lastRun: String(raw.lastRun ?? raw.last_run ?? 'Never'),
                          status: (['success', 'failed', 'pending'].includes(raw.status) ? raw.status : 'pending') as 'success' | 'failed' | 'pending',
                        })
                      })
                      toast.success(`Imported ${items.length} workflow${items.length === 1 ? '' : 's'}`)
                    }}
                  />
                  <ExportMenu
                    filename="workflows"
                    data={workflows}
                    entityLabel="workflows"
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {filteredWorkflows.length === 0 ? (
                <EmptyState
                  icon={GitBranch}
                  title="No workflows match your filter"
                  description="Try adjusting your search or filter criteria"
                />
              ) : (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent border-border">
                    <TableHead className="w-[28px] py-2" aria-label="Drag handle" />
                    <TableHead className="w-[36px] py-2">
                      <Checkbox
                        checked={allSelected}
                        onCheckedChange={toggleSelectAll}
                        aria-label="Select all workflows"
                      />
                    </TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider py-2">Workflow</TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider py-2">Trigger</TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider py-2">Steps</TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider py-2">Last Run</TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider py-2">Status</TableHead>
                    <TableHead className="text-[10px] uppercase tracking-wider py-2 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredWorkflows.map((wf) => {
                    const trigger = triggerConfig[wf.trigger as TriggerKey] || {
                      icon: ListChecks,
                      label: wf.trigger,
                      iconColor: 'text-muted-foreground',
                      iconBg: 'bg-muted',
                      badgeBg: 'bg-muted',
                      badgeText: 'text-muted-foreground',
                      badgeBorder: 'border-border',
                    }
                    const TriggerIcon = trigger.icon
                    const status = statusConfig[wf.status as StatusKey]
                    const StatusIcon = status.icon
                    const isFailed = wf.status === 'failed'
                    const isSelected = selected.has(wf.id)
                    const isRunning = running === wf.id

                    return (
                      <TableRow
                        key={wf.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, wf)}
                        onDragOver={(e) => handleDragOver(e, wf)}
                        onDragLeave={() => handleDragLeave(wf)}
                        onDrop={(e) => handleDrop(e, wf)}
                        onDragEnd={handleDragEnd}
                        className={`group relative transition-colors hover:bg-muted/40 ${
                          isFailed ? 'bg-state-error/[0.03]' : ''
                        } ${isSelected ? 'bg-primary/[0.04]' : ''} ${
                          dragId === wf.id
                            ? 'opacity-50 border-dashed border-primary/40'
                            : ''
                        } ${dragOverId === wf.id && dragId !== wf.id ? 'border-t-2 border-t-primary' : ''}`}
                      >
                        <TableCell className="py-3 w-[36px] pr-0">
                          <div className="drag-handle inline-flex size-6 items-center justify-center rounded-md text-muted-foreground/50 group-hover:text-muted-foreground group-hover:bg-muted/60 hover:!text-primary hover:!bg-primary/10">
                            <GripVertical className="size-4" aria-hidden="true" />
                          </div>
                        </TableCell>
                        <TableCell className="py-3 relative">
                          {/* Failed row red left accent */}
                          {isFailed && (
                            <span className="absolute -left-px top-1/2 -translate-y-1/2 h-7 w-0.5 rounded-r-full bg-state-error" />
                          )}
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={() => toggleSelect(wf.id)}
                            aria-label={`Select ${wf.name}`}
                          />
                        </TableCell>
                        <TableCell className="py-3">
                          <div className="flex items-center gap-2.5">
                            <div
                              className={`flex size-7 items-center justify-center rounded-md border ${trigger.iconBg} shrink-0`}
                            >
                              <TriggerIcon className={`size-3.5 ${trigger.iconColor}`} />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-medium truncate">{wf.name}</p>
                              <p className="text-[10px] text-muted-foreground font-mono truncate">
                                {wf.triggerDetail}
                              </p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="py-3">
                          <Badge
                            variant="outline"
                            className={`gap-1 ${trigger.badgeBg} ${trigger.badgeText} ${trigger.badgeBorder} text-[10px] capitalize`}
                          >
                            <TriggerIcon className="size-2.5" />
                            {trigger.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="py-3">
                          <StepDots steps={wf.steps} />
                        </TableCell>
                        <TableCell className="py-3">
                          <div className="flex items-center gap-1.5 text-muted-foreground">
                            <Timer className="size-3" />
                            <span className="text-[11px] tabular-nums">{wf.lastRun}</span>
                          </div>
                        </TableCell>
                        <TableCell className="py-3">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 ${status.bg} ${status.border}`}
                          >
                            <StatusIcon className={`size-3 ${status.text}`} />
                            <span className={`text-[10px] font-medium ${status.text}`}>
                              {status.label}
                            </span>
                          </span>
                        </TableCell>
                        <TableCell className="py-3 text-right">
                          <div className="flex items-center justify-end gap-0.5">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 text-primary hover:bg-primary/10 hover:text-primary"
                              onClick={() => handleRun(wf)}
                              disabled={isRunning}
                            >
                              {isRunning ? (
                                <Loader2 className="size-3.5 animate-spin" />
                              ) : (
                                <Play className="size-3.5" />
                              )}
                              <span className="sr-only">Run {wf.name}</span>
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 hover:bg-muted"
                              onClick={() => openModal('workflow', wf)}
                            >
                              <Pencil className="size-3.5" />
                              <span className="sr-only">Edit {wf.name}</span>
                            </Button>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-7 hover:bg-muted data-[state=open]:bg-muted"
                                >
                                  <MoreHorizontal className="size-3.5" />
                                  <span className="sr-only">More actions for {wf.name}</span>
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-44">
                                <DropdownMenuItem
                                  className="text-xs gap-2 cursor-pointer"
                                  onClick={() =>
                                    setExecutionDetail(String(wf.id), undefined)
                                  }
                                >
                                  <Eye className="size-3.5" />
                                  View details
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  className="text-xs gap-2 cursor-pointer"
                                  onClick={() => {
                                    openModal('workflow', { ...wf })
                                    toast.info(`Duplicating "${wf.name}"`, {
                                      description: 'Edit the copy and save to create a new workflow.',
                                    })
                                  }}
                                >
                                  <Copy className="size-3.5" />
                                  Duplicate
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  className="text-xs gap-2 cursor-pointer"
                                  onClick={() =>
                                    setExecutionDetail(String(wf.id), undefined)
                                  }
                                >
                                  <Activity className="size-3.5" />
                                  View runs
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  className="text-xs gap-2 cursor-pointer"
                                  onClick={() =>
                                    toast.warning(`Workflow "${wf.name}" disabled`, {
                                      description: 'It will no longer fire on its trigger.',
                                    })
                                  }
                                >
                                  <Power className="size-3.5" />
                                  Disable
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  className="text-xs gap-2 text-state-error focus:text-state-error cursor-pointer"
                                  onClick={() => handleDelete(wf)}
                                >
                                  <Trash2 className="size-3.5" />
                                  Delete
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
              )}
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* Execution History + Success Rate Donut (2-column) */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Execution History Timeline */}
        <motion.div variants={itemVariants} className="lg:col-span-3">
          <Card className="h-full overflow-hidden">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <Clock className="size-4 text-primary" />
                    Execution History
                  </CardTitle>
                  <CardDescription className="text-xs mt-0.5">
                    Recent workflow runs and their outcomes
                  </CardDescription>
                </div>
                <Badge variant="secondary" className="text-[10px] tabular-nums">
                  Last {executionHistory.length} runs
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              <ScrollArea className="max-h-[320px] pr-4">
                <motion.div variants={containerVariants} className="space-y-0">
                  {executionHistory.map((entry, idx) => {
                    const status = statusConfig[entry.status]
                    const StatusIcon = status.icon
                    const trigger = triggerConfig[entry.trigger]
                    const TriggerIcon = trigger.icon
                    const isLast = idx === executionHistory.length - 1
                    return (
                      <motion.button
                        key={entry.id}
                        variants={itemVariants}
                        type="button"
                        onClick={() =>
                          setExecutionDetail(
                            findWorkflowIdByName(entry.workflow),
                            String(entry.id),
                          )
                        }
                        className="relative flex w-full gap-3 pb-4 last:pb-0 text-left cursor-pointer rounded-md px-1.5 -mx-1.5 py-1 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                        aria-label={`View execution details for ${entry.workflow}`}
                      >
                        {/* Status dot + connecting line */}
                        <div className="relative flex flex-col items-center">
                          <span
                            className={`size-2.5 rounded-full ${status.dot} ring-4 ring-background shrink-0 z-10 mt-1`}
                          />
                          {!isLast && (
                            <span className="absolute top-3.5 bottom-0 w-px bg-border" />
                          )}
                        </div>

                        {/* Entry content */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0 flex-wrap">
                              <p className="text-xs font-medium truncate group-hover:text-primary">
                                {entry.workflow}
                              </p>
                              <Badge
                                variant="outline"
                                className={`gap-1 ${trigger.badgeBg} ${trigger.badgeText} ${trigger.badgeBorder} text-[9px] capitalize shrink-0`}
                              >
                                <TriggerIcon className="size-2" />
                                {trigger.label}
                              </Badge>
                            </div>
                            <span className="text-[10px] text-muted-foreground tabular-nums shrink-0">
                              {entry.time}
                            </span>
                          </div>
                          <p
                            className={`text-[11px] mt-1 flex items-center gap-1 ${status.text}`}
                          >
                            <StatusIcon className="size-2.5 shrink-0" />
                            {entry.desc}
                          </p>
                        </div>
                      </motion.button>
                    )
                  })}
                </motion.div>
              </ScrollArea>
            </CardContent>
          </Card>
        </motion.div>

        {/* Workflow Success Rate Donut */}
        <motion.div variants={itemVariants} className="lg:col-span-2">
          <Card className="h-full">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Activity className="size-4 text-primary" />
                Success Rate
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                Workflow execution outcomes
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="relative h-[180px] flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={liveSuccessData}
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={76}
                      paddingAngle={3}
                      dataKey="value"
                      stroke="none"
                      startAngle={90}
                      endAngle={-270}
                    >
                      {liveSuccessData.map((entry, i) => (
                        <Cell key={i} fill={entry.color} />
                      ))}
                    </Pie>
                    <RechartsTooltip content={<ChartTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-2xl font-bold tabular-nums text-gradient-primary">{successRate}%</span>
                  <span className="text-[10px] uppercase tracking-wider text-muted-foreground mt-0.5">
                    Success Rate
                  </span>
                </div>
              </div>
              <div className="space-y-2 mt-4">
                {liveSuccessData.map((entry) => (
                  <div
                    key={entry.name}
                    className="flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="size-2 rounded-full"
                        style={{ backgroundColor: entry.color }}
                      />
                      <span className="text-muted-foreground">{entry.name}</span>
                    </div>
                    <span className="font-semibold tabular-nums">{entry.value}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 pt-3 border-t border-border flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Clock className="size-3 text-muted-foreground" />
                  <span className="text-[10px] text-muted-foreground">Last 30 days</span>
                </div>
                <Badge variant="secondary" className="text-[10px] bg-state-ok/10 text-state-ok border border-state-ok/20 hover:bg-state-ok/10">
                  +12% vs prev
                </Badge>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* Workflow Execution Detail Drawer */}
      <WorkflowExecutionDrawer />
    </motion.div>
  )
}

// Bulk action bar (inline)
function AnimatePresenceBulkBar({
  visible,
  count,
  onDelete,
  onClear,
}: {
  visible: boolean
  count: number
  onDelete: () => void
  onClear: () => void
}) {
  return (
    <motion.div
      initial={false}
      animate={{
        height: visible ? 'auto' : 0,
        opacity: visible ? 1 : 0,
        marginTop: visible ? 0 : -8,
      }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="overflow-hidden"
    >
      <div className="flex items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/[0.04] px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs">
          <span className="size-1.5 rounded-full bg-primary" />
          <span className="font-medium">
            {count} workflow{count === 1 ? '' : 's'} selected
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-[11px] text-muted-foreground hover:text-foreground"
            onClick={onClear}
          >
            Clear
          </Button>
          <Button
            variant="destructive"
            size="sm"
            className="h-7 gap-1.5 text-[11px]"
            onClick={onDelete}
          >
            <Trash2 className="size-3" />
            Delete selected
          </Button>
        </div>
      </div>
    </motion.div>
  )
}
