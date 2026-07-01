'use client'

import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  CheckCircle2,
  AlertTriangle,
  Clock,
  SkipForward,
  Loader2,
  Play,
  Download,
  Mail,
  GitBranch,
  Filter,
  Brain,
  Database,
  Send,
  FileText,
  Webhook,
  ListTodo,
  Bell,
  Activity,
  Zap,
  Workflow as WorkflowIcon,
  Timer,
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
import { Card } from '@/components/ui/card'
import { useAdminStore, type WorkflowItem } from '@/lib/admin-store'
import { useWorkflows } from '@/lib/api/hooks'
import { exportToJson } from '@/lib/export-utils'
import {
  triggerConfig,
  statusConfig,
  executionHistory,
  type TriggerKey,
  type StatusKey,
} from '@/components/admin/area-workflows'

// ---------------------------------------------------------------------------
// Execution step model + status config
// ---------------------------------------------------------------------------
export type ExecutionStepStatus =
  | 'success'
  | 'failed'
  | 'pending'
  | 'skipped'
  | 'running'

export interface ExecutionStep {
  name: string
  status: ExecutionStepStatus
  durationMs: number
  startedAt: string // relative offset within the run (e.g. "+0.0s")
  tokensUsed: number
  output?: string
  icon: React.ElementType
}

const executionStatusConfig: Record<
  ExecutionStepStatus,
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
    icon: AlertTriangle,
    label: 'Failed',
    text: 'text-state-error',
    bg: 'bg-state-error/10',
    border: 'border-state-error/20',
    dot: 'bg-state-error',
  },
  pending: {
    icon: Clock,
    label: 'Pending',
    text: 'text-state-warn',
    bg: 'bg-state-warn/10',
    border: 'border-state-warn/20',
    dot: 'bg-state-warn',
  },
  skipped: {
    icon: SkipForward,
    label: 'Skipped',
    text: 'text-muted-foreground',
    bg: 'bg-muted',
    border: 'border-border',
    dot: 'bg-muted-foreground/40',
  },
  running: {
    icon: Loader2,
    label: 'Running',
    text: 'text-state-info',
    bg: 'bg-state-info/10',
    border: 'border-state-info/20',
    dot: 'bg-state-info',
  },
}

// ---------------------------------------------------------------------------
// Deterministic execution steps per workflow name.
//
// Each entry is keyed by the workflow NAME (string) — that's the only stable
// identifier we have when a user clicks an Execution History entry (those
// records reference workflows by name, not by id). The same lookup works when
// opening the drawer from a workflow's "View runs" / "View details" dropdown
// action because the workflow row carries a `name` field too.
//
// Steps deliberately mix statuses (mostly success, with a sprinkle of
// skipped / failed / running / pending) so the timeline reads as a realistic
// execution trace rather than a uniform list. The statuses here are
// display-only — they are NOT recomputed from the workflow's overall status.
// ---------------------------------------------------------------------------
const STEP_TEMPLATES = {
  trigger: (icon: React.ElementType, label: string): ExecutionStep => ({
    name: label,
    status: 'success',
    durationMs: 80,
    startedAt: '+0.0s',
    tokensUsed: 0,
    output: 'Trigger received and validated',
    icon,
  }),
  fetch: (label = 'Fetch source data'): ExecutionStep => ({
    name: label,
    status: 'success',
    durationMs: 340,
    startedAt: '+0.1s',
    tokensUsed: 0,
    output: '42 records retrieved from store',
    icon: Database,
  }),
  filter: (label = 'Filter & deduplicate'): ExecutionStep => ({
    name: label,
    status: 'success',
    durationMs: 120,
    startedAt: '+0.5s',
    tokensUsed: 0,
    output: '8 duplicates removed',
    icon: Filter,
  }),
  llm: (label = 'Generate LLM response'): ExecutionStep => ({
    name: label,
    status: 'success',
    durationMs: 1180,
    startedAt: '+0.7s',
    tokensUsed: 1840,
    output: 'Response rendered (1,840 tokens)',
    icon: Brain,
  }),
  send: (label = 'Deliver notification'): ExecutionStep => ({
    name: label,
    status: 'success',
    durationMs: 260,
    startedAt: '+1.9s',
    tokensUsed: 0,
    output: 'Notification dispatched to 3 channels',
    icon: Send,
  }),
  log: (label = 'Persist audit record'): ExecutionStep => ({
    name: label,
    status: 'success',
    durationMs: 90,
    startedAt: '+2.2s',
    tokensUsed: 0,
    output: 'Audit entry written',
    icon: FileText,
  }),
  cleanup: (label = 'Release resources'): ExecutionStep => ({
    name: label,
    status: 'skipped',
    durationMs: 0,
    startedAt: '+2.3s',
    tokensUsed: 0,
    output: 'No-op — nothing to release',
    icon: SkipForward,
  }),
  finalize: (label = 'Finalize'): ExecutionStep => ({
    name: label,
    status: 'success',
    durationMs: 60,
    startedAt: '+2.3s',
    tokensUsed: 0,
    output: 'Run marked complete',
    icon: CheckCircle2,
  }),
}

