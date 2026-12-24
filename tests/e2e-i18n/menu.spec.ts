import { expect, test, type Locator, type Page, type Route } from '@playwright/test'

const albumId = '11111111-1111-4111-8111-111111111111'
const studioId = '22222222-2222-4222-8222-222222222222'
const versionId = '33333333-3333-4333-8333-333333333333'
const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

async function openResults(page: Page) {
  const exported: string[] = []
  await page.route(url => url.pathname.startsWith('/api/'), route => {
    const { pathname } = new URL(route.request().url())
    if (pathname.endsWith('/results/export')) {
      exported.push(pathname)
      return route.fulfill({ status: 200, contentType: 'text/csv', body: 'filename\n' })
    }
    if (pathname.endsWith('/results')) return json(route, { selectionVersionId: versionId, versionNumber: 1, finalizedAt: '2026-10-17T00:00:00Z', total: 0, notesCount: 0, items: [], nextCursor: null })
    return json(route, null)
  })
  await page.goto(`/studio/albums/${albumId}/results?studio=${studioId}`)
  await page.waitForFunction(() =>
    (document.querySelector('#__nuxt') as (Element & { __vue_app__?: { $nuxt: { isHydrating: boolean } } }) | null)?.__vue_app__?.$nuxt.isHydrating === false)
  return {
    exported,
    trigger: page.getByRole('button', { name: 'Export', exact: true }),
    first: page.getByRole('button', { name: 'TXT', exact: true }),
    second: page.getByRole('button', { name: 'Selection CSV' }),
    last: page.getByRole('button', { name: 'Notes TXT' }),
  }
}

async function openExportMenu(page: Page) {
  const menu = await openResults(page)
  await menu.trigger.click()
  await expect(menu.first).toBeFocused()
  return menu
}

const showsRing = (item: Locator) => item.evaluate(element => element.matches(':focus-visible'))

test.use({ locale: 'en-US' })

// WebKit does not focus a button on mouse press.
test('a mouse click chooses a menu item', async ({ page }) => {
  const { exported, first } = await openExportMenu(page)
  await first.click()
  await expect.poll(() => exported.length).toBe(1)
  await expect(first).toBeHidden()
})

test('an item without focus can be clicked', async ({ page }) => {
  const { exported, second } = await openExportMenu(page)
  await second.click()
  await expect.poll(() => exported.length).toBe(1)
})

test('arrows move between items and Escape returns to the trigger', async ({ page }) => {
  const { trigger, first, second } = await openExportMenu(page)
  await page.keyboard.press('ArrowDown')
  await expect(second).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(first).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(first).toBeHidden()
  await expect(trigger).toBeFocused()
})

test('tabbing back out closes the menu, but not while focus is on the trigger', async ({ page, browserName }) => {
  const { trigger, first } = await openExportMenu(page)
  // Safari on macOS reaches buttons only with Option held.
  const back = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Shift+Tab' : 'Shift+Tab'
  await page.keyboard.press(back)
  await expect(trigger).toBeFocused()
  await expect(first).toBeVisible()
  await page.keyboard.press(back)
  await expect(first).toBeHidden()
})

test('tabbing past the last item closes the menu', async ({ page }) => {
  const { first, last } = await openExportMenu(page)
  await page.keyboard.press('ArrowUp')
  await expect(last).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(first).toBeHidden()
})

test('opening and closing by mouse shows no focus ring', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Desktop only: the phone backdrop takes the press')
  const { trigger, first } = await openExportMenu(page)
  expect(await showsRing(first)).toBe(false)
  await trigger.click()
  await expect(trigger).toBeFocused()
  expect(await showsRing(trigger)).toBe(false)
})

test('opening by keyboard shows the focus ring', async ({ page }) => {
  const { trigger, first } = await openResults(page)
  await trigger.press('Enter')
  await expect(first).toBeFocused()
  expect(await showsRing(first)).toBe(true)
})

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

  test('a tap chooses a menu item', async ({ page }) => {
    const { exported, trigger, first, second } = await openResults(page)
    await trigger.tap()
    await expect(first).toBeFocused()
    await second.tap()
    await expect.poll(() => exported.length).toBe(1)
    await expect(first).toBeHidden()
  })
})

test('an outside press closes the menu', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Desktop only: the phone backdrop takes the press')
  const { first } = await openExportMenu(page)
  await page.getByRole('heading').first().click()
  await expect(first).toBeHidden()
})

test('a press on the trigger closes the open menu', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Desktop only: the phone backdrop takes the press')
  const { trigger, first } = await openExportMenu(page)
  await trigger.click()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await expect(first).toBeHidden()
  await expect(trigger).toBeFocused()
})

// UiSelect keeps no focusout handler, so the same press does not close its list early.
test('a mouse click chooses a select option and the trigger closes the list', async ({ page }) => {
  await page.goto('/create')
  await page.waitForFunction(() =>
    (document.querySelector('#__nuxt') as (Element & { __vue_app__?: { $nuxt: { isHydrating: boolean } } }) | null)?.__vue_app__?.$nuxt.isHydrating === false)
  const select = page.getByRole('combobox', { name: 'Album duration' })
  await select.click()
  await page.getByRole('option', { name: '30 days', exact: true }).click()
  await expect(select).toContainText('30 days')
  await select.click()
  await select.click()
  await expect(page.getByRole('listbox')).toBeHidden()
})
