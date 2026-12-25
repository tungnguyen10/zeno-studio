/** Screenshots in `public/images/guides/<locale>/<name>.jpg`, made by `npm run capture:guides`. */
export const CONTENT_IMAGES = {
  'create-form': { width: 1920, height: 1200 },
  'client-gallery': { width: 780, height: 1688 },
  'client-note': { width: 780, height: 1688 },
  'results': { width: 1920, height: 1200 },
  'file-filter': { width: 1920, height: 1200 },
} as const

export type ContentImageName = keyof typeof CONTENT_IMAGES
