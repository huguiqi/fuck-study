/**
 * Wrong-book multi-format import contract (U2/U3 shared).
 *
 * Channels (existing): wrong:import-preview / wrong:import-commit
 * Payload: sniff format from fileName, or pass format explicitly.
 * Text formats (json/csv/md) use `raw`; binary (xlsx/docx) use `base64`.
 *
 * Merge points for U2:
 * - Register csv/md parsers in electron/db/importers/wrong-format-registry.ts
 * - Keep channel names + schema shape; do not fork preview/commit handlers
 */

export const WRONG_IMPORT_FORMATS = ['json', 'csv', 'md', 'xlsx', 'docx'] as const
export type WrongImportFileFormat = (typeof WRONG_IMPORT_FORMATS)[number]

export type WrongImportPreviewFormat =
  | 'wrong-notebook-v1'
  | 'questions-array'
  | 'plain-array'
  | 'markdown'
  | WrongImportFileFormat

const EXT_MAP: Record<string, WrongImportFileFormat> = {
  '.json': 'json',
  '.csv': 'csv',
  '.md': 'md',
  '.markdown': 'md',
  '.xlsx': 'xlsx',
  '.docx': 'docx'
}

export function sniffWrongImportFormat(fileName: string): WrongImportFileFormat | null {
  const lower = fileName.trim().toLowerCase()
  const dot = lower.lastIndexOf('.')
  if (dot < 0) return null
  return EXT_MAP[lower.slice(dot)] ?? null
}

export function resolveWrongImportFormat(
  fileName: string,
  explicit?: WrongImportFileFormat | null
): WrongImportFileFormat {
  if (explicit) return explicit
  const sniffed = sniffWrongImportFormat(fileName)
  if (sniffed) return sniffed
  // Backward compat: JSON UI historically sent raw without format.
  return 'json'
}

export function isBinaryWrongImportFormat(format: WrongImportFileFormat): boolean {
  return format === 'xlsx' || format === 'docx'
}
