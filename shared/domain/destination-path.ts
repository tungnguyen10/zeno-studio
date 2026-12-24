export type LocalFilterCode =
  | 'path.notRelative' | 'path.invalidName' | 'source.noRead' | 'destination.noWrite'
  | 'destination.notChosen' | 'destination.sameAsSource' | 'copy.sameFile' | 'copy.sizeMismatch'

/** A failure the file filter recognises; screens and reports turn the code into a sentence. */
export class LocalFilterError extends Error {
  constructor(readonly code: LocalFilterCode) {
    super(code)
    this.name = 'LocalFilterError'
  }
}

const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i

export function parseDestinationPath(input: string): string[] {
  if (!input || /^[\\/]/.test(input) || /^[a-z]:/i.test(input)) throw new LocalFilterError('path.notRelative')
  const parts = input.replaceAll('\\', '/').split('/')
  if (parts.some(part => !part || part === '.' || part === '..' || /[<>:"|?*\x00-\x1f]/.test(part) || /[. ]$/.test(part) || reserved.test(part))) {
    throw new LocalFilterError('path.invalidName')
  }
  return parts
}

export function destinationCollisionKey(path: string): string {
  return path.replaceAll('\\', '/').normalize('NFC').toLowerCase()
}

export type ConflictKind = 'invalidName' | 'duplicate' | 'exists'
export interface DestinationConflict { path: string; kind: ConflictKind }

/** `existing` holds the collision keys of the files already at the destination; those are skipped, not blocking. */
export function destinationConflicts(items: Array<{ sourcePath: string; outputPath: string }>, existing: ReadonlySet<string>): DestinationConflict[] {
  const names = new Map<string, string>()
  const found: DestinationConflict[] = []
  for (const { sourcePath, outputPath: path } of items) {
    try { parseDestinationPath(path) }
    catch { found.push({ path, kind: 'invalidName' }); continue }
    const key = destinationCollisionKey(path)
    if (names.has(key) && names.get(key) !== sourcePath) found.push({ path, kind: 'duplicate' })
    else if (existing.has(key)) found.push({ path, kind: 'exists' })
    names.set(key, sourcePath)
  }
  return found
}