export const workflowExecutionSteps: Record<string, ExecutionStep[]> = {
  'Daily Report': [
    STEP_TEMPLATES.trigger(GitBranch, 'Scheduled trigger fired'),
    STEP_TEMPLATES.fetch('Fetch 24-hour activity'),
    STEP_TEMPLATES.filter('Filter actionable events'),
    {
      ...STEP_TEMPLATES.llm('Summarize activity'),
      output: 'Digest drafted — 1,840 tokens',
    },
    {
      name: 'Render email template',
      status: 'success',
      durationMs: 210,
      startedAt: '+1.9s',
      tokensUsed: 0,
      output: 'HTML email rendered',
      icon: Mail,
    },
    STEP_TEMPLATES.send('Send digest email'),
    STEP_TEMPLATES.log('Log delivery receipt'),
    STEP_TEMPLATES.cleanup('Cleanup scratch files'),
  ],
  'Support Escalation': [
    STEP_TEMPLATES.trigger(Webhook, 'Webhook POST received'),
    {
      name: 'Validate payload signature',
      status: 'success',
      durationMs: 95,
      startedAt: '+0.1s',
      tokensUsed: 0,
      output: 'HMAC verified',
      icon: Filter,
    },
    {
      name: 'Classify urgency tier',
      status: 'success',
      durationMs: 540,
      startedAt: '+0.2s',
      tokensUsed: 720,
      output: 'Classified as P1 — high urgency',
      icon: Brain,
    },
    {
      name: 'Route to on-call team',
      status: 'success',
      durationMs: 180,
      startedAt: '+0.8s',
      tokensUsed: 0,
      output: 'Routed to #incidents channel',
      icon: Send,
    },
    {
      name: 'Notify on-call engineer',
      status: 'failed',
      durationMs: 5000,
      startedAt: '+1.0s',
      tokensUsed: 0,
      output: 'PagerDuty API timeout after 5s',
      icon: AlertTriangle,
    },
    {
      name: 'Update ticket status',
      status: 'skipped',
      durationMs: 0,
      startedAt: '+6.0s',
      tokensUsed: 0,
      output: 'Skipped — dependent on prior step',
      icon: SkipForward,
    },
    {
      name: 'Send confirmation reply',
      status: 'skipped',
      durationMs: 0,
      startedAt: '+6.0s',
      tokensUsed: 0,
      output: 'Skipped — dependent on prior step',
      icon: SkipForward,
    },
    STEP_TEMPLATES.log('Log failure context'),
  ],
  'New User Onboarding': [
    STEP_TEMPLATES.trigger(ListTodo, 'User created event received'),
    {
      name: 'Send welcome email',
      status: 'success',
      durationMs: 320,
      startedAt: '+0.1s',
      tokensUsed: 0,
      output: 'Welcome email queued',
      icon: Mail,
    },
    {
      name: 'Provision workspace',
      status: 'success',
      durationMs: 890,
      startedAt: '+0.4s',
      tokensUsed: 0,
      output: 'Workspace ready',
      icon: Database,
    },
    {
      name: 'Assign default role',
      status: 'success',
      durationMs: 110,
      startedAt: '+1.3s',
      tokensUsed: 0,
      output: 'Role "member" assigned',
      icon: Filter,
    },
    {
      name: 'Schedule follow-up',
      status: 'success',
      durationMs: 240,
      startedAt: '+1.4s',
      tokensUsed: 0,
      output: 'Follow-up scheduled for +3d',
      icon: Clock,
    },
    STEP_TEMPLATES.send('Notify account admin'),
    STEP_TEMPLATES.cleanup('Cleanup temp tokens'),
    STEP_TEMPLATES.finalize('Finalize onboarding'),
  ],
  'Weekly Analytics': [
    STEP_TEMPLATES.trigger(GitBranch, 'Scheduled trigger fired'),
    {
      name: 'Aggregate 7-day metrics',
      status: 'success',
      durationMs: 1240,
      startedAt: '+0.1s',
      tokensUsed: 0,
      output: 'Aggregated 12,847 events',
      icon: Database,
    },
    {
      name: 'Generate chart series',
      status: 'success',
      durationMs: 410,
      startedAt: '+1.4s',
      tokensUsed: 0,
      output: '14 chart series rendered',
      icon: Activity,
    },
    {
      name: 'Build PDF report',
      status: 'success',
      durationMs: 680,
      startedAt: '+1.8s',
      tokensUsed: 0,
      output: 'analytics-weekly.pdf generated',
      icon: FileText,
    },
    STEP_TEMPLATES.send('Email report to stakeholders'),
    STEP_TEMPLATES.log('Persist report metadata'),
    STEP_TEMPLATES.cleanup('Archive intermediate files'),
    STEP_TEMPLATES.finalize('Finalize report'),
    STEP_TEMPLATES.finalize('Finalize run'),
  ],
  'Alert Pipeline': [
    STEP_TEMPLATES.trigger(Webhook, 'Webhook POST received'),
    {
      name: 'Validate alert payload',
      status: 'success',
      durationMs: 90,
      startedAt: '+0.1s',
      tokensUsed: 0,
      output: 'Payload schema valid',
      icon: Filter,
    },
    {
      name: 'Lookup affected resource',
      status: 'success',
      durationMs: 280,
      startedAt: '+0.2s',
      tokensUsed: 0,
      output: 'Resource: api-gateway-prod',
      icon: Database,
    },
    {
      name: 'Determine severity',
      status: 'success',
      durationMs: 720,
      startedAt: '+0.5s',
      tokensUsed: 980,
      output: 'Severity: SEV-2 (major)',
      icon: Brain,
    },
    STEP_TEMPLATES.send('Notify responders'),
    {
      name: 'Create incident ticket',
      status: 'success',
      durationMs: 410,
      startedAt: '+1.4s',
      tokensUsed: 0,
      output: 'INC-4821 created',
      icon: FileText,
    },
    {
      name: 'Update public status page',
      status: 'success',
      durationMs: 220,
      startedAt: '+1.8s',
      tokensUsed: 0,
      output: 'Status page reflects "investigating"',
      icon: Send,
    },
    STEP_TEMPLATES.finalize('Finalize alert run'),
  ],
  'Multi-step Pipeline': [
    STEP_TEMPLATES.trigger(ListTodo, 'Manual trigger received'),
    { ...STEP_TEMPLATES.filter('Stage 1: Validate input'), output: 'Schema OK' },
    {
      name: 'Stage 2: Enrich context',
      status: 'success',
      durationMs: 380,
      startedAt: '+0.7s',
      tokensUsed: 0,
      output: 'Joined 4 lookup tables',
      icon: Database,
    },
    STEP_TEMPLATES.llm('Stage 3: Transform payload'),
    {
      name: 'Stage 4: Classify intent',
      status: 'success',
      durationMs: 540,
      startedAt: '+2.0s',
      tokensUsed: 1240,
      output: 'Intent: support_request',
      icon: Brain,
    },
    STEP_TEMPLATES.send('Stage 5: Route to handler'),
    STEP_TEMPLATES.log('Stage 6: Persist trace'),
    STEP_TEMPLATES.cleanup('Stage 7: Release locks'),
    STEP_TEMPLATES.finalize('Finalize pipeline'),
  ],
  'Webhook Handler': [
    STEP_TEMPLATES.trigger(Webhook, 'Webhook POST received'),
    STEP_TEMPLATES.filter('Validate payload'),
    {
      name: 'Lookup entity',
      status: 'success',
      durationMs: 220,
      startedAt: '+0.3s',
      tokensUsed: 0,
      output: 'Entity resolved',
      icon: Database,
    },
    STEP_TEMPLATES.llm('Generate response'),
    STEP_TEMPLATES.send('Reply to sender'),
    STEP_TEMPLATES.log('Log webhook receipt'),
    STEP_TEMPLATES.cleanup('Cleanup'),
    STEP_TEMPLATES.finalize('Finalize'),
  ],
  'Email Summary': [
    STEP_TEMPLATES.trigger(Mail, 'Email trigger received'),
    STEP_TEMPLATES.fetch('Fetch thread messages'),
    STEP_TEMPLATES.filter('Filter attachments'),
    STEP_TEMPLATES.llm('Summarize thread'),
    {
      name: 'Format reply',
      status: 'success',
      durationMs: 180,
      startedAt: '+1.9s',
      tokensUsed: 0,
      output: 'Reply formatted',
      icon: FileText,
    },
    STEP_TEMPLATES.send('Send summary reply'),
    STEP_TEMPLATES.log('Persist summary'),
    STEP_TEMPLATES.cleanup('Cleanup'),
  ],
  'Notification Blast': [
    STEP_TEMPLATES.trigger(Bell, 'Manual trigger received'),
    STEP_TEMPLATES.filter('Resolve recipient list'),
    STEP_TEMPLATES.send('Broadcast to all channels'),
    STEP_TEMPLATES.log('Log delivery results'),
    STEP_TEMPLATES.cleanup('Cleanup'),
  ],
  'Data Sync': [
    STEP_TEMPLATES.trigger(Database, 'Scheduled trigger fired'),
    STEP_TEMPLATES.fetch('Fetch remote changes'),
    STEP_TEMPLATES.filter('Diff against local store'),
    {
      name: 'Apply updates',
      status: 'success',
      durationMs: 880,
      startedAt: '+0.7s',
      tokensUsed: 0,
      output: '47 records updated, 3 inserted',
      icon: Database,
    },
    STEP_TEMPLATES.log('Log sync result'),
    STEP_TEMPLATES.cleanup('Release sync lock'),
  ],
  'Weekly Report': [
    STEP_TEMPLATES.trigger(FileText, 'Scheduled trigger fired'),
    STEP_TEMPLATES.fetch('Aggregate weekly metrics'),
    STEP_TEMPLATES.llm('Generate narrative summary'),
    {
      name: 'Format PDF',
      status: 'success',
      durationMs: 540,
      startedAt: '+1.8s',
      tokensUsed: 0,
      output: 'weekly-report.pdf rendered',
      icon: FileText,
    },
    STEP_TEMPLATES.send('Email to leadership'),
    STEP_TEMPLATES.log('Log report dispatch'),
    STEP_TEMPLATES.cleanup('Archive build artifacts'),
  ],
  Daily: [
    STEP_TEMPLATES.trigger(GitBranch, 'Scheduled trigger fired'),
    STEP_TEMPLATES.fetch('Fetch source data'),
    STEP_TEMPLATES.llm('Generate summary'),
    STEP_TEMPLATES.send('Deliver notification'),
    STEP_TEMPLATES.log('Persist audit record'),
    STEP_TEMPLATES.cleanup('Release resources'),
  ],
  default: [
    STEP_TEMPLATES.trigger(GitBranch, 'Trigger received'),
    STEP_TEMPLATES.fetch('Fetch source data'),
    STEP_TEMPLATES.filter('Filter & validate'),
    STEP_TEMPLATES.llm('Process with LLM'),
    STEP_TEMPLATES.send('Deliver result'),
    STEP_TEMPLATES.log('Persist audit record'),
    STEP_TEMPLATES.cleanup('Release resources'),
    STEP_TEMPLATES.finalize('Finalize'),
  ],
}

