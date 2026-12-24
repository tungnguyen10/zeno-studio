import { expect, test, type Locator, type Page } from '@playwright/test'

const START = 'DSC_0412.jpg'
const TOURED = [START, 'DSC_0421.jpg', 'DSC_0427.jpg', 'DSC_0448.jpg', 'DSC_0451.jpg']

const demo = (page: Page) => page.getByTestId('hero-demo')
const rows = (page: Page) => page.getByTestId('demo-list').locator('li strong')
const dock = (page: Page) => page.getByTestId('demo-dock')
const finger = (page: Page) => page.getByTestId('demo-finger')
/** The heart of one photo, whichever of its two names it has at the moment. */
const heart = (page: Page, number: string) => demo(page).getByRole('button', { name: new RegExp(`^(Chọn|Bỏ chọn) DSC_${number}$`) })
const pressedHearts = (page: Page) => demo(page).locator('button[aria-pressed="true"]').evaluateAll(buttons => buttons.map(button => `${button.getAttribute('aria-label')!.split(' ').at(-1)}.jpg`).sort())

/** The submit button is disabled until the page is interactive. */
const hydrated = (page: Page) => expect(page.getByRole('button', { name: 'Tạo album', exact: true }).first()).toBeEnabled()

async function open(page: Page) {
  await page.goto('/')
  await hydrated(page)
}

/** Runs the page's clock until the sample customer has got there. No step depends on an exact delay. */
async function tourUntil(page: Page, locator: Locator, text: string | RegExp) {
  await expect.poll(async () => {
    await page.clock.runFor(500)
    return (await locator.allTextContents()).join(' ')
  }, { timeout: 30_000, intervals: [20] }).toMatch(text)
}

const settleEntrance = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready
  await Promise.allSettled(document.getAnimations().map(animation => animation.finished))
})

