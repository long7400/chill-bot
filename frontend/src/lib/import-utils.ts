/**
 * Client-side import helpers for parsing uploaded CSV / JSON files into arrays
 * of plain records that can be merged into the admin store.
 *
 * All parsers are pure (no DOM access) except for `readFileAsText`, which is a
 * thin Promise wrapper around the FileReader API.
 */

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------
export interface ParsedImportResult {
  data: Record<string, any>[]
  format: 'csv' | 'json'
  count: number
  errors: string[]
}

// ---------------------------------------------------------------------------
// CSV parsing
// ---------------------------------------------------------------------------

/**
 * A minimal CSV state machine that walks the input character-by-character.
 *
 * Supports:
 *   • Comma-separated values
 *   • Quoted values that may contain commas, newlines, or quotes
 *   • Escaped quotes (`""` → `"`) per RFC 4180
 *   • `\r\n` and `\n` line endings
 *
 * The first non-empty row is treated as the header. Each subsequent row is
 * mapped to an object keyed by those headers. Malformed rows (wrong column
 * count) are skipped and recorded in the `errors` array.
 */
export function parseCsv(text: string): ParsedImportResult {
  const errors: string[] = []
  const trimmed = text.replace(/^\uFEFF/, '') // strip BOM if present
  const rows: string[][] = []
  let field = ''
  let row: string[] = []
  let inQuotes = false
  let i = 0

  while (i < trimmed.length) {
    const char = trimmed[i]

    if (inQuotes) {
      if (char === '"') {
        // Escaped quote
        if (trimmed[i + 1] === '"') {
          field += '"'
          i += 2
          continue
        }
        // Closing quote
        inQuotes = false
        i += 1
        continue
      }
      field += char
      i += 1
      continue
    }

    // Not in quotes
    if (char === '"') {
      inQuotes = true
      i += 1
      continue
    }
    if (char === ',') {
      row.push(field)
      field = ''
      i += 1
      continue
    }
    if (char === '\r') {
      // Handle \r\n or lone \r
      if (trimmed[i + 1] === '\n') i += 1
      row.push(field)
      field = ''
      rows.push(row)
      row = []
      i += 1
      continue
    }
    if (char === '\n') {
      row.push(field)
      field = ''
      rows.push(row)
      row = []
      i += 1
      continue
    }
    field += char
    i += 1
  }

  // Flush trailing field / row (file without trailing newline)
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }

  // Drop fully-empty trailing rows (often from a trailing newline)
  const cleanRows = rows.filter((r) => !(r.length === 1 && r[0] === ''))

  if (cleanRows.length === 0) {
    return { data: [], format: 'csv', count: 0, errors: ['CSV file is empty.'] }
  }

  const headers = cleanRows[0].map((h) => h.trim())
  if (headers.some((h) => h === '')) {
    errors.push('Header row contains empty column names — these will be skipped.')
  }

  const data: Record<string, any>[] = []
  for (let r = 1; r < cleanRows.length; r++) {
    const cells = cleanRows[r]
    if (cells.length === 1 && cells[0] === '') {
      // skip blank line
      continue
    }
    if (cells.length !== headers.length) {
      errors.push(
        `Row ${r + 1}: expected ${headers.length} columns, got ${cells.length} — skipped.`,
      )
      continue
    }
    const obj: Record<string, any> = {}
    headers.forEach((header, idx) => {
      if (header === '') return
      const value = cells[idx]
      obj[header] = tryCoerce(value)
    })
    data.push(obj)
  }

  return { data, format: 'csv', count: data.length, errors }
}

// ---------------------------------------------------------------------------
// JSON parsing
// ---------------------------------------------------------------------------

/**
 * Parse a JSON string. Accepts either:
 *   • A top-level array of objects, OR
 *   • An object with a `data` / `items` / `records` array property.
 *
 * Non-array payloads or malformed JSON produce a populated `errors` array.
 */
export function parseJson(text: string): ParsedImportResult {
  const errors: string[] = []
  const trimmed = text.replace(/^\uFEFF/, '').trim()
  if (!trimmed) {
    return { data: [], format: 'json', count: 0, errors: ['JSON file is empty.'] }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return {
      data: [],
      format: 'json',
      count: 0,
      errors: [`Invalid JSON: ${msg}`],
    }
  }

  let arr: unknown[] | null = null
  if (Array.isArray(parsed)) {
    arr = parsed
  } else if (parsed && typeof parsed === 'object') {
    const rec = parsed as Record<string, unknown>
    for (const key of ['data', 'items', 'records']) {
      if (Array.isArray(rec[key])) {
        arr = rec[key] as unknown[]
        break
      }
    }
  }

  if (!arr) {
    return {
      data: [],
      format: 'json',
      count: 0,
      errors: [
        'JSON must be an array of objects, or an object with a `data`, `items`, or `records` array property.',
      ],
    }
  }

  const data: Record<string, any>[] = []
  arr.forEach((item, idx) => {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      data.push(item as Record<string, any>)
    } else {
      errors.push(`Item ${idx + 1} is not an object — skipped.`)
    }
  })

  if (data.length === 0 && errors.length === 0) {
    errors.push('JSON array contains no object records.')
  }

  return { data, format: 'json', count: data.length, errors }
}

// ---------------------------------------------------------------------------
// File reading
// ---------------------------------------------------------------------------

/**
 * Promise wrapper around FileReader.readAsText. Resolves with the file's
 * UTF-8 text content; rejects on read error.
 */
export function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = reader.result
      if (typeof result === 'string') {
        resolve(result)
      } else {
        reject(new Error('FileReader returned non-text result.'))
      }
    }
    reader.onerror = () => {
      reject(reader.error ?? new Error('Unknown file read error.'))
    }
    reader.readAsText(file, 'utf-8')
  })
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Try to coerce a CSV string cell into a primitive (number / boolean / null).
 * Falls back to the original string when no rule matches.
 */
function tryCoerce(value: string): any {
  if (value === '') return ''
  const lower = value.toLowerCase()
  if (lower === 'true') return true
  if (lower === 'false') return false
  if (lower === 'null' || lower === 'undefined') return null
  // Integer
  if (/^-?\d+$/.test(value)) {
    const n = Number(value)
    if (Number.isSafeInteger(n)) return n
  }
  // Float
  if (/^-?\d+\.\d+$/.test(value)) {
    const n = Number(value)
    if (Number.isFinite(n)) return n
  }
  return value
}
