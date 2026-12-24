# I18n Foundation Implementation Plan (V2, PR 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The app can run in English, Vietnamese and Japanese behind one switch, while production keeps behaving exactly as today.

**Architecture:** Pure locale rules live in `shared/i18n/`. A Nuxt plugin creates one `vue-i18n` instance per request, picks the locale and loads its dictionary; a global route middleware keeps the locale in step with later navigation. `/vi…` and `/ja…` are route aliases of the three public pages with a fixed page key, so changing language never remounts the page.

**Tech Stack:** Nuxt 4.6.1, Vue 3.5, `vue-i18n` 11.5.3 (new), vue-router 5.4.0, Tailwind 4 tokens, Vitest 5, Playwright 1.64.

**Spec:** `docs/superpowers/specs/2026-12-23-v2-i18n-ui-design.md`, row "1. Nền" of the PR table

## Global Constraints

- `NUXT_PUBLIC_LOCALES` lists the enabled locales; the first is the default. Unset, empty or fully invalid means `vi`.
- With `vi` only, every page, URL, title and the sitemap stay as they are today. The existing Vitest and E2E assertions must pass unedited, except the `sortAlbums` calls named in Task 6.
- The only new dependency is `vue-i18n@11.5.3`, pinned exactly. No `@nuxtjs/i18n`, no migration, no new GA4 event or parameter.
- Localized URLs exist only for `/`, `/create` and `/tools/file-filter`. `/studio/**`, `/album/**`, `/guest/**` and `/admin/**` never get a prefix, and links holding a token never change.
- Cookies are exactly `zeno_lang_studio` and `zeno_lang_client`. They hold only `en`, `vi` or `ja`.
- Tokens, filenames and notes never enter `hreflang`, the sitemap, logs or analytics.
- Changing language never reloads the page.
- Reuse `app/components/ui/` and `@theme` tokens; touch targets at least 44 px (`min-h-11`).
- Out of scope: page content, page titles and descriptions, API errors, `llms.txt` and the customer gallery's own language switch. PRs 2–6 own those, so in `en,vi,ja` mode most text is still Vietnamese after this PR.

## Review Focus

1. A tampered or outdated cookie (`zeno_lang_studio=xx`, or `ja` while Japanese is disabled) is ignored and never causes an error. (Task 1)
2. Accept-Language with regions, weights and unsupported languages (`zh-TW,ja-JP;q=0.8,en;q=0.5`) picks the best supported language. (Task 1)
3. Two visitors with different languages requesting at the same moment each get their own language. (Task 3)
4. Switching twice quickly on a slow connection ends on the last choice; a dictionary that fails to download leaves the current language working. (Task 4)
5. Back after switching language leaves the page, instead of stepping through languages. (Task 4)

## Before Task 1

- [ ] PR #2 (`fix/admin-link-first`) is merged. It edits `create.vue` and the guest admin page, which Task 4 also edits.
- [ ] Create branch `feat/i18n-foundation` from the updated `origin/main` in its own worktree. Copy in the spec and this plan, then commit: `docs: design for V2 and plan for the i18n foundation`.
- [ ] Record the baseline before changing code. Run it three times and keep the printed numbers for Task 7:

```bash
npx playwright test tests/e2e/gallery-benchmark.spec.ts tests/e2e/gallery-scale.spec.ts --project=chromium
```

If a spec is skipped behind an environment flag, read the flag at the top of that file and set it. These specs use mocked data; do not run `measure:gallery`, which needs a real customer link.

---

### Task 1: Locale rules

**Files:**
- Create: `shared/i18n/locale.ts`
- Test: `tests/domain/locale.test.ts`

**Interfaces — Produces:**