test.describe('homepage hero', () => {
  test('has the headline, the link field and the first photos in the server HTML', async ({ request }) => {
    const html = await (await request.get('/')).text()
    for (const text of ['Khách thả tim,', 'bạn có ngay tên file', 'Dán link thư mục Google Drive', 'Album cưới mẫu', '/images/hero/bride.jpg', '/images/demo/zeno-0003.webp', 'DSC_0412.jpg']) {
      expect(html).toContain(text)
    }
  })

  test('offers ten hearts as real toggle buttons, one already chosen', async ({ page }) => {
    await page.clock.install()
    await open(page)
    await expect(demo(page).locator('button[aria-pressed]')).toHaveCount(10)
    await expect(heart(page, '0412')).toHaveAttribute('aria-pressed', 'true')
    await expect(heart(page, '0415')).toHaveAttribute('aria-pressed', 'false')
    await expect(rows(page)).toHaveText([START])
    await heart(page, '0415').focus()
    await page.keyboard.press('Space')
    await expect(heart(page, '0415')).toHaveAttribute('aria-pressed', 'true')
    await expect(heart(page, '0415')).toBeFocused()
    await expect(rows(page)).toHaveText([START, 'DSC_0415.jpg'])
    await expect(dock(page)).toHaveText('2 ảnh đã chọn')
  })

  test('lets the sample customer choose four more photos and report to the studio', async ({ page }) => {
    await page.clock.install()
    await open(page)
    await tourUntil(page, dock(page), 'Đã báo studio')
    await expect(rows(page)).toHaveText(TOURED)
    expect(await pressedHearts(page)).toEqual(TOURED)
    await expect(demo(page).getByRole('button', { name: 'Xem lại demo' })).toBeVisible()
  })

  test('stops the sample customer at once when the visitor taps, and applies that tap', async ({ page }) => {
    await page.clock.install()
    await open(page)
    await tourUntil(page, rows(page), 'DSC_0421')
    await heart(page, '0415').click()
    await expect(rows(page)).toHaveText([START, 'DSC_0421.jpg', 'DSC_0415.jpg'])
    await expect(finger(page)).toHaveCSS('opacity', '0')
    await expect(demo(page).getByRole('button', { name: 'Xem lại demo' })).toBeVisible()
    await page.clock.runFor(30_000)
    await expect(rows(page)).toHaveText([START, 'DSC_0421.jpg', 'DSC_0415.jpg'])
    await expect(dock(page)).toHaveText('3 ảnh đã chọn')
  })

  test('pauses, resumes and replays', async ({ page }) => {
    await page.clock.install()
    await open(page)
    await tourUntil(page, rows(page), 'DSC_0421')
    await demo(page).getByRole('button', { name: 'Tạm dừng demo' }).click()
    await page.clock.runFor(30_000)
    await expect(rows(page)).toHaveText([START, 'DSC_0421.jpg'])
    await demo(page).getByRole('button', { name: 'Phát tiếp demo' }).click()
    await tourUntil(page, dock(page), 'Đã báo studio')
    await expect(rows(page)).toHaveText(TOURED)
    await demo(page).getByRole('button', { name: 'Xem lại demo' }).click()
    await expect(rows(page)).toHaveText([START])
    await expect(dock(page)).toHaveText('1 ảnh đã chọn')
    await tourUntil(page, dock(page), 'Đã báo studio')
    await expect(rows(page)).toHaveText(TOURED)
  })

  test('keeps the sheet matching the heart through quick repeated taps', async ({ page }) => {
    await page.clock.install()
    await open(page)
    const button = heart(page, '0415')
    for (let tap = 0; tap < 10; tap++) await button.click({ delay: 0 })
    await expect(button).toHaveAttribute('aria-pressed', 'false')
    await expect(rows(page)).toHaveText([START])
    // Faster than any finger: all before the page renders again.
    await button.evaluate((element: HTMLElement) => { for (let tap = 0; tap < 11; tap++) element.click() })
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(rows(page)).toHaveText([START, 'DSC_0415.jpg'])
    await button.evaluate((element: HTMLElement) => { for (let tap = 0; tap < 10; tap++) element.click() })
    await expect(rows(page)).toHaveText([START, 'DSC_0415.jpg'])
    await heart(page, '0412').click()
    await button.click()
    await expect(rows(page)).toHaveCount(0)
    await expect(demo(page).getByText('Thả tim một tấm ảnh, tên file sẽ hiện ở đây.')).toBeVisible()
  })

  test('copies the chosen filenames', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { (window as unknown as { copied: string }).copied = text } } }))
    await page.clock.install()
    await open(page)
    await heart(page, '0421').click()
    await demo(page).getByRole('button', { name: 'Sao chép 2 tên file' }).click()
    await expect(demo(page).getByRole('button', { name: 'Đã sao chép' })).toBeVisible()
    expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toBe(`${START}\nDSC_0421.jpg`)
    await heart(page, '0415').click()
    await expect(demo(page).getByRole('button', { name: 'Sao chép 3 tên file' })).toBeVisible()
  })

  test('reports a blocked clipboard and leaves the filenames selected', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('blocked')) } }))
    await page.clock.install()
    await open(page)
    await heart(page, '0421').click()
    await demo(page).getByRole('button', { name: 'Sao chép 2 tên file' }).click()
    await expect(demo(page).getByRole('alert')).toHaveText('Chưa sao chép được. Hãy chọn danh sách để sao chép.')
    expect(await page.evaluate(() => {
      const field = document.activeElement as HTMLTextAreaElement
      return field.value.slice(field.selectionStart, field.selectionEnd)
    })).toBe(`${START}\nDSC_0421.jpg`)
    await heart(page, '0415').click()
    await expect(demo(page).getByRole('alert')).toHaveCount(0)
    await expect(rows(page)).toHaveCount(3)
  })
})

