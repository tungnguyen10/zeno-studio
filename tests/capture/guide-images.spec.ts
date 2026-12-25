import { readFileSync } from 'node:fs'
import { expect, test, type Page, type Route } from '@playwright/test'
import { DEMO_PHOTOS } from '../../app/lib/homepage-demo/photos'
import { LOCALES, LOCALE_TAGS, localePath, type Locale } from '../../shared/i18n/locale'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url))
const dictionary = (locale: Locale, group: string) => JSON.parse(read(`i18n/locales/${locale}/${group}.json`).toString())
const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

const albumId = '11111111-1111-4111-8111-111111111111'
const studioId = '22222222-2222-4222-8222-222222222222'
const EXPIRES = '2027-01-15T10:00:00Z'
const chosen = ['bride', 'rocks', 'lake', 'veil', 'rings']

async function ready(page: Page) {
  await page.waitForFunction(() => (document.querySelector('#__nuxt') as (Element & { __vue_app__?: { $nuxt: { isHydrating: boolean } } }) | null)?.__vue_app__?.$nuxt.isHydrating === false)
}

async function shoot(page: Page, locale: Locale, name: string) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.allSettled([...document.images].filter(image => image.getBoundingClientRect().top < innerHeight).map(image => image.decode()))
    await Promise.allSettled(document.getAnimations().map(animation => animation.finished))
  })
  // A focus ring or caret would look like part of the design.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.screenshot({ path: `public/images/guides/${locale}/${name}.jpg`, type: 'jpeg', quality: 80, caret: 'hide' })
}

/** The homepage's sample photos stand in for a Drive folder. */
async function mockPhotos(page: Page) {
  await page.route('https://drive.google.com/thumbnail**', (route) => {
    const photo = DEMO_PHOTOS.find(item => item.id === new URL(route.request().url()).searchParams.get('id'))!
    return route.fulfill({ status: 200, contentType: photo.src.endsWith('webp') ? 'image/webp' : 'image/jpeg', body: read(`public${photo.src}`) })
  })
}

for (const locale of LOCALES) {
  const home = dictionary(locale, 'home')
  const note = (id: string): string => home.photos[id].note
  const album = home.story.invite.title as string

  test.describe(`phone screens in ${locale}`, () => {
    test.use({ locale: LOCALE_TAGS[locale], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })

    test('client gallery and note', async ({ page }) => {
      await mockPhotos(page)
      const photos = DEMO_PHOTOS.map((photo, sortOrder) => ({ id: photo.id, sourceFileId: photo.id, filename: photo.filename, width: photo.width, height: photo.height, status: 'READY', sortOrder, selected: chosen.includes(photo.id) }))
      await page.route(url => url.pathname.startsWith('/api/'), (route) => {
        const url = new URL(route.request().url())
        const path = url.pathname
        if (path.endsWith('/access')) return json(route, { album: {
          id: albumId, title: album, status: 'PUBLISHED', currentCycle: 1, expiresAt: EXPIRES, joined: true, canJoin: false,
          settings: { limitKind: 'maximum', limitMin: null, limitMax: 30 },
          download: { canSingle: false, canSelected: false, canAll: false, reason: 'disabled', selectedSource: 'live', selectedCount: chosen.length },
        } })
        if (path.endsWith('/photos')) {
          const items = url.searchParams.get('filter') === 'selected' ? photos.filter(photo => photo.selected) : photos
          return json(route, { items, nextCursor: null, total: photos.length, selectedCount: chosen.length })
        }
        if (path.endsWith('/selection')) return json(route, { version: 1, selectedPhotoIds: chosen })
        if (path.endsWith('/notes')) return json(route, { notes: chosen.map(photoId => ({ photoId, body: note(photoId) })) })
        if (path.includes('/notes/')) return json(route, { body: note(path.split('/').at(-1)!), version: 1 })
        return json(route, null)
      })
      await page.goto(`/album/${albumId}?token=sample`)
      await ready(page)
      const first = page.getByRole('button', { name: dictionary(locale, 'gallery').photo.open.replace('{name}', DEMO_PHOTOS[0]!.filename) })
      await expect(first).toBeVisible()
      await shoot(page, locale, 'client-gallery')
      await first.click()
      await page.getByRole('button', { name: dictionary(locale, 'gallery').note.edit, exact: true }).click()
      await expect(page.locator('textarea[name="photo-note"]')).toBeVisible()
      await shoot(page, locale, 'client-note')
    })
  })

  test.describe(`desktop screens in ${locale}`, () => {
    test.use({ locale: LOCALE_TAGS[locale], viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5 })

    test('create form', async ({ page }) => {
      await page.route(url => url.pathname.startsWith('/api/'), route => json(route, null))
      await page.goto(localePath('/create', locale, LOCALES))
      await ready(page)
      await page.locator('input[name="album-title"]').fill(album)
      await page.locator('input[name="folder-url"]').fill('https://drive.google.com/drive/folders/…')
      await shoot(page, locale, 'create-form')
    })

    test('results', async ({ page }) => {
      await mockPhotos(page)
      const items = DEMO_PHOTOS.filter(photo => chosen.includes(photo.id)).map(photo => ({
        photoId: photo.id, filename: photo.filename, sourceFileId: photo.id, width: photo.width, height: photo.height, notes: [{ text: note(photo.id) }],
      }))
      await page.route(url => url.pathname.startsWith('/api/'), (route) => {
        if (!new URL(route.request().url()).pathname.endsWith('/results')) return json(route, null)
        return json(route, { title: album, selectionVersionId: '33333333-3333-4333-8333-333333333333', versionNumber: 1, finalizedAt: '2026-12-20T03:30:00Z', total: items.length, notesCount: items.length, items, nextCursor: null })
      })
      await page.goto(`/studio/albums/${albumId}/results?studio=${studioId}`)
      await ready(page)
      await expect(page.getByText(note('bride'))).toBeVisible()
      await shoot(page, locale, 'results')
    })

    test('file filter', async ({ page }) => {
      const names = DEMO_PHOTOS.filter(photo => chosen.includes(photo.id)).map(photo => photo.filename)
      await page.addInitScript((files) => {
        const file = (name: string) => ({ kind: 'file', name, getFile: async () => new File(['raw'], name) })
        const source = {
          kind: 'directory', name: 'RAW',
          async isSameEntry(other: unknown) { return other === this },
          async getDirectoryHandle() { throw new DOMException('', 'NotFoundError') },
          async *entries() { for (const name of files) yield [name, file(name)] },
        }
        Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: async () => source })
      }, names.slice(0, 4).map(name => name.replace('.jpg', '.ARW')))
      const text = dictionary(locale, 'filter')
      await page.route(url => url.pathname.startsWith('/api/'), route => json(route, null))
      await page.goto(localePath('/tools/file-filter', locale, LOCALES))
      await ready(page)
      await page.getByLabel(text.panel.names.label).fill(names.join('\n'))
      await page.getByRole('button', { name: text.source.choose, exact: true }).click()
      const heading = page.getByRole('heading', { name: text.preview.title })
      await expect(heading).toBeVisible()
      await page.getByRole('button', { name: new RegExp(`^${text.preview.filters.all} `) }).click()
      await heading.evaluate(element => window.scrollTo(0, element.getBoundingClientRect().top + scrollY - 96))
      await shoot(page, locale, 'file-filter')
    })
  })
}
