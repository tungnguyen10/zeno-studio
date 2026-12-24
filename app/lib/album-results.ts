import type { ExportItem } from '~~/shared/domain/export'

export type ResultSummary = { title: string; selectionVersionId: string; finalizedAt: string; versionNumber: number; total: number; notesCount: number }
export type ResultItem = ExportItem & { sourceFileId: string; width: number | null; height: number | null }
export type NotesFilter = 'all' | 'with' | 'without'

export const RESULT_EXPORTS = [
  { key: 'filenames-txt', label: 'TXT', filename: 'filenames.txt' },
  { key: 'selection-csv', label: 'Selection CSV', filename: 'selection.csv' },
  { key: 'notes-csv', label: 'Notes CSV', filename: 'notes.csv' },
  { key: 'notes-txt', label: 'Notes TXT', filename: 'notes.txt' },
] as const
export type ResultExportFormat = typeof RESULT_EXPORTS[number]['key']