test.describe('homepage hero motion', () => {
  test('starts finished, with nothing moving and no tour, when motion is reduced', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.clock.install()
    await open(page)
    await expect(rows(page)).toHaveText(TOURED)
    await expect(dock(page)).toHaveText('Đã báo studio')
    await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0)
    await expect(demo(page).getByRole('button', { name: /demo$/ })).toHaveCount(0)
    await page.clock.runFor(30_000)
    await expect(rows(page)).toHaveText(TOURED)
    await expect(finger(page)).toHaveCSS('opacity', '0')
    // The visitor's taps still count, without the flight.
    await heart(page, '0415').click()
    await expect(rows(page)).toHaveCount(6)
    await expect(page.getByTestId('demo-flight')).toHaveCount(0)
    await expect(page.getByTestId('demo-bubble')).toHaveCount(0)
    expect(await page.evaluate(() => document.getAnimations().filter(animation => animation.constructor.name === 'Animation').length)).toBe(0)
  })

  test('holds the tour while the hero is off screen', async ({ page }) => {
    await page.clock.install()
    await open(page)
    await tourUntil(page, rows(page), 'DSC_0421')
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await expect(demo(page)).not.toBeInViewport()
    // Intersection observers report on a rendered frame, which the page's clock holds too.
    await page.clock.runFor(100)
    const before = await rows(page).count()
    await page.clock.runFor(30_000)
    await expect(rows(page)).toHaveCount(before)
    await page.evaluate(() => window.scrollTo(0, 0))
    await tourUntil(page, dock(page), 'Đã báo studio')
  })

  test('holds the tour while the tab is hidden', async ({ page }) => {
    await page.clock.install()
    await open(page)
    await tourUntil(page, rows(page), 'DSC_0421')
    const show = (state: string) => page.evaluate((state) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
      document.dispatchEvent(new Event('visibilitychange'))
    }, state)
    await show('hidden')
    await page.clock.runFor(30_000)
    await expect(rows(page)).toHaveText([START, 'DSC_0421.jpg'])
    await show('visible')
    await tourUntil(page, dock(page), 'Đã báo studio')
  })

  test('leaves no timer behind when the visitor leaves the page', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => {
      // Which of the demo's timers are still waiting, told apart by where they were set.
      const waiting = new Set<number>()
      const set = window.setTimeout.bind(window)
      const clear = window.clearTimeout.bind(window)
      window.setTimeout = ((handler: () => void, delay?: number) => {
        const ours = new Error().stack?.includes('HeroDemo')
        const id: number = set(() => { waiting.delete(id); handler() }, delay)
        if (ours) waiting.add(id)
        return id
      }) as typeof window.setTimeout
      window.clearTimeout = (id?: number) => { waiting.delete(id!); clear(id) }
      Object.assign(window, { demoTimers: () => waiting.size })
    })
    const timers = () => page.evaluate(() => (window as unknown as { demoTimers: () => number }).demoTimers())
    await open(page)
    await expect.poll(timers).toBeGreaterThan(0)
    await page.getByRole('contentinfo').getByRole('link', { name: 'Tạo album', exact: true }).click()
    await expect(page).toHaveURL(/\/create$/)
    await expect(demo(page)).toHaveCount(0)
    expect(await timers()).toBe(0)
    expect(errors).toEqual([])
  })

  for (const [width, height, fontSize] of [[1440, 900, 16], [390, 844, 16], [1440, 900, 20]] as const) {
    test(`flies the photo from its tile to its own row at ${width}px with ${fontSize}px text`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.clock.install()
      await open(page)
      await page.addStyleTag({ content: `html { font-size: ${fontSize}px }` })
      // A tap holds the tour, so nothing else moves while this one is measured.
      await heart(page, '0415').click()
      await settleEntrance(page)
      for (const number of ['0421', '0427', '0430', '0436', '0448']) {
        await heart(page, number).click()
        await expect(page.getByTestId('demo-flight')).toHaveCount(1)
        const measured = await page.evaluate((file) => {
          const flight = document.querySelector('[data-testid="demo-flight"]')!
          const image = flight.querySelector('img')!
          const animations = flight.getAnimations({ subtree: true })
          const centre = (element: Element) => { const box = element.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width } }
          const at = (time: number) => { for (const animation of animations) { animation.pause(); animation.currentTime = time } return centre(image) }
          const start = at(0)
          const end = at(699.9)
          const thumb = [...document.querySelectorAll('[data-testid="demo-list"] li')].find(item => item.textContent!.includes(file))!.querySelector('img')!
          const tile = [...document.querySelectorAll('[data-tile]')].find(element => element.querySelector('button')!.getAttribute('aria-label')!.endsWith(file.replace('.jpg', '')))!
          const list = document.querySelector('[data-testid="demo-list"]')!.getBoundingClientRect()
          const row = thumb.getBoundingClientRect()
          for (const animation of animations) animation.finish()
          return { start, end, from: centre(tile), to: centre(thumb), rowInList: row.top >= list.top - 1 && row.bottom <= list.bottom + 1 }
        }, `DSC_${number}.jpg`)
        expect(Math.abs(measured.start.x - measured.from.x), number).toBeLessThan(3)
        expect(Math.abs(measured.start.y - measured.from.y), number).toBeLessThan(3)
        expect(Math.abs(measured.end.x - measured.to.x), number).toBeLessThan(2)
        expect(Math.abs(measured.end.y - measured.to.y), number).toBeLessThan(2)
        expect(measured.rowInList, number).toBe(true)
        await expect(page.getByTestId('demo-flight')).toHaveCount(0)
      }
    })
  }

  test('moves only transform and opacity, and nothing that moves takes the pointer or is read out', async ({ page }) => {
    await page.clock.install()
    await open(page)
    await heart(page, '0421').click()
    await expect(page.getByTestId('demo-bubble')).toHaveText('Xóa người phía sau')
    for (const id of ['demo-flight', 'demo-bubble', 'demo-finger']) {
      await expect(page.getByTestId(id)).toHaveAttribute('aria-hidden', 'true')
      await expect(page.getByTestId(id)).toHaveCSS('pointer-events', 'none')
    }
    const properties = await page.evaluate(() => document.getAnimations()
      .filter(animation => animation.constructor.name !== 'CSSTransition')
      .flatMap(animation => (animation.effect as KeyframeEffect).getKeyframes().flatMap(frame => Object.keys(frame))))
    expect(properties.length).toBeGreaterThan(0)
    expect([...new Set(properties)].filter(name => !['offset', 'computedOffset', 'easing', 'composite'].includes(name)).sort()).toEqual(['opacity', 'transform'])
    // Both clear themselves.
    await expect(page.getByTestId('demo-flight')).toHaveCount(0)
    await expect(page.getByTestId('demo-bubble')).toHaveCount(0)
  })
})

