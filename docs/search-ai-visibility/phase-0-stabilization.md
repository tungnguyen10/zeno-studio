# Phase 0 — Baseline stabilization

Canonical runbook and execution evidence for [Master Plan V2](./master-plan-v2.md). Date: 2026-12-04, Asia/Ho_Chi_Minh. Phase 0 gate remains open; Phases 1–5 have not started.

## Historical evidence

- Baseline main: `2ac33664c7e26466f5633c310f8c91521fbbebcb`.
- [CI run 45369417417](https://github.com/tungnguyen10/zeno-studio/actions/runs/45369417417), [verify job 138359497588](https://github.com/tungnguyen10/zeno-studio/actions/runs/45369417417/job/138359497588): install/typecheck/build/330 tests passed; Chromium 116 passed/23 failed. Integration steps skipped; logs had empty test DB/auth variables. A failed previous step also prevents subsequent default steps.
- [Previous successful run 42798899003](https://github.com/tungnguyen10/zeno-studio/actions/runs/42798899003) at `f7087152b41d1e43db42c171a225ae4c57a74452`.
- Original Playwright config starts development even after build. Logs identify `nuxt-error-overlay` and `nuxt-devtools-frame` intercepting clicks, an extra Error details dialog, headline widths `[false,true]` at four viewports, and three articles instead of two. These are symptoms, not proven root causes.

## Investigation and execution procedure

1. Fetch main, inspect clean local state/remote branches/open PRs/rules; never overwrite unrelated work. Create `fix/baseline-stabilization` from verified main. Keep canonical plan/evidence here.
2. Use Node 24/lockfile, `npm ci`, Chromium. Reproduce original config; retain trace/screenshot/console/page errors/request failures with synthetic data and no secrets. Record browser version/workers. Inspect actual overlay stack, API responses and server logs.
3. Run failed groups with one worker and ordinary parallelism; distinguish application, mock, tooling, selectors and timing. Compare previous green revision in separate checkout if needed, without reverting other work.
4. Diagnose built production-like Nitro (`node .output/server/index.mjs`, controlled localhost/port and node-server output). Retain development coverage; never mask runtime errors by removing overlays. A CI production config must surface uncaught errors. Normal development diagnostics stay intact.
5. Fix confirmed causes only. No force clicks, skipped tests, weakened assertions or arbitrary timeout increases. Scope genuine dialogs and independently assert no unexpected overlays/errors. Measure actual headline bounds after fonts/entry animation, including reduced motion. Check actual narrow album count and overflow.
6. Run full regular + analytics-on/off suites, safe isolated Neon integrations only when confirmed configured. Verify production SHA from metadata and rollback reference; don't assume main is deployed.
7. Record each case, changed files, commands/results and CI/PR links. Submit PR to main; no automatic merge or release on failed/unverified gates.

```sh
git fetch origin --prune
git switch -c fix/baseline-stabilization origin/main
node --version
npm ci
npx playwright install --with-deps chromium
npm run typecheck
npm test
npm run build
npm run test:e2e -- --project=chromium --trace=retain-on-failure
npx playwright test tests/e2e/album-workspace.spec.ts tests/e2e/gallery-download.spec.ts tests/e2e/gallery.spec.ts tests/e2e/guest-album.spec.ts tests/e2e/homepage-demo.spec.ts tests/e2e/results-filter-link.spec.ts tests/e2e/studio-album-management.spec.ts tests/e2e/studio-dashboard.spec.ts --project=chromium --workers=1 --trace=retain-on-failure
npm run test:e2e -- --project=chromium
npm run test:e2e:analytics
# Only with confirmed isolated test branch credentials:
npm run test:neon
npm run test:auth-neon
npm run test:studio-http
npm run test:album-neon
```

## Failure inventory

Entries are closed by the Linux CI evidence below. Original line numbers refer to baseline.

| ID | Baseline file:line | Case / historical symptom | Execution evidence |
| --- | --- | --- | --- |
| F01 | album-workspace:42 | Mobile reopen previous final set; timeout | Root cause A (cold Vite dep discovery); fixed in `nuxt.config.ts`; local cold runs and Linux CI green |
| F02 | album-workspace:87 | Mobile skeleton/gallery/filter/finalize; timeout | Root cause A (cold Vite dep discovery); fixed in `nuxt.config.ts`; local cold runs and Linux CI green |
| F03 | album-workspace:42 | Tablet reopen previous set; timeout | Root cause A (cold Vite dep discovery); fixed in `nuxt.config.ts`; local cold runs and Linux CI green |
| F04 | album-workspace:42 | Desktop reopen previous set; timeout | Root cause A (cold Vite dep discovery); fixed in `nuxt.config.ts`; local cold runs and Linux CI green |
| F05 | album-workspace:87 | Desktop skeleton/gallery/filter/finalize; overlay click timeout | Root cause A (cold Vite dep discovery); fixed in `nuxt.config.ts`; local cold runs and Linux CI green |
| F06 | album-workspace:167 | Mobile finalized share feedback; timeout | Root cause A (cold Vite dep discovery); fixed in `nuxt.config.ts`; local cold runs and Linux CI green |
| F07 | gallery-download:90 | iOS explicit save after wait; click timeout | Root cause A (cold Vite dep discovery); fixed in `nuxt.config.ts`; local cold runs and Linux CI green |
| F08 | gallery-download:104 | iOS refused share retry; timeout | Root cause A (cold Vite dep discovery); fixed in `nuxt.config.ts`; local cold runs and Linux CI green |
| F09 | gallery-download:146 | iOS 12-photo batches/ZIP; overlay click timeout | Root cause A (cold Vite dep discovery); fixed in `nuxt.config.ts`; local cold runs and Linux CI green |
| F10 | gallery-download:192 | Prefetch/disk cache; timeout | Root cause A (cold Vite dep discovery); fixed in `nuxt.config.ts`; local cold runs and Linux CI green |
| F11 | gallery-download:233 | Independent basket; timeout | Root cause A (cold Vite dep discovery); fixed in `nuxt.config.ts`; local cold runs and Linux CI green |
| F12 | gallery-download:342 | Mobile second share click/original bytes; timeout | Root cause A (cold Vite dep discovery); fixed in `nuxt.config.ts`; local cold runs and Linux CI green |
| F13 | gallery-download:374 | Unsupported share ZIP; timeout | Root cause A (cold Vite dep discovery); fixed in `nuxt.config.ts`; local cold runs and Linux CI green |
| F14 | gallery:277 | Navigation/pagination/notes; unexpected dialog | Root cause A (cold Vite dep discovery); fixed in `nuxt.config.ts`; local cold runs and Linux CI green |
| F15 | gallery:336 | Mobile collapsed note; timeout | Root cause A (cold Vite dep discovery); fixed in `nuxt.config.ts`; local cold runs and Linux CI green |
| F16 | guest-album:71 | Mobile guest reopen; overlay click timeout | Root cause A (cold Vite dep discovery); fixed in `nuxt.config.ts`; local cold runs and Linux CI green |
| F17 | homepage-demo:57 | 320px headline `[false,true]` | Root cause B (wide fallback font); fixed in `app/pages/index.vue`; wide-font regression test and Linux CI green |
| F18 | homepage-demo:57 | 390px headline `[false,true]` | Root cause B (wide fallback font); fixed in `app/pages/index.vue`; wide-font regression test and Linux CI green |
| F19 | homepage-demo:57 | 768px headline `[false,true]` | Root cause B (wide fallback font); fixed in `app/pages/index.vue`; wide-font regression test and Linux CI green |
| F20 | homepage-demo:57 | 1440px headline `[false,true]` | Root cause B (wide fallback font); fixed in `app/pages/index.vue`; wide-font regression test and Linux CI green |
| F21 | results-filter-link:8 | Version-locked results/search/export/link; timeout | Root cause A (cold Vite dep discovery); fixed in `nuxt.config.ts`; local cold runs and Linux CI green |
| F22 | studio-album-management:8 | Management; two dialogs including Error details | Root cause A (cold Vite dep discovery); fixed in `nuxt.config.ts`; local cold runs and Linux CI green |
| F23 | studio-dashboard:86 | Narrow layout; three articles instead of two | Root cause A (cold Vite dep discovery); fixed in `nuxt.config.ts`; local cold runs and Linux CI green |
| F24 | homepage-demo:57 (new) | 768px control height `43.99997 < 44`, 1/60 locally | Root cause C (geometry read mid entry animation); test now waits for finite animations; 105/105 repeats green |

Per-case evidence fields: baseline reproduced, classification, root cause, files changed, targeted retest, full retest, evidence location/URL, remaining risk. Do not call 23 symptoms 23 independent app defects.

## Execution log

- Fresh fetch succeeded over local SSH on 2026-12-04. HEAD and origin/main both match baseline; clean initial checkout. Created `fix/baseline-stabilization` in the authorized checkout. No dev/develop branch visible. GitHub connector again reports pull true/push false; open PR search empty. Branch-protection rules not yet verified.
- Node `v24.16.0`, npm `11.17.0`, Playwright `1.64.0`, macOS arm64; Chromium installation exists (build 1248). Exact browser version will be recorded with diagnostic results.
- `npm ci` exit 0 (696 packages); typecheck exit 0; Vitest 62 files/330 tests passed. Install log: `/private/tmp/zeno-phase0-install.log` (local, untracked).
- Initial targeted development run: 17 passed, 1 failed, one worker, 1.4 minutes. Homepage's 16 tests all passed on this machine; management timed out clicking delete after successfully editing/archiving/restoring. Trace under ignored `test-results/studio-album-management-st-b37fa-eletes-drafts-from-the-list-chromium/trace.zip`. No runtime exception appeared in that trace; unmocked `/api/admin/access` returned 401. This differs from CI and needs clean-env comparison.
- Full original development baseline is running with five workers; local log `/private/tmp/zeno-phase0-baseline.log`. Counts below must be updated after completion.
- Sandbox initially denied localhost binding; authorized rerun outside sandbox starts server/browser. This startup denial is an environment issue, not one of F01–F23.
- Presence-only check (no secret values printed): both `NUXT_DATABASE_TEST_URL` and `NUXT_DATABASE_TEST_DIRECT_URL` missing; auth secret configured locally. No live integration command/migration executed. Never substitute runtime/production DB URLs.
- Vercel deployed-SHA read returned 403 for team zenocorp. Team authorization requested via connector; production SHA and rollback metadata remain unverified pending access. No deploy/config mutation attempted.

### 2026-12-20 diagnosis and fixes

- Branch survey: every local/remote branch and the `analytics-dashboards` worktree has 0 commits missing from `origin/main`; the only unmerged work is this Phase 0 runbook. Last green CI `f708715`; red since the first homepage V4 commit.
- **Root cause A (F01–F16, F21–F23).** CI logs show `nuxt-error-overlay` / an "Error details" `mb-overlay` dialog (also the extra `article` in F23 and second `dialog` in F22). Reproduced locally on a cold dev server (`node_modules/.cache/vite` removed, empty `--dotenv`): the first navigation got `504 (Outdated Optimize Dep)` and `Failed to fetch dynamically imported module …/nuxt/dist/app/entry.js`; Nuxt logged "Vite discovered new dependencies at runtime: @vue/devtools-core, better-auth/vue, qrcode" and, on another order, `@tanstack/vue-virtual`. These are reached only from lazily loaded routes, so discovery happens mid-run and the re-optimization breaks in-flight imports. Fix: `vite.optimizeDeps.include` for those four (all third-party client imports under `app/`). After the fix, cold probes of every route report no runtime discovery, no 504, no overlay. Development overlay and DevTools remain enabled.
- **Root cause B (F17–F20).** No webfont is loaded; the first line is `whitespace-nowrap` at `11cqw`, so it fits only if it is ≤ 9.09em wide. Measured semibold `Khách chọn nhanh.`: system-ui (macOS) 7.80em, Inter 8.00em, Arial/Helvetica 8.60em, Verdana 10.03em, **DejaVu Sans (Ubuntu runner) 10.09em** → `[false, true]`, exactly the CI result. Fix: `text-[min(9.5cqw,5.5rem)]` (DejaVu ≈ 96% of the column, macOS ≈ 74%). Added `keeps both headline lines inside the column with a wide fallback font` (forces `"DejaVu Sans", Verdana`), which failed before and passes after on macOS. Alternative left for product decision: self-host Inter to make metrics deterministic.
- **Root cause C (new F24).** Repeating the overflow test gave 1/60 failures with button height `43.99997`: geometry was read during the `hero-pop` entry transform. Test now awaits `document.fonts.ready` and finished finite animations before measuring (no timeout or assertion change). 105/105 repeats green.
- Verification on macOS arm64, Node 24.16.0: typecheck 0; Vitest 62 files/330 tests; build OK; Chromium default config cold 142 passed/51 skipped; Chromium empty-env cold 142 passed/51 skipped; analytics config 51 passed/1 skipped. Linux CI run still required for the exit gate; no live Neon checks run (test-branch variables absent).
- Linux CI on [PR #1](https://github.com/tungnguyen10/zeno-studio/pull/1): [push run 50568262118](https://github.com/tungnguyen10/zeno-studio/actions/runs/50568262118) and [pull_request run 50568278967](https://github.com/tungnguyen10/zeno-studio/actions/runs/50568278967) both green; Chromium 142 passed, 0 failed (baseline 116 passed/23 failed). Neon integration steps skipped because the test secrets are not configured in the repository.

## Exit checklist

- [x] Install/typecheck/unit/build/Chromium/analytics required checks green with no new skip/weakened assertions.
- [ ] F01–F23 individually accounted for; dev overlay separated from app errors; development and production-like checks recorded. (Development checks done; production-like Nitro run not yet recorded.)
- [ ] Safe isolated DB integrations pass, or explicit missing prerequisites block the applicable release gate.
- [ ] Gallery/download/guest/studio/selection/snapshot/homepage/local filter regression verified.
- [ ] Production deployed SHA and rollback reference verified, or marked inaccessible.
- [ ] Final CI and reviewed PR evidence recorded. No automatic merge; do not begin SEO feature work yet.
