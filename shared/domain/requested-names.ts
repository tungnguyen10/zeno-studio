import type { FilterManifestItem } from './local-filter-reports'

export interface ParsedRequestedNames { names: string[]; duplicateCount: number; items: FilterManifestItem[] }

// Accept lists pasted from chat/spreadsheets: newline, tab, comma or semicolon separated.
export function parseRequestedNames(text: string): ParsedRequestedNames {
  const parsed = text.split(/[\r\n\t,;]+/).map(name => name.trim()).filter(Boolean)
  const seen = new Set<string>()
  const names = parsed.filter(name => {
    const key = name.normalize('NFC').toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const items = names.map((name, index) => ({ photoId: String(index), originalFilename: name, notes: [] }))
  return { names, duplicateCount: parsed.length - names.length, items }
}