```ts
export const LOCALES = ['en', 'vi', 'ja'] as const
export type Locale = typeof LOCALES[number]
export type LocaleContext = 'studio' | 'client'
export const LOCALE_LABELS: Record<Locale, string>   // English, Tiếng Việt, 日本語
export const LOCALE_TAGS: Record<Locale, string>     // en-US, vi-VN, ja-JP
export const LOCALE_COOKIES: Record<LocaleContext, string>
export const LOCALIZED_PATHS = ['/', '/create', '/tools/file-filter'] as const

export function enabledLocales(value: unknown): Locale[]
export function parseAcceptLanguage(header: string | undefined): string[]          // best first
export function matchLocale(preferred: readonly string[], enabled: readonly Locale[]): Locale | null
export function splitLocalePath(path: string): { prefix: Locale | null; path: string }
export function isLocalizedPath(path: string): boolean                               // with or without prefix
export function localePath(path: string, locale: Locale, enabled: readonly Locale[]): string
export function localeRouteStatus(path: string, enabled: readonly Locale[]): 'ok' | 'redirect' | 'not-found'
export function localeContext(path: string): LocaleContext                           // '/album/…' is client
export function resolveLocale(input: { path: string; cookie: unknown; preferred: readonly string[]; enabled: readonly Locale[] }): Locale
```

- [ ] **Step 1: Write the failing tests**

```ts
const all = ['en', 'vi', 'ja'] as const

it('reads the enabled list', () => {
  expect(enabledLocales(undefined)).toEqual(['vi'])
  expect(enabledLocales('')).toEqual(['vi'])
  expect(enabledLocales('xx')).toEqual(['vi'])
  expect(enabledLocales(' en, vi,ja,en,xx ')).toEqual(['en', 'vi', 'ja'])
})

it('orders and matches browser languages', () => {
  expect(parseAcceptLanguage('zh-TW,en;q=0.5,ja-JP;q=0.8,vi;q=0,*;q=0.1')).toEqual(['zh-TW', 'ja-JP', 'en'])
  expect(parseAcceptLanguage(undefined)).toEqual([])
  expect(matchLocale(['zh-TW', 'ja-JP', 'en'], all)).toBe('ja')
  expect(matchLocale(['JA'], all)).toBe('ja')
  expect(matchLocale(['ja'], ['en', 'vi'])).toBeNull()
  expect(matchLocale(['jam'], all)).toBeNull()
})

it('splits only the public localized paths', () => {
  expect(splitLocalePath('/vi')).toEqual({ prefix: 'vi', path: '/' })
  expect(splitLocalePath('/vi/')).toEqual({ prefix: 'vi', path: '/' })
  expect(splitLocalePath('/ja/tools/file-filter/')).toEqual({ prefix: 'ja', path: '/tools/file-filter' })
  expect(splitLocalePath('/create')).toEqual({ prefix: null, path: '/create' })
  for (const path of ['/video', '/ja/studio', '/ja/album/abc', '/album/abc']) {
    expect(splitLocalePath(path)).toEqual({ prefix: null, path })
  }
})

it('builds links', () => {
  expect(localePath('/', 'en', all)).toBe('/')
  expect(localePath('/', 'ja', all)).toBe('/ja')
  expect(localePath('/create', 'vi', all)).toBe('/vi/create')
  expect(localePath('/vi/create?a=1#b', 'ja', all)).toBe('/ja/create?a=1#b')
  expect(localePath('/vi/create', 'en', all)).toBe('/create')
  expect(localePath('/studio?studio=1', 'ja', all)).toBe('/studio?studio=1')
  expect(localePath('/', 'vi', ['vi'])).toBe('/')
})

it('decides what a prefixed URL does', () => {
  expect(localeRouteStatus('/', ['vi'])).toBe('ok')
  expect(localeRouteStatus('/vi', ['vi'])).toBe('redirect')
  expect(localeRouteStatus('/ja/create', ['vi'])).toBe('not-found')
  expect(localeRouteStatus('/en', all)).toBe('redirect')
  expect(localeRouteStatus('/ja', all)).toBe('ok')
  expect(localeRouteStatus('/ja', ['en', 'vi'])).toBe('not-found')
})

it('resolves the locale', () => {
  const r = (path: string, cookie: unknown, preferred: string[], enabled: readonly Locale[] = all) => resolveLocale({ path, cookie, preferred, enabled })
  expect(r('/', 'ja', ['vi'])).toBe('en')              // a public URL decides alone
  expect(r('/vi/create', 'ja', ['ja'])).toBe('vi')
  expect(r('/studio', 'ja', ['vi'])).toBe('ja')
  expect(r('/studio', 'xx', ['vi'])).toBe('vi')
  expect(r('/studio', 'ja', ['fr'], ['en', 'vi'])).toBe('en')
  expect(r('/album/abc', undefined, [])).toBe('en')
  expect(r('/studio', 'en', ['en'], ['vi'])).toBe('vi')
  expect(localeContext('/album/abc')).toBe('client')
  expect(localeContext('/guest/albums/abc')).toBe('studio')
})
```

