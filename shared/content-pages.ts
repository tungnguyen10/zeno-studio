// Read by nuxt.config.ts, server routes and the client, so nothing is imported here.
export type ContentKind = 'feature' | 'guide' | 'index'

/**
 * A public page made of text. Its words are `i18n/content/<locale>/<key>.json`, with the title and
 * description in `meta.json`. List a page only once all three languages are written: a path that is
 * not here does not exist.
 */
export interface ContentPageEntry {
  path: string
  key: string
  kind: ContentKind
  /** `YYYY-MM-DD`. Raise `updated` when the text changes; readers and the sitemap see it. */
  published: string
  updated: string
  cta: '/create' | '/tools/file-filter'
  /** Keys of other pages listed here, or `file-filter`. */
  related: string[]
}

const GUIDES: readonly ContentPageEntry[] = [
  { path: '/guides/share-google-drive-folder', key: 'share-google-drive-folder', kind: 'guide', published: '2026-12-25', updated: '2026-12-25', cta: '/create', related: ['ask-clients-to-pick-photos', 'google-drive-gallery'] },
  { path: '/guides/ask-clients-to-pick-photos', key: 'ask-clients-to-pick-photos', kind: 'guide', published: '2026-12-25', updated: '2026-12-25', cta: '/create', related: ['share-google-drive-folder', 'finalize-photo-selection', 'photo-selection'] },
  { path: '/guides/finalize-photo-selection', key: 'finalize-photo-selection', kind: 'guide', published: '2026-12-25', updated: '2026-12-25', cta: '/create', related: ['find-raw-files-by-name', 'photo-selection'] },
  { path: '/guides/find-raw-files-by-name', key: 'find-raw-files-by-name', kind: 'guide', published: '2026-12-25', updated: '2026-12-25', cta: '/tools/file-filter', related: ['finalize-photo-selection', 'file-filter'] },
  { path: '/guides/google-drive-vs-selection-album', key: 'google-drive-vs-selection-album', kind: 'guide', published: '2026-12-25', updated: '2026-12-25', cta: '/create', related: ['share-google-drive-folder', 'google-drive-gallery'] },
]

export const CONTENT_PAGES: readonly ContentPageEntry[] = [
  { path: '/features/photo-selection', key: 'photo-selection', kind: 'feature', published: '2026-12-25', updated: '2026-12-25', cta: '/create', related: ['ask-clients-to-pick-photos', 'finalize-photo-selection', 'google-drive-gallery'] },
  { path: '/features/google-drive-gallery', key: 'google-drive-gallery', kind: 'feature', published: '2026-12-25', updated: '2026-12-25', cta: '/create', related: ['share-google-drive-folder', 'google-drive-vs-selection-album', 'photo-selection'] },
  { path: '/guides', key: 'guides', kind: 'index', published: '2026-12-25', updated: '2026-12-25', cta: '/create', related: GUIDES.map(guide => guide.key) },
  ...GUIDES,
]

/** The text below the file filter. The tool's page is in `PUBLIC_PAGES`, so it is not listed above. */
export const FILE_FILTER_CONTENT = { path: '/tools/file-filter', key: 'file-filter', related: ['find-raw-files-by-name', 'photo-selection', 'google-drive-gallery'] }

/** `path` has no language prefix. */
export function contentPage(path: string): ContentPageEntry | undefined {
  return CONTENT_PAGES.find(page => page.path === path)
}
