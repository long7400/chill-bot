'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Upload, FileText, X, FileSpreadsheet, FileJson, AlertCircle, CheckCircle2, CloudUpload } from 'lucide-react'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  parseCsv,
  parseJson,
  readFileAsText,
  type ParsedImportResult,
} from '@/lib/import-utils'

type EntityType = 'workflow' | 'provider' | 'channel' | 'entity'

interface ImportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Which entity type is being imported. Drives titles / toast wording. */
  entityType: EntityType
  /** Pre-selected file (when triggered by ImportMenu's quick CSV/JSON pickers). */
  presetFile?: File | null
  /** Called with the parsed rows when the user confirms the import. */
  onImport: (data: Record<string, any>[]) => void
}

const ENTITY_LABEL: Record<EntityType, string> = {
  workflow: 'Workflow',
  provider: 'Provider',
  channel: 'Channel',
  entity: 'Entity',
}

const ENTITY_PLURAL: Record<EntityType, string> = {
  workflow: 'Workflows',
  provider: 'Providers',
  channel: 'Channels',
  entity: 'Entities',
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(1024))
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}

export function ImportDialog({
  open,
  onOpenChange,
  entityType,
  presetFile,
  onImport,
}: ImportDialogProps) {
  const [file, setFile] = useState<File | null>(null)
  const [result, setResult] = useState<ParsedImportResult | null>(null)
  const [isParsing, setIsParsing] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const handleFile = useCallback(async (selected: File) => {
    setFile(selected)
    setResult(null)
    setIsParsing(true)
    try {
      const text = await readFileAsText(selected)
      const lower = selected.name.toLowerCase()
      const isJson = lower.endsWith('.json') || selected.type === 'application/json'
      const parsed = isJson ? parseJson(text) : parseCsv(text)
      setResult(parsed)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setResult({
        data: [],
        format: 'csv',
        count: 0,
        errors: [`Failed to read file: ${msg}`],
      })
    } finally {
      setIsParsing(false)
    }
  }, [])

  // Reset state when dialog opens; auto-load presetFile if provided
  useEffect(() => {
    if (open) {
      setFile(null)
      setResult(null)
      setIsParsing(false)
      setIsDragging(false)
      if (presetFile) {
        void handleFile(presetFile)
      }
    }
  }, [open, presetFile, handleFile])

  const onInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const selected = e.target.files?.[0]
      if (selected) void handleFile(selected)
      // Reset input value so picking the same file again re-fires onChange
      if (inputRef.current) inputRef.current.value = ''
    },
    [handleFile],
  )

  const onDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      setIsDragging(false)
      const dropped = e.dataTransfer.files?.[0]
      if (dropped) void handleFile(dropped)
    },
    [handleFile],
  )

  const onDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setIsDragging(true)
  }, [])

  const onDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setIsDragging(false)
  }, [])

  const handleImport = useCallback(() => {
    if (!result || result.count === 0) return
    onImport(result.data)
    toast.success(`Imported ${result.count} ${ENTITY_PLURAL[entityType].toLowerCase()}`, {
      description: `From ${file?.name ?? 'file'}`,
    })
    onOpenChange(false)
  }, [result, onImport, file, entityType, onOpenChange])

  const canImport = !!result && result.count > 0 && result.errors.length === 0
  const canImportWithWarnings =
    !!result && result.count > 0 && result.errors.length > 0

  const previewRows = result?.data.slice(0, 3) ?? []
  const previewHeaders = previewRows.length > 0 ? Object.keys(previewRows[0]) : []

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-w-lg gap-0 overflow-hidden rounded-xl border border-white/10 bg-[oklch(0.16_0_0)] p-0 text-white shadow-2xl dark"
      >
        {/* Gradient border glow */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-xl"
          style={{
            background:
              'linear-gradient(135deg, oklch(0.7 0.24 41 / 0.6), oklch(0.6 0.16 240 / 0.2) 50%, transparent 80%)',
            padding: 1,
            WebkitMask:
              'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
            WebkitMaskComposite: 'xor',
            maskComposite: 'exclude',
          }}
        />
        {/* Top glow accent */}
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 left-1/2 h-48 w-[120%] -translate-x-1/2 rounded-[100%] opacity-60 blur-3xl"
          style={{
            background:
              'radial-gradient(ellipse at center, oklch(0.7 0.24 41 / 0.25), transparent 70%)',
          }}
        />

        <motion.div
          initial={{ opacity: 0, y: 8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="relative"
        >
          {/* Header */}
          <div className="relative px-6 pt-6 pb-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex size-9 items-center justify-center rounded-lg border border-white/10 bg-primary/10">
                  <Upload className="size-4 text-orange-400" />
                </div>
                <div>
                  <DialogTitle className="text-base font-semibold tracking-tight text-white">
                    Import {ENTITY_PLURAL[entityType]}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-white/50 mt-0.5">
                    Upload a CSV or JSON file
                  </DialogDescription>
                </div>
              </div>
              <button
                onClick={() => onOpenChange(false)}
                className="flex size-8 items-center justify-center rounded-md text-white/40 hover:text-white hover:bg-white/[0.06] transition-colors"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <ScrollArea className="max-h-[460px]">
            <div className="px-6 pb-6 space-y-4">
              <input
                ref={inputRef}
                type="file"
                accept=".csv,.json,application/json,text/csv"
                className="hidden"
                onChange={onInputChange}
              />

              {/* Drop zone OR file summary */}
              <AnimatePresence mode="wait">
                {!file ? (
                  <motion.div
                    key="dropzone"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    onDrop={onDrop}
                    onDragOver={onDragOver}
                    onDragLeave={onDragLeave}
                    onClick={() => inputRef.current?.click()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        inputRef.current?.click()
                      }
                    }}
                    className={`flex flex-col items-center justify-center gap-2.5 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors cursor-pointer ${
                      isDragging
                        ? 'border-primary bg-primary/10'
                        : 'border-white/15 hover:border-white/30 hover:bg-white/[0.02]'
                    }`}
                  >
                    <div className="flex size-12 items-center justify-center rounded-full border border-white/10 bg-white/[0.04]">
                      <CloudUpload className="size-5 text-orange-400" />
                    </div>
                    <div className="text-sm font-medium text-white">
                      Drag &amp; drop file here or click to browse
                    </div>
                    <div className="text-[11px] text-white/40 tabular-nums">
                      Supports .csv and .json · max 5 MB
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="filesummary"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-3"
                  >
                    {/* File summary card */}
                    <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5">
                      <div className="flex size-9 items-center justify-center rounded-md border border-white/10 bg-white/[0.04]">
                        {file.name.toLowerCase().endsWith('.json') ? (
                          <FileJson className="size-4 text-state-info" />
                        ) : (
                          <FileSpreadsheet className="size-4 text-state-ok" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium text-white">
                          {file.name}
                        </div>
                        <div className="text-[10px] text-white/40 tabular-nums">
                          {formatBytes(file.size)}
                          {result && (
                            <>
                              {' · '}
                              <span className="uppercase">{result.format}</span>
                              {' · '}
                              {result.count} record{result.count === 1 ? '' : 's'}
                            </>
                          )}
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          setFile(null)
                          setResult(null)
                        }}
                        className="flex size-7 items-center justify-center rounded-md text-white/40 hover:text-white hover:bg-white/[0.06] transition-colors"
                        aria-label="Remove file"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>

                    {/* Format badge */}
                    {result && (
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider tabular-nums ${
                            result.format === 'json'
                              ? 'bg-state-info/10 text-state-info'
                              : 'bg-state-ok/10 text-state-ok'
                          }`}
                        >
                          {result.format === 'json' ? (
                            <FileJson className="size-3" />
                          ) : (
                            <FileSpreadsheet className="size-3" />
                          )}
                          {result.format.toUpperCase()}
                        </span>
                        {result.count > 0 && (
                          <span className="text-[10px] text-white/40 tabular-nums">
                            {result.count} record{result.count === 1 ? '' : 's'} parsed
                          </span>
                        )}
                      </div>
                    )}

                    {/* Errors */}
                    {result && result.errors.length > 0 && (
                      <div className="rounded-md border border-state-warn/20 bg-state-warn/[0.04] px-3 py-2">
                        <div className="mb-1 flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-state-warn">
                          <AlertCircle className="size-3" />
                          {result.count > 0 ? 'Warnings' : 'Errors'}
                        </div>
                        <ul className="space-y-1">
                          {result.errors.slice(0, 5).map((err, idx) => (
                            <li
                              key={idx}
                              className="text-[11px] text-white/60 leading-relaxed"
                            >
                              {err}
                            </li>
                          ))}
                          {result.errors.length > 5 && (
                            <li className="text-[10px] text-white/40 tabular-nums">
                              +{result.errors.length - 5} more…
                            </li>
                          )}
                        </ul>
                      </div>
                    )}

                    {/* Preview table */}
                    {previewRows.length > 0 && (
                      <div className="rounded-md border border-white/10 overflow-hidden">
                        <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.03] px-3 py-1.5">
                          <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-white/60">
                            <FileText className="size-3" />
                            Preview · first {previewRows.length} rows
                          </div>
                        </div>
                        <ScrollArea className="max-h-[180px]">
                          <Table>
                            <TableHeader>
                              <TableRow className="border-white/10 hover:bg-transparent">
                                {previewHeaders.map((header) => (
                                  <TableHead
                                    key={header}
                                    className="h-7 px-2 text-[10px] font-medium uppercase tracking-wider text-white/50"
                                  >
                                    {header}
                                  </TableHead>
                                ))}
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {previewRows.map((row, rIdx) => (
                                <TableRow
                                  key={rIdx}
                                  className="border-white/[0.06] hover:bg-white/[0.02]"
                                >
                                  {previewHeaders.map((header) => {
                                    const value = row[header]
                                    const display =
                                      value === null || value === undefined
                                        ? '—'
                                        : typeof value === 'object'
                                          ? JSON.stringify(value)
                                          : String(value)
                                    return (
                                      <TableCell
                                        key={header}
                                        className="px-2 py-1.5 text-[11px] text-white/75 tabular-nums truncate max-w-[120px]"
                                      >
                                        {display}
                                      </TableCell>
                                    )
                                  })}
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </ScrollArea>
                      </div>
                    )}

                    {/* Parsing state */}
                    {isParsing && !result && (
                      <div className="flex items-center justify-center gap-2 py-4 text-xs text-white/50">
                        <div className="size-3 animate-spin rounded-full border-2 border-white/20 border-t-white/60" />
                        Parsing file…
                      </div>
                    )}

                    {/* Success indicator */}
                    {result && result.count > 0 && result.errors.length === 0 && (
                      <div className="flex items-center gap-2 rounded-md border border-state-ok/20 bg-state-ok/[0.04] px-3 py-2 text-[11px] text-state-ok">
                        <CheckCircle2 className="size-3.5" />
                        Ready to import {result.count}{' '}
                        {ENTITY_PLURAL[entityType].toLowerCase()}
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </ScrollArea>

          {/* Footer */}
          <div className="flex items-center justify-between gap-3 border-t border-white/10 bg-white/[0.02] px-6 py-3.5">
            <div className="text-[10px] text-white/40">
              {canImport
                ? `${result?.count ?? 0} record${(result?.count ?? 0) === 1 ? '' : 's'} ready`
                : canImportWithWarnings
                  ? `${result?.count ?? 0} records with ${result?.errors.length ?? 0} warning${(result?.errors.length ?? 0) === 1 ? '' : 's'}`
                  : 'No data to import'}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="h-8 text-[11px] text-white/60 hover:text-white hover:bg-white/[0.06]"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleImport}
                disabled={!canImport && !canImportWithWarnings}
                className="h-8 gap-1.5 text-[11px] bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
              >
                <Upload className="size-3.5" />
                Import {result?.count ?? 0} {ENTITY_LABEL[entityType]}
                {(result?.count ?? 0) === 1 ? '' : 's'}
              </Button>
            </div>
          </div>
        </motion.div>
      </DialogContent>
    </Dialog>
  )
}
