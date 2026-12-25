# ZENO Studio — Search & AI Visibility Master Plan V2

Approved direction, 2026-12-04 (Asia/Ho_Chi_Minh). Source: owner-provided consolidated implementation package. This is the canonical implementation plan; execution evidence lives in [Phase 0](./phase-0-stabilization.md). Existing product, Homepage V4 and analytics contracts remain authoritative. Approval of direction is not evidence of implementation or release readiness.

> **Update 2026-12-25:** the scope of Phases 1, 3 and 4 is replaced by the [search content design](../superpowers/specs/2026-12-25-search-content-design.md): two feature pages, the file filter explanation and five guides, in English, Vietnamese and Japanese. The marketing events of Phase 2 and the measurement of Phase 6 are not part of it.

## Objective and constraints

Increase discovery, activation and completed selection workflows for Vietnamese photographers. Measure outcomes; make no Google or AI ranking promises. Preserve Nuxt 4, Nitro, Neon, npm/lockfile, Homepage V4, analytics `zeno_v2` and the existing workflow.

No CMS, database migration, paid dependency, authentication rewrite, Direct Upload, gallery/snapshot redesign, AI-specific schema or separate AI dashboard. Never include production album data, capability tokens, filenames, notes or personal information in marketing content/analytics. Use synthetic demo data and rights-cleared images; no invented testimonials, benchmark numbers or legal assurances. Security/legal blockers take precedence over indexing.

## Audit snapshot (historical, revalidate before execution)

Remote baseline `main@2ac33664c7e26466f5633c310f8c91521fbbebcb` (2026-11-24); `feat/homepage-v4` at the same SHA. Other observed branches: `feat/sonnguyen-refactor-code@76ee7a2` (4 behind), `feat/photo-platform-v1@e03cbf1` (90 behind), `codex/drive-public-albums@e7b3c95` (77 behind). No dev/develop or open PR returned during the audit. Connector permissions: pull true, push false; the previous runtime could not clone because of DNS failure. These are historical observations, not assumptions about the executing environment.

