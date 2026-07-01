/**
 * Client-side export helpers for downloading table data as CSV or JSON files.
 *
 * Both helpers build a Blob, generate a temporary object URL, click a hidden
 * anchor element to trigger the browser download, then revoke the URL. They
 * are safe to call from any event handler in the browser.
 */

type Row = object

function getCell(row: Row, key: string): unknown {
  return (row as Record<string, unknown>)[key]
}

/**
 * Convert a single value to a CSV-safe cell string.
 * Wraps the value in double quotes whenever it contains a comma, double quote,
 * newline, or leading/trailing whitespace, and escapes embedded double quotes
 * by doubling them per RFC 4180.
 */
function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return ''
  const str =
    typeof value === 'object' ? JSON.stringify(value) : String(value)
  if (/[",\n\r]/.test(str) || /^\s|\s$/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

/**
 * Build a CSV string from an array of row objects.
 * @param rows    Array of records to export.
 * @param headers Optional ordered list of column keys. When omitted, the keys
 *                of the first row are used (insertion order preserved).
 */
export function buildCsv<T extends Row>(rows: readonly T[], headers?: string[]): string {
  if (rows.length === 0) return ''
  const cols = headers && headers.length > 0 ? headers : Object.keys(rows[0])
  const headerLine = cols.map(escapeCsvCell).join(',')
  const bodyLines = rows.map((row) =>
    cols
      .map((col) => escapeCsvCell(getCell(row, col)))
      .join(','),
  )
  return [headerLine, ...bodyLines].join('\n')
}

/**
 * Trigger a browser download of `rows` as a CSV file.
 */
export function exportToCsv(
  filename: string,
  rows: readonly Row[],
  headers?: string[],
): void {
  if (typeof window === 'undefined') return
  const csv = buildCsv(rows, headers)
  // Prepend a BOM so Excel/Sheets detect UTF-8 correctly.
  const blob = new Blob([`\uFEFF${csv}`], {
    type: 'text/csv;charset=utf-8;',
  })
  triggerDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`)
}

/**
 * Trigger a browser download of `data` as a pretty-printed JSON file.
 */
export function exportToJson(filename: string, data: unknown): void {
  if (typeof window === 'undefined') return
  const json = JSON.stringify(data, null, 2)
  const blob = new Blob([json], { type: 'application/json;charset=utf-8;' })
  triggerDownload(
    blob,
    filename.endsWith('.json') ? filename : `${filename}.json`,
  )
}

/**
 * Internal: create a hidden anchor, click it, then revoke the object URL.
 */
function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  // Cleanup on the next tick so the click has a chance to dispatch.
  setTimeout(() => {
    document.body.removeChild(anchor)
    URL.revokeObjectURL(url)
  }, 0)
}
