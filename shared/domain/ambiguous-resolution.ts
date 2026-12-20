import type { PhotoMatchResult } from './file-matching'

export type Ambiguous = PhotoMatchResult['ambiguous'][number]

export const SKIP_RESOLUTION = '__skip__'

export function resolutionKey(item: { photoId: string; extension: string }): string {
  return `${item.photoId}:${item.extension}`
}

function parentFolder(path: string): string {
  const slash = path.lastIndexOf('/')
  return slash < 0 ? '' : path.slice(0, slash)
}

// Folder '' (root) matches only paths without '/'; other folders match themselves and subfolders.
function isInFolder(path: string, folder: string): boolean {
  return folder === '' ? !path.includes('/') : path.startsWith(`${folder}/`)
}

function candidatesIn(item: Ambiguous, folder: string): string[] {
  return item.files.map(file => file.path).filter(path => isInFolder(path, folder))
}

export function ambiguousFolderOptions(ambiguous: Ambiguous[]): Array<{ folder: string; resolves: number }> {
  const folders = new Set(ambiguous.flatMap(item => item.files.map(file => parentFolder(file.path))))
  return [...folders]
    .map(folder => ({ folder, resolves: ambiguous.filter(item => candidatesIn(item, folder).length === 1).length }))
    .filter(option => option.resolves > 0)
    .sort((a, b) => b.resolves - a.resolves || a.folder.localeCompare(b.folder))
}

export function resolveAmbiguousByFolder(ambiguous: Ambiguous[], folder: string, current: Record<string, string>): Record<string, string> {
  return applyFolderPreference(ambiguous, folder, current, new Set()).resolutions
}

/**
 * Applies a preferred folder. Picks listed in `folderAssigned` came from an earlier folder choice and are
 * replaced (released first, so the result is as if only this folder had been chosen); every other existing
 * pick or skip is manual and kept. Returns the keys this folder assigned.
 */
export function applyFolderPreference(ambiguous: Ambiguous[], folder: string, current: Record<string, string>, folderAssigned: ReadonlySet<string>): { resolutions: Record<string, string>; assigned: string[] } {
  const next: Record<string, string> = {}
  for (const [key, value] of Object.entries(current)) if (!folderAssigned.has(key)) next[key] = value
  const assigned: string[] = []
  for (const item of ambiguous) {
    const key = resolutionKey(item)
    if (key in next) continue
    const inFolder = candidatesIn(item, folder)
    if (inFolder.length === 1) { next[key] = inFolder[0]!; assigned.push(key) }
  }
  return { resolutions: next, assigned }
}

export function keepValidResolutions(ambiguous: Ambiguous[], current: Record<string, string>): Record<string, string> {
  const kept: Record<string, string> = {}
  for (const item of ambiguous) {
    const key = resolutionKey(item)
    const value = current[key]
    if (value === undefined) continue
    if (value === SKIP_RESOLUTION || item.files.some(file => file.path === value)) kept[key] = value
  }
  return kept
}

export function skipRemaining(ambiguous: Ambiguous[], current: Record<string, string>): Record<string, string> {
  const next = keepValidResolutions(ambiguous, current)
  for (const item of ambiguous) {
    const key = resolutionKey(item)
    if (!(key in next)) next[key] = SKIP_RESOLUTION
  }
  return next
}