[CI 45369417417](https://github.com/tungnguyen10/zeno-studio/actions/runs/45369417417): install, typecheck, build and 330 unit tests/62 files passed; Chromium 116 passed, 23 failed; later integration commands skipped. [Previous green main run](https://github.com/tungnguyen10/zeno-studio/actions/runs/42798899003) was `f7087152b41d1e43db42c171a225ae4c57a74452`.

Existing foundations: `shared/site.ts` public registry, robots/sitemap/canonical/JSON-LD and SEO tests; restrictive analytics validation in `app/lib/analytics-model.ts`; homepage demo manual/autoplay/65% observer/reset/ZIP in `SelectionDemo.vue`. Production SHA, GSC, GA4, actual production browser behavior and external privacy policy require fresh verification. Historical docs identify the external privacy policy as placeholder content.

## Phase 0 — Baseline stabilization (release blocker)

Use `fix/baseline-stabilization` from freshly fetched main. Save this plan and [runbook](./phase-0-stabilization.md), reproduce/classify all 23 cases, investigate actual error-overlay stacks before changing features. Compare development and built production-like server. Fix root causes and stable selectors; never force clicks, hide runtime errors, skip assertions/tests or blindly increase timeouts. Use isolated Neon test infrastructure only. Record test/browser/workers, failure evidence and final CI. Verify deployed SHA through deployment metadata.

Exit: required install/typecheck/unit/build/Chromium/analytics checks green; all 23 cases accounted for; integrations pass or are explicitly blocked by missing safe credentials. Unverified required integration/deployment evidence prevents a claim of full production readiness. Do not start Phases 1–5 before this gate. Do not automatically merge PR-01.

## Phase 1 — SEO and privacy hardening

Audit `nuxt.config.ts`, `app/app.vue`, `useSiteUrl.ts`, `shared/site.ts`, server site URL helper, robots/sitemap/llms routes and SEO E2E. Verify canonical origin `https://studio.zenocorp.vn`, runtime configuration, SSR metadata, exact 200/404, redirects and trailing slashes, direct preview index protection, headers and auth boundaries. Canonicals exclude queries. Keep tokens/private IDs out of metadata/analytics; do not publicly cache private/capability responses. Robots is not authorization. Investigate safe removal if private URLs are indexed; never relax private access to expose noindex.

Index candidates: `/`, `/create`, `/tools/file-filter`, published features/guides and useful trust pages. `/studio` mixes marketing/application; retain public behavior until replacement marketing route is live and GSC traffic checked, reviewing authenticated response separately. Exclude album, guest admin, studio album/member/analytics/invite/reset, admin/API, draft and preview URLs from sitemap. Verify current privacy/terms and product disclosures; resolve placeholders before marketing readiness. Keep llms.txt aligned with published content, without treating it as a Google prerequisite. Preserve working SEO.

Exit: production-like SSR/header tests, one canonical per public page, safe sitemap, unknown/draft 404, preview protection verified; capture public crawl baseline where accessible.

## Phase 2 — Minimal registry and marketing analytics

Extend `shared/site.ts` only as needed: exact path, content type, published/draft status, indexable, title, description, optional author/date/image, related published paths. Distinguish published public allowlist from authenticated routes. Derive sitemap/metadata/links/exact analytics mapping; no slug wildcard. Unknown route maps to `/other` and unknown/draft content returns real 404. Validate unique paths, nonempty content and related targets. Minimal templates; extract repetition only when useful. No CMS/database work.

Update `docs/analytics-event-tracking.md`, `shared/domain/analytics.ts`, `app/lib/analytics-model.ts`, `app/lib/analytics-events.ts`, `app/plugins/analytics.client.ts` atomically: unions, names, fields, required/enums and identities. Marketing events neither require nor accept album identity/private actor/cycle. Preserve product and standalone file-match rules, `zeno_v2`, environment gates, dispatcher, sanitized location/referrer and dedup. Reject raw URLs/arbitrary strings; derive `content_slug` from published registry. Consent/legal/config changes require explicit review, not automatic edits.

| Event | Contract |
| --- | --- |
| `demo_viewed` | Once/home visit after existing 65% visibility persists 1s with visible document; cancel on exit/hide/unmount. |
| `demo_interaction_started` | Once/visit on first intentional interaction; no autoplay/hydration. |
| `demo_photo_selected` | Manual unselected → selected only; no photo ID/name. |
| `demo_filter_used` | Manual filter change, excluding no-op/autoplay. |
| `demo_download_initiated` | ZIP assembled and browser download triggered; never claim saved. |
| `marketing_cta_clicked` | Actual click; allowlisted placement/target, published page context, no navigation duplicate. |
| `guide_engaged` | Once/guide visit; proposed 30s visible active time plus 50% scroll, confirm in contract. |

Reuse demo observer/manual handlers; preserve autoplay sequence. Define each event's scope, fields/enums, exact dedup, disabled/failure behavior. Unit contracts + GA4 on/off E2E with Google network intercepted. Failures cannot break workflow.

Exit: safe marketing acceptance without identity, unsafe fields rejected, product contracts pass, exact safe routes, no token/PII leaks, zero manual events from autoplay. GA4 DebugView/Realtime verification on appropriate property required for production-ready tracking claims.

## Phase 3 — Discovery and Homepage V4.1

Publish substantive Vietnamese `/features/photo-selection` (proofing/selection/notes/no account), `/features/google-drive-gallery` (folder/sharing/workflow/limits), `/features/studio-workflow` (albums/team/snapshots/handoff, CTA `/studio`). Improve operational `/tools/file-filter`: directory picker, local processing, ambiguity/missing/report/permissions; no universal support claim.

Each page: clear definition, real screenshot, tested instructions, limitations, related content and contextual CTA; distinct search intent/metadata, semantic SSR. Preserve slogan, 24-photo demo, animation/reduced motion, green identity and primary CTA. Add definition/discovery/linked workflow/audience/privacy/limits/curated guides. Header/footer accessible/mobile-first; link only to published destinations. No filler keyword pages.

Exit: three feature pages/tool indexable when published, no broken links, 320/390/768/1440 layouts, intact demo/workflow and correct CTA tracking; page/integration regression.

## Phase 4 — Expertise, trust and media

Five guides: `tao-album-google-drive`, `huong-dan-chon-anh`, `loc-file-raw-jpeg`, `quy-trinh-chon-anh-cuoi`, `google-drive-vs-photo-proofing`. Include prerequisites, tested steps, limits, troubleshooting, author/date, real screenshots/captions/alt/responsive dimensions and contextual CTA. No thin duplication, placeholder assets or private customers. Videos later with transcript/truthful metadata. Article/BreadcrumbList/VideoObject only where applicable; no AI-special markup.

About/Security: free-first positioning, Drive sharing/retention, capability-link limits, local versus service processing, verified organization/contact. Review actual company privacy/terms; do not invent promises. Changelog only from real releases.

Attempt benchmark using same synthetic dataset/machine/browser/storage/matching criteria: manual versus local RAW/JPEG, sample size, median, incorrect/missing/ambiguous matches and limits. Existing gallery/Drive scripts do not prove local filter speed. Add small reproducible harness only if needed. Publication optional pending evidence; never invent numbers or assert 10,000-image support without measurement.

Exit: five reviewed guides/screenshots with provenance, trust/legal checked, benchmark attempted or explicitly deferred with reason, links validated.

## Phase 5 — Production readiness

Run `npm ci`, typecheck, unit suite, build, Chromium E2E, analytics E2E, targeted mobile/WebKit where supported and safe DB integrations. Verify SSR/canonical/404/sitemap/preview headers/no PII/auth, quick-create/share/gallery/notes/finalize/reopen/local filter. Reproducible mobile Lighthouse targets: SEO ≥95, performance ≥90, accessibility ≥95. Field p75 LCP ≤2.5s, INP ≤200ms, CLS ≤0.1 only with sufficient real data; lab scores are not field evidence. Record baseline/regressions. Preview smoke, deployed SHA, production smoke and rollback reference required. Submit sitemap/check GSC and GA4 where access exists; disclose gaps. No production test mutation.

## Phase 6 — Measurement (ongoing)

North star: distinct albums successfully finalized at least once/calendar week in Asia/Ho_Chi_Minh, not event count. Existing backend/GA4 only where coverage valid; document retention/deletion/history gaps. Compare 28-day impressions/clicks/landing sessions, demo/CTA/create/share/finalization/returning studio use. Separate optional demo from mandatory product funnel and sessions from cross-actor album journeys. AI reporting only when supported/available; do not equate Google Organic with AI. No fabricated baselines/growth guarantee. Review days 7/28/60/90; community/video operations are not PR blockers.

## PR sequence and execution tracker

| PR | Base | Scope | Evidence gate | Status |
| --- | --- | --- | --- | --- |
| 01 | main | Stabilization + plan/evidence | Green CI, 23 case records, safe integration evidence | In progress; see runbook |
| 02 | integration | Technical SEO/privacy | SSR/privacy/header tests | Not started |
| 03 | integration | Registry + marketing events | Contracts + analytics on/off | Not started |
| 04 | integration | Features + File Filter | SSR/content/UI regression | Not started |
| 05 | integration | Homepage V4.1/navigation | Demo/CTA/a11y/performance | Not started |
| 06 | integration | Guides/trust/screenshots | Content QA/provenance/links | Not started |
| 07 | main | Final integration release | Full regression/preview/rollback/SHA | Not started |

Only after PR-01 merge and reverified main, create integration branch `feat/search-ai-visibility-2027`; topic branches target it following dependencies. Record actual branch names/PR URLs/commits/tests/blockers. No direct main push, force push or failed-gate merge. Update existing homepage, analytics and implementation-progress docs with evidence in relevant PRs; avoid contradictory duplicate specs. GSC/GA4 growth baseline remains unverified. Production privacy/consent/config and branch protection require review.

## Handoff

Begin implementation when write access exists, not another planning-only response. Revalidate remote/local work/PRs/rules; execute Phase 0 first. If blocked, state exact prerequisite and finish safe independent work. Never claim asynchronous work, tests passing without execution, or automatic deployment. No Phase 1–5 implementation until stabilization gate and merge. Explicit review is required for consent/legal/production configuration changes.

Owner-provided research references (not independently verified by this execution): [AI search conversation](https://developers.google.com/search/blog/2026/12/the-ai-search-conversation), [AI optimization guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide), [generative AI insights](https://developers.google.com/search/blog/2026/12/search-generative-ai-insights). Verify availability and primary-source guidance before using them for later phases.
