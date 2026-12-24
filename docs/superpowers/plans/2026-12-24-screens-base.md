# Shared Base for the Screen PRs

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two commits that PRs 3, 4 and 5 all start from, so three parallel branches do not edit the same shared files.

**Architecture:** Branch `feat/v2-screens-base` is cut from `main` after PR 2. The three PR branches start from its tip.

**Spec:** `docs/superpowers/specs/2026-12-23-v2-i18n-ui-design.md`

## Global Constraints

- No visible change in Vietnamese mode except the heart drawing. No new dependency.
- Keys exist in en, vi and ja with the same variables and are never empty.

### Task 1: Heart icon, dictionary groups and shared primitives

**Files:**
- Create: `app/components/ui/HeartIcon.vue`; `i18n/locales/{en,vi,ja}/{home,create,gallery,studio,auth,analytics,email}.json`; the approved frames under `docs/superpowers/mockups/2026-12-24-v2/`
- Modify: `i18n/messages.ts`, `app/components/ui/{PhotoSkeleton,Modal,Select}.vue` and any other `ui/` file with Vietnamese, `tests/domain/i18n-hardcoded-baseline.json`

**Interfaces — Produces:** `<UiHeartIcon :filled="boolean" />` (default `true`), one path for both states, `aria-hidden="true"`, `currentColor`, sized by class. Every group above is registered. Groups `results` and `filter` arrive with PR 6.

- [ ] Give each new group one real key that its PR needs, because empty groups fail the dictionary test.
- [ ] Move `ui/` strings to `common.ui.*`. Replace the heart character in `PhotoSkeleton`.
- [ ] Run `npm test`, `npm run typecheck`, `npm run build`, Chromium E2E. Commit `feat(ui): share the heart icon and screen dictionaries`.

### Task 2: Menu items respond to a mouse click in Safari

**Files:** Modify `app/components/ui/Menu.vue`; test in `tests/e2e-i18n/` (this suite also runs on WebKit in CI).

Cause to confirm first: WebKit does not focus a button on mouse press, so the focused item loses focus to nothing, `focusout` arrives with a null `relatedTarget`, and the panel closes before the click lands.

- [ ] Write a failing test on WebKit: open the export menu with the mouse, click an item, the request is sent. Confirm that it passes on Chromium.
- [ ] Fix the cause. Keep: Tab out closes the menu, an outside press closes it, Escape returns focus to the trigger, arrow keys move between items.
- [ ] Check `Select.vue` for the same pattern with a test before changing it.
- [ ] Run the i18n E2E on Chromium and WebKit. Commit `fix(ui): keep the menu open until a click lands in Safari`.
