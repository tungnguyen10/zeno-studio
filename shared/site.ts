export const SITE_NAME = 'Zeno Studio'
export const SITE_OG_IMAGE = {
  path: '/images/og/zeno-studio.png',
  width: 1200,
  height: 630,
  type: 'image/png' as const,
}

export const ORGANIZATION = {
  name: 'Zeno Corp',
  legalName: 'Công ty TNHH Zeno Corporation',
  url: 'https://www.zenocorp.vn/',
  email: 'info@zenocorp.vn',
  telephone: '+84782788880',
  taxId: '0319455594',
  address: { streetAddress: '38A Phan Tây Hồ, Phường Cầu Kiệu', addressLocality: 'TP. Hồ Chí Minh', addressCountry: 'VN' },
}

/** A public page's title and description are `home.pages.<key>` in the dictionaries. */
export interface PublicPage {
  path: string
  key: 'home' | 'create' | 'studio' | 'fileFilter'
  /** `false` keeps an indexable page out of the sitemap: `/studio` is mostly a sign-in screen. */
  sitemap?: false
}

// Only pages that are safe to index; private/token routes are excluded on purpose.
export const PUBLIC_PAGES: PublicPage[] = [
  { path: '/', key: 'home' },
  { path: '/create', key: 'create' },
  { path: '/studio', key: 'studio', sitemap: false },
  { path: '/tools/file-filter', key: 'fileFilter' },
]

export function publicPage(path: string): PublicPage {
  const page = PUBLIC_PAGES.find(item => item.path === path)
  if (!page) throw new Error(`Unknown public page: ${path}`)
  return page
}

// The homepage and llms.txt tell the same steps and answers, from `home.features` and `home.faq`.
export const FEATURE_KEYS = ['create', 'choose', 'finalize', 'filter'] as const
export const FAQ_KEYS = ['account', 'storage', 'change', 'upload'] as const

export function normalizeSiteUrl(value: string): string {
  return value.replace(/\/+$/, '')
}
