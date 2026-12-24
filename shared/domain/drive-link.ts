// The one check of a pasted Drive folder link: the homepage, /create and the server all use it.
export interface DriveFolderLink { folderId: string; resourceKey?: string }

export const DRIVE_ID = /^[A-Za-z0-9_-]{3,}$/

/** Adds the scheme an address bar leaves out. Anything else comes back unchanged. */
export function withDriveScheme(value: string): string {
  return /^drive\.google\.com\//i.test(value) ? `https://${value}` : value
}

export function parseDriveFolderLink(input: string): DriveFolderLink | null {
  let url: URL
  try { url = new URL(input) } catch { return null }
  if (url.protocol !== 'https:' || url.hostname !== 'drive.google.com') return null
  const folderId = url.pathname.match(/^\/drive(?:\/u\/\d+)?\/folders\/([A-Za-z0-9_-]+)/)?.[1]
    ?? (url.pathname === '/drive/u/0/folders' ? url.searchParams.get('id') : null)
  if (!folderId || !DRIVE_ID.test(folderId)) return null
  const resourceKey = url.searchParams.get('resourcekey') ?? undefined
  return { folderId, ...(resourceKey ? { resourceKey } : {}) }
}
