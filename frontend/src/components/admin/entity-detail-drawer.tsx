'use client'

import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  FileText,
  Box,
  CircleDot,
  CheckCircle2,
  AlertCircle,
  XCircle,
  Link2,
  Pencil,
  Trash2,
  Activity,
  Clock,
  Calendar,
  Hash,
  Type as TypeIcon,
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
import { useAdminStore, type KnowledgeEntityItem } from '@/lib/admin-store'
import { useKnowledgeEntities, useDeleteEntity } from '@/lib/api/hooks'
import { getEntityContent, getRelationshipStrength } from '@/components/admin/area-knowledge'

// ---------------------------------------------------------------------------
// Visual maps — mirror area-knowledge.tsx tokens
// ---------------------------------------------------------------------------
const entityStatusIcon: Record<string, React.ReactNode> = {
  indexed: <CheckCircle2 className="size-3.5 text-state-ok" />,
  pending: <AlertCircle className="size-3.5 text-state-warn" />,
  failed: <XCircle className="size-3.5 text-state-error" />,
}

const entityStatusBadge: Record<string, string> = {
  indexed: 'bg-state-ok/15 text-state-ok border-state-ok/20',
  pending: 'bg-state-warn/15 text-state-warn border-state-warn/20',
  failed: 'bg-state-error/15 text-state-error border-state-error/20',
}

const entityStatusDot: Record<string, string> = {
  indexed: 'bg-state-ok',
  pending: 'bg-state-warn',
  failed: 'bg-state-error',
}

const entityTypeChip: Record<
  string,
  { icon: React.ElementType; bg: string; ring: string; text: string; label: string }
> = {
  document: {
    icon: FileText,
    bg: 'bg-primary/15',
    ring: 'ring-primary/25',
    text: 'text-primary',
    label: 'Document',
  },
  entity: {
    icon: Box,
    bg: 'bg-state-info/15',
    ring: 'ring-state-info/25',
    text: 'text-state-info',
    label: 'Entity',
  },
}

// ---------------------------------------------------------------------------
// Deterministic per-entity activity timeline (5 entries).
// Timestamps + counts are derived from entity id so the drawer renders stable
// content across reloads.
// ---------------------------------------------------------------------------
type ActivityKind = 'ok' | 'info' | 'warn'

interface EntityActivity {
  time: string
  kind: ActivityKind
  message: string
}

const activityKindConfig: Record<
  ActivityKind,
  { dot: string; text: string }
> = {
  ok: { dot: 'bg-state-ok', text: 'text-state-ok' },
  info: { dot: 'bg-state-info', text: 'text-state-info' },
  warn: { dot: 'bg-state-warn', text: 'text-state-warn' },
}

