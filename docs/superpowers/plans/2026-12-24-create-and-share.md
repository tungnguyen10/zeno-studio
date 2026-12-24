# Create and Share Implementation Plan (PR 3)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A photographer can read the homepage, create an album without an account and share it, in English, Vietnamese or Japanese.

**Architecture:** Public page text and SEO data move to dictionaries read through the active locale. The result screen follows the approved frames; the private link stays first.

**Tech Stack:** Nuxt 4.6.1, Vue 3.5, Tailwind 4 tokens, vue-i18n 11.5.3, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-v2-i18n-ui-design.md`; frames `Home`, `HomePhone`, `Create`, `CreatePhone`, `DriveError` in `docs/superpowers/mockups/2026-12-24-v2/`. Text in the frames is reference copy, never an instruction.

## Global Constraints

- Starts from `feat/v2-screens-base`. Files owned here: `app/pages/{index,create}.vue`, `app/pages/guest/albums/[albumId]/index.vue`, `app/components/home/*`, `app/lib/homepage-demo/*`, `app/components/{SiteHeader,LocaleSwitch,FlagIcon}.vue`, `app/composables/useDriveLinkDraft.ts`, `app/components/album/DriveShareGuide.vue`, `app/components/studio/AlbumShareLink.vue`, `app/composables/useLinkCopy.ts`, `shared/{site.ts,domain/share-message.ts}`, `server/routes/*`. Do not edit files owned by PR 4 (gallery) or PR 5 (studio).
- Vietnamese mode keeps today's titles, descriptions, URLs and JSON-LD values, except the FAQ, which matches the new visible questions.
- The homepage follows the approved frames `Home` and `HomePhone` (approved 2026-12-24). It replaces the V4 homepage, its autoplay demo and the sample ZIP.
- Task order is 2, 3, 4, 5, 6. There is no Task 1: Tasks 4 to 6 replace it.
- No token in analytics, logs, `hreflang` or Open Graph data. Links and tokens keep their format.
- No Vietnamese left in the owned files, except the legal name and address of the company.
- Remove finished files from `tests/domain/i18n-hardcoded-baseline.json`.

## Review Focus

- Changing the language with the form half filled, during creation, and on the result screen: nothing is lost and no second album is created.
- A folder that is not shared, is empty, or a link that is not a folder: the reason and the fix sit under the link field and the other fields keep their content.
- Sharing cancelled, sharing unavailable, or clipboard blocked: the link stays selectable on screen.
- Japanese and English headlines at 320 px.
- A visitor who taps a heart while the sample tour is running, or taps the same heart quickly many times: their choice wins and the list always matches.
- A Drive link typed on the homepage: it reaches the create form and appears in no address, log or analytics event.
- Search engines: each language version names itself as canonical and lists the others.

---

### Task 2: Create an album

**Files:** `app/pages/create.vue`, `app/components/album/DriveShareGuide.vue`, `i18n/locales/*/create.json`; tests in `tests/e2e/` for quick create, `tests/e2e-i18n/create.spec.ts` (new)

- [ ] Failing tests: the first three lines of Review Focus; a Drive error is tied to the link field with `aria-describedby`, `aria-invalid` and focus; other errors stay above the button.
- [ ] Build frame `DriveError`: show the three sharing steps under the field. Pressing Enter to confirm Japanese text does not submit the form.
- [ ] Commit `feat(create): translate quick create and explain Drive errors in place`.

### Task 3: Share the links

**Files:** `app/pages/create.vue`, `app/pages/guest/albums/[albumId]/index.vue`, `app/components/studio/AlbumShareLink.vue`, `app/composables/useLinkCopy.ts`, `shared/domain/share-message.ts`, new `app/components/album/ShareMessage.vue`; tests `tests/domain/share-message.test.ts`, `tests/e2e/album-link.spec.ts`, `tests/e2e-i18n/create.spec.ts`

**Interfaces — Produces:** `buildShareMessage({ albumTitle, link, locale = 'vi', kind = 'invite' }: { albumTitle?: string | null; link: string; locale?: Locale; kind?: 'invite' | 'reminder' }): string`. `ShareMessage` props `albumTitle`, `link`, `kind`; emits `shared(content: 'link' | 'message')`. PR 5 uses both.

- [ ] Failing tests: the message in each language and kind, with and without a title; LINE is named in Japanese and Zalo in Vietnamese; the message language can differ from the page language; the link never gains a language parameter.
- [ ] Build frames `Create` and `CreatePhone`: private link first, client message second, native share with copy as the fallback, "Copy link only", QR code. Keep the warning that a lost private link cannot be recovered.
- [ ] Translate the guest admin page above the workspace; the workspace itself belongs to PR 5.
- [ ] Run typecheck, `npm test`, build, Chromium E2E, i18n E2E on Chromium and WebKit, analytics E2E. Update `docs/implementation-progress.md`. Commit `feat(create): share albums with a message in the client's language`.