- [ ] **Step 2:** Run `npx vitest run tests/domain/locale.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement the module with no Vue or Nuxt imports, because `nuxt.config.ts`, the server and the client all use it.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(i18n): add locale rules shared by server and client`.

---

### Task 2: Dictionaries and their checks

**Files:**
- Modify: `package.json`, `package-lock.json`
- Create: `i18n/locales/{en,vi,ja}/common.json`, `i18n/messages.ts`
- Test: `tests/domain/i18n-dictionaries.test.ts`, `tests/domain/i18n-hardcoded.test.ts`, `tests/domain/i18n-hardcoded-baseline.json`

**Interfaces — Produces:** `loadMessages(locale: Locale): Promise<Record<string, unknown>>` in `i18n/messages.ts`. It returns `{ common: … }`, uses dynamic imports so only one language is downloaded, and imports `shared/i18n/locale` by relative path so Vitest can load it. A later PR adds a group by adding the three JSON files and one entry here.

- [ ] **Step 1:** Run `npm install --save-exact vue-i18n@11.5.3`.
- [ ] **Step 2: Add the copy.** Keys sit under these paths in each `common.json`; the file name is the `common` prefix.

| Key | en | vi | ja |
| --- | --- | --- | --- |
| `language.label` | Language | Ngôn ngữ | 言語 |
| `language.failed` | Couldn't change the language. Try again. | Chưa đổi được ngôn ngữ. Vui lòng thử lại. | 言語を変更できませんでした。もう一度お試しください。 |
| `header.home` | Zeno Studio – Home | Zeno Studio – Trang chủ | Zeno Studio – ホーム |
| `footer.madeBy` | A product of {company} | Sản phẩm của {company} | {company}の製品 |
| `footer.nav` | Footer links | Liên kết cuối trang | フッターリンク |
| `footer.create` | Create album | Tạo album | アルバムを作成 |
| `footer.studio` | Studio | Studio | スタジオ |
| `footer.filter` | Match files | Lọc file | ファイルを照合 |
| `footer.taxId` | Tax ID {id} | MST {id} | 税番号 {id} |
| `footer.privacy` | Privacy | Bảo mật | プライバシー |
| `footer.terms` | Terms | Điều khoản | 利用規約 |

- [ ] **Step 3: Write the dictionary test.** It flattens each language of each group to `key → string`. English is the reference.

```ts
expect(Object.keys(flat[locale]).sort()).toEqual(Object.keys(flat.en).sort())
expect(placeholders(flat[locale][key]), `${locale} ${key}`).toEqual(placeholders(flat.en[key])) // sorted unique {name}
expect(flat[locale][key].trim(), `${locale} ${key}`).not.toBe('')
expect(() => i18n.global.t(key, params)).not.toThrow()   // catches broken vue-i18n syntax such as a bare @
expect(i18n.global.t(key, params)).not.toBe(key)
```

Also assert that the groups found on disk for each language equal the groups returned by `loadMessages`, so a forgotten registration fails.