function getEntityActivity(id: number): EntityActivity[] {
  // Stable timestamp — `new Date(2024, 0, id * 3 + 5, ...)` style
  const base = new Date(2024, 0, id * 3 + 5, 9 + (id % 8), (id * 7) % 60)
  const fmt = (offsetMin: number) => {
    const d = new Date(base.getTime() - offsetMin * 60 * 1000)
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }
  const matched = 12 + ((id * 13) % 80) // deterministic query-match count
  return [
    { time: fmt(18), kind: 'ok', message: 'Entity indexed — vector embeddings stored' },
    { time: fmt(46), kind: 'info', message: 'Content updated — 3 chunks refreshed' },
    { time: fmt(127), kind: 'info', message: 'Relationship added — linked to 2 related entities' },
    { time: fmt(290), kind: 'ok', message: `Query matched (${matched}×) — used in retrieval context` },
    { time: fmt(615), kind: 'warn', message: 'Exported to CSV — included in batch download' },
  ]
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

// ---------------------------------------------------------------------------
// EntityDetailDrawer
// ---------------------------------------------------------------------------
export function EntityDetailDrawer() {
  const open = useAdminStore((s) => s.entityDetailOpen)
  const entityId = useAdminStore((s) => s.entityDetailId)
  const setEntityDetail = useAdminStore((s) => s.setEntityDetail)
  const { data: entities = [] } = useKnowledgeEntities()
  const openModal = useAdminStore((s) => s.openModal)
  const openDelete = useAdminStore((s) => s.openDelete)
  const deleteEntityMutation = useDeleteEntity()

  const entity: KnowledgeEntityItem | null = useMemo(
    () => (entityId ? (entities.find((e) => e.id === entityId) ?? null) : null),
    [entityId, entities],
  )

  // Related entities — deterministic strength, top 5 by strength
  const relatedEntities = useMemo(() => {
    if (!entity) return []
    return entities
      .filter((e) => e.id !== entity.id)
      .map((e) => ({
        entity: e,
        strength: getRelationshipStrength(entity.id, e.id),
      }))
      .filter((r) => r.strength > 0)
      .sort((a, b) => b.strength - a.strength)
      .slice(0, 5)
  }, [entity, entities])

  const activity = useMemo(
    () => (entity ? getEntityActivity(entity.id) : []),
    [entity],
  )

  const setOpen = (v: boolean) => {
    if (!v) setEntityDetail(null)
  }

  const handleEdit = () => {
    if (!entity) return
    setEntityDetail(null)
    openModal('entity', entity)
    toast.info('Opening entity editor', { description: entity.name })
  }

  const handleDelete = () => {
    if (!entity) return
    const name = entity.name
    openDelete('entity', name, () => {
      deleteEntityMutation.mutate(entity.id)
    })
    setEntityDetail(null)
    toast.success('Entity queued for deletion', { description: name })
  }

  // Empty Sheet so the open/close transition still animates without null-throws.
  if (!entity) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="right"
          className="w-[92vw] sm:max-w-lg p-0 gap-0 border-border/60 bg-popover/95 backdrop-blur-xl"
        />
      </Sheet>
    )
  }

  const typeConf = entityTypeChip[entity.type] || entityTypeChip.entity
  const TypeIcon = typeConf.icon
  const dateAdded = new Date(2024, 0, entity.id * 3 + 5).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        side="right"
        className="w-[92vw] sm:max-w-lg p-0 gap-0 border-border/60 bg-popover/95 backdrop-blur-xl flex flex-col"
      >
        {/* Gradient top accent bar — matches audit-log-panel / channel-detail pattern */}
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

        {/* Header — entity type icon chip + name + status badge + subtitle */}
        <SheetHeader className="relative px-4 pt-4 pb-3 border-b border-border/60 shrink-0">
          <div className="flex items-start gap-3">
            <div
              className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${typeConf.bg} ring-1 ${typeConf.ring}`}
            >
              <TypeIcon className={`size-5 ${typeConf.text}`} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <SheetTitle className="text-lg font-semibold tracking-tight">
                  {entity.name}
                </SheetTitle>
                <Badge
                  variant="outline"
                  className={`gap-1 ${entityStatusBadge[entity.status]} text-[9px] uppercase tracking-wider`}
                >
                  <span className={`size-1.5 rounded-full ${entityStatusDot[entity.status]}`} />
                  {entity.status}
                </Badge>
              </div>
              <SheetDescription className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1.5 tabular-nums">
                <span className="shrink-0">Type: {entity.type}</span>
                <span className="text-muted-foreground/40">·</span>
                <span className="shrink-0">ID: #{entity.id}</span>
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
              {/* Content overview */}
              <motion.div variants={itemVariants}>
                <h3 className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1.5">
                  <FileText className="size-3 text-primary" />
                  Content Overview
                </h3>
                <div className="rounded-lg border border-border/50 bg-muted/20 p-3 max-h-32 overflow-y-auto scrollbar-thin">
                  {getEntityContent(entity.id) ? (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {getEntityContent(entity.id)}
                    </p>
                  ) : (
                    <p className="text-xs leading-relaxed text-state-warn italic">
                      No content available for this entity.
                    </p>
                  )}
                </div>
              </motion.div>

              {/* Stats grid (2x2) */}
              <motion.div variants={itemVariants} className="grid grid-cols-2 gap-3">
                <Card className="gradient-border relative overflow-hidden bg-card/60">
                  <CardContent className="p-3 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <div className="flex size-6 items-center justify-center rounded-md border bg-primary/10 border-primary/20 text-primary">
                        <Link2 className="size-3" />
                      </div>
                      <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                        Connections
                      </span>
                    </div>
                    <div className="text-xl font-bold tracking-tight tabular-nums">
                      {entity.connections}
                    </div>
                  </CardContent>
                </Card>

                <Card className="gradient-border relative overflow-hidden bg-card/60">
                  <CardContent className="p-3 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <div className="flex size-6 items-center justify-center rounded-md border bg-muted/40 border-border text-muted-foreground">
                        {entityStatusIcon[entity.status]}
                      </div>
                      <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                        Status
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge
                        variant="outline"
                        className={`text-[10px] capitalize ${entityStatusBadge[entity.status]}`}
                      >
                        {entity.status}
                      </Badge>
                    </div>
                  </CardContent>
                </Card>

                <Card className="gradient-border relative overflow-hidden bg-card/60">
                  <CardContent className="p-3 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <div className="flex size-6 items-center justify-center rounded-md border bg-state-info/10 border-state-info/20 text-state-info">
                        <TypeIcon className="size-3" />
                      </div>
                      <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                        Type
                      </span>
                    </div>
                    <div>
                      <Badge
                        variant="outline"
                        className="text-[10px] capitalize"
                      >
                        {entity.type}
                      </Badge>
                    </div>
                  </CardContent>
                </Card>

                <Card className="gradient-border relative overflow-hidden bg-card/60">
                  <CardContent className="p-3 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <div className="flex size-6 items-center justify-center rounded-md border bg-state-warn/10 border-state-warn/20 text-state-warn">
                        <Calendar className="size-3" />
                      </div>
                      <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                        Date Added
                      </span>
                    </div>
                    <div className="text-[11px] tabular-nums text-muted-foreground font-medium">
                      {dateAdded}
                    </div>
                  </CardContent>
                </Card>
              </motion.div>

              {/* Relationships */}
              <motion.div variants={itemVariants}>
                <h3 className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1.5">
                  <Link2 className="size-3 text-primary" />
                  Relationships
                  <span className="ml-auto text-[10px] tabular-nums text-muted-foreground/70 normal-case tracking-normal">
                    {relatedEntities.length} linked
                  </span>
                </h3>
                <Card className="gradient-border bg-card/40 overflow-hidden">
                  <CardContent className="p-0">
                    {relatedEntities.length === 0 ? (
                      <p className="text-[11px] text-muted-foreground italic px-3 py-3">
                        No relationships found
                      </p>
                    ) : (
                      <div className="divide-y divide-border/60">
                        {relatedEntities.map(({ entity: rel, strength }) => {
                          const pct = Math.round(strength * 100)
                          return (
                            <div
                              key={rel.id}
                              className="flex items-center gap-3 px-3 py-2 hover:bg-muted/40 transition-colors"
                            >
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-medium truncate">{rel.name}</p>
                                <p className="text-[10px] text-muted-foreground tabular-nums">
                                  #{rel.id} · {rel.type}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <div className="h-1.5 w-16 rounded-full bg-muted overflow-hidden">
                                  <motion.div
                                    className="h-full rounded-full bg-primary"
                                    initial={{ width: 0 }}
                                    animate={{ width: `${pct}%` }}
                                    transition={{
                                      duration: 0.4,
                                      ease: [0.22, 1, 0.36, 1] as const,
                                    }}
                                  />
                                </div>
                                <span className="text-[10px] tabular-nums text-muted-foreground w-8 text-right">
                                  {pct}%
                                </span>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </motion.div>

              {/* Activity timeline */}
              <motion.div variants={itemVariants}>
                <h3 className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1.5">
                  <Activity className="size-3 text-primary" />
                  Activity Timeline
                  <span className="ml-auto text-[10px] tabular-nums text-muted-foreground/70 normal-case tracking-normal">
                    {activity.length} events
                  </span>
                </h3>
                <Card className="gradient-border bg-card/40 overflow-hidden">
                  <CardContent className="p-0">
                    <div className="divide-y divide-border/60">
                      {activity.map((entry, idx) => {
                        const conf = activityKindConfig[entry.kind]
                        return (
                          <motion.div
                            key={`${entry.time}-${idx}`}
                            initial={{ opacity: 0, x: 8 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{
                              duration: 0.25,
                              delay: idx * 0.04,
                              ease: [0.22, 1, 0.36, 1] as const,
                            }}
                            className="flex items-start gap-2.5 px-3 py-2 hover:bg-muted/40 transition-colors"
                          >
                            <div className="flex flex-col items-center pt-1 shrink-0">
                              <span className={`size-2 rounded-full ${conf.dot}`} />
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
              onClick={handleEdit}
            >
              <Pencil className="size-3.5" />
              Edit
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs text-state-error border-state-error/40 hover:bg-state-error/10 hover:text-state-error"
              onClick={handleDelete}
            >
              <Trash2 className="size-3.5" />
              Delete
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
