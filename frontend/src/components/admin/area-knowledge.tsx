'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { toast } from 'sonner'
import * as CheckboxPrimitive from '@radix-ui/react-checkbox'
import {
  FileText,
  Database,
  HardDrive,
  Cpu,
  CheckCircle2,
  AlertCircle,
  XCircle,
  Hash,
  Search,
  TrendingUp,
  TrendingDown,
  ArrowUpRight,
  CircleDot,
  GitGraph,
  Plus,
  MoreHorizontal,
  Pencil,
  Trash2,
  Eye,
  BookOpen,
  Box,
  RefreshCw,
  Link2,
  Layers,
  Gauge,
  Activity,
  Zap,
  UploadCloud,
  Download,
  Check,
  Minus,
  X,
  MousePointerClick,
  ArrowUpDown,
  Filter,
  ChevronDown,
  ChevronRight,
  ArrowLeft,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Play,
  Pause,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  PolarAngleAxis,
  RadialBar,
  RadialBarChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  useKnowledgeEntities,
  useDocuments,
  useMemoryStats,
  useDeleteEntity,
} from '@/lib/api/hooks/use-knowledge'
import type { KnowledgeEntityItem } from '@/lib/api/contracts'
import { useAdminStore } from '@/lib/admin-store'
import { Skeleton } from '@/components/ui/skeleton'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '@/components/ui/tooltip'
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
import { Sparkline } from '@/components/admin/sparkline'
import { AnimatedNumber } from '@/components/admin/animated-number'
import { ExportMenu } from '@/components/admin/export-menu'
import { EmptyState } from '@/components/admin/empty-state'
import { EntityDetailDrawer } from '@/components/admin/entity-detail-drawer'
import { Checkbox } from '@/components/ui/checkbox'
import { Progress } from '@/components/ui/progress'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { exportToCsv } from '@/lib/export-utils'

// --- Status visuals ---
const entityStatusIcon = {
  indexed: <CheckCircle2 className="size-3.5 text-state-ok" />,
  pending: <AlertCircle className="size-3.5 text-state-warn" />,
  failed: <XCircle className="size-3.5 text-state-error" />,
}

const entityStatusBg: Record<string, string> = {
  indexed: 'bg-state-ok/10 text-state-ok border-state-ok/20',
  pending: 'bg-state-warn/10 text-state-warn border-state-warn/20',
  failed: 'bg-state-error/10 text-state-error border-state-error/20',
}

const entityStatusDot: Record<string, string> = {
  indexed: 'fill-state-ok',
  pending: 'fill-state-warn',
  failed: 'fill-state-error',
}

// --- Node color by entity type (document=primary orange, entity=info blue, cluster=cluster-specific) ---
const entityTypeColor: Record<string, string> = {
  document: 'oklch(0.7 0.24 41)',
  entity: 'oklch(0.65 0.16 240)',
  cluster: 'oklch(0.73 0.19 55)',
  'cluster-product': 'oklch(0.73 0.19 55)',
  'cluster-tech': 'oklch(0.62 0.15 260)',
  'cluster-team': 'oklch(0.72 0.18 155)',
  'cluster-compliance': 'oklch(0.58 0.22 295)',
  ghost: 'oklch(0.55 0.08 260)',
}

const entityTypeFill: Record<string, string> = {
  document: 'bg-primary/15 border-primary/30 text-primary',
  entity: 'bg-state-info/15 border-state-info/30 text-state-info',
}