- [ ] **Step 4: Write the hardcoded-text test.** It scans `.ts` and `.vue` files under `app/`, `server/` and `shared/` for Vietnamese letters, skipping lines whose trimmed text starts with `//`, `*`, `/*` or `<!--`. The baseline is a sorted JSON array of file paths. `shared/i18n/locale.ts` is exempt because it holds language names.

```ts
expect(found.filter(file => !baseline.includes(file)), 'Move this text to i18n/locales').toEqual([])
expect(baseline.filter(file => !found.includes(file)), 'Remove translated files from the baseline').toEqual([])
```

- [ ] **Step 5:** Run both tests. Expected: the dictionary test fails until `loadMessages` exists, and the hardcoded test fails on an empty baseline.
- [ ] **Step 6:** Implement `loadMessages` and generate the baseline from the files currently found. Run both again. Expected: PASS.
- [ ] **Step 7:** Commit: `feat(i18n): add dictionaries with completeness checks`.

---

### Task 3: Runtime, routes and the second E2E suite

**Files:**
- Create: `app/plugins/i18n.ts`, `app/composables/useAppLocale.ts`, `app/middleware/locale.global.ts`
- Modify: `nuxt.config.ts`, `app/router.options.ts`, `app/lib/analytics-model.ts` (`safePage`), `app/plugins/analytics.client.ts` (`pageView`), `app/assets/css/main.css`
- Create: `playwright.i18n.config.ts`, `tests/e2e-i18n/routing.spec.ts`
- Modify: `package.json` (script), `.github/workflows/ci.yml`
- Test: `tests/domain/analytics-model.test.ts`, `tests/e2e/locale-off.spec.ts`

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces:

```ts
// app/composables/useAppLocale.ts
export function useAppLocale(): {
  locale: Readonly<Ref<Locale>>
  enabled: Locale[]
  setLocale(next: Locale): Promise<void>   // rejects if the dictionary cannot be loaded
  localePath(path: string): string         // for the current locale
}
```

Templates use `$t('common.…')` from `vue-i18n` (Composition mode, `legacy: false`, global scope).

- [ ] **Step 1: Set up the second suite.** `playwright.i18n.config.ts` copies `playwright.config.ts` with `testDir: './tests/e2e-i18n'` and `webServer.env: { NUXT_PUBLIC_LOCALES: 'en,vi,ja' }`. Add the script `"test:e2e:i18n": "playwright test --config playwright.i18n.config.ts"`, and a CI step `npm run test:e2e:i18n -- --project=chromium` right after the existing Chromium E2E step.
- [ ] **Step 2: Write the failing E2E tests** in `tests/e2e-i18n/routing.spec.ts`. The `request` cases read raw server HTML.

| Test | Assertion |
| --- | --- |
| public URL decides the language | `/`, `/vi`, `/ja` and the same three for `/create` and `/tools/file-filter` return 200 with `<html lang="en">`, `vi`, `ja`, even with `accept-language: ja` and cookie `zeno_lang_studio=vi` |
| the default prefix redirects | `/en/create?a=1` with `maxRedirects: 0` returns 302 to `/create?a=1` |
| other pages follow the visitor | `/studio` with `accept-language: ja-JP` is `ja`; adding cookie `zeno_lang_studio=vi` makes it `vi`; cookie `xx` makes it `ja`; no header at all is `en` |
| customer and studio choices are separate | with `zeno_lang_studio=vi; zeno_lang_client=ja`, `/studio` is `vi` and `/album/<uuid>?token=x` is `ja` |
| concurrent visitors do not mix | 20 parallel `/studio` requests alternating `ja` and `vi` each return their own `lang` |
| private pages have no prefix | `/ja/studio` and `/ja/album/<uuid>` return 404 |
| negotiated pages are not shared by caches | `/studio` has `vary` containing `Cookie` and `Accept-Language`, and `cache-control: private, no-cache` |
| no hydration mismatch | opening `/ja` and `/studio` in a `ja-JP` browser context logs no console message matching `/hydration/i` |