function resolveSteps(name: string | undefined): ExecutionStep[] {
  if (!name) return workflowExecutionSteps.default
  // Try exact match first, then prefix match (e.g. "Daily Report" matches "Daily")
  if (workflowExecutionSteps[name]) return workflowExecutionSteps[name]
  const key = Object.keys(workflowExecutionSteps).find(
    (k) => k !== 'default' && name.toLowerCase().includes(k.toLowerCase()),
  )
  return key ? workflowExecutionSteps[key] : workflowExecutionSteps.default
}

// ---------------------------------------------------------------------------
// Mini stat card
// ---------------------------------------------------------------------------
function MiniStatCard({
  icon: Icon,
  iconBg,
  iconColor,
  value,
  label,
}: {
  icon: React.ElementType
  iconBg: string
  iconColor: string
  value: string | number
  label: string
}) {
  return (
    <div className="rounded-lg border border-border/60 bg-card/40 p-2.5">
      <div className="flex items-center gap-1.5">
        <div
          className={`flex size-7 shrink-0 items-center justify-center rounded-md border ${iconBg}`}
        >
          <Icon className={`size-3.5 ${iconColor}`} />
        </div>
        <span className="text-base font-semibold tabular-nums leading-none">
          {value}
        </span>
      </div>
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-1.5">
        {label}
      </p>
    </div>
  )
}