const entityTypeIcon: Record<string, React.ElementType> = {
  document: FileText,
  entity: Box,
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

// --- File type visual treatment ---
const fileTypeInfo: Record<string, { color: string; bg: string; label: string }> = {
  pdf: { color: 'text-state-error', bg: 'bg-state-error/10 border-state-error/20', label: 'PDF' },
  md: { color: 'text-state-info', bg: 'bg-state-info/10 border-state-info/20', label: 'MD' },
  docx: { color: 'text-state-info', bg: 'bg-state-info/10 border-state-info/20', label: 'DOC' },
  txt: { color: 'text-muted-foreground', bg: 'bg-muted border-border', label: 'TXT' },
  csv: { color: 'text-state-ok', bg: 'bg-state-ok/10 border-state-ok/20', label: 'CSV' },
}

function getFileExtension(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() || ''
  return ext
}

// --- Upload validation + helpers ---
const MAX_FILE_SIZE = 25 * 1024 * 1024 // 25 MB
const ALLOWED_EXTENSIONS = ['pdf', 'docx', 'txt', 'md', 'csv']
const UPLOAD_DURATION = 1500 // ms — fake progress animation duration

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

type PendingUpload = {
  id: string
  name: string
  size: number
  ext: string
  progress: number
}

// --- Tri-state checkbox (handles indeterminate with a Minus icon) ---
function HeaderCheckbox({
  state,
  onToggle,
  'aria-label': ariaLabel,
}: {
  state: 'all' | 'some' | 'none'
  onToggle: () => void
  'aria-label'?: string
}) {
  const checked: boolean | 'indeterminate' =
    state === 'all' ? true : state === 'some' ? 'indeterminate' : false
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      checked={checked}
      onCheckedChange={onToggle}
      aria-label={ariaLabel}
      className="peer border-input dark:bg-input/30 data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground dark:data-[state=checked]:bg-primary data-[state=checked]:border-primary data-[state=indeterminate]:bg-primary data-[state=indeterminate]:text-primary-foreground data-[state=indeterminate]:border-primary focus-visible:border-ring focus-visible:ring-ring/50 size-4 shrink-0 rounded-[4px] border shadow-xs transition-shadow outline-none focus-visible:ring-[3px]"
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="flex items-center justify-center text-current transition-none"
      >
        {state === 'some' ? (
          <Minus className="size-3.5" />
        ) : (
          <Check className="size-3.5" />
        )}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

// --- Drag-and-drop upload zone with fake progress bar for pending uploads ---
function DocumentUploadZone({
  pendingUploads,
  onFiles,
}: {
  pendingUploads: PendingUpload[]
  onFiles: (files: File[]) => void
}) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [isDragOver, setIsDragOver] = useState(false)

  const handleBrowse = () => fileInputRef.current?.click()

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onFiles(Array.from(e.target.files))
      // Reset value so selecting the same file again re-fires onChange
      e.target.value = ''
    }
  }

  return (
    <div className="space-y-3">
      <motion.div
        role="button"
        tabIndex={0}
        aria-label="Upload files by drag and drop or click to browse"
        onClick={handleBrowse}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            handleBrowse()
          }
        }}
        onDragOver={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (!isDragOver) setIsDragOver(true)
        }}
        onDragEnter={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setIsDragOver(true)
        }}
        onDragLeave={(e) => {
          e.preventDefault()
          e.stopPropagation()
          // Only clear when leaving the zone itself, not its children
          if (e.currentTarget === e.target) setIsDragOver(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setIsDragOver(false)
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            onFiles(Array.from(e.dataTransfer.files))
          }
        }}
        animate={isDragOver ? { scale: 1.01 } : { scale: 1 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className={`relative flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed p-6 text-center outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 ${
          isDragOver
            ? 'border-primary bg-primary/5'
            : 'border-border hover:border-primary/60 hover:bg-muted/20'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.docx,.txt,.md,.csv"
          onChange={handleInputChange}
          className="hidden"
        />
        <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <UploadCloud className="size-7" />
        </div>
        <p className="text-sm font-medium">Drag &amp; drop files here</p>
        <p className="text-[11px] text-muted-foreground">
          or click to browse · PDF, DOCX, TXT, MD, CSV up to 25MB
        </p>
      </motion.div>

      {/* Pending uploads with animated progress bars */}
      <AnimatePresence initial={false}>
        {pendingUploads.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <motion.div
              variants={containerVariants}
              initial="hidden"
              animate="show"
              className="space-y-2 rounded-lg border border-border/50 bg-muted/20 p-3"
            >
              {pendingUploads.map((upload) => {
                const ftype = fileTypeInfo[upload.ext] || {
                  color: 'text-muted-foreground',
                  bg: 'bg-muted border-border',
                  label: upload.ext.toUpperCase() || 'FILE',
                }
                return (
                  <motion.div
                    key={upload.id}
                    variants={itemVariants}
                    layout
                    className="flex items-center gap-3 rounded-md border border-border/50 bg-background/40 px-3 py-2"
                  >
                    <div
                      className={`flex size-7 shrink-0 items-center justify-center rounded-md border text-[9px] font-bold ${ftype.bg} ${ftype.color}`}
                    >
                      {ftype.label}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-xs font-mono">{upload.name}</span>
                        <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">
                          {formatFileSize(upload.size)}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <Progress value={upload.progress} className="h-1.5 flex-1" />
                        <span className="shrink-0 text-[10px] font-medium tabular-nums text-muted-foreground w-9 text-right">
                          {upload.progress}%
                        </span>
                      </div>
                    </div>
                  </motion.div>
                )
              })}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// --- Sparkline data for memory stat cards ---
const memorySparklines: Record<string, number[]> = {
  entities: [5, 6, 7, 7, 8, 8, 9, 9, 10, 10, 10, 11, 11, 11],
  connections: [28, 32, 36, 40, 42, 44, 45, 46, 47, 48, 49, 50, 50, 50],
  documents: [620, 680, 710, 740, 760, 770, 780, 790, 800, 810, 815, 818, 820, 821],
  embedding: [120, 135, 140, 150, 158, 162, 165, 168, 170, 172, 174, 175, 176, 178],
  vectors: [9200, 9800, 10300, 10800, 11200, 11500, 11800, 12100, 12300, 12500, 12600, 12700, 12800, 12847],
  embeddingTime: [195, 188, 184, 190, 182, 178, 175, 180, 176, 173, 178, 174, 176, 178],
  cacheHit: [78, 80, 82, 81, 83, 84, 85, 86, 85, 87, 86, 88, 87, 87],
}

// --- Storage usage donut data ---
const storageUsageData = [
  { name: 'Documents', value: 4.5, color: 'oklch(0.7 0.24 41)' },
  { name: 'Embeddings', value: 2.8, color: 'oklch(0.7 0.2 145)' },
  { name: 'Cache', value: 1.2, color: 'oklch(0.65 0.16 240)' },
  { name: 'Free', value: 3.0, color: 'oklch(0.3 0 0)' },
]

// --- Embedding performance bar data --- (moved inside AreaKnowledge() to use query data)

// --- Entity content snippets — generated deterministically per entity ID ---
const entityContentSnippets: Record<number, string> = {
  1: 'Comprehensive FAQ covering common product questions including pricing tiers, feature comparisons, integrations, and account management procedures for end users.',
  2: 'Full REST API reference with authentication flows, request/response schemas, rate limits, error codes, and webhook subscription endpoints for v3.',
  3: 'Step-by-step troubleshooting workflows for connectivity, authentication, sync, and performance issues with diagnostic commands and recovery paths.',
  4: 'Current pricing tiers, feature comparison matrix, enterprise add-ons, billing cycle options, and discount policies for annual plan commitments.',
  5: 'Directory of team contacts across engineering, support, sales, and operations with primary channels, working hours, and escalation paths.',
  6: '',
  7: 'Recent release notes including v3.2.0 with new workflow engine, v3.1.5 patch with security fixes, and a list of deprecated APIs scheduled for removal.',
  8: 'Security protocols covering data encryption at rest and in transit, access control lists, audit logging, incident response procedures, and compliance frameworks.',
  9: 'New user onboarding flow with 5 stages: account setup, channel configuration, model selection, knowledge ingestion, and first workflow deployment.',
  10: 'Escalation matrix defining severity levels P0 through P3, response SLAs, on-call rotation schedule, and stakeholder notification chains.',
  11: '',
}

export function getEntityContent(id: number): string {
  return entityContentSnippets[id] ?? ''
}

// --- Deterministic relationship strength based on entity IDs (0-1) ---
export function getRelationshipStrength(id1: number, id2: number): number {
  return Math.sin(id1 * id2) * 0.5 + 0.5
}

// --- Memory Usage radial chart data ---
const MEMORY_USAGE_PCT = 68

const memoryRadialData = [
  {
    name: 'usage',
    value: MEMORY_USAGE_PCT,
    fill: 'oklch(0.7 0.24 41)',
  },
]

// --- Memory mini stat cards (for new radial visualization) ---
const memoryMiniStatCards = [
  {
    icon: Layers,
    label: 'Total Vectors',
    value: '12,847',
    subtext: '384d embeddings',
    color: 'text-primary',
    bg: 'bg-primary/10 border-primary/20',
    sparkData: memorySparklines.vectors,
    sparkColor: 'oklch(0.7 0.24 41)',
  },
  {
    icon: Gauge,
    label: 'Avg Embedding Time',
    value: '178ms',
    subtext: 'all-MiniLM-L6-v2',
    color: 'text-state-ok',
    bg: 'bg-state-ok/10 border-state-ok/20',
    sparkData: memorySparklines.embeddingTime,
    sparkColor: 'oklch(0.7 0.2 145)',
  },
  {
    icon: Zap,
    label: 'Cache Hit Rate',
    value: '87%',
    subtext: 'last 24 hours',
    color: 'text-state-info',
    bg: 'bg-state-info/10 border-state-info/20',
    sparkData: memorySparklines.cacheHit,
    sparkColor: 'oklch(0.65 0.16 240)',
  },
]

// --- Custom chart tooltip ---
function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload || !payload.length) return null
  return (
    <div className="rounded-lg border border-border bg-popover/95 backdrop-blur-sm p-2.5 shadow-lg">
      {label && (
        <p className="text-[10px] text-muted-foreground mb-1.5 font-medium uppercase tracking-wider">
          {label}
        </p>
      )}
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

// --- 3D Interactive Knowledge Graph — Canvas-based force-directed layout ---
type GraphEntity = { id: number; name: string; type: string; connections: number; status: string }

// 3D rotation helper: apply rotateX and rotateY to a point
function rotatePoint3D(
  px: number, py: number, pz: number,
  rotX: number, rotY: number
): { x: number; y: number; z: number } {
  const cosY = Math.cos(rotY)
  const sinY = Math.sin(rotY)
  const x1 = px * cosY - pz * sinY
  const z1 = px * sinY + pz * cosY
  const cosX = Math.cos(rotX)
  const sinX = Math.sin(rotX)
  const y1 = py * cosX - z1 * sinX
  const z2 = py * sinX + z1 * cosX
  return { x: x1, y: y1, z: z2 }
}

// Perspective projection
function project3D(
  x: number, y: number, z: number,
  perspective: number
): { px: number; py: number; scale: number } {
  const d = perspective + z
  const clampedD = Math.max(d, 1)
  const scale = perspective / clampedD
  return {
    px: x * scale,
    py: y * scale,
    scale,
  }
}

// Parse oklch color to RGBA for canvas rendering
function oklchToCanvas(oklch: string, alpha = 1): string {
  // Map known oklch colors to vibrant hex for canvas compatibility
  const colorMap: Record<string, [number, number, number]> = {
    'oklch(0.7 0.24 41)': [255, 140, 50],       // primary orange — saturated
    'oklch(0.65 0.16 240)': [80, 130, 220],      // info blue
    'oklch(0.82 0.18 55)': [255, 180, 80],       // bright orange
    'oklch(0.6 0.24 41)': [200, 100, 30],        // dark orange
    'oklch(0.78 0.12 250)': [130, 160, 220],     // light blue
    'oklch(0.5 0.16 240)': [50, 80, 160],        // dark blue
    'oklch(0.7 0.2 145)': [80, 200, 120],        // green
    'oklch(0.65 0.24 25)': [220, 70, 55],        // red
    'oklch(0.78 0.18 85)': [230, 185, 60],       // amber
    'oklch(0.45 0.14 230)': [40, 55, 130],       // deep blue
    'oklch(0.5 0.2 35)': [160, 70, 20],          // deep orange
    // Cluster-specific colors
    'oklch(0.73 0.19 55)': [255, 140, 50],       // Product Knowledge — warm orange (#FF8C32)
    'oklch(0.62 0.15 260)': [80, 130, 220],      // Technical Docs — cool blue (#5082DC)
    'oklch(0.72 0.18 155)': [80, 200, 120],      // Team & Ops — green (#50C878)
    'oklch(0.58 0.22 295)': [168, 85, 247],      // Compliance — purple (#A855F7)
    // Cluster node gradient stops
    'oklch(0.82 0.16 55)': [255, 190, 110],      // Product bright
    'oklch(0.6 0.19 55)': [200, 100, 30],        // Product dark
    'oklch(0.75 0.13 260)': [140, 170, 230],     // Tech bright
    'oklch(0.48 0.15 260)': [50, 80, 160],       // Tech dark
    'oklch(0.82 0.14 155)': [140, 230, 170],     // Team bright
    'oklch(0.58 0.18 155)': [50, 150, 80],       // Team dark
    'oklch(0.7 0.2 295)': [190, 130, 240],       // Compliance bright
    'oklch(0.46 0.22 295)': [120, 60, 180],      // Compliance dark
    // Ghost node gradient stops
    'oklch(0.55 0.08 260)': [120, 130, 160],     // Ghost — muted blue-gray (also used for ghost mid)
    'oklch(0.45 0.06 260)': [80, 90, 120],       // Ghost dark
    'oklch(0.4 0.05 260)': [60, 70, 100],        // Ghost deep
  }
  const rgb = colorMap[oklch]
  if (rgb) return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`
  // Fallback: try to extract L from oklch for a grayscale approximation
  const match = oklch.match(/oklch\(([\d.]+)\s+([\d.]+)\s+([\d.]+)\)/)
  if (match) {
    const l = parseFloat(match[1])
    const v = Math.round(l * 255)
    return `rgba(${v},${v},${v},${alpha})`
  }
  return `rgba(180,180,180,${alpha})`
}


// --- Hierarchical Tree Knowledge Graph Data ---

// Tree node type for hierarchical graph
interface TreeNode {
  id: string
  name: string
  type: string // 'root' | 'category' | 'item' | 'sub-item'
  status: string // 'indexed' | 'pending' | 'failed'
  connections: number
  oklchColor: string
  oklchBright: string
  oklchDark: string
  depth: number
  children: TreeNode[]
}

// Extended node data for tree graph
type TreeNodeData = GraphEntity & {
  treeNodeId: string
  depth: number
  parentId: string | null
  childCount: number
  isExpanded: boolean
  hasChildren: boolean
  colorOverride: string
  oklchBright: string
  oklchDark: string
}

// Keep SimNode and SimEdge types for the force simulation
type SimNode = {
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  entity: TreeNodeData
  treeNodeId: string // for quick lookup
}

type SimEdge = {
  source: number; target: number; strength: number
  dashed?: boolean
}

// Ambient background particle
type BgParticle = {
  x: number; y: number; vx: number; vy: number
  size: number; alpha: number
}

// Full tree data structure
const knowledgeTree: TreeNode = {
  id: 'root',
  name: 'Row-Bot Knowledge',
  type: 'root',
  status: 'indexed',
  connections: 12,
  oklchColor: 'oklch(0.7 0.24 41)',
  oklchBright: 'oklch(0.82 0.18 55)',
  oklchDark: 'oklch(0.6 0.24 41)',
  depth: 0,
  children: [
    {
      id: 'product', name: 'Product Knowledge', type: 'category', status: 'indexed', connections: 8,
      oklchColor: 'oklch(0.73 0.19 55)', oklchBright: 'oklch(0.82 0.16 55)', oklchDark: 'oklch(0.6 0.19 55)',
      depth: 1,
      children: [
        {
          id: 'product-faq', name: 'Product FAQ', type: 'item', status: 'indexed', connections: 4,
          oklchColor: 'oklch(0.73 0.19 55)', oklchBright: 'oklch(0.82 0.16 55)', oklchDark: 'oklch(0.6 0.19 55)',
          depth: 2,
          children: [
            { id: 'faq-1', name: 'FAQ Entry 1', type: 'sub-item', status: 'indexed', connections: 2, oklchColor: 'oklch(0.73 0.19 55)', oklchBright: 'oklch(0.82 0.16 55)', oklchDark: 'oklch(0.6 0.19 55)', depth: 3, children: [] },
            { id: 'faq-2', name: 'FAQ Entry 2', type: 'sub-item', status: 'pending', connections: 1, oklchColor: 'oklch(0.73 0.19 55)', oklchBright: 'oklch(0.82 0.16 55)', oklchDark: 'oklch(0.6 0.19 55)', depth: 3, children: [] },
          ],
        },
        { id: 'pricing', name: 'Pricing Info', type: 'item', status: 'indexed', connections: 3, oklchColor: 'oklch(0.73 0.19 55)', oklchBright: 'oklch(0.82 0.16 55)', oklchDark: 'oklch(0.6 0.19 55)', depth: 2, children: [] },
        {
          id: 'release-notes', name: 'Release Notes', type: 'item', status: 'indexed', connections: 5,
          oklchColor: 'oklch(0.73 0.19 55)', oklchBright: 'oklch(0.82 0.16 55)', oklchDark: 'oklch(0.6 0.19 55)',
          depth: 2,
          children: [
            { id: 'v32', name: 'v3.2 Changes', type: 'sub-item', status: 'indexed', connections: 2, oklchColor: 'oklch(0.73 0.19 55)', oklchBright: 'oklch(0.82 0.16 55)', oklchDark: 'oklch(0.6 0.19 55)', depth: 3, children: [] },
            { id: 'v31', name: 'v3.1 Changes', type: 'sub-item', status: 'indexed', connections: 1, oklchColor: 'oklch(0.73 0.19 55)', oklchBright: 'oklch(0.82 0.16 55)', oklchDark: 'oklch(0.6 0.19 55)', depth: 3, children: [] },
            { id: 'v30', name: 'v3.0 Changes', type: 'sub-item', status: 'pending', connections: 1, oklchColor: 'oklch(0.73 0.19 55)', oklchBright: 'oklch(0.82 0.16 55)', oklchDark: 'oklch(0.6 0.19 55)', depth: 3, children: [] },
          ],
        },
        { id: 'known-issues', name: 'Known Issues', type: 'item', status: 'pending', connections: 2, oklchColor: 'oklch(0.73 0.19 55)', oklchBright: 'oklch(0.82 0.16 55)', oklchDark: 'oklch(0.6 0.19 55)', depth: 2, children: [] },
      ],
    },
    {
      id: 'tech', name: 'Technical Docs', type: 'category', status: 'indexed', connections: 7,
      oklchColor: 'oklch(0.62 0.15 260)', oklchBright: 'oklch(0.75 0.13 260)', oklchDark: 'oklch(0.48 0.15 260)',
      depth: 1,
      children: [
        {
          id: 'api-ref', name: 'API Reference', type: 'item', status: 'indexed', connections: 4,
          oklchColor: 'oklch(0.62 0.15 260)', oklchBright: 'oklch(0.75 0.13 260)', oklchDark: 'oklch(0.48 0.15 260)',
          depth: 2,
          children: [
            { id: 'rest-api', name: 'REST Endpoints', type: 'sub-item', status: 'indexed', connections: 3, oklchColor: 'oklch(0.62 0.15 260)', oklchBright: 'oklch(0.75 0.13 260)', oklchDark: 'oklch(0.48 0.15 260)', depth: 3, children: [] },
            { id: 'graphql', name: 'GraphQL Schema', type: 'sub-item', status: 'indexed', connections: 2, oklchColor: 'oklch(0.62 0.15 260)', oklchBright: 'oklch(0.75 0.13 260)', oklchDark: 'oklch(0.48 0.15 260)', depth: 3, children: [] },
          ],
        },
        { id: 'troubleshooting', name: 'Troubleshooting', type: 'item', status: 'indexed', connections: 3, oklchColor: 'oklch(0.62 0.15 260)', oklchBright: 'oklch(0.75 0.13 260)', oklchDark: 'oklch(0.48 0.15 260)', depth: 2, children: [] },
        { id: 'security', name: 'Security Protocols', type: 'item', status: 'failed', connections: 2, oklchColor: 'oklch(0.62 0.15 260)', oklchBright: 'oklch(0.75 0.13 260)', oklchDark: 'oklch(0.48 0.15 260)', depth: 2, children: [] },
      ],
    },
    {
      id: 'team', name: 'Team & Ops', type: 'category', status: 'indexed', connections: 6,
      oklchColor: 'oklch(0.72 0.18 155)', oklchBright: 'oklch(0.82 0.14 155)', oklchDark: 'oklch(0.58 0.18 155)',
      depth: 1,
      children: [
        { id: 'team-contacts', name: 'Team Contacts', type: 'item', status: 'indexed', connections: 2, oklchColor: 'oklch(0.72 0.18 155)', oklchBright: 'oklch(0.82 0.14 155)', oklchDark: 'oklch(0.58 0.18 155)', depth: 2, children: [] },
        {
          id: 'onboarding', name: 'Onboarding Flow', type: 'item', status: 'indexed', connections: 3,
          oklchColor: 'oklch(0.72 0.18 155)', oklchBright: 'oklch(0.82 0.14 155)', oklchDark: 'oklch(0.58 0.18 155)',
          depth: 2,
          children: [
            { id: 'week1', name: 'Week 1 Tasks', type: 'sub-item', status: 'indexed', connections: 1, oklchColor: 'oklch(0.72 0.18 155)', oklchBright: 'oklch(0.82 0.14 155)', oklchDark: 'oklch(0.58 0.18 155)', depth: 3, children: [] },
            { id: 'week2', name: 'Week 2 Tasks', type: 'sub-item', status: 'pending', connections: 1, oklchColor: 'oklch(0.72 0.18 155)', oklchBright: 'oklch(0.82 0.14 155)', oklchDark: 'oklch(0.58 0.18 155)', depth: 3, children: [] },
          ],
        },
        { id: 'escalation', name: 'Escalation Matrix', type: 'item', status: 'indexed', connections: 2, oklchColor: 'oklch(0.72 0.18 155)', oklchBright: 'oklch(0.82 0.14 155)', oklchDark: 'oklch(0.58 0.18 155)', depth: 2, children: [] },
      ],
    },
    {
      id: 'compliance', name: 'Compliance', type: 'category', status: 'indexed', connections: 3,
      oklchColor: 'oklch(0.58 0.22 295)', oklchBright: 'oklch(0.7 0.2 295)', oklchDark: 'oklch(0.46 0.22 295)',
      depth: 1,
      children: [
        {
          id: 'sla', name: 'SLA Policies', type: 'item', status: 'indexed', connections: 3,
          oklchColor: 'oklch(0.58 0.22 295)', oklchBright: 'oklch(0.7 0.2 295)', oklchDark: 'oklch(0.46 0.22 295)',
          depth: 2,
          children: [
            { id: 'response-times', name: 'Response Times', type: 'sub-item', status: 'indexed', connections: 1, oklchColor: 'oklch(0.58 0.22 295)', oklchBright: 'oklch(0.7 0.2 295)', oklchDark: 'oklch(0.46 0.22 295)', depth: 3, children: [] },
            { id: 'penalty', name: 'Penalty Clauses', type: 'sub-item', status: 'pending', connections: 1, oklchColor: 'oklch(0.58 0.22 295)', oklchBright: 'oklch(0.7 0.2 295)', oklchDark: 'oklch(0.46 0.22 295)', depth: 3, children: [] },
          ],
        },
      ],
    },
  ],
}

// Helper: find tree node by ID (DFS)
function findTreeNode(node: TreeNode, id: string): TreeNode | null {
  if (node.id === id) return node
  for (const child of node.children) {
    const found = findTreeNode(child, id)
    if (found) return found
  }
  return null
}

// Helper: get path from root to a target node
function getTreePath(node: TreeNode, targetId: string): TreeNode[] {
  if (node.id === targetId) return [node]
  for (const child of node.children) {
    const path = getTreePath(child, targetId)
    if (path.length > 0) return [node, ...path]
  }
  return []
}

// Helper: count all descendants
function countDescendants(node: TreeNode): number {
  let count = node.children.length
  for (const child of node.children) {
    count += countDescendants(child)
  }
  return count
}

// Helper: count descendants by status
function countByStatus(node: TreeNode, status: string): number {
  let count = node.children.filter(c => c.status === status).length
  for (const child of node.children) {
    count += countByStatus(child, status)
  }
  return count
}

// Helper: hash string to numeric ID for onNodeClick callback
function hashStrToNum(s: string): number {
  let hash = 0
  for (let i = 0; i < s.length; i++) {
    hash = ((hash << 5) - hash) + s.charCodeAt(i)
    hash |= 0
  }
  return Math.abs(hash) % 10000 + 1
}

// --- Node body gradient helper for tree nodes ---
function getTreeNodeGradient(
  ctx: CanvasRenderingContext2D,
  px: number, py: number,
  nodeAlpha: number, nodeSize: number,
  entityData: TreeNodeData,
  isRootNode: boolean,
  isCategoryNode: boolean,
): CanvasGradient {
  const grad = ctx.createRadialGradient(
    px - nodeSize * 0.3, py - nodeSize * 0.3, nodeSize * 0.03,
    px + nodeSize * 0.08, py + nodeSize * 0.08, nodeSize * 0.65
  )

  const bright = entityData.oklchBright
  const mid = entityData.colorOverride
  const dark = entityData.oklchDark
  const boost = isRootNode ? 1.5 : isCategoryNode ? 1.3 : 1.2
  const alphaScale = isRootNode ? 1 : isCategoryNode ? 0.95 : 0.8

  grad.addColorStop(0, oklchToCanvas(bright, Math.min(1, nodeAlpha * boost)))
  grad.addColorStop(0.3, oklchToCanvas(mid, nodeAlpha * alphaScale))
  grad.addColorStop(0.6, oklchToCanvas(dark, nodeAlpha * alphaScale * 0.85))
  grad.addColorStop(0.85, oklchToCanvas(dark, nodeAlpha * alphaScale * 0.5))
  grad.addColorStop(1, oklchToCanvas(dark, nodeAlpha * alphaScale * 0.15))

  return grad
}

// --- Hierarchical Collapsible Tree Knowledge Graph Component ---
function KnowledgeGraph({
  entities,
  onNodeClick,
}: {
  entities: GraphEntity[]
  onNodeClick: (id: number) => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [autoRotate, setAutoRotate] = useState(true)
  const [hoveredInfo, setHoveredInfo] = useState<{
    id: number; name: string; type: string; connections: number; status: string; x: number; y: number
    treeNodeId: string; childCount: number; isExpanded: boolean; hasChildren: boolean; depth: number
  } | null>(null)
  const [canvasW, setCanvasW] = useState(0)

  // Expand/collapse state: root is always expanded
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set(['root']))
  const expandedNodesRef = useRef<Set<string>>(new Set(['root']))
  const [simKey, setSimKey] = useState(0)
  const [selectedLeafNode, setSelectedLeafNode] = useState<{
    id: number; name: string; type: string; connections: number; status: string;
    treeNodeId: string; depth: number; x: number; y: number
  } | null>(null)

  // Simulation state (refs to avoid re-renders)
  const simRef = useRef<{ nodes: SimNode[]; edges: SimEdge[] }>({ nodes: [], edges: [] })
  const rotRef = useRef({ x: -0.15, y: 0 })
  const zoomRef = useRef(1)
  const isDragging = useRef(false)
  const lastMouse = useRef({ x: 0, y: 0 })
  const velocity = useRef({ x: 0, y: 0 })
  const animFrame = useRef<number>(0)
  const hoveredNodeIdx = useRef<number | null>(null)
  const timeRef = useRef(0)
  const canvasSizeRef = useRef({ w: 0, h: 0 })
  const bgParticlesRef = useRef<BgParticle[]>([])
  const edgeParticlesRef = useRef<{ edgeIdx: number; t: number; speed: number }[]>([])
  const fadeInRef = useRef(0)
  const targetZoomRef = useRef(1)
  const transitioningRef = useRef(false)
  const zoomDisplayRef = useRef<HTMLSpanElement>(null)

  // Keep ref in sync with state
  useEffect(() => { expandedNodesRef.current = expandedNodes }, [expandedNodes])

  // Helper: find parent of a tree node
  function findParent(root: TreeNode, childId: string): TreeNode | null {
    for (const child of root.children) {
      if (child.id === childId) return root
      const found = findParent(child, childId)
      if (found) return found
    }
    return null
  }

  // Build visible nodes from the tree — only include root + children of expanded nodes recursively
  const buildVisibleNodes = useCallback((): { nodes: SimNode[]; edges: SimEdge[] } => {
    const currentExpanded = expandedNodesRef.current
    const nodes: SimNode[] = []
    const edges: SimEdge[] = []
    const nodeIdxMap = new Map<string, number>() // treeNodeId → node index

    // Recursive walk: add a node and its visible children
    function walkTree(treeNode: TreeNode, parentIdx: number | null, parentX: number, parentY: number, parentZ: number) {
      const isExpanded = currentExpanded.has(treeNode.id)
      const numericId = hashStrToNum(treeNode.id)

      // Determine position
      let x: number, y: number, z: number
      if (parentIdx === null) {
        // Root node at center
        x = 0; y = 0; z = 0
      } else {
        // Position relative to parent
        const parentNode = findParent(knowledgeTree, treeNode.id)
        const siblings = parentNode ? parentNode.children : []
        const sibIdx = siblings.findIndex(s => s.id === treeNode.id)
        const sibCount = siblings.length
        const angle = (sibIdx / sibCount) * Math.PI * 2 - Math.PI / 2
        const radius = treeNode.depth === 1 ? 180 : treeNode.depth === 2 ? 130 : 90
        x = parentX + Math.cos(angle) * radius + (Math.random() - 0.5) * 15
        y = parentY + Math.sin(angle) * radius + (Math.random() - 0.5) * 15
        z = parentZ + (Math.random() - 0.5) * 10  // Reduced z randomness
      }

      const nodeIdx = nodes.length
      nodeIdxMap.set(treeNode.id, nodeIdx)

      nodes.push({
        x, y, z,
        vx: 0, vy: 0, vz: 0,
        treeNodeId: treeNode.id,
        entity: {
          id: numericId,
          name: treeNode.name,
          type: treeNode.type,
          connections: treeNode.connections,
          status: treeNode.status,
          treeNodeId: treeNode.id,
          depth: treeNode.depth,
          parentId: parentIdx !== null ? nodes[parentIdx].treeNodeId : null,
          childCount: treeNode.children.length,
          isExpanded,
          hasChildren: treeNode.children.length > 0,
          colorOverride: treeNode.oklchColor,
          oklchBright: treeNode.oklchBright,
          oklchDark: treeNode.oklchDark,
        },
      })

      // Edge from parent to this node
      if (parentIdx !== null) {
        edges.push({ source: parentIdx, target: nodeIdx, strength: 0.6 })
      }

      // If expanded, walk children
      if (isExpanded && treeNode.children.length > 0) {
        for (const child of treeNode.children) {
          walkTree(child, nodeIdx, x, y, z)
        }
      }
    }

    walkTree(knowledgeTree, null, 0, 0, 0)
    return { nodes, edges }
  }, [])

  // Auto-fit zoom: compute bounding box from projected 2D positions and set zoom to fit
  const autoFitZoom = useCallback((nodes: SimNode[]) => {
    if (nodes.length === 0) return
    const cW = canvasSizeRef.current.w || 900
    const cH = canvasSizeRef.current.h || 640
    const perspective = 500
    const rotX = rotRef.current.x
    const rotY = rotRef.current.y

    // Compute bounding box from projected 2D positions at current rotation
    let minPX = Infinity, maxPX = -Infinity, minPY = Infinity, maxPY = -Infinity
    for (const node of nodes) {
      const rotated = rotatePoint3D(node.x, node.y, node.z, rotX, rotY)
      const proj = project3D(rotated.x, rotated.y, rotated.z, perspective)
      minPX = Math.min(minPX, proj.px)
      maxPX = Math.max(maxPX, proj.px)
      minPY = Math.min(minPY, proj.py)
      maxPY = Math.max(maxPY, proj.py)
    }

    const padding = 80
    const spanX = Math.max(maxPX - minPX, 80)
    const spanY = Math.max(maxPY - minPY, 80)

    // Zoom based on current rotation's projected bounds
    const zoomX = (cW - padding * 2) / spanX
    const zoomY = (cH - padding * 2) / spanY
    const fitZoom = Math.min(zoomX, zoomY)

    // Apply a safety factor of 0.85 so nodes don't touch edges during moderate rotation
    targetZoomRef.current = Math.max(0.3, Math.min(fitZoom * 0.85, 2.5))
    if (canvasSizeRef.current.w === 0) {
      targetZoomRef.current = 1.0
    }
    transitioningRef.current = true
  }, [])

  // Initialize force-directed simulation
  useEffect(() => {
    const { nodes, edges } = buildVisibleNodes()
    simRef.current = { nodes, edges }
    fadeInRef.current = 0

    // Compute node radii
    const nodeRadii: number[] = nodes.map((node) => {
      const entityData = node.entity
      if (entityData.depth === 0) {
        return 32 + Math.log2(entityData.connections + 1) * 8  // root: big
      } else if (entityData.depth === 1) {
        return 22 + Math.log2((entityData.childCount || 1) + 1) * 8  // category: medium-big
      } else if (entityData.hasChildren) {
        return 16 + Math.log2((entityData.childCount || 1) + 1) * 5  // expandable item: medium
      } else {
        return 10 + Math.log2(Math.min(entityData.connections, 10) + 1) * 3  // leaf: small
      }
    })

    // Force simulation parameters
    const REPULSION_BASE = 6000
    const DAMPING = 0.86
    const CENTER_GRAVITY_ROOT = 0.02
    const CENTER_GRAVITY_OTHER = 0.003
    const SPRING = 0.004
    const MIN_GAP = 50

    // Build parent index map for child attraction
    const parentIdxMap = new Map<number, number>()
    for (let i = 0; i < nodes.length; i++) {
      for (const edge of edges) {
        if (edge.target === i) {
          parentIdxMap.set(i, edge.source)
          break
        }
      }
    }

    // Run force simulation for 800 iterations
    for (let iter = 0; iter < 800; iter++) {
      const iterDamping = iter < 50 ? 0.95 : DAMPING

      // Repulsion
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const dx = nodes[i].x - nodes[j].x
          const dy = nodes[i].y - nodes[j].y
          const dz = nodes[i].z - nodes[j].z
          const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz))
          const ri = nodeRadii[i]
          const rj = nodeRadii[j]
          const sizeFactor = (ri * rj) / 200
          const force = (REPULSION_BASE * sizeFactor) / (dist * dist)
          const fx = (dx / dist) * force
          const fy = (dy / dist) * force
          const fz = (dz / dist) * force
          nodes[i].vx += fx; nodes[i].vy += fy; nodes[i].vz += fz
          nodes[j].vx -= fx; nodes[j].vy -= fy; nodes[j].vz -= fz
        }
      }

      // Collision force
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const dx = nodes[i].x - nodes[j].x
          const dy = nodes[i].y - nodes[j].y
          const dz = nodes[i].z - nodes[j].z
          const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz))
          const ri = nodeRadii[i]
          const rj = nodeRadii[j]
          const minDist = ri + rj + MIN_GAP
          if (dist < minDist) {
            const overlap = minDist - dist
            const pushForce = overlap * 0.25
            const fx = (dx / dist) * pushForce
            const fy = (dy / dist) * pushForce
            const fz = (dz / dist) * pushForce
            nodes[i].vx += fx; nodes[i].vy += fy; nodes[i].vz += fz
            nodes[j].vx -= fx; nodes[j].vy -= fy; nodes[j].vz -= fz
          }
        }
      }

      // Spring force along edges
      for (const edge of edges) {
        const s = nodes[edge.source]
        const t = nodes[edge.target]
        const dx = t.x - s.x
        const dy = t.y - s.y
        const dz = t.z - s.z
        const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz))
        const targetDepth = t.entity.depth
        const idealDist = targetDepth === 1 ? 180 : targetDepth === 2 ? 130 : 90
        const adjustedIdeal = idealDist + (nodeRadii[edge.source] + nodeRadii[edge.target]) * 0.3
        const force = SPRING * (dist - adjustedIdeal) * edge.strength
        const fx = (dx / dist) * force
        const fy = (dy / dist) * force
        const fz = (dz / dist) * force
        s.vx += fx; s.vy += fy; s.vz += fz
        t.vx -= fx; t.vy -= fy; t.vz -= fz
      }

      // Parent-child attraction
      for (const [childIdx, parentIdx] of parentIdxMap) {
        const child = nodes[childIdx]
        const parent = nodes[parentIdx]
        const dx = parent.x - child.x
        const dy = parent.y - child.y
        const dz = parent.z - child.z
        const pullStrength = 0.006
        child.vx += dx * pullStrength
        child.vy += dy * pullStrength
        child.vz += dz * pullStrength
      }

      // Center gravity — strong for root, moderate for others
      // Stronger Z gravity to keep graph mostly flat
      for (const node of nodes) {
        const gravity = node.entity.depth === 0 ? CENTER_GRAVITY_ROOT : CENTER_GRAVITY_OTHER
        node.vx -= node.x * gravity
        node.vy -= node.y * gravity
        node.vz -= node.z * gravity * 3  // 3x stronger Z gravity to prevent z-drift
      }

      // Pin root to center
      nodes[0].vx = 0; nodes[0].vy = 0; nodes[0].vz = 0
      nodes[0].x = 0; nodes[0].y = 0; nodes[0].z = 0

      // Apply velocity with damping
      for (const node of nodes) {
        if (node.entity.depth === 0) continue
        node.vx *= iterDamping
        node.vy *= iterDamping
        node.vz *= iterDamping
        node.x += node.vx
        node.y += node.vy
        node.z += node.vz
        // Clamp z to prevent excessive depth drift
        node.z = Math.max(-50, Math.min(50, node.z))
      }
    }

    // Auto-fit zoom based on bounding box
    autoFitZoom(nodes)

    // Initialize background particles
    bgParticlesRef.current = Array.from({ length: 40 }, () => ({
      x: Math.random() * 800 - 400,
      y: Math.random() * 460 - 230,
      vx: (Math.random() - 0.5) * 0.3,
      vy: (Math.random() - 0.5) * 0.3,
      size: Math.random() * 1.5 + 0.5,
      alpha: Math.random() * 0.3 + 0.1,
    }))

    // Initialize edge particles
    edgeParticlesRef.current = edges.map((_, i) => ({
      edgeIdx: i,
      t: Math.random(),
      speed: 0.002 + Math.random() * 0.004,
    }))
  }, [simKey, buildVisibleNodes, autoFitZoom])

  // Canvas resize handler + auto-fit zoom on resize
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const container = containerRef.current
    if (!container) return

    const updateSize = () => {
      const rect = container.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return
      const dpr = window.devicePixelRatio || 1
      canvas.width = Math.round(rect.width * dpr)
      canvas.height = Math.round(rect.height * dpr)
      canvasSizeRef.current = { w: rect.width, h: rect.height }
      setCanvasW(rect.width)
      // Re-fit zoom when canvas gets real dimensions
      if (simRef.current.nodes.length > 0) {
        autoFitZoom(simRef.current.nodes)
      }
    }

    // Delay initial size to ensure container has finished layout
    const raf = requestAnimationFrame(() => {
      updateSize()
    })

    const resizeObserver = new ResizeObserver(updateSize)
    resizeObserver.observe(container)
    return () => {
      cancelAnimationFrame(raf)
      resizeObserver.disconnect()
    }
  }, [autoFitZoom])

  // Main render loop
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let active = true

    const render = () => {
      if (!active) return
      const dpr = window.devicePixelRatio || 1
      const { w, h } = canvasSizeRef.current
      if (w === 0 || h === 0) {
        animFrame.current = requestAnimationFrame(render)
        return
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      timeRef.current += 1

      // Fade-in transition
      if (fadeInRef.current < 1) {
        fadeInRef.current = Math.min(1, fadeInRef.current + 0.03)
      }
      const fadeIn = fadeInRef.current

      // Smooth zoom transition
      if (transitioningRef.current) {
        const zoomDiff = targetZoomRef.current - zoomRef.current
        if (Math.abs(zoomDiff) < 0.01) {
          zoomRef.current = targetZoomRef.current
          transitioningRef.current = false
        } else {
          zoomRef.current += zoomDiff * 0.08
        }
      }

      const { nodes, edges } = simRef.current
      const zoom = zoomRef.current
      const perspective = 500
      const cx = w / 2
      const cy = h / 2
      const hoveredIdx = hoveredNodeIdx.current

      // Subtle continuous simulation for organic feel
      if (timeRef.current % 3 === 0) {
        const REPULSION_BASE = 6000
        const DAMPING = 0.86
        const CENTER_GRAVITY_ROOT = 0.02
        const CENTER_GRAVITY_OTHER = 0.003
        const SPRING = 0.004
        const MIN_GAP = 50

        const nodeRadii: number[] = nodes.map((node) => {
          const ed = node.entity
          if (ed.depth === 0) return 32 + Math.log2(ed.connections + 1) * 8
          else if (ed.depth === 1) return 22 + Math.log2((ed.childCount || 1) + 1) * 8
          else if (ed.hasChildren) return 16 + Math.log2((ed.childCount || 1) + 1) * 5
          else return 10 + Math.log2(Math.min(ed.connections, 10) + 1) * 3
        })

        const contParentIdxMap = new Map<number, number>()
        for (let i = 0; i < nodes.length; i++) {
          for (const edge of edges) {
            if (edge.target === i) {
              contParentIdxMap.set(i, edge.source)
              break
            }
          }
        }

        for (let i = 0; i < nodes.length; i++) {
          for (let j = i + 1; j < nodes.length; j++) {
            const dx = nodes[i].x - nodes[j].x
            const dy = nodes[i].y - nodes[j].y
            const dz = nodes[i].z - nodes[j].z
            const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz))
            const ri = nodeRadii[i]
            const rj = nodeRadii[j]
            const sizeFactor = (ri * rj) / 200
            const force = (REPULSION_BASE * sizeFactor) / (dist * dist) * 0.02
            const fx = (dx / dist) * force
            const fy = (dy / dist) * force
            const fz = (dz / dist) * force
            nodes[i].vx += fx; nodes[i].vy += fy; nodes[i].vz += fz
            nodes[j].vx -= fx; nodes[j].vy -= fy; nodes[j].vz -= fz

            const minDist = ri + rj + MIN_GAP
            if (dist < minDist) {
              const overlap = minDist - dist
              const pushForce = overlap * 0.04
              const cfx = (dx / dist) * pushForce
              const cfy = (dy / dist) * pushForce
              const cfz = (dz / dist) * pushForce
              nodes[i].vx += cfx; nodes[i].vy += cfy; nodes[i].vz += cfz
              nodes[j].vx -= cfx; nodes[j].vy -= cfy; nodes[j].vz -= cfz
            }
          }
        }
        for (const edge of edges) {
          const s = nodes[edge.source]
          const t = nodes[edge.target]
          const dx = t.x - s.x
          const dy = t.y - s.y
          const dz = t.z - s.z
          const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz))
          const targetDepth = t.entity.depth
          const idealDist = targetDepth === 1 ? 180 : targetDepth === 2 ? 130 : 90
          const adjustedIdeal = idealDist + (nodeRadii[edge.source] + nodeRadii[edge.target]) * 0.3
          const force = SPRING * (dist - adjustedIdeal) * edge.strength * 0.02
          const fx = (dx / dist) * force
          const fy = (dy / dist) * force
          const fz = (dz / dist) * force
          s.vx += fx; s.vy += fy; s.vz += fz
          t.vx -= fx; t.vy -= fy; t.vz -= fz
        }
        for (const [childIdx, parentIdx] of contParentIdxMap) {
          const child = nodes[childIdx]
          const parent = nodes[parentIdx]
          child.vx += (parent.x - child.x) * 0.0002
          child.vy += (parent.y - child.y) * 0.0002
          child.vz += (parent.z - child.z) * 0.0002
        }
        for (const node of nodes) {
          const gravity = node.entity.depth === 0 ? CENTER_GRAVITY_ROOT : CENTER_GRAVITY_OTHER
          node.vx -= node.x * gravity * 0.02
          node.vy -= node.y * gravity * 0.02
          node.vz -= node.z * gravity * 0.06  // 3x stronger Z gravity
          if (node.entity.depth === 0) {
            node.vx = 0; node.vy = 0; node.vz = 0
            continue
          }
          node.vx *= DAMPING
          node.vy *= DAMPING
          node.vz *= DAMPING
          node.x += node.vx
          node.y += node.vy
          node.z += node.vz
          node.z = Math.max(-50, Math.min(50, node.z))  // Clamp z
        }
      }

      // Momentum + auto-rotate
      if (!isDragging.current) {
        if (Math.abs(velocity.current.x) > 0.0001 || Math.abs(velocity.current.y) > 0.0001) {
          rotRef.current.y += velocity.current.x
          rotRef.current.x = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, rotRef.current.x + velocity.current.y))
          velocity.current.x *= 0.92
          velocity.current.y *= 0.92
        }
        if (autoRotate && Math.abs(velocity.current.x) < 0.001 && Math.abs(velocity.current.y) < 0.001) {
          rotRef.current.y += 0.001
        }
      }

      // --- DRAWING ---

      // Background: deep space with nebula glow
      const bgGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.7)
      bgGrad.addColorStop(0, '#1e1828')
      bgGrad.addColorStop(0.3, '#15121e')
      bgGrad.addColorStop(0.6, '#0e0c15')
      bgGrad.addColorStop(1, '#08070d')
      ctx.fillStyle = bgGrad
      ctx.fillRect(0, 0, w, h)

      // Nebula glow
      ctx.save()
      ctx.globalCompositeOperation = 'screen'
      const nebula1 = ctx.createRadialGradient(cx - w * 0.2, cy - h * 0.15, 0, cx - w * 0.2, cy - h * 0.15, w * 0.4)
      nebula1.addColorStop(0, 'rgba(255,120,40,0.04)')
      nebula1.addColorStop(0.5, 'rgba(255,80,20,0.015)')
      nebula1.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = nebula1
      ctx.fillRect(0, 0, w, h)
      const nebula2 = ctx.createRadialGradient(cx + w * 0.25, cy + h * 0.2, 0, cx + w * 0.25, cy + h * 0.2, w * 0.35)
      nebula2.addColorStop(0, 'rgba(60,100,220,0.035)')
      nebula2.addColorStop(0.5, 'rgba(40,70,180,0.012)')
      nebula2.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = nebula2
      ctx.fillRect(0, 0, w, h)
      const nebula3 = ctx.createRadialGradient(cx + w * 0.15, cy - h * 0.25, 0, cx + w * 0.15, cy - h * 0.25, w * 0.3)
      nebula3.addColorStop(0, 'rgba(168,85,247,0.025)')
      nebula3.addColorStop(0.5, 'rgba(120,60,180,0.008)')
      nebula3.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = nebula3
      ctx.fillRect(0, 0, w, h)
      ctx.restore()

      // Concentric depth rings
      ctx.save()
      const ringRadii = [0.2, 0.35, 0.5, 0.7]
      for (let ri = 0; ri < ringRadii.length; ri++) {
        const r = Math.max(w, h) * ringRadii[ri] * 0.5 * zoom
        ctx.beginPath()
        ctx.arc(cx, cy, r, 0, Math.PI * 2)
        ctx.strokeStyle = `rgba(255,255,255,${0.015 + ri * 0.005})`
        ctx.lineWidth = 0.5
        ctx.setLineDash([2, 6])
        ctx.stroke()
      }
      ctx.setLineDash([])
      ctx.restore()

      // Background floating particles
      const bgParticles = bgParticlesRef.current
      for (const p of bgParticles) {
        p.x += p.vx
        p.y += p.vy
        if (p.x < -w / 2) p.x = w / 2
        if (p.x > w / 2) p.x = -w / 2
        if (p.y < -h / 2) p.y = h / 2
        if (p.y > h / 2) p.y = -h / 2
        const twinkle = 0.5 + 0.5 * Math.sin(timeRef.current * 0.02 + p.x * 0.1 + p.y * 0.1)
        ctx.beginPath()
        ctx.arc(cx + p.x, cy + p.y, p.size, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(200,210,255,${p.alpha * 0.4 * twinkle * fadeIn})`
        ctx.fill()
      }

      // Project all nodes
      const projected = nodes.map((node, i) => {
        const rotated = rotatePoint3D(node.x, node.y, node.z, rotRef.current.x, rotRef.current.y)
        const proj = project3D(rotated.x, rotated.y, rotated.z, perspective)
        const entityData = node.entity
        const typeColor = entityData.colorOverride

        let baseSize: number
        if (entityData.depth === 0) {
          baseSize = 32 + Math.log2(entityData.connections + 1) * 8
        } else if (entityData.depth === 1) {
          baseSize = 22 + Math.log2((entityData.childCount || 1) + 1) * 8
        } else if (entityData.hasChildren) {
          baseSize = 16 + Math.log2((entityData.childCount || 1) + 1) * 5
        } else {
          baseSize = 10 + Math.log2(Math.min(entityData.connections, 10) + 1) * 3
        }

        const size = Math.max(12, baseSize * proj.scale * zoom)
        const depthOpacity = Math.max(0.12, Math.min(1, 0.2 + (proj.scale - 0.3) * 2.2))

        return {
          idx: i,
          px: cx + proj.px * zoom,
          py: cy + proj.py * zoom,
          scale: proj.scale,
          size,
          depthOpacity,
          typeColor,
          rotated,
          entity: entityData,
        }
      })

      // Dynamic auto-fit: if nodes go off-screen during rotation, gently zoom out
      if (!transitioningRef.current && timeRef.current % 30 === 0 && projected.length > 1) {
        let bbMinX = Infinity, bbMaxX = -Infinity, bbMinY = Infinity, bbMaxY = -Infinity
        for (const p of projected) {
          bbMinX = Math.min(bbMinX, p.px)
          bbMaxX = Math.max(bbMaxX, p.px)
          bbMinY = Math.min(bbMinY, p.py)
          bbMaxY = Math.max(bbMaxY, p.py)
        }
        const margin = 40
        const overflowX = Math.max(0, bbMaxX - (w - margin)) + Math.max(0, margin - bbMinX)
        const overflowY = Math.max(0, bbMaxY - (h - margin)) + Math.max(0, margin - bbMinY)
        if (overflowX > 0 || overflowY > 0) {
          // Nodes are going off-screen, zoom out gently
          const currentSpanX = bbMaxX - bbMinX
          const currentSpanY = bbMaxY - bbMinY
          const neededZoomX = (w - margin * 2) / Math.max(currentSpanX / zoom, 80)
          const neededZoomY = (h - margin * 2) / Math.max(currentSpanY / zoom, 80)
          const neededZoom = Math.min(neededZoomX, neededZoomY) * 0.9
          targetZoomRef.current = Math.max(0.3, neededZoom)
          transitioningRef.current = true
        }
      }

      // Build connected set for hover
      const connectedSet = new Set<number>()
      if (hoveredIdx !== null) {
        connectedSet.add(hoveredIdx)
        for (const edge of edges) {
          if (edge.source === hoveredIdx) connectedSet.add(edge.target)
          if (edge.target === hoveredIdx) connectedSet.add(edge.source)
        }
      }

      // Sort by depth for painter's algorithm
      const sortedProjected = [...projected].sort((a, b) => a.rotated.z - b.rotated.z)

      // Compute bezier control points for curved edges
      const controlPoints = edges.map(edge => {
        const fromP = projected[edge.source]
        const toP = projected[edge.target]
        if (!fromP || !toP) return { cpx: 0, cpy: 0 }
        const midX = (fromP.px + toP.px) / 2
        const midY = (fromP.py + toP.py) / 2
        const dx = toP.px - fromP.px
        const dy = toP.py - fromP.py
        const edgeLen = Math.sqrt(dx * dx + dy * dy)
        const curveFactor = (edge.strength - 0.5) * 30
        return {
          cpx: midX + (-dy / (edgeLen || 1)) * curveFactor,
          cpy: midY + (dx / (edgeLen || 1)) * curveFactor,
        }
      })

      // Draw edges with bezier curves
      for (let ei = 0; ei < edges.length; ei++) {
        const edge = edges[ei]
        const fromP = projected[edge.source]
        const toP = projected[edge.target]
        if (!fromP || !toP) continue
        const cp = controlPoints[ei]
        const isHighlighted = hoveredIdx !== null && (edge.source === hoveredIdx || edge.target === hoveredIdx)
        const isDimmed = hoveredIdx !== null && !isHighlighted

        const depthFactor = Math.max(0.15, Math.min(1, 0.5 + (fromP.scale + toP.scale - 1) * 0.5))
        const baseAlpha = isDimmed ? 0.04 : isHighlighted ? 0.85 : (0.18 + edge.strength * 0.35) * depthFactor
        const lineWidth = Math.max(0.8, (1.2 + edge.strength * 3) * zoom * depthFactor)

        const grad = ctx.createLinearGradient(fromP.px, fromP.py, toP.px, toP.py)
        const fromColor = oklchToCanvas(fromP.typeColor, baseAlpha * fadeIn)
        const toColor = oklchToCanvas(toP.typeColor, baseAlpha * fadeIn)
        grad.addColorStop(0, fromColor)
        grad.addColorStop(1, toColor)

        ctx.beginPath()
        ctx.moveTo(fromP.px, fromP.py)
        ctx.quadraticCurveTo(cp.cpx, cp.cpy, toP.px, toP.py)
        ctx.strokeStyle = grad
        ctx.lineWidth = isHighlighted ? lineWidth * 1.8 : lineWidth
        ctx.stroke()

        // Glow for highlighted edges
        if (isHighlighted) {
          ctx.save()
          ctx.globalCompositeOperation = 'screen'
          ctx.shadowColor = oklchToCanvas(fromP.typeColor, 0.9)
          ctx.shadowBlur = 28
          ctx.beginPath()
          ctx.moveTo(fromP.px, fromP.py)
          ctx.quadraticCurveTo(cp.cpx, cp.cpy, toP.px, toP.py)
          ctx.strokeStyle = oklchToCanvas(fromP.typeColor, 0.45 * fadeIn)
          ctx.lineWidth = lineWidth * 1.5
          ctx.stroke()
          ctx.restore()
        }
      }

      // Animated edge particles
      const eParticles = edgeParticlesRef.current
      for (const ep of eParticles) {
        if (ep.edgeIdx >= edges.length) continue
        const edge = edges[ep.edgeIdx]
        const fromP = projected[edge.source]
        const toP = projected[edge.target]
        if (!fromP || !toP) continue
        const cp = controlPoints[ep.edgeIdx]

        const isHighlighted = hoveredIdx !== null && (edge.source === hoveredIdx || edge.target === hoveredIdx)
        const isDimmed = hoveredIdx !== null && !isHighlighted
        if (isDimmed) continue

        ep.t += ep.speed
        if (ep.t > 1) ep.t -= 1

        const t = ep.t
        const px = (1 - t) * (1 - t) * fromP.px + 2 * (1 - t) * t * cp.cpx + t * t * toP.px
        const py = (1 - t) * (1 - t) * fromP.py + 2 * (1 - t) * t * cp.cpy + t * t * toP.py
        const particleAlpha = (isHighlighted ? 0.9 : 0.5) * fadeIn
        const particleSize = isHighlighted ? 2.5 : 1.5

        ctx.beginPath()
        ctx.arc(px, py, particleSize * zoom, 0, Math.PI * 2)
        ctx.fillStyle = oklchToCanvas(fromP.typeColor, particleAlpha)
        ctx.fill()
      }

      // Draw nodes (sorted by depth)
      for (const p of sortedProjected) {
        const isHovered = hoveredIdx === p.idx
        const isRelated = connectedSet.has(p.idx)
        const isDimmed = hoveredIdx !== null && !isRelated
        const entityData = p.entity
        const isPending = entityData.status === 'pending'
        const isFailed = entityData.status === 'failed'
        const isRootNode = entityData.depth === 0
        const isCategoryNode = entityData.depth === 1
        const isLeafNode = !entityData.hasChildren

        const nodeAlpha = (isDimmed ? p.depthOpacity * 0.12 : p.depthOpacity) * fadeIn
        const nodeSize = isHovered ? p.size * 1.4 : isRootNode ? p.size * 1.1 : p.size

        // Outer glow halo
        ctx.save()
        if (!isDimmed) {
          ctx.globalCompositeOperation = 'screen'
          const haloGrad = ctx.createRadialGradient(p.px, p.py, nodeSize * 0.2, p.px, p.py, nodeSize * (isRootNode || isCategoryNode ? 2.2 : 1.8))
          haloGrad.addColorStop(0, oklchToCanvas(p.typeColor, (isHovered ? 0.4 : isRootNode || isCategoryNode ? 0.2 : 0.15) * nodeAlpha))
          haloGrad.addColorStop(0.4, oklchToCanvas(p.typeColor, (isHovered ? 0.15 : isRootNode || isCategoryNode ? 0.06 : 0.04) * nodeAlpha))
          haloGrad.addColorStop(1, oklchToCanvas(p.typeColor, 0))
          ctx.beginPath()
          ctx.arc(p.px, p.py, nodeSize * (isRootNode || isCategoryNode ? 2.2 : 1.8), 0, Math.PI * 2)
          ctx.fillStyle = haloGrad
          ctx.fill()
          ctx.globalCompositeOperation = 'source-over'
        }

        // Inner glow via shadow
        if (isHovered) {
          ctx.shadowColor = oklchToCanvas(p.typeColor, 0.9)
          ctx.shadowBlur = 40
        } else if (!isDimmed) {
          ctx.shadowColor = oklchToCanvas(p.typeColor, 0.5 * nodeAlpha)
          ctx.shadowBlur = isRootNode || isCategoryNode ? 24 : 18
        }

        // Node body: 3D sphere gradient
        const grad = getTreeNodeGradient(ctx, p.px, p.py, nodeAlpha, nodeSize, entityData, isRootNode, isCategoryNode)

        ctx.beginPath()
        ctx.arc(p.px, p.py, nodeSize * 0.6, 0, Math.PI * 2)
        ctx.fillStyle = grad
        ctx.fill()
        ctx.restore()

        // Specular highlight
        const specGrad = ctx.createRadialGradient(
          p.px - nodeSize * 0.22, p.py - nodeSize * 0.25, 0,
          p.px - nodeSize * 0.15, p.py - nodeSize * 0.2, nodeSize * 0.4
        )
        specGrad.addColorStop(0, `rgba(255,255,255,${0.7 * nodeAlpha})`)
        specGrad.addColorStop(0.3, `rgba(255,255,255,${0.3 * nodeAlpha})`)
        specGrad.addColorStop(1, 'rgba(255,255,255,0)')
        ctx.beginPath()
        ctx.ellipse(p.px - nodeSize * 0.18, p.py - nodeSize * 0.2, nodeSize * 0.28, nodeSize * 0.2, -0.3, 0, Math.PI * 2)
        ctx.fillStyle = specGrad
        ctx.fill()

        // Bottom rim light
        if (!isDimmed) {
          const rimGrad = ctx.createRadialGradient(
            p.px + nodeSize * 0.18, p.py + nodeSize * 0.22, 0,
            p.px + nodeSize * 0.1, p.py + nodeSize * 0.15, nodeSize * 0.5
          )
          rimGrad.addColorStop(0, oklchToCanvas(p.typeColor, 0.2 * nodeAlpha))
          rimGrad.addColorStop(0.5, oklchToCanvas(p.typeColor, 0.06 * nodeAlpha))
          rimGrad.addColorStop(1, oklchToCanvas(p.typeColor, 0))
          ctx.beginPath()
          ctx.arc(p.px, p.py, nodeSize * 0.65, 0, Math.PI * 2)
          ctx.fillStyle = rimGrad
          ctx.fill()
        }

        // Status ring / orbit ring
        const ringRadius = nodeSize * 0.6 + (isRootNode || isCategoryNode ? 8 : 4)
        if (isPending && !isDimmed) {
          const pulsePhase = (Math.sin(timeRef.current * 0.05) + 1) * 0.5
          ctx.save()
          ctx.globalCompositeOperation = 'screen'
          ctx.beginPath()
          ctx.arc(p.px, p.py, ringRadius + 3 + pulsePhase * 6, 0, Math.PI * 2)
          ctx.strokeStyle = oklchToCanvas('oklch(0.78 0.18 85)', 0.15 + pulsePhase * 0.25)
          ctx.lineWidth = 2
          ctx.stroke()
          ctx.restore()
          ctx.beginPath()
          ctx.arc(p.px, p.py, ringRadius, 0, Math.PI * 2)
          ctx.strokeStyle = oklchToCanvas('oklch(0.78 0.18 85)', nodeAlpha * 0.8)
          ctx.lineWidth = 2
          ctx.stroke()
        } else if (isFailed && !isDimmed) {
          ctx.save()
          ctx.shadowColor = oklchToCanvas('oklch(0.65 0.24 25)', 0.4)
          ctx.shadowBlur = 8
          ctx.beginPath()
          ctx.setLineDash([4, 4])
          ctx.arc(p.px, p.py, ringRadius, 0, Math.PI * 2)
          ctx.strokeStyle = oklchToCanvas('oklch(0.65 0.24 25)', nodeAlpha * 0.9)
          ctx.lineWidth = 2
          ctx.stroke()
          ctx.setLineDash([])
          ctx.restore()
        } else if (!isDimmed) {
          ctx.beginPath()
          ctx.arc(p.px, p.py, ringRadius, 0, Math.PI * 2)
          ctx.strokeStyle = oklchToCanvas(p.typeColor, nodeAlpha * (isHovered ? 0.7 : isRootNode || isCategoryNode ? 0.45 : 0.35))
          ctx.lineWidth = isHovered ? 2.5 : isRootNode || isCategoryNode ? 2 : 1.2
          ctx.stroke()

          // Extra orbit ring for root and category nodes
          if ((isRootNode || isCategoryNode) && !isLeafNode) {
            const orbitPhase = timeRef.current * 0.008
            ctx.beginPath()
            ctx.arc(p.px, p.py, ringRadius + 5, orbitPhase, orbitPhase + Math.PI * 1.2)
            ctx.strokeStyle = oklchToCanvas(p.typeColor, nodeAlpha * 0.3)
            ctx.lineWidth = 1.5
            ctx.stroke()
          }
        }

        // Expanded node: pulsing glow ring
        if (entityData.isExpanded && entityData.hasChildren && !isDimmed) {
          const pulsePhase = (Math.sin(timeRef.current * 0.04) + 1) * 0.5
          ctx.save()
          ctx.globalCompositeOperation = 'screen'
          ctx.beginPath()
          ctx.arc(p.px, p.py, ringRadius + 6 + pulsePhase * 8, 0, Math.PI * 2)
          ctx.strokeStyle = oklchToCanvas(p.typeColor, 0.15 + pulsePhase * 0.2)
          ctx.lineWidth = 1.5
          ctx.stroke()
          ctx.restore()
        }

        // Center text
        if (!isDimmed) {
          ctx.save()
          ctx.fillStyle = `rgba(255,255,255,${0.95 * nodeAlpha})`
          if (isRootNode) {
            ctx.font = `bold ${Math.max(11, nodeSize * 0.25)}px Inter, system-ui, sans-serif`
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.shadowColor = 'rgba(0,0,0,0.5)'
            ctx.shadowBlur = 3
            ctx.fillText(String(entityData.childCount), p.px, p.py - 2)
            ctx.fillStyle = `rgba(255,255,255,${0.5 * nodeAlpha})`
            ctx.font = `600 ${Math.max(7, nodeSize * 0.12)}px Inter, system-ui, sans-serif`
            ctx.fillText('children', p.px, p.py + nodeSize * 0.15)
          } else if (isCategoryNode || entityData.hasChildren) {
            ctx.font = `bold ${Math.max(10, nodeSize * 0.3)}px Inter, system-ui, sans-serif`
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.shadowColor = 'rgba(0,0,0,0.5)'
            ctx.shadowBlur = 3
            if (entityData.isExpanded) {
              ctx.fillText('\u25BC', p.px, p.py)
            } else {
              ctx.fillText(String(entityData.childCount), p.px, p.py - 1)
              ctx.fillStyle = `rgba(255,255,255,${0.4 * nodeAlpha})`
              ctx.font = `600 ${Math.max(6, nodeSize * 0.12)}px Inter, system-ui, sans-serif`
              ctx.fillText('children', p.px, p.py + nodeSize * 0.13)
            }
          } else {
            ctx.font = `bold ${Math.max(9, nodeSize * 0.38)}px Inter, system-ui, sans-serif`
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.shadowColor = 'rgba(0,0,0,0.5)'
            ctx.shadowBlur = 3
            ctx.fillText(String(entityData.connections), p.px, p.py)
          }
          ctx.restore()
        }

        // Label
        const labelAlpha = isDimmed ? 0.1 * fadeIn : isHovered ? 1 * fadeIn : Math.min(1, p.depthOpacity * 0.7) * fadeIn
        const labelSize = isHovered ? 12 : isRootNode ? 11 : isCategoryNode ? 10.5 : 9.5
        const labelBelow = p.idx % 2 === 0
        const labelY = labelBelow ? p.py + nodeSize * 0.6 + 5 : p.py - nodeSize * 0.6 - 14
        ctx.save()
        ctx.fillStyle = `rgba(255,255,255,${labelAlpha})`
        ctx.font = `${isHovered || isRootNode || isCategoryNode ? 700 : 500} ${labelSize}px Inter, system-ui, sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = labelBelow ? 'top' : 'bottom'
        ctx.shadowColor = 'rgba(0,0,0,0.7)'
        ctx.shadowBlur = 3
        const label = p.entity.name.length > 18 ? p.entity.name.slice(0, 16) + '\u2026' : p.entity.name
        ctx.fillText(label, p.px, labelY)
        // Sub-label on hover
        if (isHovered) {
          ctx.fillStyle = 'rgba(255,255,255,0.4)'
          ctx.font = '500 9px Inter, system-ui, sans-serif'
          ctx.textBaseline = labelBelow ? 'top' : 'bottom'
          const subLabelY = labelBelow ? labelY + 14 : labelY - 14
          if (entityData.hasChildren) {
            const treeNode = findTreeNode(knowledgeTree, entityData.treeNodeId)
            const indexed = treeNode ? countByStatus(treeNode, 'indexed') : 0
            const pending = treeNode ? countByStatus(treeNode, 'pending') : 0
            ctx.fillText(`${entityData.childCount} children${pending ? `, ${pending} pending` : ''} \u00B7 ${entityData.isExpanded ? 'click to collapse' : 'click to expand'}`, p.px, subLabelY)
          } else {
            ctx.fillText(`${entityData.type} \u00B7 click for info`, p.px, subLabelY)
          }
        }
        ctx.restore()
      }

      // Bottom-left stats badge
      ctx.save()
      const badgeX = 12
      const badgeY = h - 52
      const badgeW = 100
      const badgeH = 40
      const badgeR = 8
      ctx.fillStyle = 'rgba(12,12,20,0.7)'
      ctx.beginPath()
      ctx.moveTo(badgeX + badgeR, badgeY)
      ctx.lineTo(badgeX + badgeW - badgeR, badgeY)
      ctx.quadraticCurveTo(badgeX + badgeW, badgeY, badgeX + badgeW, badgeY + badgeR)
      ctx.lineTo(badgeX + badgeW, badgeY + badgeH - badgeR)
      ctx.quadraticCurveTo(badgeX + badgeW, badgeY + badgeH, badgeX + badgeW - badgeR, badgeY + badgeH)
      ctx.lineTo(badgeX + badgeR, badgeY + badgeH)
      ctx.quadraticCurveTo(badgeX, badgeY + badgeH, badgeX, badgeY + badgeH - badgeR)
      ctx.lineTo(badgeX, badgeY + badgeR)
      ctx.quadraticCurveTo(badgeX, badgeY, badgeX + badgeR, badgeY)
      ctx.closePath()
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,255,255,0.08)'
      ctx.lineWidth = 0.5
      ctx.stroke()
      ctx.fillStyle = 'rgba(255,255,255,0.9)'
      ctx.font = 'bold 16px Inter, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(nodes.length), badgeX + badgeW / 2, badgeY + 14)
      ctx.fillStyle = 'rgba(255,255,255,0.35)'
      ctx.font = '600 7.5px Inter, system-ui, sans-serif'
      ctx.fillText('VISIBLE', badgeX + badgeW / 2, badgeY + 29)
      ctx.restore()

      // Top-left title badge
      ctx.save()
      const titleX = 12
      const titleY = 12
      const titleW = 155
      const titleH = 26
      const titleR = 6
      ctx.fillStyle = 'rgba(12,12,20,0.65)'
      ctx.beginPath()
      ctx.moveTo(titleX + titleR, titleY)
      ctx.lineTo(titleX + titleW - titleR, titleY)
      ctx.quadraticCurveTo(titleX + titleW, titleY, titleX + titleW, titleY + titleR)
      ctx.lineTo(titleX + titleW, titleY + titleH - titleR)
      ctx.quadraticCurveTo(titleX + titleW, titleY + titleH, titleX + titleW - titleR, titleY + titleH)
      ctx.lineTo(titleX + titleR, titleY + titleH)
      ctx.quadraticCurveTo(titleX, titleY + titleH, titleX, titleY + titleH - titleR)
      ctx.lineTo(titleX, titleY + titleR)
      ctx.quadraticCurveTo(titleX, titleY, titleX + titleR, titleY)
      ctx.closePath()
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,140,50,0.15)'
      ctx.lineWidth = 0.5
      ctx.stroke()
      ctx.fillStyle = 'rgba(255,140,50,0.8)'
      ctx.font = '600 9px Inter, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('KNOWLEDGE GRAPH', titleX + titleW / 2, titleY + titleH / 2)
      ctx.restore()

      // Minimap (bottom-right corner)
      const mmW = 80
      const mmH = 50
      const mmX = w - mmW - 12
      const mmY = h - mmH - 12

      ctx.save()
      ctx.fillStyle = 'rgba(12,12,20,0.65)'
      ctx.strokeStyle = 'rgba(255,255,255,0.1)'
      ctx.lineWidth = 0.5
      ctx.beginPath()
      ctx.roundRect(mmX, mmY, mmW, mmH, 4)
      ctx.fill()
      ctx.stroke()

      const mmScale = 0.08
      const mmCx = mmX + mmW / 2
      const mmCy = mmY + mmH / 2
      for (const p of projected) {
        const dotX = mmCx + (p.px - cx) * mmScale
        const dotY = mmCy + (p.py - cy) * mmScale
        if (dotX > mmX + 2 && dotX < mmX + mmW - 2 && dotY > mmY + 2 && dotY < mmY + mmH - 2) {
          ctx.beginPath()
          ctx.arc(dotX, dotY, 1.5, 0, Math.PI * 2)
          ctx.fillStyle = oklchToCanvas(p.typeColor, 0.8 * p.depthOpacity * fadeIn)
          ctx.fill()
        }
      }
      ctx.restore()

      // Update zoom display periodically
      if (zoomDisplayRef.current && timeRef.current % 5 === 0) {
        zoomDisplayRef.current.textContent = `${Math.round(zoom * 100)}%`
      }

      animFrame.current = requestAnimationFrame(render)
    }

    animFrame.current = requestAnimationFrame(render)
    return () => {
      active = false
      cancelAnimationFrame(animFrame.current)
    }
  }, [autoRotate, simKey])

  // Mouse handlers
  const dragStartPos = useRef({ x: 0, y: 0 })
  const dragMoved = useRef(false)

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    if (e.button !== 0) return
    isDragging.current = true
    dragStartPos.current = { x: e.clientX, y: e.clientY }
    dragMoved.current = false
    lastMouse.current = { x: e.clientX, y: e.clientY }
    velocity.current = { x: 0, y: 0 }
    ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
  }, [])

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()

    if (isDragging.current) {
      const dx = e.clientX - lastMouse.current.x
      const dy = e.clientY - lastMouse.current.y
      const totalDx = e.clientX - dragStartPos.current.x
      const totalDy = e.clientY - dragStartPos.current.y
      if (Math.abs(totalDx) > 3 || Math.abs(totalDy) > 3) {
        dragMoved.current = true
      }
      velocity.current = { x: dx * 0.006, y: dy * 0.006 }
      rotRef.current.y += dx * 0.006
      rotRef.current.x = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, rotRef.current.x + dy * 0.006))
      lastMouse.current = { x: e.clientX, y: e.clientY }
      if (dragMoved.current) {
        setHoveredInfo(null)
        hoveredNodeIdx.current = null
      }
      return
    }

    // Hover detection
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    const ccx = rect.width / 2
    const ccy = rect.height / 2
    const { nodes } = simRef.current
    const zoom = zoomRef.current
    const perspective = 500
    let closestIdx: number | null = null
    let closestDist = Infinity

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]
      const entityData = node.entity
      const rotated = rotatePoint3D(node.x, node.y, node.z, rotRef.current.x, rotRef.current.y)
      const proj = project3D(rotated.x, rotated.y, rotated.z, perspective)
      const px = ccx + proj.px * zoom
      const py = ccy + proj.py * zoom

      let baseSize: number
      if (entityData.depth === 0) baseSize = 32 + Math.log2(entityData.connections + 1) * 8
      else if (entityData.depth === 1) baseSize = 22 + Math.log2((entityData.childCount || 1) + 1) * 8
      else if (entityData.hasChildren) baseSize = 16 + Math.log2((entityData.childCount || 1) + 1) * 5
      else baseSize = 10 + Math.log2(Math.min(entityData.connections, 10) + 1) * 3

      const size = Math.max(6, baseSize * proj.scale * zoom) * 0.6
      const dist = Math.sqrt((mx - px) ** 2 + (my - py) ** 2)
      if (dist < size + 8 && dist < closestDist) {
        closestDist = dist
        closestIdx = i
      }
    }

    hoveredNodeIdx.current = closestIdx
    if (closestIdx !== null) {
      const node = nodes[closestIdx]
      const entityData = node.entity
      const rotated = rotatePoint3D(node.x, node.y, node.z, rotRef.current.x, rotRef.current.y)
      const proj = project3D(rotated.x, rotated.y, rotated.z, perspective)
      setHoveredInfo({
        id: entityData.id,
        name: entityData.name,
        type: entityData.type,
        connections: entityData.connections,
        status: entityData.status,
        x: ccx + proj.px * zoom,
        y: ccy + proj.py * zoom,
        treeNodeId: entityData.treeNodeId,
        childCount: entityData.childCount,
        isExpanded: entityData.isExpanded,
        hasChildren: entityData.hasChildren,
        depth: entityData.depth,
      })
      canvas.style.cursor = 'pointer'
    } else {
      setHoveredInfo(null)
      canvas.style.cursor = isDragging.current ? 'grabbing' : 'grab'
    }
  }, [])

  const handlePointerUp = useCallback(() => {
    isDragging.current = false
  }, [])

  // Click handler: toggle expand/collapse for nodes with children, show info for leaf nodes
  const handleClick = useCallback(() => {
    if (dragMoved.current) return
    setSelectedLeafNode(null)  // Dismiss any open info panel
    if (hoveredNodeIdx.current === null) return
    const { nodes } = simRef.current
    const entityData = nodes[hoveredNodeIdx.current].entity

    if (entityData.hasChildren) {
      setExpandedNodes(prev => {
        const next = new Set(prev)
        if (next.has(entityData.treeNodeId)) {
          next.delete(entityData.treeNodeId)
          const treeNode = findTreeNode(knowledgeTree, entityData.treeNodeId)
          if (treeNode) {
            function collapseDescendants(node: TreeNode) {
              for (const child of node.children) {
                next.delete(child.id)
                collapseDescendants(child)
              }
            }
            collapseDescendants(treeNode)
          }
        } else {
          next.add(entityData.treeNodeId)
        }
        return next
      })
      setSimKey(k => k + 1)
    } else {
      // Leaf node: show info panel instead of calling onNodeClick
      const node = nodes[hoveredNodeIdx.current]
      const perspective = 500
      const rotated = rotatePoint3D(node.x, node.y, node.z, rotRef.current.x, rotRef.current.y)
      const proj = project3D(rotated.x, rotated.y, rotated.z, perspective)
      const zoom = zoomRef.current
      const cW = canvasSizeRef.current.w || 900
      const cH = canvasSizeRef.current.h || 640
      setSelectedLeafNode({
        id: entityData.id,
        name: entityData.name,
        type: entityData.type,
        connections: entityData.connections,
        status: entityData.status,
        treeNodeId: entityData.treeNodeId,
        depth: entityData.depth,
        x: cW / 2 + proj.px * zoom,
        y: cH / 2 + proj.py * zoom,
      })
    }
  }, [onNodeClick])

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault()
    transitioningRef.current = false  // Cancel auto-fit
    zoomRef.current = Math.max(0.2, Math.min(3.0, zoomRef.current - e.deltaY * 0.001))
  }, [])

  // Navigation handlers
  const resetView = useCallback(() => {
    rotRef.current = { x: -0.15, y: 0 }
    targetZoomRef.current = 1
    transitioningRef.current = true
    velocity.current = { x: 0, y: 0 }
  }, [])

  const zoomIn = useCallback(() => {
    transitioningRef.current = false  // Cancel auto-fit
    zoomRef.current = Math.min(3.0, zoomRef.current + 0.15)
  }, [])

  const zoomOut = useCallback(() => {
    transitioningRef.current = false  // Cancel auto-fit
    zoomRef.current = Math.max(0.2, zoomRef.current - 0.15)
  }, [])

  const collapseAll = useCallback(() => {
    setExpandedNodes(new Set(['root']))
    setSimKey(k => k + 1)
    resetView()
  }, [resetView])

  const expandAll = useCallback(() => {
    const allExpandable = new Set<string>()
    function walkExpand(node: TreeNode) {
      if (node.children.length > 0) {
        allExpandable.add(node.id)
        for (const child of node.children) {
          walkExpand(child)
        }
      }
    }
    walkExpand(knowledgeTree)
    setExpandedNodes(allExpandable)
    setSimKey(k => k + 1)
  }, [])

  // Breadcrumb: path to the hovered node
  const breadcrumbItems = useMemo(() => {
    if (!hoveredInfo) return [{ label: 'Root', id: 'root' }]
    const path = getTreePath(knowledgeTree, hoveredInfo.treeNodeId)
    return path.map(n => ({ label: n.name, id: n.id }))
  }, [hoveredInfo])

  // Click hint
  const clickHint = hoveredInfo?.hasChildren
    ? (hoveredInfo.isExpanded ? 'Click to collapse' : 'Click to expand')
    : 'Click for info'

  return (
    <div className="relative">
      {/* Breadcrumb bar */}
      <div className="flex items-center gap-1 mb-2 px-1">
        {breadcrumbItems.map((item, i) => (
          <div key={item.id} className="flex items-center gap-1">
            {i > 0 && <ChevronRight className="size-3 text-white/25" />}
            <span className={`text-xs px-1.5 py-0.5 rounded transition-colors ${
              i === breadcrumbItems.length - 1
                ? 'text-white font-semibold'
                : 'text-white/50'
            }`}>
              {item.label}
            </span>
          </div>
        ))}
      </div>

      {/* Canvas container */}
      <div
        ref={containerRef}
        className="relative w-full h-[640px] select-none overflow-hidden rounded-lg"
      >
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onClick={handleClick}
          onWheel={handleWheel}
        />

        {/* Hover tooltip */}
        {hoveredInfo && (
          <div
            className="absolute z-30 pointer-events-none"
            style={{
              left: Math.min(hoveredInfo.x + 16, canvasW - 220),
              top: Math.max(hoveredInfo.y - 60, 8),
              transform: 'translateX(0)',
            }}
          >
            <div className="rounded-lg border border-white/10 bg-black/80 backdrop-blur-md px-3 py-2 shadow-xl">
              <div className="flex items-center gap-1.5 mb-1">
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: oklchToCanvas(hoveredInfo.type === 'root' ? 'oklch(0.7 0.24 41)' : hoveredInfo.type === 'category' ? 'oklch(0.73 0.19 55)' : 'oklch(0.65 0.16 240)') }}
                />
                <span className="text-xs font-semibold text-white">{hoveredInfo.name}</span>
              </div>
              <div className="flex items-center gap-3 text-[10px] text-white/50">
                {hoveredInfo.hasChildren ? (
                  <>
                    <span>{hoveredInfo.childCount} children</span>
                    <span className="capitalize">{hoveredInfo.type}</span>
                    <span>{hoveredInfo.isExpanded ? 'Expanded' : 'Collapsed'}</span>
                  </>
                ) : (
                  <>
                    <span className="capitalize">{hoveredInfo.type}</span>
                    <span className="flex items-center gap-0.5">
                      <Link2 className="size-2.5" />
                      <span className="tabular-nums">{hoveredInfo.connections} connections</span>
                    </span>
                    <span className="capitalize">{hoveredInfo.status}</span>
                  </>
                )}
              </div>
              <p className="text-[10px] text-orange-400/70 pt-0.5 italic">
                {clickHint}
              </p>
            </div>
          </div>
        )}

        {/* Leaf node info panel */}
        {selectedLeafNode && (
          <div
            className="absolute z-40 pointer-events-auto"
            style={{
              left: Math.min(selectedLeafNode.x + 20, canvasW - 240),
              top: Math.max(selectedLeafNode.y - 40, 8),
            }}
          >
            <div className="rounded-xl border border-white/15 bg-black/90 backdrop-blur-xl px-4 py-3 shadow-2xl min-w-[200px]">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span
                    className="size-3 rounded-full"
                    style={{
                      backgroundColor: oklchToCanvas(
                        selectedLeafNode.type === 'item' ? 'oklch(0.73 0.19 55)' : 'oklch(0.65 0.16 240)'
                      ),
                    }}
                  />
                  <span className="text-sm font-bold text-white">{selectedLeafNode.name}</span>
                </div>
                <button
                  className="text-white/40 hover:text-white transition-colors"
                  onClick={() => setSelectedLeafNode(null)}
                >
                  <X className="size-3.5" />
                </button>
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-white/50">Type</span>
                  <span className="text-white/80 capitalize">{selectedLeafNode.type}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-white/50">Connections</span>
                  <span className="text-white/80 tabular-nums">{selectedLeafNode.connections}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-white/50">Status</span>
                  <span className={`capitalize ${
                    selectedLeafNode.status === 'indexed' ? 'text-emerald-400' :
                    selectedLeafNode.status === 'pending' ? 'text-amber-400' :
                    'text-red-400'
                  }`}>{selectedLeafNode.status}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-white/50">Depth</span>
                  <span className="text-white/80 tabular-nums">Level {selectedLeafNode.depth}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Control panel */}
        <div className="absolute top-3 right-3 flex flex-col gap-1.5 z-20">
          <Button
            variant="outline"
            size="icon"
            className="size-7 bg-black/60 backdrop-blur-sm border-white/10 hover:bg-white/10 text-white/70 hover:text-white"
            onClick={(e) => { e.stopPropagation(); collapseAll() }}
            title="Collapse all"
          >
            <ChevronDown className="size-3" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-7 bg-black/60 backdrop-blur-sm border-white/10 hover:bg-white/10 text-white/70 hover:text-white"
            onClick={(e) => { e.stopPropagation(); expandAll() }}
            title="Expand all"
          >
            <ChevronRight className="size-3" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-7 bg-black/60 backdrop-blur-sm border-white/10 hover:bg-white/10 text-white/70 hover:text-white"
            onClick={(e) => { e.stopPropagation(); setAutoRotate((prev) => !prev) }}
            title={autoRotate ? 'Pause auto-rotate' : 'Start auto-rotate'}
          >
            {autoRotate ? <Pause className="size-3" /> : <Play className="size-3" />}
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-7 bg-black/60 backdrop-blur-sm border-white/10 hover:bg-white/10 text-white/70 hover:text-white"
            onClick={(e) => { e.stopPropagation(); resetView() }}
            title="Reset view"
          >
            <RotateCcw className="size-3" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-7 bg-black/60 backdrop-blur-sm border-white/10 hover:bg-white/10 text-white/70 hover:text-white"
            onClick={(e) => { e.stopPropagation(); zoomIn() }}
            title="Zoom in"
          >
            <ZoomIn className="size-3" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-7 bg-black/60 backdrop-blur-sm border-white/10 hover:bg-white/10 text-white/70 hover:text-white"
            onClick={(e) => { e.stopPropagation(); zoomOut() }}
            title="Zoom out"
          >
            <ZoomOut className="size-3" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-7 bg-black/60 backdrop-blur-sm border-white/10 hover:bg-white/10 text-white/70 hover:text-white"
            onClick={(e) => { e.stopPropagation(); autoFitZoom(simRef.current.nodes) }}
            title="Fit to view"
          >
            <Maximize2 className="size-3" />
          </Button>
          {/* Zoom level indicator */}
          <span ref={zoomDisplayRef} className="text-[9px] text-white/40 text-center tabular-nums">100%</span>
        </div>

        {/* Interaction hint */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20">
          <div className="flex items-center gap-1.5 text-[10px] text-white/40 italic bg-black/40 backdrop-blur-sm px-2.5 py-1 rounded-full">
            <MousePointerClick className="size-3" />
            Drag to rotate · Scroll to zoom · {clickHint}
          </div>
        </div>
      </div>

      {/* Legend below graph */}
      <div className="mt-3 space-y-2 px-2 pb-1">
        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
          {knowledgeTree.children.map(child => (
            <div key={child.id} className="flex items-center gap-1.5">
              <span
                className="size-2.5 rounded-full"
                style={{ backgroundColor: oklchToCanvas(child.oklchColor) }}
              />
              <span className="text-[10px] text-muted-foreground">{child.name}</span>
            </div>
          ))}
          <div className="flex items-center gap-2 pl-2 border-l border-border">
            <svg width="34" height="8" className="shrink-0">
              <line x1="0" y1="4" x2="14" y2="4" stroke="oklch(0.7 0.24 41)" strokeWidth="0.6" strokeOpacity="0.25" />
              <line x1="20" y1="4" x2="34" y2="4" stroke="oklch(0.7 0.24 41)" strokeWidth="2.4" strokeOpacity="0.7" />
            </svg>
            <span className="text-[10px] text-muted-foreground">Weak → Strong relationship</span>
          </div>
          <div className="flex items-center gap-2 pl-2 border-l border-border">
            <span className="text-[10px] text-white/60">&#9660;</span>
            <span className="text-[10px] text-muted-foreground">Expanded</span>
          </div>
          <div className="flex items-center gap-2 pl-2 border-l border-border">
            <span className="size-2 rounded-full ring-2 ring-state-ok/60" />
            <span className="text-[10px] text-muted-foreground">Indexed</span>
          </div>
          <div className="flex items-center gap-2 pl-2 border-l border-border">
            <span className="size-2 rounded-full ring-2 ring-state-warn/60 animate-pulse" />
            <span className="text-[10px] text-muted-foreground">Pending</span>
          </div>
          <div className="flex items-center gap-2 pl-2 border-l border-border">
            <span className="size-2 rounded-full ring-2 ring-state-error/60" />
            <span className="text-[10px] text-muted-foreground">Failed</span>
          </div>
        </div>
      </div>
    </div>
  )
}