In `tests/e2e/locale-off.spec.ts` (default mode): `/vi` returns 302 to `/`; `/ja` and `/en` return 404; `/studio` with `accept-language: ja` and cookie `zeno_lang_studio=ja` is still `lang="vi"`.

- [ ] **Step 3: Write the failing analytics test.** `safePage('/ja/create', origin)` equals `safePage('/create', origin)`; `safePage('/vi', origin).path` is `/`; `safePage('/ja/studio', origin).path` is `/other`.
- [ ] **Step 4:** Run `npm run test:e2e:i18n -- --project=chromium`, `npm run test:e2e -- --project=chromium tests/e2e/locale-off.spec.ts` and `npx vitest run tests/domain/analytics-model.test.ts`. Expected: FAIL.
- [ ] **Step 5: Configure Nuxt.** In `nuxt.config.ts`:
  - Add `runtimeConfig.public.locales: ''`. Remove the static `htmlAttrs.lang`; the plugin sets it, including on error pages.
  - Add a `pages:extend` hook. For each page whose path is in `LOCALIZED_PATHS`, set `alias` to its three prefixed paths and `meta.key` to the unprefixed path. Without the fixed key, Nuxt derives a new key from the alias and remounts the page, which would lose the form.
- [ ] **Step 6: Write the plugin.** It runs on server and client.
  - Hold the locale in `useState<Locale>('locale')`, chosen by `resolveLocale` on the server and reused from the payload on the client, so both render the same language.
  - Create `vue-i18n` inside the plugin, never at module level, and await `loadMessages` before returning.
  - Set `<html lang>` reactively with `useHead`.
  - On the server, when more than one locale is enabled and the path is not localized, send the `vary` and `cache-control` headers from Step 2.
- [ ] **Step 7: Write the middleware.**
  - `redirect` → `navigateTo` the unprefixed path with `redirectCode: 302`, keeping the query. `not-found` → return a fatal 404 `createError`.
  - On the client after hydration, resolve the target route's locale (cookie by `localeContext`, then `navigator.languages`), load its messages and activate it before the page shows.
- [ ] **Step 8: Write `useAppLocale`.** `setLocale` runs in this order: load messages, stop if a newer `setLocale` call has started, write the cookie (one year, `path: '/'`, `sameSite: 'lax'`, `secure` outside dev), then either `navigateTo(localePath(currentFullPath), { replace: true })` on a localized path or activate the locale in place. The cookie is `LOCALE_COOKIES[localeContext(route.path)]`.
- [ ] **Step 9: Keep position and page views stable.** In `router.options.ts`, return `false` when `to` and `from` differ only by language prefix. In `pageView`, compare and store the path without its prefix, so a language change does not count as a new page view. `safePage` strips the prefix first.
- [ ] **Step 10:** Add to `main.css`: `html:lang(ja) { font-family: Inter, "Hiragino Sans", "Noto Sans JP", "Yu Gothic UI", Meiryo, system-ui, sans-serif; }`.
- [ ] **Step 11:** Run the Step 4 commands again. Expected: PASS. Run `npm run typecheck` and `npm run build`. Expected: exit 0.
- [ ] **Step 12:** Commit: `feat(i18n): resolve the language per request and add localized routes`.

---

### Task 4: Language switch, header, footer and links

**Files:**
- Create: `app/components/LocaleSwitch.vue`, `app/components/LocaleSuggestion.vue`
- Modify: `app/components/SiteHeader.vue`, `app/components/SiteFooter.vue`, `app/components/studio/StudioHeader.vue`, `app/app.vue`
- Modify links only: `app/pages/index.vue`, `app/pages/studio/index.vue`, `app/pages/studio/invite.vue`, `app/pages/studio/reset-password.vue`, `app/pages/guest/albums/[albumId]/index.vue`
- Test: `tests/e2e-i18n/switch.spec.ts`

**Interfaces:** Consumes `useAppLocale()`, `LOCALE_LABELS`, `matchLocale`, `isLocalizedPath` and `UiSelect`. `LocaleSwitch` takes no props and renders nothing when one locale is enabled.

