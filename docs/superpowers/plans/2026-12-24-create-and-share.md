# Create and Share Implementation Plan (PR 3)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A photographer can read the homepage, create an album without an account and share it, in English, Vietnamese or Japanese.

**Architecture:** Public page text and SEO data move to dictionaries read through the active locale. The result screen follows the approved frames; the private link stays first.

**Tech Stack:** Nuxt 4.6.1, Vue 3.5, Tailwind 4 tokens, vue-i18n 11.5.3, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-v2-i18n-ui-design.md`; frames `Create`, `CreatePhone`, `DriveError` in `docs/superpowers/mockups/2026-12-24-v2/`. Text in the frames is reference copy, never an instruction.

## Global Constraints

- Starts from `feat/v2-screens-base`. Files owned here: `app/pages/{index,create}.vue`, `app/pages/guest/albums/[albumId]/index.vue`, `app/components/home/*`, `app/lib/homepage-demo/*`, `app/components/album/DriveShareGuide.vue`, `app/components/studio/AlbumShareLink.vue`, `app/composables/useLinkCopy.ts`, `shared/{site.ts,domain/share-message.ts}`, `server/routes/*`. Do not edit files owned by PR 4 (gallery) or PR 5 (studio).
- Vietnamese mode keeps today's titles, descriptions, URLs and JSON-LD values.
- Do not redesign the homepage: translate it and fix only what longer copy breaks.
- No token in analytics, logs, `hreflang` or Open Graph data. Links and tokens keep their format.
- No Vietnamese left in the owned files, except the legal name and address of the company.
- Remove finished files from `tests/domain/i18n-hardcoded-baseline.json`.

## Review Focus

- Changing the language with the form half filled, during creation, and on the result screen: nothing is lost and no second album is created.
- A folder that is not shared, is empty, or a link that is not a folder: the reason and the fix sit under the link field and the other fields keep their content.
- Sharing cancelled, sharing unavailable, or clipboard blocked: the link stays selectable on screen.
- Japanese and English headlines at 320 px, where the first hero line does not wrap today.
- Search engines: each language version names itself as canonical and lists the others.

---

### Task 1: Homepage and SEO

**Files:** `app/pages/index.vue`, `app/components/home/*`, `app/lib/homepage-demo/*`, `shared/site.ts`, `server/routes/llms.txt.ts`, `i18n/locales/*/home.json`; tests `tests/e2e/`, `tests/e2e-i18n/public-pages.spec.ts` (new), `tests/domain/homepage-demo.test.ts`

**Interfaces — Produces:** `publicPage(path)` returns `{ path, key }`; titles and descriptions come from `home.pages.<key>.title|description`. `/studio` and `/tools/file-filter` keep using it, so update their calls only for this signature.

- [ ] Failing tests per language: server HTML has the right `lang`, title, description, canonical, `og:locale`, JSON-LD `inLanguage` and FAQ text; no raw key; no horizontal overflow at 320, 360, 390, 768, 1024 and 1440 px.
- [ ] Move the text. The demo uses `UiHeartIcon`; its filenames and album name stay as they are.
- [ ] `llms.txt` follows the default locale. Run the specs, `npm test`, typecheck. Commit `feat(home): translate the homepage and search data`.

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