// --- Entity Preview Cards (grid above the entities table) ---
function EntityPreviewCards({
  entities,
  onOpenDetail,
}: {
  entities: KnowledgeEntityItem[]
  onOpenDetail: (entity: KnowledgeEntityItem) => void
}) {
  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="show"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4"
    >
      {entities.map((entity) => {
        const Icon = entityTypeIcon[entity.type] || Box
        const content = getEntityContent(entity.id)
        const hasContent = content.length > 0
        return (
          <motion.div key={entity.id} variants={itemVariants}>
            <Card
              onClick={() => onOpenDetail(entity)}
              className="hover-lift-glow accent-bar-top gradient-border relative overflow-hidden cursor-pointer hover:border-primary/40 transition-colors group h-full"
            >
              <CardContent className="p-4 relative">
                {/* Top: icon chip + status badge */}
                <div className="flex items-start justify-between mb-2.5">
                  <div
                    className={`flex size-8 items-center justify-center rounded-lg border ${entityTypeFill[entity.type] || entityTypeFill.entity} transition-transform duration-300 group-hover:scale-110`}
                  >
                    <Icon className="size-4" />
                  </div>
                  <Badge
                    className={`text-[9px] border capitalize ${entityStatusBg[entity.status]}`}
                  >
                    {entity.status}
                  </Badge>
                </div>
                {/* Middle: name + content snippet */}
                <div className="mb-2.5 min-h-[48px]">
                  <p className="text-sm font-semibold leading-tight truncate mb-1">
                    {entity.name}
                  </p>
                  {hasContent ? (
                    <p className="text-[11px] text-muted-foreground leading-snug line-clamp-2">
                      {content}
                    </p>
                  ) : (
                    <p className="text-[11px] text-muted-foreground/60 italic leading-snug line-clamp-2">
                      No preview available
                    </p>
                  )}
                </div>
                {/* Bottom: type + connections count */}
                <div className="flex items-center justify-between pt-2 border-t border-border/40">
                  <Badge variant="outline" className="text-[9px] capitalize">
                    {entity.type}
                  </Badge>
                  <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                    <Link2 className="size-3" />
                    <span className="tabular-nums font-medium">{entity.connections}</span>
                    <span>links</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )
      })}
    </motion.div>
  )
}