- [ ] **Step 1: Write the failing E2E tests.** Scope the switch by landmark (`getByRole('contentinfo').getByRole('combobox', { name: … })`), since header and footer both have one.

| Test | Assertion |
| --- | --- |
| keeps the form | on `/create`, fill "Tên album" with `Mai & Quang`, choose 日本語 in the footer: URL is `/ja/create`, the field still holds `Mai & Quang`, `lang` is `ja`, and a marker set on `window` beforehand is still there |
| keeps the scroll position | on `/`, scroll to the footer and choose 日本語: `window.scrollY` changes by less than 200 px |
| Back leaves the page | `/tools/file-filter` → footer link to `/create` → choose 日本語 → Tiếng Việt → Back lands on the file filter |
| stays in place on private pages | on `/studio` signed out, choosing 日本語 in the footer keeps the URL, sets `lang="ja"` and writes `zeno_lang_studio=ja`; reload keeps `ja` |
| last choice wins | delay the Japanese dictionary by 1 s with `page.route`; choose 日本語 then Tiếng Việt: after 1.5 s `lang` is `vi` |
| a failed download is harmless | abort the Japanese dictionary request: `lang` stays `en`, no cookie is written, and an alert reads "Couldn't change the language. Try again." |
| suggestion | a `ja-JP` browser on `/` sees "日本語で表示しますか？"; its button goes to `/ja`; dismissing hides it after reload too; it never shows on `/ja` or `/album/<uuid>` |
| links keep the language | on `/ja`, the footer's アルバムを作成 link has `href="/ja/create"` and スタジオ has `href="/studio"` |
| narrow screens | at 320 px, `/`, `/vi`, `/ja` and `/ja/create` have `document.documentElement.scrollWidth <= 320` |

Dictionary requests can be matched by URL substring `locales/ja` in the dev server.