// ---------------------------------------------------------------------------
// WorkflowExecutionDrawer
// ---------------------------------------------------------------------------
export function WorkflowExecutionDrawer() {
  const open = useAdminStore((s) => s.executionDetailOpen)
  const setOpen = useAdminStore((s) => s.setExecutionDetailOpen)
  const workflowId = useAdminStore((s) => s.executionDetailWorkflowId)
  const historyId = useAdminStore((s) => s.executionDetailHistoryId)
  const { data: workflows = [] } = useWorkflows()

  // Resolve the workflow from the store. We accept two forms of workflowId:
  //   1. The numeric id as a string (e.g. "1") — matched against w.id
  //   2. The workflow name itself (fallback when a history entry references a
  //      workflow that isn't seeded in the store) — matched against w.name
  // If neither matches, `workflow` stays null and the drawer falls back to the
  // history entry for all display fields (name, trigger, status, last run).
  const workflow: WorkflowItem | null = useMemo(() => {
    if (!workflowId) return null
    return (
      workflows.find((w) => String(w.id) === workflowId) ??
      workflows.find((w) => w.name === workflowId) ??
      null
    )
  }, [workflowId, workflows])

  // Resolve the matching history entry (if any) — used to display the run's
  // timestamp + outcome. History ids are numbers stored as strings.
  const historyEntry = useMemo(() => {
    if (!historyId) return null
    return executionHistory.find((h) => String(h.id) === historyId) ?? null
  }, [historyId])

  // Steps come from the deterministic constant, keyed by workflow name. When
  // the drawer is opened from a history entry, the history entry carries the
  // workflow name; otherwise we use the workflow's own name.
  const steps = useMemo<ExecutionStep[]>(() => {
    const name = historyEntry?.workflow ?? workflow?.name
    return resolveSteps(name)
  }, [workflow, historyEntry])

  // Header status: prefer the history entry's status (most-recent run), then
  // fall back to the workflow's stored status. The badge uses the existing
  // statusConfig (success/failed/pending) so colors match the rest of the UI.
  const headerStatus: StatusKey =
    (historyEntry?.status as StatusKey | undefined) ??
    (workflow?.status as StatusKey | undefined) ??
    'success'

  const triggerKey: TriggerKey =
    (historyEntry?.trigger as TriggerKey | undefined) ??
    (workflow?.trigger as TriggerKey | undefined) ??
    'scheduled'

  const trigger = triggerConfig[triggerKey]
  const TriggerIcon = trigger.icon
  const status = statusConfig[headerStatus]
  const StatusIcon = status.icon

  // Aggregate stats from the steps array.
  const stepsTotal = steps.length
  const stepsCompleted = steps.filter((s) => s.status === 'success').length
  const totalDurationMs = steps.reduce((sum, s) => sum + s.durationMs, 0)
  const totalTokens = steps.reduce((sum, s) => sum + s.tokensUsed, 0)

  const displayName = workflow?.name ?? historyEntry?.workflow ?? 'Workflow'
  const lastRunLabel = historyEntry?.time ?? workflow?.lastRun ?? 'Never'
  // Duration label: when coming from a history entry, the description already
  // carries a human-friendly duration; otherwise compute from the step sum.
  const durationLabel = historyEntry?.desc ?? `${(totalDurationMs / 1000).toFixed(1)}s total`

  const handleRerun = () => {
    toast.success('Workflow re-run started', {
      description: 'Steps are executing in the background.',
    })
    setOpen(false)
  }

  const handleExport = () => {
    const payload = {
      workflow: displayName,
      workflowId,
      historyId: historyId ?? null,
      trigger: triggerKey,
      status: headerStatus,
      lastRun: lastRunLabel,
      duration: durationLabel,
      stats: {
        stepsTotal,
        stepsCompleted,
        totalDurationMs,
        totalTokens,
      },
      steps: steps.map((s) => ({
        name: s.name,
        status: s.status,
        durationMs: s.durationMs,
        startedAt: s.startedAt,
        tokensUsed: s.tokensUsed,
        output: s.output ?? null,
      })),
      exportedAt: new Date().toISOString(),
    }
    exportToJson(
      `workflow-execution-${displayName.toLowerCase().replace(/\s+/g, '-')}`,
      payload,
    )
    toast.success('Execution log exported', {
      description: `${stepsTotal} steps saved as JSON.`,
    })
  }

  return (
    <Sheet open={open} onOpenChange={(v) => !v && setOpen(false)}>
      <SheetContent
        side="right"
        className="w-[92vw] sm:max-w-xl p-0 gap-0 border-border/60 bg-popover/95 backdrop-blur-xl flex flex-col"
      >
        {/* Gradient top accent bar (matches audit-log-panel pattern) */}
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

        {/* Header */}
        <SheetHeader className="relative px-4 pt-4 pb-3 border-b border-border/60 shrink-0">
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 shadow-[inset_0_0_12px_-4px_oklch(0.7_0.24_41/0.5)]">
              <TriggerIcon className="size-4 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <SheetTitle className="text-lg font-semibold tracking-tight truncate">
                {displayName}
              </SheetTitle>
              <SheetDescription className="text-[11px] text-muted-foreground flex items-center gap-1.5 flex-wrap mt-0.5">
                <span className="inline-flex items-center gap-1">
                  <TriggerIcon className="size-2.5" />
                  {trigger.label}
                </span>
                <span className="text-muted-foreground/40">·</span>
                <span className="inline-flex items-center gap-1">
                  <StatusIcon className={`size-2.5 ${status.text}`} />
                  <span className={status.text}>{status.label}</span>
                </span>
                <span className="text-muted-foreground/40">·</span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Timer className="size-2.5" />
                  {lastRunLabel}
                </span>
              </SheetDescription>
            </div>
            <Badge
              variant="outline"
              className={`gap-1 ${status.bg} ${status.border} ${status.text} text-[9px] uppercase tracking-wider shrink-0`}
            >
              <StatusIcon className="size-2.5" />
              {status.label}
            </Badge>
          </div>
        </SheetHeader>

        {/* Stats row */}
        <div className="px-4 py-3 border-b border-border/60 shrink-0">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <MiniStatCard
              icon={ListTodo}
              iconBg="bg-primary/10 border-primary/20"
              iconColor="text-primary"
              value={stepsTotal}
              label="Steps Total"
            />
            <MiniStatCard
              icon={CheckCircle2}
              iconBg="bg-state-ok/10 border-state-ok/20"
              iconColor="text-state-ok"
              value={stepsCompleted}
              label="Steps Completed"
            />
            <MiniStatCard
              icon={Clock}
              iconBg="bg-state-info/10 border-state-info/20"
              iconColor="text-state-info"
              value={totalDurationMs.toLocaleString()}
              label="Duration (ms)"
            />
            <MiniStatCard
              icon={Zap}
              iconBg="bg-state-warn/10 border-state-warn/20"
              iconColor="text-state-warn"
              value={totalTokens.toLocaleString()}
              label="Tokens Used"
            />
          </div>
          <p className="text-[10px] text-muted-foreground mt-2 tabular-nums">
            {durationLabel}
          </p>
        </div>

        {/* Timeline body */}
        <div className="relative flex-1 min-h-0">
          <ScrollArea className="h-full max-h-[calc(100vh-280px)]">
            <div className="px-4 py-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <WorkflowIcon className="size-3.5 text-primary" />
                  Execution Steps
                </h3>
                <span className="text-[10px] text-muted-foreground tabular-nums">
                  {stepsCompleted}/{stepsTotal} completed
                </span>
              </div>
              <div className="space-y-0">
                {steps.map((step, idx) => {
                  const conf = executionStatusConfig[step.status]
                  const StepIcon = step.icon
                  const StatusIconConf = conf.icon
                  const isLast = idx === steps.length - 1
                  const isRunning = step.status === 'running'
                  return (
                    <motion.div
                      key={`${step.name}-${idx}`}
                      initial={{ opacity: 0, x: 10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{
                        duration: 0.3,
                        delay: idx * 0.05,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      className="relative flex gap-3 pb-4 last:pb-0"
                    >
                      {/* Status dot + connecting line */}
                      <div className="relative flex flex-col items-center">
                        <span
                          className={`size-3 rounded-full ${conf.dot} ring-4 ring-background shrink-0 z-10 mt-0.5 ${
                            isRunning ? 'animate-pulse' : ''
                          }`}
                        />
                        {!isLast && (
                          <span className="absolute top-3.5 bottom-0 w-px bg-border" />
                        )}
                      </div>

                      {/* Step content */}
                      <div className="flex-1 min-w-0 -mt-0.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <StepIcon className="size-3.5 text-muted-foreground shrink-0" />
                            <p className="text-sm font-medium truncate">
                              {step.name}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${conf.bg} ${conf.border} ${conf.text}`}
                          >
                            <StatusIconConf
                              className={`size-2.5 ${isRunning ? 'animate-spin' : ''}`}
                            />
                            {conf.label}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 mt-1 flex-wrap">
                          <span className="text-[11px] tabular-nums text-muted-foreground inline-flex items-center gap-1">
                            <Clock className="size-2.5" />
                            {step.durationMs > 0
                              ? `${step.durationMs}ms`
                              : '—'}
                          </span>
                          <span className="text-[11px] tabular-nums text-muted-foreground inline-flex items-center gap-1">
                            <Zap className="size-2.5" />
                            {step.tokensUsed > 0
                              ? `${step.tokensUsed.toLocaleString()} tok`
                              : '—'}
                          </span>
                          <span className="text-[11px] tabular-nums text-muted-foreground/70">
                            {step.startedAt}
                          </span>
                        </div>
                        {step.output && (
                          <p className="text-[11px] text-muted-foreground italic mt-1 leading-snug">
                            “{step.output}”
                          </p>
                        )}
                      </div>
                    </motion.div>
                  )
                })}
              </div>
            </div>
          </ScrollArea>
        </div>

        {/* Footer */}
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
            >
              <Download className="size-3.5" />
              Export log
            </Button>
            <Button
              size="sm"
              className="h-8 gap-1.5 glow-primary"
              onClick={handleRerun}
            >
              <Play className="size-3.5" />
              Re-run workflow
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