test.describe('homepage hero layout', () => {
  for (const width of [320, 390, 768, 1024, 1180, 1440]) {
    test(`fits ${width}px without sideways scrolling`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.clock.install()
      await open(page)
      await settleEntrance(page)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
      const box = async (locator: Locator) => (await locator.boundingBox())!
      const phone = await box(demo(page).locator('[data-testid="demo-album"]'))
      const sheet = await box(demo(page).getByRole('heading', { name: 'Studio nhận được' }))
      // Beside the phone where there is room, directly under the album where there is not.
      if (width < 768) expect(sheet.y).toBeGreaterThan(phone.y + phone.height)
      else expect(sheet.x).toBeGreaterThan(phone.x + phone.width)
      const headline = await box(page.getByRole('heading', { level: 1 }))
      expect(headline.x).toBeGreaterThanOrEqual(0)
      expect(headline.x + headline.width).toBeLessThanOrEqual(width)
      for (const button of [page.getByRole('button', { name: 'Tạo album', exact: true }), heart(page, '0412')]) {
        expect((await box(button)).height).toBeGreaterThanOrEqual(44)
      }
    })
  }

  test('keeps the workflow and the four questions under the hero', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('#how-it-works li')).toHaveCount(4)
    await expect(page.locator('#faq summary')).toHaveCount(4)
  })
})