- [ ] **Step 2:** Run `npm run test:e2e:i18n -- --project=chromium tests/e2e-i18n/switch.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Build `LocaleSwitch`** with `UiSelect`. Options come from `LOCALE_LABELS`, the label is `common.language.label`. If `setLocale` rejects, keep the current value and show `common.language.failed` in a `UiNotice tone="error"`.
- [ ] **Step 4: Place it.** `SiteFooter` at every width; `SiteHeader` from the `sm` breakpoint up, after the slot; `StudioHeader` inside the account menu, above the sign-out button. `SiteHeader` must still render nothing extra when no slot is given and only one locale is enabled.
- [ ] **Step 5: Translate `SiteHeader` and `SiteFooter`** with the Task 2 keys. Use `<i18n-t>` for `footer.madeBy` so the company link stays inside the sentence, and `ORGANIZATION.legalName` for the company name. Remove both files from the hardcoded baseline. Other `StudioHeader` text waits for PR 5.
- [ ] **Step 6: Build `LocaleSuggestion`** and render it in `app.vue`. It appears after mount, on localized paths only, when the saved studio cookie, or else the browser languages, matches an enabled locale other than the current one. Fix it to the bottom of the screen so it does not shift content. Remember dismissal in `localStorage` key `zeno-lang-suggestion`, tolerating blocked storage. Its copy is in the suggested language, so keep it in `shared/i18n/locale.ts` as `LOCALE_SUGGESTIONS`:

| | Text | Button | Dismiss label |
| --- | --- | --- | --- |
| en | View this page in English? | View in English | Dismiss |
| vi | Xem trang này bằng tiếng Việt? | Xem tiếng Việt | Đóng |
| ja | 日本語で表示しますか？ | 日本語で表示 | 閉じる |

- [ ] **Step 7:** Replace every hardcoded in-app link to `/`, `/create` and `/tools/file-filter` with `localePath(…)`, including `back-to="/"` on the guest admin page. Check with `git grep -nE "to=\"/(create|tools/file-filter)?\"" -- app`. Expected: no output.
- [ ] **Step 8:** Run the Step 2 command, `npx vitest run tests/domain/i18n-hardcoded.test.ts` and `npm run test:e2e -- --project=chromium`. Expected: PASS, with no edits under `tests/e2e/`.
- [ ] **Step 9:** Commit: `feat(i18n): add the language switch and translate the site shell`.

---

### Task 5: Search metadata per language

**Files:**
- Modify: `app/app.vue`, `server/routes/sitemap.xml.ts`
- Create: `shared/i18n/alternates.ts`
- Test: `tests/domain/locale-alternates.test.ts`, `tests/e2e-i18n/seo.spec.ts`

**Interfaces — Produces:** `localeAlternates(path: string, enabled: readonly Locale[]): Array<{ hreflang: string; path: string }>`. PR 3 reuses it for JSON-LD.

- [ ] **Step 1: Write the failing tests**

```ts
expect(localeAlternates('/vi/create', ['en', 'vi', 'ja'])).toEqual([
  { hreflang: 'en', path: '/create' },
  { hreflang: 'vi', path: '/vi/create' },
  { hreflang: 'ja', path: '/ja/create' },
  { hreflang: 'x-default', path: '/create' },
])
expect(localeAlternates('/create', ['vi'])).toEqual([])
expect(localeAlternates('/studio', ['en', 'vi', 'ja'])).toEqual([])
expect(localeAlternates('/album/abc', ['en', 'vi', 'ja'])).toEqual([])
```

E2E on raw HTML:
- `/ja/create?token=secret` has exactly one canonical, ending in `/ja/create`, and `og:url` equal to it.
- The same page has the four alternates above with absolute URLs, `og:locale` `ja_JP`, and no `secret` inside any `<link>` or `<meta>`.
- `/album/<uuid>?token=x` and `/studio` have no `hreflang`.
- `/sitemap.xml` lists exactly 10 URLs: three pages in three languages, plus `/studio`.

- [ ] **Step 2:** Run `npx vitest run tests/domain/locale-alternates.test.ts` and `npm run test:e2e:i18n -- --project=chromium tests/e2e-i18n/seo.spec.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. `og:locale` is `LOCALE_TAGS[locale]` with `_` in place of `-`. The sitemap expands `PUBLIC_PAGES` using the enabled locales.
- [ ] **Step 4:** Run both again, plus `npm run test:e2e -- --project=chromium tests/e2e/seo.spec.ts`. Expected: PASS, with `seo.spec.ts` unedited.
- [ ] **Step 5:** Commit: `feat(i18n): publish language alternates for public pages`.

---

### Task 6: Dates, numbers and name sorting

**Files:**
- Create: `shared/i18n/format.ts`, `app/composables/useLocaleFormat.ts`
- Modify: `shared/domain/album-status.ts` (`sortAlbums`), `app/pages/studio/index.vue`, `app/pages/studio/analytics.vue`, `app/pages/studio/members.vue`, `app/pages/admin/analytics.vue`, `app/pages/album/[albumId].vue`, `app/components/studio/AlbumTable.vue`, `app/components/album/AlbumResultsSummary.vue`, `app/components/album/AlbumWorkspace.vue`, `app/components/analytics/MetricCards.vue`, `app/components/analytics/DailyBars.vue`
- Test: `tests/domain/locale-format.test.ts`, `tests/domain/album-status.test.ts`

**Interfaces — Produces:**

```ts
export function formatNumber(locale: Locale, value: number): string
export function formatDate(locale: Locale, value: string | Date, options?: Intl.DateTimeFormatOptions): string
export function compareText(locale: Locale, a: string, b: string): number
export function sortAlbums<T extends …>(albums: ReadonlyArray<T>, sort: AlbumSort, locale: Locale): T[]
export function useLocaleFormat(): { number(value: number): string; date(value: string | Date, options?: Intl.DateTimeFormatOptions): string }
```

- [ ] **Step 1: Write the failing tests**

