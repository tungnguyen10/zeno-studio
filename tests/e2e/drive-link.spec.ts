import { expect, test, type Page } from '@playwright/test'

const FOLDER_ID = '1ZeNoDraftLinkFolderId0123456789'
const LINK = `https://drive.google.com/drive/folders/${FOLDER_ID}`

type NuxtRoot = Element & { __vue_app__: { $nuxt: { hooks: { callHook(name: string): Promise<void> } } } }

test('a reload that keeps page state never puts the pasted link in browser storage', async ({ page }) => {
  // Every write is recorded: the reloaded page removes Nuxt's saved state again.
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (key: string, value: string) {
      const writes = JSON.parse(window.name || '[]') as string[]
      window.name = JSON.stringify([...writes, `${key}=${value}`])
      set.call(this, key, value)
    }
  })
  await page.goto('/')
  const submit = page.getByRole('button', { name: 'Tạo album', exact: true }).first()
  await expect(submit).toBeEnabled()
  // A new release was noticed: the next navigation reloads the app and saves its state first.
  await page.evaluate(() => (document.querySelector('#__nuxt') as NuxtRoot).__vue_app__.$nuxt.hooks.callHook('app:manifest:update'))
  await page.getByRole('textbox', { name: 'Link thư mục Google Drive' }).fill(LINK)
  await submit.click()
  await expect(page).toHaveURL(/\/create$/)
  await expect(page.locator('input[name="folder-url"]')).toBeVisible()
  const stored = await page.evaluate(() => JSON.stringify([window.name, { ...sessionStorage }, { ...localStorage }]))
  expect(stored).toContain('nuxt:reload:state')
  expect(stored).not.toContain(FOLDER_ID)
})

/** Holds the app's scripts, so the server's page stays as it is until released. */
async function openBeforeHydration(page: Page, path: string) {
  let release!: () => void
  const gate = new Promise<void>((resolve) => { release = resolve })
  await page.route(url => url.pathname.startsWith('/_nuxt/'), async (route) => {
    // Styles go through: WebKit shows nothing while one is pending.
    if (route.request().resourceType() === 'script') await gate
    await route.continue()
  })
  await page.goto(path, { waitUntil: 'commit' })
  return release
}

test('keeps what was typed on /create before the page became interactive', async ({ page }) => {
  const release = await openBeforeHydration(page, '/create')
  const title = page.locator('input[name="album-title"]')
  const folder = page.locator('input[name="folder-url"]')
  await title.fill('Mai & Quang')
  await folder.fill(LINK)
  release()
  await expect(page.getByRole('button', { name: 'Tạo và xuất bản album' })).toBeEnabled()
  await expect(title).toHaveValue('Mai & Quang')
  await expect(folder).toHaveValue(LINK)
})

test('keeps what was typed on the homepage before the page became interactive', async ({ page }) => {
  const release = await openBeforeHydration(page, '/')
  const field = page.locator('input[type="url"]')
  await field.fill(LINK)
  release()
  await expect(page.getByRole('button', { name: 'Tạo album', exact: true }).first()).toBeEnabled()
  await expect(field).toHaveValue(LINK)
})