// --- Memory Usage radial chart + mini stat cards ---
function MemoryUsageRadial() {
  return (
    <motion.div variants={itemVariants}>
      <Card className="gradient-border relative overflow-hidden h-full transition-all duration-300 hover:shadow-lg hover:shadow-primary/5 group">
        <div className="absolute inset-0 bg-radial-fade opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
        <CardHeader className="pb-3 relative">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Activity className="size-4 text-primary" />
            Memory Usage
          </CardTitle>
          <CardDescription className="text-xs mt-0.5">
            Vector store capacity utilization and throughput metrics
          </CardDescription>
        </CardHeader>
        <CardContent className="relative">
          <div className="flex flex-col sm:flex-row items-center gap-5">
            {/* Radial progress chart */}
            <div className="relative w-[160px] h-[160px] shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <RadialBarChart
                  data={memoryRadialData}
                  startAngle={90}
                  endAngle={-270}
                  innerRadius="70%"
                  outerRadius="100%"
                  cx="50%"
                  cy="50%"
                >
                  <defs>
                    <linearGradient id="radial-grad" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="oklch(0.7 0.24 41)" stopOpacity={1} />
                      <stop offset="100%" stopColor="oklch(0.7 0.2 145)" stopOpacity={0.7} />
                    </linearGradient>
                  </defs>
                  <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
                  <RadialBar
                    background={{ fill: 'oklch(0.3 0 0 / 0.4)' }}
                    dataKey="value"
                    cornerRadius={8}
                    fill="url(#radial-grad)"
                  />
                </RadialBarChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-2xl font-bold tracking-tight tabular-nums">{MEMORY_USAGE_PCT}%</span>
                <span className="text-[9px] uppercase tracking-wider text-muted-foreground">used</span>
              </div>
            </div>
            {/* Usage breakdown */}
            <div className="flex-1 grid grid-cols-1 gap-3 w-full">
              <div className="text-xs text-muted-foreground leading-relaxed">
                <span className="font-semibold text-foreground tabular-nums">8.5 MB</span> of{' '}
                <span className="font-semibold text-foreground tabular-nums">12.5 MB</span> allocated ·{' '}
                <span className="text-state-ok font-medium tabular-nums">4.0 MB</span> free
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-primary" />
                    <span className="text-[10px] text-muted-foreground">Documents</span>
                  </div>
                  <span className="text-[10px] font-medium tabular-nums">4.5 MB</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-state-ok" />
                    <span className="text-[10px] text-muted-foreground">Embeddings</span>
                  </div>
                  <span className="text-[10px] font-medium tabular-nums">2.8 MB</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-state-info" />
                    <span className="text-[10px] text-muted-foreground">Cache</span>
                  </div>
                  <span className="text-[10px] font-medium tabular-nums">1.2 MB</span>
                </div>
              </div>
            </div>
          </div>

          {/* 3 mini stat cards with sparklines */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-4 pt-4 border-t border-border/40">
            {memoryMiniStatCards.map((stat) => (
              <div
                key={stat.label}
                className="rounded-lg border border-border/50 bg-muted/20 p-2.5 hover:border-border transition-colors"
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className={`flex size-6 items-center justify-center rounded-md border ${stat.bg}`}>
                    <stat.icon className={`size-3 ${stat.color}`} />
                  </div>
                  <Sparkline data={stat.sparkData} width={48} height={20} color={stat.sparkColor} showArea={false} />
                </div>
                <div className="text-base font-bold tracking-tight tabular-nums">{stat.value}</div>
                <p className="text-[9px] uppercase tracking-wider text-muted-foreground mt-0.5">{stat.label}</p>
                <p className="text-[10px] text-muted-foreground truncate mt-0.5">{stat.subtext}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </motion.div>
  )
}

export function AreaKnowledge() {
  // Query hooks for data
  const { data: knowledgeEntities = [], isLoading: entitiesLoading } = useKnowledgeEntities()
  const { data: documents = [], isLoading: docsLoading } = useDocuments()
  const { data: memoryStats, isLoading: statsLoading } = useMemoryStats()
  const deleteEntityMutation = useDeleteEntity()

  // Default memoryStats when loading
  const memStats = memoryStats ?? {
    totalEntities: 0,
    totalConnections: 0,
    documentsIndexed: 0,
    documentsFailed: 0,
    embeddingProvider: '',
    embeddingModel: '',
    vectorDimensions: 0,
  }

  // UI-only state from store
  const openModal = useAdminStore((s) => s.openModal)
  const openDelete = useAdminStore((s) => s.openDelete)
  const setEntityDetail = useAdminStore((s) => s.setEntityDetail)

  const [entityFilter, setEntityFilter] = useState('')
  const [entityTypeFilter, setEntityTypeFilter] = useState<'all' | 'document' | 'entity'>('all')
  const [entitySortKey, setEntitySortKey] = useState<'name-asc' | 'name-desc' | 'connections' | 'status'>('name-asc')
  const [docFilter, setDocFilter] = useState('')
  const [graphRefreshKey, setGraphRefreshKey] = useState(0)

  // Embedding performance bar data — derived from query data
  const embeddingPerformanceData = useMemo(
    () =>
      documents
        .filter((d) => d.chunks > 0)
        .map((d) => ({
          name: d.name.length > 14 ? d.name.slice(0, 12) + '\u2026' : d.name,
          chunks: d.chunks,
        })),
    [documents],
  )

  // Documents tab — UI-only local state (no store changes needed)
  const [pendingUploads, setPendingUploads] = useState<PendingUpload[]>([])
  const [selectedDocIds, setSelectedDocIds] = useState<Set<string>>(new Set())
  const [deleteDialogState, setDeleteDialogState] = useState<{
    open: boolean
    count: number
    names: string[]
  }>({ open: false, count: 0, names: [] })

  const filteredEntities = useMemo(() => {
    // Start with the text filter (name OR type matches)
    const q = entityFilter.trim().toLowerCase()
    let list = knowledgeEntities.filter(
      (e) =>
        e.name.toLowerCase().includes(q) || e.type.toLowerCase().includes(q),
    )
    // Apply type filter
    if (entityTypeFilter !== 'all') {
      list = list.filter((e) => e.type === entityTypeFilter)
    }
    // Apply sort
    const sorted = [...list]
    switch (entitySortKey) {
      case 'name-asc':
        sorted.sort((a, b) => a.name.localeCompare(b.name))
        break
      case 'name-desc':
        sorted.sort((a, b) => b.name.localeCompare(a.name))
        break
      case 'connections':
        sorted.sort((a, b) => b.connections - a.connections)
        break
      case 'status':
        // indexed → pending → failed (stable within each group by id)
        sorted.sort((a, b) => {
          const order = { indexed: 0, pending: 1, failed: 2 } as const
          const d = order[a.status] - order[b.status]
          return d !== 0 ? d : a.id - b.id
        })
        break
    }
    return sorted
  }, [entityFilter, entityTypeFilter, entitySortKey, knowledgeEntities])

  // Preview cards: filter by name (case-insensitive) AND show only entities with content.
  // Also respects the type filter so the preview grid stays in sync with the table.
  const previewEntities = useMemo(() => {
    const q = entityFilter.trim().toLowerCase()
    const nameFiltered = q
      ? knowledgeEntities.filter((e) => e.name.toLowerCase().includes(q))
      : knowledgeEntities
    const typeFiltered =
      entityTypeFilter === 'all'
        ? nameFiltered
        : nameFiltered.filter((e) => e.type === entityTypeFilter)
    // Show only entities that have content (skip empty content ones)
    const withContent = typeFiltered.filter((e) => getEntityContent(e.id).length > 0)
    return withContent.slice(0, 6)
  }, [entityFilter, entityTypeFilter, knowledgeEntities])

  const filteredDocs = useMemo(() => {
    if (!docFilter.trim()) return documents
    const q = docFilter.toLowerCase()
    return documents.filter((d) => d.name.toLowerCase().includes(q) || d.status.toLowerCase().includes(q))
  }, [docFilter, documents])

  const indexedCount = knowledgeEntities.filter((e) => e.status === 'indexed').length
  const pendingCount = knowledgeEntities.filter((e) => e.status === 'pending').length
  const failedCount = knowledgeEntities.filter((e) => e.status === 'failed').length
  const maxChunks = Math.max(...documents.map((d) => d.chunks), 1)

  const handleDeleteEntity = (entity: (typeof knowledgeEntities)[number]) => {
    openDelete('entity', entity.name, () => {
      deleteEntityMutation.mutate(entity.id)
    })
  }

  const handleEditEntity = (entity: (typeof knowledgeEntities)[number]) => {
    openModal('entity', entity)
  }

  const handleRefreshGraph = () => {
    setGraphRefreshKey((k) => k + 1)
    const topEntities = knowledgeEntities.slice(0, 11)
    const edgeCount = topEntities.reduce((s, e) => s + Math.min(e.connections, 3), 0)
    toast.success('Knowledge graph refreshed', {
      description: `Re-rendered ${topEntities.length} nodes with ${edgeCount} weighted edges.`,
    })
  }

  const handleNodeClick = (id: number) => {
    const ent = knowledgeEntities.find((e) => e.id === id)
    setEntityDetail(id)
    if (ent) {
      toast.info(`Opening "${ent.name}"`, {
        description: `${ent.type} · ${ent.connections} connections · ${ent.status}.`,
      })
    }
  }

  const handleOpenDetail = (entity: KnowledgeEntityItem) => {
    setEntityDetail(entity.id)
    toast.info(`Opening "${entity.name}"`, {
      description: `${entity.type} · ${entity.connections} connections · ${entity.status}.`,
    })
  }

  const handleEntityTypeFilter = (filter: 'all' | 'document' | 'entity') => {
    setEntityTypeFilter(filter)
    const label =
      filter === 'all' ? 'all types' : filter === 'document' ? 'documents only' : 'entities only'
    const count =
      filter === 'all'
        ? knowledgeEntities.length
        : knowledgeEntities.filter((e) => e.type === filter).length
    toast.info('Filter applied', {
      description: `Showing ${count} of ${knowledgeEntities.length} entities · ${label}.`,
    })
  }

  const handleEntitySort = (key: typeof entitySortKey) => {
    setEntitySortKey(key)
    const labels: Record<typeof entitySortKey, string> = {
      'name-asc': 'Name (A-Z)',
      'name-desc': 'Name (Z-A)',
      connections: 'Connections (most)',
      status: 'Status',
    }
    toast.info('Sort applied', { description: `Sorted by ${labels[key]}.` })
  }

  const clearEntityFilter = () => {
    setEntityFilter('')
    setEntityTypeFilter('all')
    toast.info('Filters cleared', {
      description: `Showing all ${knowledgeEntities.length} entities.`,
    })
  }

  // --- Documents tab: file upload, selection, bulk actions ---

  const handleFilesAdded = (files: File[]) => {
    const valid: File[] = []
    files.forEach((file) => {
      const ext = getFileExtension(file.name)
      if (!ALLOWED_EXTENSIONS.includes(ext)) {
        toast.error('Unsupported file type', {
          description: `${file.name} — only PDF, DOCX, TXT, MD, CSV are supported.`,
        })
        return
      }
      if (file.size > MAX_FILE_SIZE) {
        toast.error('File too large', {
          description: `${file.name} is ${formatFileSize(file.size)} — max is 25MB.`,
        })
        return
      }
      valid.push(file)
    })

    if (valid.length === 0) return

    toast.success(`Queued ${valid.length} file(s) for upload`, {
      description: valid.map((f) => f.name).join(', '),
    })

    valid.forEach((file) => {
      const id = `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      const ext = getFileExtension(file.name)
      setPendingUploads((prev) => [
        ...prev,
        { id, name: file.name, size: file.size, ext, progress: 0 },
      ])

      // Animate progress 0→100% over ~1.5s, then toast success and remove
      const startTime = Date.now()
      const interval = setInterval(() => {
        const elapsed = Date.now() - startTime
        const pct = Math.min(100, Math.round((elapsed / UPLOAD_DURATION) * 100))
        setPendingUploads((prev) =>
          prev.map((u) => (u.id === id ? { ...u, progress: pct } : u)),
        )
        if (pct >= 100) {
          clearInterval(interval)
          toast.success(`File uploaded: ${file.name}`)
          // Brief delay so the user sees 100% before the row clears
          setTimeout(() => {
            setPendingUploads((prev) => prev.filter((u) => u.id !== id))
          }, 350)
        }
      }, 60)
    })
  }

  const toggleDocSelection = (docId: string) => {
    setSelectedDocIds((prev) => {
      const next = new Set(prev)
      if (next.has(docId)) next.delete(docId)
      else next.add(docId)
      return next
    })
  }

  const headerCheckboxState: 'all' | 'some' | 'none' =
    selectedDocIds.size === 0
      ? 'none'
      : selectedDocIds.size === filteredDocs.length
        ? 'all'
        : 'some'

  const toggleSelectAll = () => {
    if (selectedDocIds.size === filteredDocs.length && filteredDocs.length > 0) {
      setSelectedDocIds(new Set())
    } else {
      setSelectedDocIds(new Set(filteredDocs.map((d) => String(d.id))))
    }
  }

  const clearSelection = () => setSelectedDocIds(new Set())

  const selectedDocs = useMemo(
    () => documents.filter((d) => selectedDocIds.has(String(d.id))),
    [selectedDocIds, documents],
  )

  const handleBulkReindex = () => {
    const n = selectedDocIds.size
    toast.success(`Re-indexing ${n} document(s)...`, {
      description: `${n} document${n === 1 ? '' : 's'} queued for re-indexing.`,
    })
    setSelectedDocIds(new Set())
  }

  const handleBulkExport = () => {
    const rows = selectedDocs.map((d) => ({
      id: d.id,
      name: d.name,
      chunks: d.chunks,
      size: d.size,
      date: d.date,
      status: d.status,
    }))
    exportToCsv('selected-documents.csv', rows)
    toast.success(`Exported ${rows.length} document(s)`, {
      description: 'CSV download started.',
    })
    setSelectedDocIds(new Set())
  }

  const openBulkDelete = () => {
    setDeleteDialogState({
      open: true,
      count: selectedDocIds.size,
      names: selectedDocs.map((d) => d.name),
    })
  }

  const openSingleDelete = (docName: string) => {
    setDeleteDialogState({
      open: true,
      count: 1,
      names: [docName],
    })
  }

  const handleConfirmDelete = () => {
    const n = deleteDialogState.count
    toast.success(`Deleted ${n} document(s)`)
    setSelectedDocIds(new Set())
    setDeleteDialogState({ open: false, count: 0, names: [] })
  }

  const handleSingleReindex = (docName: string) => {
    toast.success('Re-indexing document...', { description: docName })
  }

  const handleSinglePreview = (docName: string) => {
    toast.info('Opening preview...', { description: docName })
  }

  const handleSingleDownload = (docName: string) => {
    toast.info('Preparing download...', { description: docName })
  }

  // Header summary stats
  const summaryStats = [
    {
      label: 'Total Entities',
      value: knowledgeEntities.length,
      icon: Database,
      accent: 'text-primary',
      dot: 'bg-primary',
      bg: 'bg-primary/10 border-primary/20',
    },
    {
      label: 'Indexed',
      value: indexedCount,
      icon: CheckCircle2,
      accent: 'text-state-ok',
      dot: 'bg-state-ok',
      bg: 'bg-state-ok/10 border-state-ok/20',
    },
    {
      label: 'Pending',
      value: pendingCount,
      icon: AlertCircle,
      accent: 'text-state-warn',
      dot: 'bg-state-warn',
      bg: 'bg-state-warn/10 border-state-warn/20',
    },
    {
      label: 'Failed',
      value: failedCount,
      icon: XCircle,
      accent: 'text-state-error',
      dot: 'bg-state-error',
      bg: 'bg-state-error/10 border-state-error/20',
    },
  ]

  const memoryStatCards = [
    {
      icon: Database,
      label: 'Total Entities',
      value: memStats.totalEntities,
      subtext: 'across knowledge graph',
      color: 'text-primary',
      bg: 'bg-primary/10 border-primary/20',
      sparkData: memorySparklines.entities,
      trend: '+3' as const,
      trendUp: true,
    },
    {
      icon: HardDrive,
      label: 'Total Connections',
      value: memStats.totalConnections,
      subtext: 'entity links',
      color: 'text-state-ok',
      bg: 'bg-state-ok/10 border-state-ok/20',
      sparkData: memorySparklines.connections,
      trend: '+22',
      trendUp: true,
    },
    {
      icon: FileText,
      label: 'Documents Indexed',
      value: memStats.documentsIndexed,
      subtext: `${memStats.documentsFailed} failed`,
      color: 'text-state-info',
      bg: 'bg-state-info/10 border-state-info/20',
      sparkData: memorySparklines.documents,
      trend: '+201',
      trendUp: true,
    },
    {
      icon: Cpu,
      label: 'Avg Embedding ms',
      value: 178,
      subtext: `${memStats.vectorDimensions}d · ${memStats.embeddingModel}`,
      color: 'text-primary',
      bg: 'bg-primary/10 border-primary/20',
      sparkData: memorySparklines.embedding,
      trend: '-4',
      trendUp: false,
    },
  ]

  // Loading skeleton
  const isLoading = entitiesLoading || docsLoading || statsLoading
  if (isLoading) {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-end">
          <Skeleton className="h-8 w-24" />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="gradient-border">
              <CardContent className="p-4">
                <div className="flex items-center justify-between mb-2.5">
                  <Skeleton className="size-7 rounded-md" />
                  <Skeleton className="size-1.5 rounded-full" />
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
      {/* Header — Add Entity button only (title rendered by page.tsx) */}
      <motion.div variants={itemVariants} className="flex items-center justify-end">
        <Button
          size="sm"
          className="h-8 gap-1.5 glow-primary"
          onClick={() => openModal('entity')}
        >
          <Plus className="size-3.5" />
          Add Entity
        </Button>
      </motion.div>

      {/* Header summary - 4 stat cards with colored indicators */}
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
                  <span className={`size-1.5 rounded-full ${stat.dot}`} />
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl font-bold tracking-tight">
                    <AnimatedNumber value={stat.value} />
                  </span>
                  <span className="text-[10px] text-muted-foreground">entities</span>
                </div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-0.5">
                  {stat.label}
                </p>
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>

      <Tabs defaultValue="knowledge">
        <TabsList>
          <TabsTrigger value="knowledge" className="gap-1.5">
            <GitGraph className="size-3.5" />
            Knowledge
            <Badge variant="secondary" className="ml-0.5 h-4 min-w-4 px-1 text-[9px] tabular-nums">
              {knowledgeEntities.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="documents" className="gap-1.5">
            <FileText className="size-3.5" />
            Documents
            <Badge variant="secondary" className="ml-0.5 h-4 min-w-4 px-1 text-[9px] tabular-nums">
              {documents.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="memory-stats" className="gap-1.5">
            <Database className="size-3.5" />
            Memory Stats
          </TabsTrigger>
        </TabsList>

        {/* Knowledge Entities — graph + preview cards + table */}
        <TabsContent value="knowledge" className="mt-4 space-y-4">
          {/* Enhanced Knowledge Graph */}
          <motion.div variants={itemVariants}>
            <Card className="gradient-border relative overflow-hidden">
              <div className="absolute inset-0 bg-radial-fade opacity-0 transition-opacity duration-500 pointer-events-none" />
              <CardHeader className="pb-2 relative">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                      <CircleDot className="size-4 text-primary" />
                      Knowledge Graph Preview
                    </CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      Top entities and their relationships — node color by type, line thickness by relationship strength
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1.5 text-xs"
                      onClick={handleRefreshGraph}
                    >
                      <RefreshCw className="size-3.5" />
                      Refresh graph
                    </Button>
                    <ExportMenu
                      filename="knowledge-entities"
                      data={knowledgeEntities}
                      entityLabel="entities"
                    />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="relative">
                <div className="rounded-lg border border-border/50 bg-muted/20 overflow-hidden">
                  <motion.div
                    key={graphRefreshKey}
                    initial={{ scale: 0.95, opacity: 0.5 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <KnowledgeGraph
                      entities={knowledgeEntities}
                      onNodeClick={handleNodeClick}
                    />
                  </motion.div>
                </div>
              </CardContent>
            </Card>
          </motion.div>

          {/* Entity Preview Cards grid */}
          <motion.div variants={itemVariants}>
            <Card className="gradient-border relative overflow-hidden">
              <CardHeader className="pb-3 relative">
                <div>
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <Layers className="size-4 text-primary" />
                    Entity Preview
                  </CardTitle>
                  <CardDescription className="text-xs mt-0.5">
                    Quick visual cards for top entities — click any card to view details
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="relative">
                {knowledgeEntities.length === 0 ? (
                  <EmptyState
                    icon={BookOpen}
                    title="No knowledge entities"
                    description="Add documents or entities to build your knowledge base"
                    action={{ label: 'Add Entity', onClick: () => openModal('entity') }}
                  />
                ) : previewEntities.length === 0 ? (
                  <EmptyState
                    icon={Search}
                    title="No matching entities"
                    description="No entities with content match your search. Try a different query or clear the type filter."
                  />
                ) : (
                  <>
                    <EntityPreviewCards
                      entities={previewEntities}
                      onOpenDetail={handleOpenDetail}
                    />
                    <div className="mt-3 flex items-center justify-center">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          const tableEl = document.getElementById('entities-table-card')
                          tableEl?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                        }}
                      >
                        View all {filteredEntities.length} in table
                        <ArrowUpRight className="size-3" />
                      </Button>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </motion.div>

          {/* Entities table with quick-actions toolbar */}
          <motion.div variants={itemVariants} id="entities-table-card" className="scroll-mt-4">
            <Card className="gradient-border relative overflow-hidden">
              <CardHeader className="pb-3 relative">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                      <Database className="size-4 text-primary" />
                      Entities
                    </CardTitle>
                    <CardDescription className="text-xs mt-0.5 tabular-nums">
                      <span>{filteredEntities.length}</span> of <span>{knowledgeEntities.length}</span> entities
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="relative">
                {knowledgeEntities.length === 0 ? (
                  <EmptyState
                    icon={BookOpen}
                    title="No knowledge entities"
                    description="Add documents or entities to build your knowledge base"
                    action={{ label: 'Add Entity', onClick: () => openModal('entity') }}
                  />
                ) : (
                <>
                {/* Quick-actions toolbar — search + filter + sort + count + add */}
                <div className="flex flex-wrap items-center gap-2 mb-3">
                  {/* Prominent search input — wider on sm+, with Search icon + Clear X */}
                  <div className="relative w-full sm:w-64">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground pointer-events-none" />
                    <Input
                      placeholder="Search entities by name or type..."
                      value={entityFilter}
                      onChange={(e) => setEntityFilter(e.target.value)}
                      className="h-8 pl-8 pr-8 text-xs"
                      aria-label="Search entities"
                    />
                    {entityFilter && (
                      <button
                        type="button"
                        aria-label="Clear search"
                        onClick={() => {
                          setEntityFilter('')
                          toast.info('Search cleared')
                        }}
                        className="absolute right-2 top-1/2 -translate-y-1/2 flex size-5 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                      >
                        <X className="size-3" />
                      </button>
                    )}
                  </div>

                  {/* Filter by type dropdown */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 gap-1.5 text-xs"
                      >
                        <Filter className="size-3.5 text-muted-foreground" />
                        Type: {entityTypeFilter === 'all' ? 'All' : entityTypeFilter === 'document' ? 'Documents' : 'Entities'}
                        <ChevronDown className="size-3 text-muted-foreground" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-44">
                      {([
                        { value: 'all', label: 'All types' },
                        { value: 'document', label: 'Documents only' },
                        { value: 'entity', label: 'Entities only' },
                      ] as const).map((opt) => (
                        <DropdownMenuItem
                          key={opt.value}
                          className="text-xs gap-2 cursor-pointer capitalize"
                          onClick={() => handleEntityTypeFilter(opt.value)}
                        >
                          <Check
                            className={`size-3.5 ${entityTypeFilter === opt.value ? 'text-primary opacity-100' : 'opacity-0'}`}
                          />
                          {opt.label}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>

                  {/* Sort by dropdown */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 gap-1.5 text-xs"
                      >
                        <ArrowUpDown className="size-3.5 text-muted-foreground" />
                        Sort: {entitySortKey === 'name-asc' ? 'Name (A-Z)' : entitySortKey === 'name-desc' ? 'Name (Z-A)' : entitySortKey === 'connections' ? 'Connections' : 'Status'}
                        <ChevronDown className="size-3 text-muted-foreground" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-48">
                      {([
                        { value: 'name-asc', label: 'Name (A-Z)' },
                        { value: 'name-desc', label: 'Name (Z-A)' },
                        { value: 'connections', label: 'Connections (most)' },
                        { value: 'status', label: 'Status' },
                      ] as const).map((opt) => (
                        <DropdownMenuItem
                          key={opt.value}
                          className="text-xs gap-2 cursor-pointer"
                          onClick={() => handleEntitySort(opt.value)}
                        >
                          <Check
                            className={`size-3.5 ${entitySortKey === opt.value ? 'text-primary opacity-100' : 'opacity-0'}`}
                          />
                          {opt.label}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>

                  {/* Clear-filters chip — only when filters are active */}
                  {(entityFilter || entityTypeFilter !== 'all') && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                      onClick={clearEntityFilter}
                    >
                      <X className="size-3" />
                      Clear
                    </Button>
                  )}

                  {/* Right-aligned: result count + Add Entity */}
                  <div className="ml-auto flex items-center gap-2">
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {filteredEntities.length} of {knowledgeEntities.length} entities
                    </span>
                    <Button
                      size="sm"
                      className="h-8 gap-1.5 glow-primary"
                      onClick={() => openModal('entity')}
                    >
                      <Plus className="size-3.5" />
                      Add Entity
                    </Button>
                  </div>
                </div>

                <div className="max-h-96 overflow-y-auto scrollbar-thin rounded-lg border border-border/50">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent border-border">
                        <TableHead className="text-[10px] uppercase tracking-wider">Name</TableHead>
                        <TableHead className="text-[10px] uppercase tracking-wider">Type</TableHead>
                        <TableHead className="text-[10px] uppercase tracking-wider">Connections</TableHead>
                        <TableHead className="text-[10px] uppercase tracking-wider">Status</TableHead>
                        <TableHead className="text-[10px] uppercase tracking-wider text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredEntities.map((entity) => (
                        <TableRow
                          key={entity.id}
                          className="cursor-pointer transition-colors hover:bg-muted/40 group"
                          onClick={() => handleOpenDetail(entity)}
                        >
                          <TableCell className="text-xs font-medium group-hover:text-foreground transition-colors">
                            {entity.name}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-[10px] capitalize">
                              {entity.type}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1">
                              <Hash className="size-3 text-muted-foreground" />
                              <span className="text-xs tabular-nums font-medium">{entity.connections}</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1.5">
                              {entityStatusIcon[entity.status]}
                              <Badge
                                className={`text-[10px] border capitalize ${entityStatusBg[entity.status]}`}
                              >
                                {entity.status}
                              </Badge>
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-7 hover:bg-muted data-[state=open]:bg-muted opacity-0 group-hover:opacity-100 transition-opacity"
                                  aria-label={`Actions for ${entity.name}`}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <MoreHorizontal className="size-3.5" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-44">
                                <DropdownMenuItem
                                  className="text-xs gap-2 cursor-pointer"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleOpenDetail(entity)
                                  }}
                                >
                                  <Eye className="size-3.5" />
                                  View details
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  className="text-xs gap-2 cursor-pointer"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleEditEntity(entity)
                                  }}
                                >
                                  <Pencil className="size-3.5" />
                                  Edit
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  className="text-xs gap-2 text-state-error focus:text-state-error cursor-pointer"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleDeleteEntity(entity)
                                  }}
                                >
                                  <Trash2 className="size-3.5" />
                                  Delete
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        </TableRow>
                      ))}
                      {filteredEntities.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center text-xs text-muted-foreground py-8">
                            No entities match your filter
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
                </>
                )}
              </CardContent>
            </Card>
          </motion.div>
        </TabsContent>

        {/* Documents */}
        <TabsContent value="documents" className="mt-4 space-y-4">
          {/* Drag-and-drop upload zone */}
          <motion.div variants={itemVariants}>
            <Card className="gradient-border relative overflow-hidden">
              <CardContent className="p-4 relative">
                <DocumentUploadZone
                  pendingUploads={pendingUploads}
                  onFiles={handleFilesAdded}
                />
              </CardContent>
            </Card>
          </motion.div>

          {/* Document Library + bulk actions toolbar */}
          <motion.div variants={itemVariants}>
            <Card className="gradient-border relative overflow-hidden">
              <CardHeader className="pb-3 relative">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                      <FileText className="size-4 text-primary" />
                      Document Library
                    </CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      <span className="tabular-nums">{filteredDocs.length}</span> of{' '}
                      <span className="tabular-nums">{documents.length}</span> documents ·{' '}
                      <span className="tabular-nums">
                        {documents.reduce((s, d) => s + d.chunks, 0)}
                      </span>{' '}
                      total chunks
                    </CardDescription>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
                    <Input
                      placeholder="Filter documents..."
                      value={docFilter}
                      onChange={(e) => setDocFilter(e.target.value)}
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="relative">
                {/* Bulk actions toolbar — slides in when 1+ rows are selected */}
                <AnimatePresence>
                  {selectedDocIds.size > 0 && (
                    <motion.div
                      initial={{ opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                      className="sticky top-2 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 backdrop-blur-sm"
                    >
                      <span className="text-xs font-medium tabular-nums">
                        {selectedDocIds.size} selected
                      </span>
                      <div className="ml-auto flex flex-wrap items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 gap-1.5 text-[11px]"
                          onClick={handleBulkReindex}
                        >
                          <RefreshCw className="size-3" />
                          Re-index
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 gap-1.5 text-[11px]"
                          onClick={handleBulkExport}
                        >
                          <Download className="size-3" />
                          Export
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 gap-1.5 text-[11px] text-state-error border-state-error/40 hover:bg-state-error/10 hover:text-state-error"
                          onClick={openBulkDelete}
                        >
                          <Trash2 className="size-3" />
                          Delete
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 gap-1.5 text-[11px] text-muted-foreground"
                          onClick={clearSelection}
                        >
                          <X className="size-3" />
                          Clear
                        </Button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="max-h-96 overflow-y-auto scrollbar-thin rounded-lg border border-border/50">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent border-border">
                        <TableHead className="w-[40px] pl-3">
                          <HeaderCheckbox
                            state={headerCheckboxState}
                            onToggle={toggleSelectAll}
                            aria-label="Select all documents"
                          />
                        </TableHead>
                        <TableHead className="text-[10px] uppercase tracking-wider">File</TableHead>
                        <TableHead className="text-[10px] uppercase tracking-wider min-w-[140px]">Chunks</TableHead>
                        <TableHead className="text-[10px] uppercase tracking-wider">Size</TableHead>
                        <TableHead className="text-[10px] uppercase tracking-wider">Date</TableHead>
                        <TableHead className="text-[10px] uppercase tracking-wider">Status</TableHead>
                        <TableHead className="text-[10px] uppercase tracking-wider text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredDocs.map((doc) => {
                        const ext = getFileExtension(doc.name)
                        const ftype = fileTypeInfo[ext] || {
                          color: 'text-muted-foreground',
                          bg: 'bg-muted border-border',
                          label: ext.toUpperCase() || 'FILE',
                        }
                        const chunkPct = Math.round((doc.chunks / maxChunks) * 100)
                        const docId = String(doc.id)
                        const isSelected = selectedDocIds.has(docId)
                        return (
                          <TableRow
                            key={doc.id}
                            className={`cursor-pointer transition-colors hover:bg-muted/40 group ${isSelected ? 'bg-primary/5 hover:bg-primary/10' : ''}`}
                          >
                            <TableCell className="pl-3">
                              <Checkbox
                                checked={isSelected}
                                onCheckedChange={() => toggleDocSelection(docId)}
                                aria-label={`Select ${doc.name}`}
                              />
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-2.5">
                                <div
                                  className={`flex size-7 items-center justify-center rounded-md border ${ftype.bg} text-[9px] font-bold ${ftype.color}`}
                                >
                                  {ftype.label}
                                </div>
                                <span className="text-xs font-mono group-hover:text-foreground transition-colors">
                                  {doc.name}
                                </span>
                              </div>
                            </TableCell>
                            <TableCell>
                              {doc.chunks > 0 ? (
                                <div className="flex flex-col gap-1 min-w-[120px]">
                                  <span className="text-xs tabular-nums font-medium">
                                    {doc.chunks}
                                  </span>
                                  <div className="h-1 w-full rounded-full bg-muted overflow-hidden">
                                    <motion.div
                                      className="h-full rounded-full bg-primary"
                                      initial={{ width: 0 }}
                                      animate={{ width: `${chunkPct}%` }}
                                      transition={{ duration: 0.6, ease: 'easeOut', delay: 0.2 }}
                                    />
                                  </div>
                                </div>
                              ) : (
                                <span className="text-xs text-muted-foreground tabular-nums">—</span>
                              )}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground tabular-nums">
                              {doc.size}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground tabular-nums">
                              {doc.date}
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-1.5">
                                {entityStatusIcon[doc.status]}
                                <Badge
                                  className={`text-[10px] border capitalize ${entityStatusBg[doc.status]}`}
                                >
                                  {doc.status}
                                </Badge>
                              </div>
                            </TableCell>
                            <TableCell className="text-right">
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="size-7 hover:bg-muted data-[state=open]:bg-muted opacity-60 group-hover:opacity-100 transition-opacity"
                                    aria-label={`Actions for ${doc.name}`}
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <MoreHorizontal className="size-3.5" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-44">
                                  <DropdownMenuItem
                                    className="text-xs gap-2 cursor-pointer"
                                    onClick={() => handleSinglePreview(doc.name)}
                                  >
                                    <Eye className="size-3.5" />
                                    Preview
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    className="text-xs gap-2 cursor-pointer"
                                    onClick={() => handleSingleReindex(doc.name)}
                                  >
                                    <RefreshCw className="size-3.5" />
                                    Re-index
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    className="text-xs gap-2 cursor-pointer"
                                    onClick={() => handleSingleDownload(doc.name)}
                                  >
                                    <Download className="size-3.5" />
                                    Download
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    className="text-xs gap-2 text-state-error focus:text-state-error cursor-pointer"
                                    onClick={() => openSingleDelete(doc.name)}
                                  >
                                    <Trash2 className="size-3.5" />
                                    Delete
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </TableCell>
                          </TableRow>
                        )
                      })}
                      {filteredDocs.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={7} className="text-center text-xs text-muted-foreground py-8">
                            No documents match your filter
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        </TabsContent>

        {/* Memory Stats */}
        <TabsContent value="memory-stats" className="mt-4 space-y-4">
          {/* NEW: Memory Usage radial chart + 3 mini stat cards with sparklines */}
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="show"
          >
            <MemoryUsageRadial />
          </motion.div>

          {/* Existing 4 large stat cards */}
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="show"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
          >
            {memoryStatCards.map((stat) => {
              const TrendIcon = stat.trendUp ? TrendingUp : TrendingDown
              const trendColor = stat.trendUp ? 'text-state-ok' : 'text-state-error'
              const trendBg = stat.trendUp ? 'bg-state-ok/10' : 'bg-state-error/10'
              return (
                <motion.div key={stat.label} variants={itemVariants}>
                  <Card className="gradient-border relative overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/5 group h-full">
                    <div className="absolute inset-0 bg-radial-fade opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
                    <CardContent className="p-5 relative">
                      <div className="flex items-start justify-between mb-3">
                        <div className={`flex size-8 items-center justify-center rounded-lg border ${stat.bg}`}>
                          <stat.icon className={`size-4 ${stat.color}`} />
                        </div>
                        <div className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded-md ${trendBg}`}>
                          <TrendIcon className={`size-3 ${trendColor}`} />
                          <span className={`text-[10px] font-semibold tabular-nums ${trendColor}`}>
                            {stat.trend}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-end justify-between mb-1">
                        <div>
                          <div className="text-2xl font-bold tracking-tight">
                            <AnimatedNumber value={stat.value} />
                          </div>
                          <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-0.5">
                            {stat.label}
                          </p>
                          <p className="text-[11px] text-muted-foreground mt-1.5 truncate">
                            {stat.subtext}
                          </p>
                        </div>
                        <Sparkline data={stat.sparkData} width={64} height={32} />
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              )
            })}
          </motion.div>

          {/* Storage Usage donut + Embedding Performance bar */}
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="show"
            className="grid grid-cols-1 lg:grid-cols-2 gap-4"
          >
            {/* Storage Usage Donut */}
            <motion.div variants={itemVariants}>
              <Card className="gradient-border relative overflow-hidden h-full transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/5 group">
                <div className="absolute inset-0 bg-radial-fade opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
                <CardHeader className="pb-3 relative">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <HardDrive className="size-4 text-primary" />
                    Storage Usage
                  </CardTitle>
                  <CardDescription className="text-xs mt-0.5">
                    Vector store allocation by category
                  </CardDescription>
                </CardHeader>
                <CardContent className="relative">
                  <div className="flex items-center gap-4">
                    <ResponsiveContainer width="50%" height={160}>
                      <PieChart>
                        <Pie
                          data={storageUsageData}
                          cx="50%"
                          cy="50%"
                          innerRadius={40}
                          outerRadius={64}
                          paddingAngle={2}
                          dataKey="value"
                          stroke="none"
                        >
                          {storageUsageData.map((entry, i) => (
                            <Cell key={i} fill={entry.color} />
                          ))}
                        </Pie>
                        <RechartsTooltip content={<ChartTooltip />} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="flex-1 space-y-2">
                      {storageUsageData.map((s) => {
                        const total = storageUsageData.reduce((sum, x) => sum + x.value, 0)
                        const pct = Math.round((s.value / total) * 100)
                        return (
                          <div key={s.name} className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="size-2 rounded-full shrink-0"
                                style={{ backgroundColor: s.color }}
                              />
                              <span className="truncate text-muted-foreground">{s.name}</span>
                            </div>
                            <div className="flex items-baseline gap-1 tabular-nums">
                              <span className="font-semibold">{s.value}MB</span>
                              <span className="text-[10px] text-muted-foreground">{pct}%</span>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>

            {/* Embedding Performance Bar Chart */}
            <motion.div variants={itemVariants}>
              <Card className="gradient-border relative overflow-hidden h-full transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/5 group">
                <div className="absolute inset-0 bg-radial-fade opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
                <CardHeader className="pb-3 relative">
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-sm font-semibold flex items-center gap-2">
                        <Cpu className="size-4 text-primary" />
                        Embedding Performance
                      </CardTitle>
                      <CardDescription className="text-xs mt-0.5">
                        Chunks indexed per document
                      </CardDescription>
                    </div>
                    <Badge className="text-[10px] bg-primary/10 text-primary border border-primary/20 hover:bg-primary/10">
                      <ArrowUpRight className="size-3" />
                      {memStats.embeddingModel}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="relative">
                  <ResponsiveContainer width="100%" height={160}>
                    <BarChart data={embeddingPerformanceData} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
                      <defs>
                        <linearGradient id="bar-grad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="oklch(0.7 0.24 41)" stopOpacity={1} />
                          <stop offset="100%" stopColor="oklch(0.7 0.24 41)" stopOpacity={0.4} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="oklch(1 0 0 / 0.05)" vertical={false} />
                      <XAxis
                        dataKey="name"
                        stroke="oklch(0.5 0 0)"
                        fontSize={9}
                        tickLine={false}
                        axisLine={false}
                        interval={0}
                      />
                      <YAxis
                        stroke="oklch(0.5 0 0)"
                        fontSize={10}
                        tickLine={false}
                        axisLine={false}
                        width={32}
                      />
                      <RechartsTooltip content={<ChartTooltip />} cursor={{ fill: 'oklch(1 0 0 / 0.04)' }} />
                      <Bar dataKey="chunks" fill="url(#bar-grad)" radius={[3, 3, 0, 0]} maxBarSize={48} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            </motion.div>
          </motion.div>

          {/* Embedding details row */}
          <motion.div variants={itemVariants}>
            <Card className="gradient-border relative overflow-hidden transition-all duration-300 hover:shadow-lg hover:shadow-primary/5 group">
              <div className="absolute inset-0 bg-radial-fade opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
              <CardContent className="p-4 relative">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="space-y-1">
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Provider</p>
                    <p className="text-sm font-semibold capitalize">{memStats.embeddingProvider}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Vector Dimensions</p>
                    <p className="text-sm font-semibold tabular-nums">{memStats.vectorDimensions}d</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Documents Indexed</p>
                    <p className="text-sm font-semibold tabular-nums">{memStats.documentsIndexed}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Failed</p>
                    <p className="text-sm font-semibold tabular-nums text-state-error">
                      {memStats.documentsFailed}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        </TabsContent>
      </Tabs>

      {/* Shared delete-confirmation dialog for bulk + single-row delete */}
      <AlertDialog
        open={deleteDialogState.open}
        onOpenChange={(open) =>
          setDeleteDialogState((prev) => ({ ...prev, open }))
        }
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <span className="flex size-7 items-center justify-center rounded-md border border-state-error/20 bg-state-error/10 text-state-error">
                <Trash2 className="size-4" />
              </span>
              Delete{' '}
              <span className="tabular-nums">{deleteDialogState.count}</span>{' '}
              document(s)?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This cannot be undone.{' '}
              {deleteDialogState.names.length > 0 && (
                <span className="text-foreground">
                  {deleteDialogState.names.slice(0, 3).join(', ')}
                  {deleteDialogState.names.length > 3 &&
                    ` and ${deleteDialogState.names.length - 3} more`}
                </span>
              )}{' '}
              will be permanently removed from the document library.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-state-error text-white border-state-error hover:bg-state-error/90 hover:text-white"
              onClick={handleConfirmDelete}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Knowledge entity detail drawer */}
      <EntityDetailDrawer />
    </motion.div>
  )
}