```ts
const at = '2026-12-23T18:30:00Z'
const saigon = { timeZone: 'Asia/Ho_Chi_Minh', day: 'numeric', month: 'numeric', year: 'numeric' } as const
expect(formatDate('vi', at, saigon)).toBe('24/12/2026')
expect(formatDate('en', at, saigon)).toBe('12/24/2026')
expect(formatDate('ja', at, saigon)).toBe('2026/12/24')
expect(formatNumber('vi', 12345)).toBe('12.345')
expect(formatNumber('en', 12345)).toBe('12,345')
```

Pass `'vi'` to the three existing `sortAlbums` calls in `album-status.test.ts`; their expected results stay the same.

- [ ] **Step 2:** Run `npx vitest run tests/domain/locale-format.test.ts tests/domain/album-status.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement, then replace every `vi-VN` and `localeCompare(…, 'vi')` in the listed files. Keep each call's current options and `timeZone`; where none is set today, add none. Calls must run inside `computed` or the template so they update when the language changes. Leave the two `inLanguage: 'vi-VN'` lines in `app/pages/index.vue` for PR 3.
- [ ] **Step 4:** Run `git grep -nE "vi-VN|, 'vi'\)" -- app shared`. Expected: only `shared/i18n/locale.ts` and the two `inLanguage` lines.
- [ ] **Step 5:** Run `npm test` and `npm run typecheck`. Expected: PASS.
- [ ] **Step 6:** Commit: `refactor(i18n): format dates, numbers and names by language`.

---

### Task 7: Documentation and full verification

**Files:**
- Modify: `.env.example`, `README.md`, `AGENTS.md`, `docs/vercel-deployment.md`, `docs/implementation-progress.md`

- [ ] **Step 1: Document.**
  - `.env.example`: `NUXT_PUBLIC_LOCALES=` with the comment `# Enabled languages, first is the default. Empty means vi. Keep Production on vi until the V2 release; Preview uses en,vi,ja.`
  - `AGENTS.md`: `vue-i18n` in the stack line; where dictionaries live; no hardcoded UI text in new code; `localePath` for the three public pages; the `test:e2e:i18n` command and its place in the CI order.
  - `README.md` and `docs/vercel-deployment.md`: the variable, its three supported values from the spec, and the warning that returning to `vi` after release breaks indexed `/vi` and `/ja` URLs.
  - `docs/implementation-progress.md`: what works, that page content is not translated yet, and only the checks that actually ran.
- [ ] **Step 2: Verify.** Expected: every command exits 0, and `git diff --stat origin/main -- tests/e2e` lists only the new `locale-off.spec.ts`.

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run test:e2e -- --project=chromium
npm run test:e2e:i18n -- --project=chromium
npm run test:e2e:i18n -- --project=webkit
npm run test:e2e:analytics
```

- [ ] **Step 3: Check the production build,** not only the dev server. Build once, start `node .output/server/index.mjs` with `NUXT_PUBLIC_LOCALES=en,vi,ja`, and confirm `/`, `/vi` and `/ja` return `lang` `en`, `vi` and `ja`. Restart without the variable and confirm `/` is `vi` and `/ja` is 404. This proves the switch works without a code change. If the build's Nitro preset is not `node-server`, set `NITRO_PRESET=node-server` for this check only.
- [ ] **Step 4: Compare performance.** Rerun the baseline command three times and compare medians. Record both sets in the PR. Investigate if first-photo time or request count rose by more than 10%. Also record the gzip size of the client entry before and after.
- [ ] **Step 5:** Commit: `docs(i18n): document the language switch`.
- [ ] **Step 6:** Open the PR into `main` using the `tungnguyen10` GitHub account. State that production behaviour does not change, and that setting Preview to `en,vi,ja` is a separate Vercel change needing the owner's approval.

## Rollback

Production stays on `vi`, so nothing visible changes on deploy. If the plugin itself misbehaves, revert the PR's merge commit; there is no data to migrate back.