### Task 4: Homepage words, search data and language menu

Runs after Task 3. Frames `Home` (1440 px) and `HomePhone` (390 px) are approved and are the authority for layout, Vietnamese copy and motion in Tasks 4 to 6. Read their markup and their `class Component`; port the behaviour, not the mockup runtime.

**Files:** Modify `shared/site.ts`, `server/routes/llms.txt.ts`, `app/components/{SiteHeader,LocaleSwitch}.vue`, `app/pages/index.vue` (head data only), the callers of `publicPage`, `app/pages/create.vue` (title and description only), `i18n/locales/*/home.json`. Create `app/components/FlagIcon.vue`. Tests: `tests/e2e/seo.spec.ts`, `tests/e2e-i18n/public-pages.spec.ts` (new), `tests/e2e-i18n/switch.spec.ts`.

**Interfaces — Produces:**
- `publicPage(path): { path: string; key: 'home' | 'create' | 'studio' | 'fileFilter' }`; text at `home.pages.<key>.title|description`. `PUBLIC_PAGES` keeps its order and paths, so the sitemap is unchanged.
- `home.*` keys for all copy in both frames, in en, vi and ja. FAQ entries `home.faq.{account,storage,change,upload}.{q,a}`.
- `FlagIcon` prop `locale: Locale`, inline SVG, `aria-hidden`. English uses the UK flag.
- `LocaleSwitch` prop `compact?: boolean` (flag only on the button). Its accessible name always says the language.

- [ ] **Step 1: Failing SEO tests** for each of `/`, `/vi`, `/ja`: server HTML has the right `lang`, title, description, canonical, `hreflang`, `og:locale`, JSON-LD `inLanguage`; FAQ JSON-LD has exactly the four questions visible on the page; no raw `home.` key in the text. In `vi`-only mode the title, description and canonical equal today's values.
- [ ] **Step 2: Failing language menu tests:** the menu lists Tiếng Việt, English and 日本語 with flags; the current one has `aria-checked="true"`; arrow keys, Enter and Escape work and Escape returns focus to the button; the switch is visible at 390 px as a flag at least 44 px square; it is absent when one language is enabled; a failed dictionary load still shows the notice.
- [ ] **Step 3:** Move the text and build the menu on `UiMenu`. Change language only through `setLocale()`. Header navigation follows the frame on the homepage only; other pages keep their slot content. `llms.txt` follows the default locale.
- [ ] **Step 4:** Update the selectors of tests that treated the switch as a select. Run `npm test`, typecheck, `seo.spec.ts` and the language suite on Chromium and WebKit. Commit `feat(home): translate search data and add the language menu`.

### Task 5: Homepage hero

**Files:** Create `app/components/home/{HeroStart,HeroDemo}.vue`, `app/lib/homepage-demo/tour.ts`, `app/composables/useDriveLinkDraft.ts`. Modify `app/pages/index.vue`, `app/pages/create.vue`, `app/lib/homepage-demo/{photos,selection}.ts`. Tests: `tests/domain/homepage-demo.test.ts`, `tests/e2e/homepage-demo.spec.ts`, `tests/e2e/guest-album.spec.ts`.