test('a tap stops a scroll the sample customer had started', async ({ page }) => {
  await page.clock.install()
  await open(page)
  await tourUntil(page, rows(page), 'DSC_0427')
  const album = demo(page).getByTestId('demo-album')
  await album.evaluate((element) => {
    const scrollTo = element.scrollTo.bind(element) as (options: ScrollToOptions) => void
    element.scrollTo = ((options: ScrollToOptions) => {
      scrollTo(options)
      if (options.behavior === 'smooth') Object.assign(window, { tourScrolled: true })
    }) as typeof element.scrollTo
  })
  await expect.poll(async () => {
    await page.clock.runFor(100)
    return page.evaluate(() => !!(window as unknown as { tourScrolled?: boolean }).tourScrolled)
  }, { intervals: [20] }).toBe(true)
  // Pressed inside the page: a Playwright click would scroll the album itself.
  await heart(page, '0415').evaluate((button: HTMLElement) => button.click())
  const top = await album.evaluate(element => element.scrollTop)
  await page.waitForTimeout(800)
  expect(await album.evaluate(element => element.scrollTop) - top).toBeLessThan(20)
})

test('does not point outside the phone after the visitor has scrolled the album', async ({ page }) => {
  await page.clock.install()
  await open(page)
  await demo(page).getByTestId('demo-album').evaluate(element => { element.scrollTop = element.scrollHeight })
  await page.evaluate(() => {
    const pointer = document.querySelector('[data-testid="demo-finger"]')!
    new MutationObserver(() => { if (pointer.classList.contains('opacity-100')) Object.assign(window, { pointed: true }) }).observe(pointer, { attributes: true })
  })
  // The first pick is near the top of the album, now out of sight.
  await tourUntil(page, rows(page), 'DSC_0421')
  expect(await page.evaluate(() => (window as unknown as { pointed?: boolean }).pointed)).toBeFalsy()
})

test('a tour resumed after a blocked copy points at the heart before tapping it', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('blocked')) } }))
  await page.clock.install()
  await open(page)
  // Between the first move and its tap.
  await page.evaluate(() => new Promise<void>((resolve) => {
    const pointer = document.querySelector('[data-testid="demo-finger"]')!
    const stop = () => {
      observer.disconnect()
      ;[...document.querySelectorAll<HTMLButtonElement>('[data-testid="hero-demo"] button')].find(button => button.textContent!.includes('Sao chép'))!.click()
      resolve()
    }
    const observer = new MutationObserver(() => { if (pointer.classList.contains('opacity-100')) stop() })
    observer.observe(pointer, { attributes: true })
  }))
  await expect(demo(page).getByRole('alert')).toBeVisible()
  await expect(rows(page)).toHaveText([START])
  await page.evaluate(() => {
    const pointer = document.querySelector('[data-testid="demo-finger"]')!
    new MutationObserver((_, observer) => {
      observer.disconnect()
      Object.assign(window, { pointedAtTap: pointer.classList.contains('opacity-100') })
    }).observe(document.querySelector('[data-testid="demo-list"]')!, { childList: true })
  })
  await demo(page).getByRole('button', { name: 'Phát tiếp demo' }).click()
  await tourUntil(page, rows(page), 'DSC_0421')
  expect(await page.evaluate(() => (window as unknown as { pointedAtTap: boolean }).pointedAtTap)).toBe(true)
})

test('a blocked copy during the tour holds it, so the selected filenames stay put', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('blocked')) } }))
  await page.clock.install()
  await open(page)
  await demo(page).getByRole('button', { name: 'Sao chép 1 tên file' }).click()
  await expect(demo(page).getByRole('alert')).toBeVisible()
  await page.clock.runFor(30_000)
  await expect(demo(page).getByRole('alert')).toBeVisible()
  await expect(demo(page).getByRole('textbox')).toHaveValue(START)
  await demo(page).getByRole('button', { name: 'Phát tiếp demo' }).click()
  await tourUntil(page, dock(page), 'Đã báo studio')
})
