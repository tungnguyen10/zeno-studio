export interface LocalFile {
  name: string
  path: string
}

export interface MatchOptions {
  matchBy: 'full' | 'stem'
  fileType: 'jpeg' | 'raw' | 'all' | 'custom'
  customExtensions?: string[]
}

export interface MatchResult {
  requested: string[]
  matched: Array<{ requested: string; file: LocalFile }>
  missing: string[]
  ambiguous: Array<{ requested: string; files: LocalFile[] }>
}
export interface PhotoMatchResult {
  matched: Array<{ photoId: string; requested: string; file: LocalFile; unknownExtension?: boolean }>
  missing: Array<{ photoId: string; requested: string }>
  ambiguous: Array<{ photoId: string; requested: string; extension: string; files: LocalFile[]; unknownExtension?: boolean }>
  skippedUnknown: Array<{ photoId: string; requested: string; file: LocalFile }>
}

export type ExtensionKind = 'jpeg' | 'known-raw' | 'unknown' | 'not-raw' | 'blocked'

const words = (text: string) => new Set(text.split(' '))
const jpeg = words('jpg jpeg')
export const KNOWN_RAW: ReadonlySet<string> = words('cr2 cr3 nef arw raf dng orf rw2 pef raw rwl srw nrw crw 3fr fff iiq eip x3f erf kdc dcr mrw mos mef sr2 srf ari gpr cap bay rwz mdc')
export const BLOCKED: ReadonlySet<string> = words('exe bat cmd com scr msi dmg app sh ps1 vbs js lnk')
export const NOT_RAW: ReadonlySet<string> = new Set([
  ...words('jpg jpeg png gif webp heic heif hif avif tif tiff psd psb bmp wav mp3 m4a aae mov mp4 m4v avi mts m2ts mxf lrv 3gp xmp thm pp3 dop cos acr on1 lrf txt csv pdf json xml html md log ini db zip rar 7z bak tmp dat'),
  ...BLOCKED,
])

function extension(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase()
}

export function classifyFile(name: string): ExtensionKind {
  const lower = name.toLowerCase()
  const dot = lower.lastIndexOf('.')
  if (dot <= 0 || lower.startsWith('.') || lower === 'thumbs.db' || lower === 'desktop.ini') return 'not-raw'
  const ext = lower.slice(dot + 1)
  if (jpeg.has(ext)) return 'jpeg'
  if (KNOWN_RAW.has(ext)) return 'known-raw'
  if (BLOCKED.has(ext)) return 'blocked'
  if (NOT_RAW.has(ext) || ext === '') return 'not-raw'
  return 'unknown'
}

function stem(name: string): string {
  const dot = name.lastIndexOf('.')
  return (dot < 0 ? name : name.slice(0, dot)).trim().normalize('NFC').toLowerCase()
}

function allowed(name: string, options: MatchOptions): boolean {
  const kind = classifyFile(name)
  if (options.fileType === 'jpeg') return kind === 'jpeg'
  if (options.fileType === 'raw') return kind === 'known-raw' || kind === 'unknown'
  if (options.fileType === 'custom') return kind !== 'blocked' && (options.customExtensions ?? []).some(item => item.replace(/^\./, '').toLowerCase() === extension(name))
  return kind === 'jpeg' || kind === 'known-raw' || kind === 'unknown'
}

export function matchLocalFiles(requested: string[], files: LocalFile[], options: MatchOptions): MatchResult {
  const photoResult = matchLocalPhotos(requested.map((filename, index) => ({ photoId: String(index), filename })), files, options)
  return {
    requested,
    matched: photoResult.matched.map(({ requested: name, file }) => ({ requested: name, file })),
    missing: photoResult.missing.map(item => item.requested),
    ambiguous: photoResult.ambiguous.map(({ requested: name, files: candidates }) => ({ requested: name, files: candidates })),
  }
}

export function matchLocalPhotos(requested: Array<{ photoId: string; filename: string }>, files: LocalFile[], options: MatchOptions): PhotoMatchResult {
  const result: PhotoMatchResult = { matched: [], missing: [], ambiguous: [], skippedUnknown: [] }
  const flagUnknown = options.fileType === 'raw' || options.fileType === 'all'
  const index = new Map<string, LocalFile[]>()
  for (const file of files) {
    if (!allowed(file.name, options)) continue
    const key = options.matchBy === 'stem' ? stem(file.name) : file.name.normalize('NFC').toLowerCase()
    const group = index.get(key) ?? []
    group.push(file)
    index.set(key, group)
  }

  for (const { photoId, filename: name } of requested) {
    const key = options.matchBy === 'stem' ? stem(name) : name.normalize('NFC').toLowerCase()
    const found = index.get(key) ?? []
    if (found.length === 0) { result.missing.push({ photoId, requested: name }); continue }
    const byExtension = new Map<string, LocalFile[]>()
    for (const file of found) {
      const ext = extension(file.name)
      const group = byExtension.get(ext) ?? []
      group.push(file)
      byExtension.set(ext, group)
    }
    const groups = [...byExtension.values()]
    const hasKnownRaw = flagUnknown && groups.some(group => classifyFile(group[0]!.name) === 'known-raw')
    for (const group of groups) {
      const unknown = flagUnknown && classifyFile(group[0]!.name) === 'unknown'
      if (unknown && hasKnownRaw) { for (const file of group) result.skippedUnknown.push({ photoId, requested: name, file }); continue }
      if (group.length === 1) result.matched.push({ photoId, requested: name, file: group[0]!, ...(unknown ? { unknownExtension: true } : {}) })
      else result.ambiguous.push({ photoId, requested: name, extension: extension(group[0]!.name), files: group, ...(unknown ? { unknownExtension: true } : {}) })
    }
  }
  return result
}

export function unknownExtensionSummary(result: PhotoMatchResult): Array<{ extension: string; copied: number; skipped: number }> {
  const stats = new Map<string, { copied: number; skipped: number }>()
  const entry = (name: string) => { const ext = extension(name); const item = stats.get(ext) ?? { copied: 0, skipped: 0 }; stats.set(ext, item); return item }
  for (const item of result.matched) if (item.unknownExtension) entry(item.file.name).copied += 1
  for (const item of result.ambiguous) if (item.unknownExtension) entry(item.files[0]!.name).copied += item.files.length
  for (const item of result.skippedUnknown) entry(item.file.name).skipped += 1
  return [...stats].map(([extension, count]) => ({ extension, ...count }))
    .sort((a, b) => (b.copied + b.skipped) - (a.copied + a.skipped) || a.extension.localeCompare(b.extension))
}

export function excludeUnderPaths<T extends LocalFile>(files: T[], paths: string[]): T[] {
  const norm = (value: string) => value.normalize('NFC').toLowerCase().replace(/\/+$/, '')
  const prefixes = paths.map(norm).filter(Boolean).map(path => `${path}/`)
  return files.filter(file => { const path = norm(file.path); return !prefixes.some(prefix => path.startsWith(prefix)) })
}