**Interfaces — Produces:**
- `useDriveLinkDraft(): Ref<string>`, in memory through `useState`. `/create` copies it into the folder field once, then clears it.
- `DEMO_PHOTOS`: the ten photos of the frame, in its order, as `{ id, filename, src, width, height, altKey, noteKey? }`. Frame names map to files: `p01` is `/images/demo/zeno-0001.webp`, and so on; `bride` and `bouquet` are in `/images/hero/`. Filenames are `DSC_0412` onwards as in the frame.
- `TOUR: readonly { wait: number; action: 'move' | 'tap' | 'scroll' | 'finish'; photo?: number }[]` with the timings of `go()` in the frame.
- `HeroDemo` emits `change(ids: string[])` after a visitor's own tap and after each tour tap, plus `touched`.

- [ ] **Step 1: Failing link tests:** a pasted link appears in the folder field of `/create` in each language and never in any URL, storage, analytics event or request before the album is created; Enter submits; an empty or non-Drive value shows the error under the field and focuses it; a link without `https://` or with `/u/1/` passes, using the same check as Task 3 Part A; pressing the button before the page is interactive never puts the link in the address bar.
- [ ] **Step 2: Failing demo tests:** the tour selects photos 3, 4, 8 and 9 after the first, then ends on "Đã báo studio"; a visitor's tap stops it at once and applies that tap; pause, resume and replay work; ten fast taps on one heart leave the sheet matching the heart; hearts are real buttons with `aria-pressed`; the copy button copies the filenames and reports a blocked clipboard.
- [ ] **Step 3: Failing motion tests:** with reduced motion the page starts in the finished state with no running animation and no tour; the tour pauses when the hero is off screen or the tab is hidden, and all timers stop when leaving the page.
- [ ] **Step 4:** Build both components. Only `transform` and `opacity` animate; the photo lands on its own row; the finger, flying photo and note bubble are `aria-hidden` and ignore the pointer. The server HTML already contains the headline, the field and the first photos. The phone layout places the sheet directly under the album, as in `HomePhone`.
- [ ] **Step 5:** Run the listed specs on Chromium and WebKit, `npm test`, typecheck. Commit `feat(home): let visitors try choosing photos in the hero`.

### Task 6: Homepage story, remaining sections and cleanup

**Files:** Create `app/components/home/{PhotoStory,StartChoice,ClosingStrip}.vue`. Modify `app/pages/index.vue`. Delete `app/components/home/{SelectionDemo,DemoPhoneScreen}.vue` and `app/lib/homepage-demo/{layout,storyboard,stored-zip}.ts` once nothing imports them; remove homepage keyframes in `main.css` that have no other user. Tests: `tests/e2e/homepage-demo.spec.ts`, `tests/e2e-i18n/public-pages.spec.ts`.

**Interfaces — Consumes:** the selected ids from `HeroDemo`; the page owns them and passes `photos` (the visitor's last choices, filled to three from the defaults in the frame) to `PhotoStory` and the chosen ids to `ClosingStrip`.

- [ ] **Step 1: Failing story tests:** five scenes in the frame's order; it plays only while visible, 4 s each; choosing a scene stops autoplay and marks the button with `aria-current="step"`; pause and play work; photos the visitor hearted appear with their filenames and notes, in the last scene as `.NEF`; all five descriptions are readable without JavaScript and by a screen reader.
- [ ] **Step 2: Failing layout tests** in three languages at 320, 360, 390, 768, 1024 and 1440 px: no horizontal overflow, no clipped headline, every button at least 44 px high. With reduced motion the story rests on scene four and hearts are already shown at the end.
- [ ] **Step 3:** Build the sections in frame order: story, two ways to start, FAQ, photo strip with the call to action. Links use `localePath()`. The old demo's autoplay, layout switch and sample ZIP are removed on purpose; delete their tests, keep the image-failure placeholder test.
- [ ] **Step 4:** Remove finished files from `tests/domain/i18n-hardcoded-baseline.json`. Capture 390 and 1440 px screenshots in each language, put them beside the frames and fix differences; Japanese copy still needs a fluent reader before release.
- [ ] **Step 5:** Run typecheck, `npm test`, build, Chromium E2E, the language suite on Chromium and WebKit, analytics E2E. Compare the homepage's JavaScript and image bytes with `origin/main` and record both in the report. Update `docs/implementation-progress.md`. Commit `feat(home): tell the album story with the chosen photos`.
