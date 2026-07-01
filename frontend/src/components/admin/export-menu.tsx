'use client'

import { Download, FileJson, FileSpreadsheet } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { exportToCsv, exportToJson } from '@/lib/export-utils'

interface ExportMenuProps<T> {
  /** Base filename (no extension); `.csv` / `.json` appended automatically. */
  filename: string
  /** Array of records to export. */
  data: readonly T[]
  /** Human-readable label for the entity (e.g. "workflows", "channels"). */
  entityLabel: string
  /** Optional size variant for the trigger button. */
  size?: 'sm' | 'default'
  /** Optional extra className for the trigger button. */
  className?: string
  /** Optional column header order for the CSV export. */
  headers?: string[]
}

/**
 * Reusable Export dropdown — renders a small ghost "Export" button with a
 * Download icon and a dropdown offering CSV / JSON downloads. Fires a sonner
 * toast on success.
 */
export function ExportMenu<T>({
  filename,
  data,
  entityLabel,
  size = 'sm',
  className,
  headers,
}: ExportMenuProps<T>) {
  const count = data.length
  // Cast to the row shape expected by the export utilities — callers pass
  // typed arrays (WorkflowItem[], ChannelItem[], etc.) which are structurally
  // compatible but not nominally assignable to Record<string, unknown>[].
  const rows = data as unknown as Record<string, unknown>[]

  const handleCsv = () => {
    if (count === 0) {
      toast.error(`No ${entityLabel} to export`)
      return
    }
    exportToCsv(filename, rows, headers)
    toast.success(`Exported ${count} ${entityLabel} as CSV`, {
      description: `${filename}.csv`,
    })
  }

  const handleJson = () => {
    if (count === 0) {
      toast.error(`No ${entityLabel} to export`)
      return
    }
    exportToJson(filename, rows)
    toast.success(`Exported ${count} ${entityLabel} as JSON`, {
      description: `${filename}.json`,
    })
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size={size}
          className={`gap-1.5 h-8 text-[11px] text-muted-foreground hover:text-foreground hover:bg-muted ${className ?? ''}`}
        >
          <Download className="size-3.5" />
          Export
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
          Export {count} {entityLabel}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="text-xs gap-2 cursor-pointer"
          onClick={handleCsv}
        >
          <FileSpreadsheet className="size-3.5 text-state-ok" />
          Export as CSV
        </DropdownMenuItem>
        <DropdownMenuItem
          className="text-xs gap-2 cursor-pointer"
          onClick={handleJson}
        >
          <FileJson className="size-3.5 text-state-info" />
          Export as JSON
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
