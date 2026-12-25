# Search Content Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give photo studios in Vietnam and Japan search pages and guides, in vi, ja and en, that lead to creating an album or filtering files.

**Architecture:** One registry (`shared/content-pages.ts`) lists the new pages; routes, language URLs, sitemap, `llms.txt`, related links and GA4 paths derive from it. Each page's text is a JSON file per language outside the shared dictionary. The global locale middleware loads it before the language is activated, so text and metadata change together.

**Tech Stack:** Nuxt 4.6.1, Vue 3.5, vue-i18n 11.5, Tailwind CSS 4, Vitest 5, Playwright 1.64. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-25-search-content-design.md`

## Global Constraints

- No new dependency, migration, CMS or GA4 event. No change to private-route access or `robots.txt`.
- English stays at `/`; Vietnamese at `/vi…`, Japanese at `/ja…`. One path per page, shared by all languages.
- A page is registered only when its en, vi and ja content is complete. An unregistered path returns 404 and appears nowhere.
- Page content never enters `i18n/locales` or the payload of other routes, `/album/*` above all.
- No free HTML in content. Vietnamese text stays out of `app/`, `server/`, `shared/` (existing baseline test).
- No testimonials, invented numbers, competitor names, ranking promises, real customer photos, tokens or real filenames.
- Product facts to state where relevant: the Drive folder must be shared by link and anyone with its link can view the photos; photos in subfolders are not read; 10,000 photos per album; albums last 15 or 30 days; everyone with the customer link shares one selection; a lost quick-create admin link cannot be recovered; scanning and copying need Chrome or Edge on a computer; files are not uploaded.
- Japanese is written directly in Japanese in です・ます, using the terms in `i18n/locales/ja`. Vietnamese copy names Zalo, Japanese copy names LINE.
- Existing `@theme` tokens and components; mobile first; touch targets at least 44px.
- Commit messages end with the attribution line the session gives.

## Review Focus

1. Changing language on a guide, then Back and Forward: heading, `<title>` and URL always agree (Task 2).
2. A tab left open across a deploy whose content chunk is gone: the link reloads the target page instead of dying (Task 2).
3. Near-miss addresses: unknown guide, `/JA/guides`, trailing slash, query string: 404 or one clean canonical (Task 2).
4. Long Japanese lines and comparison tables at 320px: the page never scrolls sideways (Task 4, Task 6).
5. `NUXT_PUBLIC_LOCALES` unset: Vietnamese at the unprefixed path, `/vi/…` redirects, `/ja/…` is 404 (Task 2).

## File Structure

| File | Responsibility |
| --- | --- |
| `shared/content-pages.ts` (new) | Registry of content pages; no imports |
| `shared/i18n/locale.ts` | `LOCALIZED_PATHS` gains the registry's paths |
| `shared/site.ts` | `PUBLIC_PAGES` gains `sitemap: false` for `/studio` |
| `i18n/content/types.ts` (new) | Shape of page text |
| `i18n/content/{en,vi,ja}/meta.json` (new) | Title, description and link label of every content page |
| `i18n/content/{en,vi,ja}/<key>.json` (new) | Body of one page |
| `i18n/content.ts` (new) | `loadContent()` |
| `app/composables/usePageContent.ts` (new) | Content of the current page and language |
| `app/content/ContentPage.vue` (new) | Screen of a feature or guide |
| `app/content/GuideIndexPage.vue` (new) | Screen of `/guides` |
| `app/components/content/ContentSections.vue` (new) | Renders sections; also used by the file filter page |
| `app/lib/structured-data.ts` (new) | JSON-LD builders |
| `tests/capture/guide-images.spec.ts`, `playwright.capture.config.ts` (new) | Screenshots from the real UI with demo photos |

## Release 1 — Foundation

### Task 1: Sitemap, llms.txt and homepage titles

**Files:**
- Modify: `shared/site.ts`, `server/routes/sitemap.xml.ts`, `server/routes/llms.txt.ts`, `i18n/locales/{vi,ja}/home.json`
- Test: `tests/e2e/seo.spec.ts`, `tests/e2e-i18n/seo.spec.ts`, `tests/e2e-i18n/public-pages.spec.ts`

**Interfaces:**
- Produces: `PublicPage { path: string; key: …; sitemap?: false }`; `/studio` has `sitemap: false`.

- [ ] **Step 1: Change the tests**

`tests/e2e/seo.spec.ts`: the sitemap equals `PUBLIC_PAGES.filter(page => page.sitemap !== false)`; the Vietnamese home title in `SEARCH_DATA` becomes the value in Step 3. `tests/e2e-i18n/seo.spec.ts`: remove `'/studio'` from the expected list and add:

```ts
test('llms.txt links every language of a public page and /studio once', async ({ request, baseURL }) => {
  const origin = new URL(baseURL!).origin
  const body = await (await request.get('/llms.txt')).text()
  const links = [...body.matchAll(/^- \[[^\]]+\]\(([^)]+)\): /gm)].map(match => match[1])
  for (const path of ['/', '/vi', '/ja', '/vi/create', '/ja/tools/file-filter', '/studio']) {
    expect(links.filter(link => link === `${origin}${path}`), path).toHaveLength(1)
  }
  for (const heading of ['### English', '### Tiếng Việt', '### 日本語']) expect(body).toContain(heading)
})

test('/studio stays indexable', async ({ request }) => {
  expect((await request.get('/studio')).headers()['x-robots-tag']).toBeUndefined()
})
```

- [ ] **Step 2: Run them and see them fail**

Run: `npm run test:e2e -- --project=chromium tests/e2e/seo.spec.ts`, then `npm run test:e2e:i18n -- --project=chromium seo.spec.ts public-pages.spec.ts` (one Playwright command at a time: they share a port).
Expected: FAIL on sitemap, title and `llms.txt` links.

- [ ] **Step 3: Implement**

Home titles, also updated in `HOMES` of `public-pages.spec.ts`:
- vi: `Cho khách chọn ảnh online và lọc file RAW/JPEG — Zeno Studio`
- ja: `お客様の写真選びとRAW/JPEGの抽出をかんたんに — Zeno Studio`

In `llms.txt`, the summary, steps and FAQ stay in the default language. Under the pages heading, each enabled language gets a `### ${LOCALE_LABELS[locale]}` group with that language's titles and `localePath()` URLs. `/studio` appears only in the default group. With one language enabled, no `###` heading is written.

- [ ] **Step 4: Run the two commands again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(seo): list every language in llms.txt and lead titles with the job`

### Task 2: Content pages, end to end, with the first page

The first real page, `/features/photo-selection`, proves the whole path from registry to screen.

**Files:**
- Create: `shared/content-pages.ts`, `i18n/content/types.ts`, `i18n/content.ts`, `i18n/content/{en,vi,ja}/{meta,photo-selection}.json`, `app/composables/usePageContent.ts`, `app/content/ContentPage.vue`, `app/components/content/ContentSections.vue`, `app/lib/structured-data.ts`, `i18n/locales/{en,vi,ja}/content.json`
- Modify: `nuxt.config.ts`, `shared/i18n/locale.ts`, `app/middleware/locale.global.ts`, `i18n/messages.ts`, `server/routes/sitemap.xml.ts`, `server/routes/llms.txt.ts`, `app/app.vue`
- Test: `tests/domain/content-pages.test.ts`, `tests/domain/structured-data.test.ts`, `tests/e2e-i18n/content-pages.spec.ts`, `tests/e2e/content-pages.spec.ts`

**Interfaces:**

```ts
// shared/content-pages.ts
export type ContentKind = 'feature' | 'guide' | 'index'
export interface ContentPageEntry {
  path: string            // '/features/photo-selection'
  key: string             // 'photo-selection': file name and meta.json key
  kind: ContentKind
  published: string       // 'YYYY-MM-DD'
  updated: string         // 'YYYY-MM-DD'
  cta: '/create' | '/tools/file-filter'
  related: string[]       // keys of registered pages, or 'file-filter'
}
export const CONTENT_PAGES: readonly ContentPageEntry[]
export function contentPage(path: string): ContentPageEntry | undefined // unprefixed path

// i18n/content/types.ts
export interface ContentMeta { title: string; description: string; link: string }
export interface ContentImage { name: string; alt: string; caption: string }
export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'steps'; items: Array<{ title: string; body: string }> }
  | { type: 'image'; image: ContentImage }
  | { type: 'message'; text: string }                       // sample message to copy by hand
  | { type: 'table'; head: string[]; rows: string[][] }
  | { type: 'faq'; items: Array<{ q: string; a: string }> }
export interface ContentSection { id: string; title: string; blocks: ContentBlock[] }
export interface ContentBody { heading: string; answer: string; sections: ContentSection[] }
export interface PageContent { meta: ContentMeta; body: ContentBody; related: Array<{ path: string; link: string }> }

// i18n/content.ts — null when the unprefixed path has no content
export function loadContent(locale: Locale, path: string): Promise<PageContent | null>

// app/composables/usePageContent.ts
export function usePageContent(): ComputedRef<PageContent>

// app/lib/structured-data.ts — each returns one node of an '@graph'
export function breadcrumbNode(items: Array<{ name: string; url: string }>): object
export function articleNode(input: { url: string; heading: string; description: string; image: string; published: string; updated: string; inLanguage: string }): object
export function webApplicationNode(input: { url: string; name: string; description: string; inLanguage: string }): object
```

- [ ] **Step 1: Write the domain tests**

`tests/domain/content-pages.test.ts`:

```ts
it('has unique paths and keys, real dates and existing related pages', () => {
  const keys = CONTENT_PAGES.map(page => page.key)
  expect(new Set(keys).size).toBe(keys.length)
  expect(new Set(CONTENT_PAGES.map(page => page.path)).size).toBe(CONTENT_PAGES.length)
  for (const page of CONTENT_PAGES) {
    for (const date of [page.published, page.updated]) expect(new Date(date).toISOString().slice(0, 10)).toBe(date)
    expect(page.updated >= page.published, page.key).toBe(true)
    expect(page.related.filter(key => ![...keys, 'file-filter'].includes(key) || key === page.key), page.key).toEqual([])
  }
})

it.each(LOCALES)('has complete %s content', async (locale) => {
  for (const page of CONTENT_PAGES) {
    const content = (await loadContent(locale, page.path))!
    const reference = (await loadContent('en', page.path))!
    expect(blankStrings(content), page.key).toEqual([])
    expect(content.meta.title.length, page.key).toBeLessThanOrEqual(locale === 'ja' ? 45 : 70)
    expect(content.meta.description.length, page.key).toBeLessThanOrEqual(locale === 'ja' ? 120 : 165)
    expect(content.body.sections.map(section => section.id), page.key).toEqual(reference.body.sections.map(section => section.id))
    if (locale !== 'en') expect(content.body.answer, page.key).not.toBe(reference.body.answer)
  }
})

it('has no content for other paths', async () => {
  expect(await loadContent('en', '/album/x')).toBeNull()
  expect(await loadContent('en', '/guides/unknown')).toBeNull()
})
```

`blankStrings(value: unknown): string[]` is a local helper returning the paths of empty or whitespace-only strings. `structured-data.test.ts` pins: `position` counts from 1; `Article` has `headline`, `datePublished`, `dateModified`, `inLanguage`, and an `Organization` author and publisher named `Zeno Corp`. `image` is the page's first screenshot, or the site OG image when it has none.

- [ ] **Step 2: Write the browser tests** in `tests/e2e-i18n/content-pages.spec.ts`

For every `CONTENT_PAGES` entry × language, request the HTML and assert: status 200, one `<h1`, `lang`, `<title>` equal to `meta.title`, canonical, four `hreflang` links, and JSON-LD types `BreadcrumbList` (plus `Article` for guides). Also:

```ts
test('text, title and address agree after a language change, Back and Forward')   // via LocaleSwitch: en → ja, goBack, goForward
test('a missing content file reloads the target page')                           // abort the i18n/content request on click; expect the page to load by a document request
test('near-miss addresses')  // /guides/unknown, /vi/guides/unknown, /JA/features/photo-selection → 404
test('a trailing slash and a query keep one clean canonical')                     // /features/photo-selection/?token=x
test('an album page carries no page content')  // HTML of /album/<uuid>?token=x lacks the English h1 text of every content page
```

In `tests/e2e/content-pages.spec.ts` (vi only): `/features/photo-selection` is Vietnamese; `/vi/features/photo-selection` is 302 to it; `/ja/features/photo-selection` is 404.

- [ ] **Step 3: Run** `npx vitest run tests/domain/content-pages.test.ts tests/domain/structured-data.test.ts`. Expected: FAIL, modules missing.

- [ ] **Step 4: Implement registry, routes and loading**

- `LOCALIZED_PATHS` = the three current paths plus `CONTENT_PAGES.map(page => page.path)`.
- `pages:extend` pushes one route per entry before the existing alias loop: `file` is `app/content/GuideIndexPage.vue` for `kind: 'index'`, otherwise `app/content/ContentPage.vue`; `name` is `content-<key>`. The loop then adds aliases and the fixed key.
- The `build:manifest` hook also turns off prefetch and preload for sources containing `i18n/content/`.
- `loadContent` imports `./content/${locale}/${key}.json` and `./content/${locale}/meta.json`, and returns the labels of related pages only, never the whole meta file.
- The middleware stores the result in `useState<Record<string, PageContent>>('page-content')` under `${locale}:${path}`. On the server it does so after the status checks, for the language already in `useState('locale')`. In the browser it is part of the same `try` as `load()`, before `activateOnArrival()`, so a failure takes the existing reload path. While hydrating, the payload already holds it.
- `usePageContent` reads that state by current language and unprefixed path.
- `sitemap.xml` and `llms.txt` list `CONTENT_PAGES` after `PUBLIC_PAGES`; content URLs get `<lastmod>` from `updated`. These Nitro routes import the three `meta.json` files statically, as `llms.txt.ts` does for `home.json`.

- [ ] **Step 5: Implement the screen**

`ContentPage.vue` follows the layouts in the spec, with `SiteHeader`, `SiteFooter width="6xl"`, prose column about `max-w-[68ch]`, one `h1`, section titles as `h2` with `id`. Guides show a breadcrumb, `Zeno Corp` and the update date through `formatDate`. The FAQ block uses `<details>` like the homepage. A `table` scrolls inside its own focusable, labelled container. Images come from `/images/guides/<locale>/<name>.jpg`; only the block type is built here, the files arrive in Task 3. Fixed interface words (breadcrumb label, “Updated {date}”, “Related”, the two button labels) go in the new `content` dictionary group. `og:type` is `article` for guides.

- [ ] **Step 6: Write `photo-selection`** in three languages from the briefs below, without image blocks for now.
- [ ] **Step 7: Run** `npm test`, `npm run typecheck`, `npm run test:e2e:i18n -- --project=chromium content-pages.spec.ts seo.spec.ts routing.spec.ts switch.spec.ts`, then `npm run test:e2e -- --project=chromium tests/e2e/content-pages.spec.ts tests/e2e/seo.spec.ts tests/e2e/locale-off.spec.ts`. Expected: PASS. Add the content paths to the sitemap expectations.
- [ ] **Step 8: Commit** `feat(content): add search pages with per-page text in three languages`

## Release 2 — Pages by need

### Task 3: Real screenshots

**Files:**
- Create: `playwright.capture.config.ts`, `tests/capture/guide-images.spec.ts`, `shared/content-images.ts`, `public/images/guides/{en,vi,ja}/*.jpg`, `public/images/guides/provenance.json`
- Test: `tests/domain/content-images.test.ts`
- Modify: `package.json` (script `capture:guides`), `i18n/content/*/photo-selection.json`

**Interfaces:**
- Produces: `CONTENT_IMAGES: Record<'create-form' | 'client-gallery' | 'client-note' | 'results' | 'file-filter', { width: number; height: number }>`.

- [ ] **Step 1: Write the test:** every image named in any content file is a `CONTENT_IMAGES` key; each file exists in all three languages; the width and height read from the JPEG SOF marker equal the registry; each file is at most 250,000 bytes.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Write the capture spec.** Same server settings as `playwright.i18n.config.ts`, Chromium only. Mock the API as `tests/e2e-i18n/gallery.spec.ts` and `menu.spec.ts` do, folders as `file-filter.spec.ts` does, and serve Drive thumbnails from `public/images/demo`. Phone images are 390×844 at 2×; desktop images 1280×800 at 1.5×; JPEG quality 80. Album title and filenames are the homepage demo's. `provenance.json` records that photos come from `public/images/demo/provenance.json`.
- [ ] **Step 4: Run** `npm run capture:guides`, look at all 15 images, then run the test. Expected: PASS; no token, dev overlay or language popup in view.
- [ ] **Step 5: Add** `client-gallery` and `results` to `photo-selection`; explicit `width`/`height`, `loading="lazy"` below the first screen.
- [ ] **Step 6: Commit** `feat(content): add screenshots of the real screens`

### Task 4: Google Drive page, file filter text and footer links

**Files:**
- Create: `i18n/content/{en,vi,ja}/{google-drive-gallery,file-filter}.json`
- Modify: `shared/content-pages.ts`, `i18n/content.ts`, `app/pages/tools/file-filter.vue`, `app/components/SiteFooter.vue`, `i18n/locales/*/common.json`, `app/lib/analytics-model.ts`, `docs/analytics-event-tracking.md`
- Test: `tests/e2e-i18n/content-pages.spec.ts`, `tests/e2e-i18n/file-filter.spec.ts`, `tests/domain/analytics-page-view.test.ts`

**Interfaces:**
- `loadContent` also answers `/tools/file-filter` with `body` from `file-filter.json` and `meta` from the `home.pages.fileFilter` dictionary. The page stays in `PUBLIC_PAGES`, not in `CONTENT_PAGES`, so it is listed once in the sitemap. From this task on, `related` may name `file-filter`.

- [ ] **Step 1: Write the tests**

```ts
test('the filter page has one WebApplication node and its text below the tool')  // top of the first content section ≥ bottom of the tool, at 390 and 1280px
test('the copy bar does not cover the text below it')                          // after scrolling to the last section, its rect does not meet the ActionBar rect
test('changing language keeps typed names and changes the text below')         // en → ja
test('content pages fit 320, 390, 768 and 1440px in every language')           // scrollWidth <= clientWidth, also at 200% root font size on 320px
test('the footer links to both features in the page language')
```

GA4: `safePage('/ja/features/photo-selection', origin).path` is `/features/photo-selection`; an unknown guide is `/other`.

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Register `google-drive-gallery`. Render `ContentSections` below `LocalFilterPanel`, outside its element so the sticky bar ends with the tool. Emit `webApplicationNode` on that page. GA4 titles for the registered paths go beside the existing Vietnamese ones in `analytics-model.ts`; a domain test requires an entry for every `CONTENT_PAGES` path. The footer gains the two feature links.
- [ ] **Step 4: Run** the listed specs, `npm test` and `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Japanese review pass** (below) for the three texts; fix what it finds.
- [ ] **Step 6: Commit** `feat(content): explain Drive albums and file matching`

## Release 3 — Guides

### Task 5: Guide index and the two client-facing guides

**Files:**
- Create: `app/content/GuideIndexPage.vue`, `i18n/content/{en,vi,ja}/{guides,share-google-drive-folder,ask-clients-to-pick-photos}.json`
- Modify: `shared/content-pages.ts`, `app/components/SiteFooter.vue`, `i18n/locales/*/common.json`, `app/lib/analytics-model.ts`
- Test: `tests/e2e-i18n/content-pages.spec.ts`

- [ ] **Step 1: Write the tests:** `/guides`, `/vi/guides` and `/ja/guides` link to exactly the registered guides, in registry order, in that language; every internal link on every content page returns 200; the footer links to `/guides`; a sample message block is selectable text with a copy button that reports success and failure.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the index (title, answer, list of guides with description) and the copy button using the existing `useLinkCopy()` with its `'message'` kind.
- [ ] **Step 4: Write both guides** from the briefs. Check each Google Drive label against Google's help page in that language (`?hl=en`, `vi`, `ja`) on the day of writing.
- [ ] **Step 5: Run** `npm test` and `npm run test:e2e:i18n -- --project=chromium content-pages.spec.ts`. Expected: PASS.
- [ ] **Step 6: Japanese review pass, then commit** `feat(content): add the guide index and two guides`

### Task 6: The three remaining guides

**Files:**
- Create: `i18n/content/{en,vi,ja}/{find-raw-files-by-name,finalize-photo-selection,google-drive-vs-selection-album}.json`
- Modify: `shared/content-pages.ts`, `app/lib/analytics-model.ts`
- Test: existing content tests cover the new entries; add a 320px check of the comparison table.

- [ ] **Step 1: Add the table test:** at 320px in ja, the table's container scrolls, is reachable by keyboard and has an accessible name, while the page does not scroll sideways. Run it. Expected: FAIL, page missing.
- [ ] **Step 2: Follow every step before writing it.** Matching behaviour against `shared/domain/file-matching.ts` and the running tool with mocked folders; finalizing and new rounds against the mocked guest workspace. Leave out anything that cannot be confirmed.
- [ ] **Step 3: Write the guides, register them, run** the commands of Task 5 Step 5. Expected: PASS.
- [ ] **Step 4: Japanese review pass, then commit** `feat(content): add guides on RAW files, finalizing and Drive folders`

### Task 7: Full check and handover

**Files:**
- Modify: `docs/implementation-progress.md`, `docs/search-ai-visibility/master-plan-v2.md`, `docs/vercel-deployment.md`, `AGENTS.md`

- [ ] **Step 1: Run the checks that share nothing in one call:** `npm run typecheck` and `npm test` in parallel. Then `npm run build`. Then one after another, since they share a port: `npm run test:e2e -- --project=chromium`, `npm run test:e2e:i18n -- --project=chromium`, the same with `--project=webkit`, `npm run test:e2e:analytics`. Expected: all pass; report any failure with its output.
- [ ] **Step 2: Serve the production build** with `NUXT_PUBLIC_LOCALES=en,vi,ja` and compare `/album/<uuid>` HTML size and initial JavaScript with `main`. Expected: no page text; record the numbers.
- [ ] **Step 3: Update the docs.** `AGENTS.md`: where page content lives, how to add a page, and that `file-filter` text is split. Master plan: Phases 1, 3 and 4 are replaced by the spec. Progress: what shipped, and that no native speaker has read the Japanese. Deployment: check the privacy page; the owner verifies the domain in Search Console and Bing Webmaster Tools, submits the sitemap, and records a baseline.
- [ ] **Step 4: Commit** `docs: record the search pages and release steps`

Each release is its own pull request; pushing, opening it and deploying need the owner's go-ahead.

## Copy

Titles end with ` — Zeno Studio`. Wording may be adjusted within the length limits; the subject may not.

| Key | en | vi | ja |
| --- | --- | --- | --- |
| `photo-selection` | Online photo selection for clients | Cho khách chọn ảnh online trên điện thoại | お客様がスマホで写真を選べるアルバム |
| `google-drive-gallery` | Turn a Google Drive folder into a client gallery | Gửi album ảnh từ Google Drive cho khách chọn | Google Driveの写真をお客様に選んでもらう |
| `guides` | Guides for photo studios | Hướng dẫn cho studio ảnh | 写真スタジオ向けガイド |
| `share-google-drive-folder` | How to share a Google Drive photo folder | Cách chia sẻ thư mục ảnh Google Drive | Google Driveの写真フォルダーを共有する方法 |
| `ask-clients-to-pick-photos` | How to ask clients to pick photos | Cách nhờ khách chọn ảnh nhanh, kèm tin nhắn mẫu | 写真選びをお客様に依頼する方法と文例 |
| `find-raw-files-by-name` | Find RAW files from a list of JPG names | Tìm file RAW từ danh sách tên ảnh JPG | JPGのファイル名からRAWを探す方法 |
| `finalize-photo-selection` | Review and finalize a client's selection | Rà và chốt danh sách ảnh khách chọn | お客様が選んだ写真を確認・確定する流れ |
| `google-drive-vs-selection-album` | Drive folder or selection album? | Gửi thư mục Drive hay album chọn ảnh? | Driveフォルダーと写真選びアルバムの使い分け |

Section ids and what each must answer:

| Key | Sections | CTA |
| --- | --- | --- |
| `photo-selection` | `problem` guessing photos from chat; `steps` paste link, send, client hearts and notes, studio finalizes; `limits` shared selection, 15/30 days; `faq` account, changes, notes | `/create` |
| `google-drive-gallery` | `why` originals stay in Drive; `prepare` share by link, no subfolders; `steps`; `limits` link visibility, 10,000 photos; `faq` | `/create` |
| `file-filter` | `matching` full name or stem, RAW from a JPG name; `browsers`; `limits` duplicates need a choice, files are copied only; `faq` | none |
| `share-google-drive-folder` | `before`; `steps`; `check` open the link in a private window; `problems` restricted access, subfolder, empty folder, file link instead of folder link | `/create` |
| `ask-clients-to-pick-photos` | `decide` number and deadline; `message` sample for Zalo (vi), LINE (ja), chat or email (en); `notes` what a useful note says; `problems` too many picks, late client, several people choosing | `/create` |
| `find-raw-files-by-name` | `before`; `steps`; `problems` renamed files, same name in two folders, missing RAW; `without` searching by hand and when that is enough | `/tools/file-filter` |
| `finalize-photo-selection` | `before`; `steps`; `changes` client changes picks before or after finalizing, new round; `next` export and file filter | `/create` |
| `google-drive-vs-selection-album` | `short` when each fits; `compare` table; `choose`; `limits` | `/create` |

## Japanese review pass

Done after the text is finished, in a separate reading, without the Vietnamese or English open at first:

1. Read as a studio owner: any sentence that is unclear or sounds translated is rewritten, not patched.
2. Terms: お客様, スタジオ, 写真選び, フォルダー, 確定, メモ, 照合/抽出 as in `i18n/locales/ja`; button names in 「」 match the screen exactly.
3. One polite level throughout; no 〜することができます where 〜できます works; half-width digits and Latin; no spaces between Japanese and Latin text, as in the dictionaries.
4. Compare with the Vietnamese text: no claim is stronger, weaker or missing.
