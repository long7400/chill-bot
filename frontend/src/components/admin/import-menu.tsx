'use client'

import { useCallback, useRef, useState } from 'react'
import { Upload, FileJson, FileSpreadsheet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ImportDialog } from '@/components/admin/import-dialog'

type EntityType = 'workflow' | 'provider' | 'channel' | 'entity'

interface ImportMenuProps {
  /** Which entity type is being imported. */
  entityType: EntityType
  /** Called with the parsed rows when the user confirms the import. */
  onImport: (data: Record<string, any>[]) => void
  /** Optional size variant for the trigger button. */
  size?: 'sm' | 'default'
  /** Optional extra className for the trigger button. */
  className?: string
}

/**
 * Reusable Import dropdown — mirrors the ExportMenu pattern.
 *
 * Renders a small ghost "Import" button with an Upload icon. The dropdown has
 * two quick-launch items (CSV / JSON) that open the OS file picker directly,
 * plus a generic "Open import dialog" entry that lets the user drag & drop
 * any supported file into the ImportDialog.
 */
export function ImportMenu({
  entityType,
  onImport,
  size = 'sm',
  className,
}: ImportMenuProps) {
  const [dialogOpen, setDialogOpen] = useState(false)
  const [presetFile, setPresetFile] = useState<File | null>(null)
  // Hidden input used by the quick-launch dropdown items.
  const csvInputRef = useRef<HTMLInputElement>(null)
  const jsonInputRef = useRef<HTMLInputElement>(null)

  const openDialog = useCallback(() => {
    setPresetFile(null)
    setDialogOpen(true)
  }, [])

  const handleQuickPick = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const selected = e.target.files?.[0]
      if (selected) {
        setPresetFile(selected)
        setDialogOpen(true)
      }
      // Reset so picking the same file again re-fires onChange
      if (csvInputRef.current) csvInputRef.current.value = ''
      if (jsonInputRef.current) jsonInputRef.current.value = ''
    },
    [],
  )

  return (
    <>
      <input
        ref={csvInputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={handleQuickPick}
      />
      <input
        ref={jsonInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleQuickPick}
      />

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size={size}
            className={`gap-1.5 h-8 text-[11px] text-muted-foreground hover:text-foreground hover:bg-muted ${className ?? ''}`}
          >
            <Upload className="size-3.5" />
            Import
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Import {entityType}s
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-xs gap-2 cursor-pointer"
            onClick={() => csvInputRef.current?.click()}
          >
            <FileSpreadsheet className="size-3.5 text-state-ok" />
            Import from CSV
          </DropdownMenuItem>
          <DropdownMenuItem
            className="text-xs gap-2 cursor-pointer"
            onClick={() => jsonInputRef.current?.click()}
          >
            <FileJson className="size-3.5 text-state-info" />
            Import from JSON
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-xs gap-2 cursor-pointer"
            onClick={openDialog}
          >
            <Upload className="size-3.5 text-muted-foreground" />
            Open import dialog…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ImportDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        entityType={entityType}
        presetFile={presetFile}
        onImport={onImport}
      />
    </>
  )
}
