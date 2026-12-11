# Agent-facing text inventory

Root measured: `C:/Users/Gab/Quizify-audit` (clean worktree, HEAD `5b18529`). `AGENTS.md`, `CLAUDE.md`, `.omo/**`, and `benchmarks/**` are gitignored/untracked and were measured in `C:/Users/Gab/Quizify`; both checkouts are at the same commit for tracked files.

Read-only audit. No source or test file was modified. Only `audit/inventory.md`, `audit/claims.json`, and a transient `audit/_build.mjs` were written.

## Method and verification commands

```powershell
Get-ChildItem -Recurse -File -Include *.md | Where-Object { $_.FullName -notmatch 'node_modules|\.next|test-results|playwright-report|\.git' } | ForEach-Object { [pscustomobject]@{Path=$_.FullName;Bytes=$_.Length;Lines=(Get-Content -LiteralPath $_.FullName).Count} }
Get-ChildItem -Recurse -Force -File -Include SKILL.md,*.mdc,.cursorrules,prompt*.md   # no repo-local skills/rules/prompts found
npx vitest list --config vitest.config.mts | Select-String '^test/' | Measure-Object -Line   # 206 in clean worktree (210 in dirty checkout)
npx playwright test --list | Select-Object -Last 1   # Total: 86 tests in 6 files
Select-String -Path src\**\*.ts,test\**\*.ts -Pattern ...   # claim-by-claim evidence below
node audit/_build.mjs; node -e "JSON.parse(require('fs').readFileSync('audit/claims.json','utf8'))"
```

## File inventory

| File | Bytes | Lines | Auto-loaded | Claims | restates_code | enforceable | judgment (concise/bloated) |
|---|---:|---:|---|---:|---:|---:|---:|
| `C:/Users/Gab/Quizify/AGENTS.md` | 4798 | 57 | yes | 36 | 20 | 10 | 6 (6/0) |
| `C:/Users/Gab/Quizify/CLAUDE.md` | 11 | 1 | yes | 1 | 1 | 0 | 0 (0/0) |
| `C:/Users/Gab/Quizify-audit/README.md` | 5914 | 103 | no | 9 | 5 | 1 | 3 (3/0) |
| `C:/Users/Gab/Quizify-audit/SECURITY.md` | 618 | 13 | no | 4 | 0 | 0 | 4 (4/0) |
| `C:/Users/Gab/Quizify-audit/TESTING.md` | 15042 | 272 | no | 48 | 28 | 16 | 4 (4/0) |
| `C:/Users/Gab/Quizify-audit/docs/design.md` | 9138 | 200 | no | 30 | 7 | 11 | 12 (8/4) |
| `C:/Users/Gab/Quizify-audit/docs/SECURITY-ENV.md` | 13728 | 214 | no | 33 | 13 | 4 | 16 (9/7) |
| `C:/Users/Gab/Quizify-audit/public/llms.txt` | 1312 | 23 | no | 3 | 3 | 0 | 0 (0/0) |
| `C:/Users/Gab/Quizify/.omo/plans/clean-and-test-before-github.md` | 38105 | 204 | no | 8 | 0 | 0 | 8 (2/6) |
| `C:/Users/Gab/Quizify/.omo/plans/e2e-suite-speedup.md` | 17805 | 130 | no | 8 | 0 | 0 | 8 (3/5) |
| `C:/Users/Gab/Quizify/.omo/drafts/clean-and-test-before-github.md` | 9827 | 139 | no | 5 | 0 | 0 | 5 (2/3) |
| `C:/Users/Gab/Quizify/.omo/drafts/e2e-suite-speedup.md` | 10472 | 88 | no | 4 | 0 | 0 | 4 (1/3) |
| `C:/Users/Gab/Quizify/.omo/evidence/e2e-diagnosis.md` | 6085 | 58 | no | 5 | 0 | 0 | 5 (1/4) |
| `C:/Users/Gab/Quizify/.omo/notepads/e2e-suite-speedup/learnings.md` | 5207 | 53 | no | 4 | 0 | 0 | 4 (1/3) |
| `C:/Users/Gab/Quizify/.omo/notepads/e2e-suite-speedup/decisions.md` | 193 | 7 | no | 1 | 0 | 0 | 1 (1/0) |
| `C:/Users/Gab/Quizify/.omo/notepads/e2e-suite-speedup/issues.md` | 175 | 7 | no | 1 | 0 | 0 | 1 (1/0) |
| `C:/Users/Gab/Quizify/.omo/notepads/e2e-suite-speedup/problems.md` | 194 | 7 | no | 1 | 0 | 0 | 1 (1/0) |
| `C:/Users/Gab/Quizify/benchmarks/opencode-latency/REPORT.md` | 11627 | 97 | no | 6 | 0 | 0 | 6 (2/4) |

## Bytes by class (allocated from real file sizes)

| Class | Bytes | Share |
|---|---:|---:|
| restates_code | 24832 | 16.5% |
| enforceable | 11189 | 7.4% |
| judgment | 114230 | 76.0% |
| **total** | **150251** | 100% |

## Dead files (0 unique claims)

- `.omo/notepads/e2e-suite-speedup/decisions.md` (193 B): scaffold only; delete.
- `.omo/notepads/e2e-suite-speedup/issues.md` (175 B): scaffold only; delete.
- `.omo/notepads/e2e-suite-speedup/problems.md` (194 B): scaffold only; delete.

The two `.omo/plans/*` and two `.omo/drafts/*` files are not dead in the byte sense, but they are completed historical execution logs. They read like instructions and should not be loaded as current policy.

## Scope notes

- No repo-local `SKILL.md`, `.opencode/`, `.claude/`, `.cursor/`, `rules/`, or prompt files exist. `oxlint.config.mts` ignores many agent directories, but none are present.
- Global user config `C:/Users/Gab/.config/opencode` was not read. One repo file points at it: `audit/preregistration.md:73` (leak-audit rule requiring global instructions to be absent). `audit/**` is the eval harness, not product instructions, and is excluded from this inventory.
- `.env.local.example` and the configs listed below are enforcement baseline, not prose to prune.

## Enforcement baseline already in code

- `eslint.config.mjs:9-11` (no-explicit-any error), `:23` (test/** ignored), `:25` (next-env.d.ts).
- `oxlint.config.mts:28-44` (15 anti-slop rules as errors), plugin at `tools/oxlint/anti-slop/index.ts:20-39`.
- `tsconfig.json:11-19` strict, `:40-49` generated-artifact excludes.
- `.github/workflows/ci.yml:28-45` quality order, `:43-66` e2e gated on quality.
- `playwright.config.ts:10-59` e2e server, readiness probe, projects, CI behavior.
- `test/**` boundaries: unit mocks live at `src/ai/llm.ts:492,516`, `src/lib/supabase-server.ts:20`, `src/lib/rate-limit.ts:124,266`, `src/lib/web-reader.ts:182`.

## AGENTS.md

Bytes: 4798 | Lines: 57 | Auto-loaded: yes | Claims: 36

| ID | Claim | Class | Evidence | Proposed enforcement |
|---|---|---|---|---|
| AG-01 | Next.js version has breaking changes; read node_modules/next/dist/docs before writing code. | judgment (concise) | AGENTS.md:3-5; node_modules/next/dist/docs exists; package.json:33 next ^16.4.6 | Keep (irreducible context) |
| AG-02 | The nextjs-agent-rules block is written by next dev and must stay verbatim in diffs. | enforceable | AGENTS.md:1-9; node_modules/next/dist/server/lib/generate-agent-files.js:69-70 | Add test: scripts/check-agents-block.mjs run in CI |
| AG-03 | Quizify is a Next.js 16 App Router app requiring Node >=22. | restates_code | package.json:5-7 engines >=22; package.json:33 next ^16; src/app routes | Delete as prose; keep only a pointer. Source of truth: package.json |
| AG-04 | CLAUDE.md only contains @AGENTS.md and AGENTS.md is the single agent-instruction source. | restates_code | CLAUDE.md:1; AGENTS.md:13 | Delete as prose; keep only a pointer. Source of truth: CLAUDE.md |
| AG-05 | npm run dev uses port 9002; E2E uses 9003. | restates_code | package.json:9 next dev -p 9002; playwright.config.ts:3 PORT=9003 | Delete as prose; keep only a pointer. Source of truth: package.json; playwright.config.ts |
| AG-06 | typecheck/lint/lint:ox/build map to tsc, ESLint, oxlint, next build. | restates_code | package.json:10-14 | Delete as prose; keep only a pointer. Source of truth: package.json |
| AG-07 | npm test is the hermetic Vitest unit suite; ESLint ignores test/**. | restates_code | package.json:15 vitest run; eslint.config.mjs:23 ignores test/**; vitest.config.mts:14-20 | Delete as prose; keep only a pointer. Source of truth: package.json; eslint.config.mjs; vitest.config.mts |
| AG-08 | npm run evals is opt-in live-LLM and excluded from npm test by vitest.config.mts. | restates_code | package.json:17; vitest.config.mts:17-20 exclude test/evals/** | Delete as prose; keep only a pointer. Source of truth: vitest.config.mts |
| AG-09 | Single-test commands: npx vitest run <file>, npx playwright test <file>, --grep/--headed, playwright install chromium. | restates_code | package.json:15-16; playwright.config.ts:11 testDir; CI ci.yml:59-60 install chromium | Delete as prose; keep only a pointer. Source of truth: package.json; playwright.config.ts |
| AG-10 | Before push, run gates in CI order typecheck -> lint -> lint:ox -> test -> build; E2E is a separate quality-gated job. | restates_code | .github/workflows/ci.yml:28-45 | Delete as prose; keep only a pointer. Source of truth: .github/workflows/ci.yml |
| AG-11 | The oxlint anti-slop/* rules are configured as errors. | restates_code | oxlint.config.mts:28-44 | Delete as prose; keep only a pointer. Source of truth: oxlint.config.mts |
| AG-12 | No vi.mock, jest.mock, or doMock; swap dependencies through real seams. | enforceable | oxlint.config.mts:32; tools/oxlint/anti-slop/rules/no-module-mocking.ts:5 scans doMock/mock/unstable_mockModule | Already enforced: lint -> oxlint.config.mts:32 + tools/oxlint/anti-slop/rules/no-module-mocking.ts |
| AG-13 | Every non-as-const type assertion needs a nearby // SAFETY: comment stating the invariant. | enforceable | oxlint.config.mts:43; tools/oxlint/anti-slop/rules/require-safety-comment-for-type-assertion.ts:23-60 | Already enforced: lint -> oxlint.config.mts:43 + require-safety-comment-for-type-assertion.ts |
| AG-14 | Object parameters, runtime typeof, known-value widening, chained/widen-then assertions, and unsafe dictionary types are banned. | enforceable | oxlint.config.mts:29-42 (no-object-parameters, no-runtime-typeof, no-known-value-widening, no-chained-type-assertions, no-widen-then-assert, no-unsafe-dictionary-type) | Already enforced: lint -> oxlint.config.mts:29-42 + tools/oxlint/anti-slop/rules/*.ts |
| AG-15 | E2E_MOCK_AI=1 is set by playwright.config.ts and swaps AI, Supabase, web fetch, rate limit, and Turnstile for canned/in-memory stand-ins in src/ai/llm.ts and src/lib/*. | restates_code | playwright.config.ts:52-57; src/ai/llm.ts:492-493,516-517; src/lib/supabase-server.ts:20-24; src/lib/rate-limit.ts:124-126,266; src/lib/web-reader.ts:182-184; src/lib/device-cookie.ts:27,37 | Delete as prose; keep only a pointer. Source of truth: playwright.config.ts + E2E gates in src |
| AG-16 | test/e2e/helpers.ts mirrors the canned answers in mockLLM; update both together. | enforceable | test/e2e/helpers.ts:10-28; src/ai/llm.ts:584-645 (MOCK_STANDARD/MOCK_MATCHING) | Add test: test/e2e-mock-fixtures.test.ts comparing STANDARD_ANSWERS/MATCHING_PAIRS to mockLLM output |
| AG-17 | E2E builds to .next-e2e via NEXT_E2E_DIST_DIR; /api/e2e-mock-status is the readiness probe; stale unmocked servers on 9003 fail at startup; E2E_DEV_SERVER=1 uses next dev. | restates_code | playwright.config.ts:5-8,44-56; next.config.ts:7; src/app/api/e2e-mock-status/route.ts:7-13 | Delete as prose; keep only a pointer. Source of truth: playwright.config.ts; next.config.ts; route.ts |
| AG-18 | Chromium skips *.mobile.spec.ts; mobile-chromium runs only those, e.g. test/e2e/runner.mobile.spec.ts. | restates_code | playwright.config.ts:25-38; test/e2e/runner.mobile.spec.ts:1 | Delete as prose; keep only a pointer. Source of truth: playwright.config.ts |
| AG-19 | TESTING.md documents mocks/guards but its test counts are stale, so verify by running. | judgment (concise) | TESTING.md:263,268 claims 210 unit/86 e2e; clean-worktree npx vitest list = 206 unit, playwright --list = 86 e2e | Keep (irreducible context) |
| AG-20 | src/proxy.ts is Next 16 renamed middleware with a strict per-request nonce CSP; nonce is set on request headers and response headers. | restates_code | src/proxy.ts:1-12,23-54 | Delete as prose; keep only a pointer. Source of truth: src/proxy.ts |
| AG-21 | Keep worker-src self blob: for pdf.js and the service worker. | restates_code | src/proxy.ts:36-38; test/e2e/exports.spec.ts print test exercises CSP | Delete as prose; keep only a pointer. Source of truth: src/proxy.ts:38 |
| AG-22 | Avoid inline scripts; print/cram popups are CSP regression-tested. | enforceable | test/quiz-export.test.ts:98-100,142-144 expect no <script; test/e2e/exports.spec.ts:44-70 | Already enforced: test -> test/quiz-export.test.ts; test/e2e/exports.spec.ts |
| AG-23 | next.config.ts does not set experimental.agentUpgrade; next dev rewrites AGENTS.md; next-env.d.ts is generated and never hand-edited. | judgment (concise) | next.config.ts:3-44 no agentUpgrade; eslint.config.mjs:25 ignores next-env.d.ts; node_modules generator | Keep (irreducible context) |
| AG-24 | Read docs/design.md first for UI work. | judgment (concise) | AGENTS.md:46; docs/design.md:1-19 | Keep (irreducible context) |
| AG-25 | No purple gradients, glows, or all-pill shapes. | enforceable | docs/design.md:13,100-103; no matching lint/test exists | Add lint: tools/oxlint/anti-slop/rules/no-decorative-ui-patterns.ts scanning className for purple/gradient/glow and rounded-full outside badges |
| AG-26 | Keep AA contrast. | enforceable | test/e2e/accessibility.spec.ts:198-228 axe wcag2aa tags; docs/design.md:42-48,69-72 | Already enforced: test -> test/e2e/accessibility.spec.ts axe audit |
| AG-27 | No em dashes in copy. | enforceable | AGENTS.md:46; no lint/test; src UI copy contains en dashes at src/app/actions.ts:137 and history-panel.tsx:379-380 | Add lint: tools/oxlint/anti-slop/rules/no-em-dash-in-copy.ts over JSX text and errors |
| AG-28 | shadcn/ui primitives live in src/components/ui. | restates_code | src/components/ui/*.tsx; components.json | Delete as prose; keep only a pointer. Source of truth: src/components/ui |
| AG-29 | Copy .env.local.example to .env.local; the example is committed and real keys belong only in gitignored .env.local. | restates_code | .env.local.example:1-3; .gitignore env files .env, .env.local, .env*.local | Delete as prose; keep only a pointer. Source of truth: .env.local.example + .gitignore |
| AG-30 | AI provider defaults to opencode via OPENCODE_API_KEY; Gemini is opt-in with AI_PROVIDER=gemini. | restates_code | src/ai/llm.ts:482-488; .env.local.example:9,14; test/llm.test.ts:48-57 | Delete as prose; keep only a pointer. Source of truth: src/ai/llm.ts + env example |
| AG-31 | Supabase, Upstash, Turnstile, and Umami are optional and degrade gracefully. | restates_code | src/lib/supabase-server.ts:26-28; src/lib/rate-limit.ts:89-92,131-146; src/lib/rate-limit.ts:267-274; src/app/layout.tsx:88-93 | Delete as prose; keep only a pointer. Source of truth: test/security-hardening.test.ts:91-119; test/rate-limit.test.ts |
| AG-32 | Turnstile is intentionally unset, so server verification passes; do not add the widget on its own. | judgment (concise) | src/lib/rate-limit.ts:267-274 returns true when secret missing; src/components/quiz-client.tsx:27 only renders with NEXT_PUBLIC_TURNSTILE_SITE_KEY | Keep (irreducible context) |
| AG-33 | SUPABASE_SERVICE_ROLE_KEY must stay server-only and never be NEXT_PUBLIC_. | enforceable | src/lib/supabase-server.ts:1-2 server-only; no test forbids a NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY name | Add test: test/env-boundaries.test.ts greps src for NEXT_PUBLIC_.*SERVICE_ROLE and asserts supabase-server is server-only |
| AG-34 | Netlify uses dashboard env vars, Node 22, @netlify/plugin-nextjs, and publishes .next. | restates_code | netlify.toml:1-9 | Delete as prose; keep only a pointer. Source of truth: netlify.toml |
| AG-35 | The attempt-limits migration is applied remotely; the 2026-11-19 hardening migrations were auto-applied on PR #46; do not re-run; read docs/SECURITY-ENV.md before supabase db push. | judgment (concise) | supabase/migrations/20261111000000_attempt_limits.sql; supabase/migrations/20261119000001_*.sql; 20261119000002_*.sql; docs/SECURITY-ENV.md:130-163; remote state not inspectable from repo | Keep (irreducible context) |
| AG-36 | Repo map: src/app routes/actions, src/ai/flows pipelines, src/components/quiz UI, src/lib helpers/mocks, test/unit, test/e2e, test/evals. | restates_code | git ls-files src test; AGENTS.md:57 | Delete as prose; keep only a pointer. Source of truth: repository tree |

## CLAUDE.md

Bytes: 11 | Lines: 1 | Auto-loaded: yes | Claims: 1

| ID | Claim | Class | Evidence | Proposed enforcement |
|---|---|---|---|---|
| CL-01 | CLAUDE.md delegates entirely to AGENTS.md. | restates_code | CLAUDE.md:1; AGENTS.md:13 | Delete as prose; keep only a pointer. Source of truth: CLAUDE.md |

## README.md

Bytes: 5914 | Lines: 103 | Auto-loaded: no | Claims: 9

| ID | Claim | Class | Evidence | Proposed enforcement |
|---|---|---|---|---|
| RE-01 | Quizify turns study material into interactive AI quizzes; stop re-reading, start remembering. | judgment (concise) | README.md:1-5; user-facing marketing | Keep (irreducible context) |
| RE-02 | Features: PDF/DOCX/paste/URL/camera input, six formats, adaptive difficulty, 1-50 questions, tutor, summaries, scoring, Practice Missed, insights, Anki/CSV/share/QR, incognito, offline PWA, Umami, dark/light. | restates_code | README.md:17-35; src/components/quiz/quiz-setup.tsx; src/lib/quiz-export.ts; src/components/quiz/history-panel.tsx; public/sw.js; src/app/layout.tsx | Delete as prose; keep only a pointer. Source of truth: implementation + e2e specs |
| RE-03 | How it works: add material, customize, generate quiz+summary, test and learn. | restates_code | README.md:39-44; src/components/quiz/quiz-setup.tsx and quiz-client flow | Delete as prose; keep only a pointer. Source of truth: UI flow |
| RE-04 | Prerequisites are Node v22+ and an AI API key; default provider is opencode via OPENCODE_API_KEY; Gemini is a fallback via AI_PROVIDER=gemini. | restates_code | README.md:50-52; package.json:5-7; src/ai/llm.ts:482-488; .env.local.example | Delete as prose; keep only a pointer. Source of truth: package.json; src/ai/llm.ts |
| RE-05 | Setup is npm install, copy .env.local.example to .env.local, npm run dev. | restates_code | README.md:54-71; package.json:9; .env.local.example | Delete as prose; keep only a pointer. Source of truth: package.json |
| RE-06 | Netlify env list: required OPENCODE_API_KEY; optional AI_PROVIDER, OPENCODE_MODEL, OPENCODE_VISION_MODEL, NEXT_PUBLIC_SITE_URL, Turnstile, Supabase, Upstash, Umami. | enforceable | README.md:73-79; src reads also GEMINI_API_KEY/GEMINI_MODEL, TURNSTILE_EXPECTED_HOSTNAME, DEVICE_COOKIE_SECRET, NEXT_PUBLIC_UMAMI_SCRIPT_URL | Add test: test/env-doc-sync.test.ts |
| RE-07 | Tips: more context, focused material, vary question types, use the tutor. | judgment (concise) | README.md:83-88; user advice | Keep (irreducible context) |
| RE-08 | Tech stack: Next.js, TypeScript, Tailwind, PDF.js, Mammoth, opencode/Gemini, Recharts, Readability, Supabase, Upstash, qrcode.react. | restates_code | README.md:92-94; package.json:19-42 | Delete as prose; keep only a pointer. Source of truth: package.json |
| RE-09 | Project is largely AI-generated; code and docs were machine-generated. | judgment (concise) | README.md:98-103; user-facing provenance notice | Keep (irreducible context) |

## SECURITY.md

Bytes: 618 | Lines: 13 | Auto-loaded: no | Claims: 4

| ID | Claim | Class | Evidence | Proposed enforcement |
|---|---|---|---|---|
| SC-01 | Security fixes apply to the latest default-branch code. | judgment (concise) | SECURITY.md:3-5; policy, not code | Keep (irreducible context) |
| SC-02 | Report vulnerabilities privately through the repository Security tab; do not open a public issue. | judgment (concise) | SECURITY.md:7-9 | Keep (irreducible context) |
| SC-03 | Include affected area, reproduction, impact, mitigation; expect acknowledgement within seven days. | judgment (concise) | SECURITY.md:11 | Keep (irreducible context) |
| SC-04 | If private reporting is unavailable, contact the repository owner via their GitHub profile. | judgment (concise) | SECURITY.md:13 | Keep (irreducible context) |

## TESTING.md

Bytes: 15042 | Lines: 272 | Auto-loaded: no | Claims: 48

| ID | Claim | Class | Evidence | Proposed enforcement |
|---|---|---|---|---|
| TE-01 | The Playwright suite exercises the real UI deterministically with no API keys, network, or database. | restates_code | playwright.config.ts:52-57; src/ai/llm.ts:492-493; src/lib/supabase-server.ts:20-24; vitest.config.mts:14-20 | Delete as prose; keep only a pointer. Source of truth: playwright.config.ts + mock gates |
| TE-02 | Browser tests run a production build on port 9003 with E2E_MOCK_AI=1. | restates_code | playwright.config.ts:3,44-57 | Delete as prose; keep only a pointer. Source of truth: playwright.config.ts |
| TE-03 | The suite is fast (~30-60s warm), free, flake-free, and never touches production data. | judgment (concise) | TESTING.md:8-11; .omo/notepads/e2e-suite-speedup/learnings.md:52 records ~25-26s warm; flake-freeness is empirical only | Keep (irreducible context) |
| TE-04 | Quick-start commands are npm install, npx playwright install chromium, npm run test:e2e, npm test, typecheck, lint, lint:ox, build. | restates_code | TESTING.md:17-32; package.json:8-17 | Delete as prose; keep only a pointer. Source of truth: package.json |
| TE-05 | The e2e suite is 86 tests across 6 spec files. | enforceable | TESTING.md:23,46; clean-worktree npx playwright test --list = 86 tests in 6 files | Add test: CI step asserting playwright --list total equals TESTING.md number |
| TE-06 | The unit suite is 210 tests across 24 files. | enforceable | TESTING.md:24,61,263; clean-worktree npx vitest list = 206 tests across 24 files | Add test: CI step comparing vitest list count to TESTING.md |
| TE-07 | Gate commands are typecheck, lint, lint:ox, build, show-report. | restates_code | TESTING.md:25-31; package.json:10-16 | Delete as prose; keep only a pointer. Source of truth: package.json |
| TE-08 | setup.spec.ts covers theme, overflow, console hygiene, New Quiz/History toggle, all four input tabs, validation, 1/50 counts, upload/drag-drop, web URLs, camera OCR, incognito. | restates_code | TESTING.md:50; test/e2e/setup.spec.ts tests | Delete as prose; keep only a pointer. Source of truth: test/e2e/setup.spec.ts |
| TE-09 | generation.spec.ts covers generation, focus, regenerate/start over, six formats, answer locking, styling, matching, scorecard, Practice Missed, summary, Ask Tutor. | restates_code | TESTING.md:51; test/e2e/generation.spec.ts tests | Delete as prose; keep only a pointer. Source of truth: test/e2e/generation.spec.ts |
| TE-10 | exports.spec.ts guards Anki/CSV and CSP-safe print/cram popups that call window.print(). | enforceable | TESTING.md:52; test/e2e/exports.spec.ts:44-70; test/quiz-export.test.ts:98-100,142-144 | Already enforced: test -> test/e2e/exports.spec.ts + test/quiz-export.test.ts |
| TE-11 | share-history.spec.ts covers publish/QR/shared page, canonical/noindex, 404, Restart, history CRUD, filters, trends without recharts warnings, daily goal. | restates_code | TESTING.md:53; test/e2e/share-history.spec.ts tests | Delete as prose; keep only a pointer. Source of truth: test/e2e/share-history.spec.ts |
| TE-12 | accessibility.spec.ts covers keyboard tabs, focus, theme contrast, AXE zero critical/serious, 44x44 targets, zoom overflow, reduced motion, one h1, 3px focus rings, metadata, console hygiene. | enforceable | TESTING.md:54; test/e2e/accessibility.spec.ts:18,37,78-127,146-229,231-360 | Already enforced: test -> test/e2e/accessibility.spec.ts |
| TE-13 | runner.mobile.spec.ts is the only test in mobile-chromium; chromium skips mobile specs. | restates_code | TESTING.md:55; playwright.config.ts:25-38; test/e2e/runner.mobile.spec.ts | Delete as prose; keep only a pointer. Source of truth: playwright.config.ts |
| TE-14 | Shared helpers/fixtures live in test/e2e/helpers.ts (lecture text, answer lookup, matching lookup, error tracking). | restates_code | TESTING.md:57-59; test/e2e/helpers.ts:8-28,179-194 | Delete as prose; keep only a pointer. Source of truth: test/e2e/helpers.ts |
| TE-15 | The unit-test table covers all 24 test files. | restates_code | TESTING.md:61-71 names ~14 files; clean-worktree has 24 files including generate-quiz-*, quiz-latency, quiz-title, save-attempt-guard, client-ip, security-schema-rejection, web-reader-pinning/redirect/ssrf | Delete as prose; keep only a pointer. Source of truth: generated file table from git ls-files test/*.test.ts |
| TE-16 | Under E2E_MOCK_AI=1 mockLLM(prompt) returns canned JSON by marker in src/ai/llm.ts. | restates_code | TESTING.md:85; src/ai/llm.ts:648-683 | Delete as prose; keep only a pointer. Source of truth: src/ai/llm.ts |
| TE-17 | Supabase is replaced by an in-memory chainable builder in src/lib/mock-supabase.ts supporting insert/select/delete/eq/order/limit/single/maybeSingle. | restates_code | TESTING.md:86; src/lib/mock-supabase.ts:61-148 | Delete as prose; keep only a pointer. Source of truth: src/lib/mock-supabase.ts |
| TE-18 | web-reader returns a canned HTML article and nonexistent.invalid simulates unreachable. | restates_code | TESTING.md:87; src/lib/web-reader.ts:182-184 | Delete as prose; keep only a pointer. Source of truth: src/lib/web-reader.ts |
| TE-19 | Rate limiting always allows under E2E_MOCK_AI=1. | restates_code | TESTING.md:88; src/lib/rate-limit.ts:123-126 | Delete as prose; keep only a pointer. Source of truth: src/lib/rate-limit.ts |
| TE-20 | Turnstile verification always passes under E2E_MOCK_AI=1. | restates_code | TESTING.md:89; src/lib/rate-limit.ts:265-266 | Delete as prose; keep only a pointer. Source of truth: src/lib/rate-limit.ts |
| TE-21 | The Turnstile widget never renders because NEXT_PUBLIC_TURNSTILE_SITE_KEY is empty in the e2e env. | restates_code | TESTING.md:90; playwright.config.ts:55; src/components/quiz-client.tsx:27 | Delete as prose; keep only a pointer. Source of truth: playwright.config.ts |
| TE-22 | E2E_MOCK_AI is only ever read on the test server; production paths are untouched. | judgment (concise) | TESTING.md:92-93; process.env.E2E_MOCK_AI is read in production modules but only set by playwright.config.ts | Keep (irreducible context) |
| TE-23 | The isolated server runs on 9003 as next build && next start, with E2E_DEV_SERVER=1 falling back to next dev. | restates_code | TESTING.md:97-100; playwright.config.ts:40-51 | Delete as prose; keep only a pointer. Source of truth: playwright.config.ts |
| TE-24 | E2E uses a separate .next-e2e build dir via NEXT_E2E_DIST_DIR in next.config.ts. | restates_code | TESTING.md:101-102; next.config.ts:5-7; playwright.config.ts:56 | Delete as prose; keep only a pointer. Source of truth: next.config.ts |
| TE-25 | The webServer waits on /api/e2e-mock-status, which returns 200 only when E2E_MOCK_AI=1, so a stale unmocked server fails fast. | restates_code | TESTING.md:103-106; playwright.config.ts:5-8,48; src/app/api/e2e-mock-status/route.ts:7-13 | Delete as prose; keep only a pointer. Source of truth: playwright.config.ts + route.ts |
| TE-26 | Parallelism is fullyParallel with workers CI ? 1 : 4. | restates_code | TESTING.md:107-108; playwright.config.ts:12-15 | Delete as prose; keep only a pointer. Source of truth: playwright.config.ts |
| TE-27 | Each test gets a fresh browser context and device id, so history is isolated; published quizzes use random slugs. | restates_code | TESTING.md:109-110; test/e2e/helpers.ts gotoHome; src/lib/device-cookie.ts; src/lib/mock-supabase.ts:33 | Delete as prose; keep only a pointer. Source of truth: Playwright context isolation + mock store |
| TE-28 | test/e2e/helpers.ts mirrors the exact canned questions in mockLLM. | enforceable | TESTING.md:112-116; test/e2e/helpers.ts:10-28; src/ai/llm.ts:584-645 | Add test: test/e2e-mock-fixtures.test.ts |
| TE-29 | The §4 playwright.config.ts snippet matches the real config. | restates_code | TESTING.md:124-140; actual playwright.config.ts:10-59 adds use/trace/screenshot, projects, testIgnore/testMatch, stdout and omits none of the listed keys | Delete as prose; keep only a pointer. Source of truth: playwright.config.ts |
| TE-30 | Generated artifacts .next, .next-e2e, test-results, playwright-report, blob-report, playwright/.cache are excluded in tsconfig, eslint, and oxlint. | restates_code | TESTING.md:144-146; tsconfig.json:40-49; eslint.config.mjs:15-22; oxlint.config.mts:4-11 | Delete as prose; keep only a pointer. Source of truth: tsconfig.json; eslint.config.mjs; oxlint.config.mts |
| TE-31 | CSP-safe printing regression: print popup has no inline script and actually calls window.print(). | enforceable | TESTING.md:155-158; test/quiz-export.test.ts:98-100; test/e2e/exports.spec.ts:44-70 | Already enforced: test -> test/quiz-export.test.ts + test/e2e/exports.spec.ts |
| TE-32 | Practice Missed maps missed questions from the processed (shuffled) quiz, guarded by generation.spec.ts. | enforceable | TESTING.md:159-162; test/quiz-processors.test.ts; test/e2e/generation.spec.ts Practice Missed test | Already enforced: test -> test/quiz-processors.test.ts + test/e2e/generation.spec.ts |
| TE-33 | History refetches from the DB whenever the tab becomes active. | enforceable | TESTING.md:163-164; src/components/quiz/history-panel.tsx:106-111; src/app/page.tsx:92-94; test/e2e/share-history.spec.ts:150 | Already enforced: test -> test/e2e/share-history.spec.ts |
| TE-34 | Wrong-selected options use dark --destructive rgb(239, 68, 68), asserted via computed styles. | enforceable | TESTING.md:165-166; actual src/app/globals.css:103 --destructive is 355.3 65.2% 65.1% (~rgb(224,105,109)); test/e2e/accessibility.spec.ts:124-125 asserts data-answer-state and bg-destructive/10, not the RGB | Add test: test/e2e/accessibility.spec.ts assert computed backgroundColor equals CSS token |
| TE-35 | Shared quizzes expose /q/<slug> canonical and noindex, follow. | enforceable | TESTING.md:167-168; src/app/q/[slug]/page.tsx:16-19; test/e2e/accessibility.spec.ts:177-187 | Already enforced: test -> test/e2e/accessibility.spec.ts |
| TE-36 | Recharts charts mount only at non-zero size; the suite asserts no width(0)/height(0) warnings. | enforceable | TESTING.md:169-170; src/components/quiz/history-panel.tsx:561-587; test/e2e/share-history.spec.ts:203 | Already enforced: test -> test/e2e/share-history.spec.ts |
| TE-37 | SSRF hardening blocks private/loopback hosts, tested in web-reader.test.ts. | enforceable | TESTING.md:171; src/lib/web-reader.ts:50-72; test/web-reader.test.ts; test/web-reader-ssrf.test.ts | Already enforced: test -> test/web-reader.test.ts + web-reader-ssrf.test.ts |
| TE-38 | Topic-label humanization spaces out camelCase AI slugs. | enforceable | TESTING.md:172; src/lib/utils.ts:14-19; test/utils.test.ts | Already enforced: test -> test/utils.test.ts |
| TE-39 | CSV formula neutralization prefixes apostrophes to tokens starting with =, +, -, or @. | enforceable | TESTING.md:173-175; src/lib/quiz-export.ts:32; test/quiz-export.test.ts:66-79 | Already enforced: test -> test/quiz-export.test.ts |
| TE-40 | Theme/touch-target guard toggles the real ThemeToggle and measures controls at >=44px. | enforceable | TESTING.md:176-177; test/e2e/accessibility.spec.ts:78-127,231-250 | Already enforced: test -> test/e2e/accessibility.spec.ts |
| TE-41 | @axe-core/playwright must be in devDependencies for the e2e suite. | restates_code | TESTING.md:179-181; package.json:45 @axe-core/playwright ^4.14.0 | Delete as prose; keep only a pointer. Source of truth: package.json |
| TE-42 | Offline manual check: the service worker caches only the app shell; history/retake/share stay online. | judgment (concise) | TESTING.md:183-188; public/sw.js:1-12,39-56 (manual, not automated) | Keep (irreducible context) |
| TE-43 | The config honours CI for forbidOnly, retries, workers, and reuseExistingServer. | restates_code | TESTING.md:194-200; playwright.config.ts:13-15,49 | Delete as prose; keep only a pointer. Source of truth: playwright.config.ts |
| TE-44 | Suggested pipeline is npm ci, playwright install --with-deps chromium, typecheck, lint, lint:ox, test, build, test:e2e. | restates_code | TESTING.md:204-213; .github/workflows/ci.yml:25-66 splits quality and e2e jobs | Delete as prose; keep only a pointer. Source of truth: .github/workflows/ci.yml |
| TE-45 | Troubleshooting table: missing playwright/browser, stale unmocked server on 9003, real-AI hits, --headed. | judgment (concise) | TESTING.md:219-225; playwright.config.ts:5-8; src/app/api/e2e-mock-status/route.ts | Keep (irreducible context) |
| TE-46 | File map lists playwright.config, six e2e specs, unit tests, and mock source files. | restates_code | TESTING.md:231-255; git ls-files test playwright.config.ts src/ai/llm.ts src/lib/* | Delete as prose; keep only a pointer. Source of truth: repository tree |
| TE-47 | Status table: Vitest 24 files/210 tests, typecheck/lint/lint:ox/build clean, Playwright 6 specs/86 tests. | enforceable | TESTING.md:261-268; clean-worktree vitest list = 206/24; playwright --list = 86/6; no CI count assertion | Add test: CI count assertion for vitest and playwright |
| TE-48 | Deploying requires NEXT_PUBLIC_SITE_URL=https://quizify.netlify.app because an existing env var overrides the manifest fallback. | restates_code | TESTING.md:270-272; src/app/manifest.ts:4; .env.local.example NEXT_PUBLIC_SITE_URL | Delete as prose; keep only a pointer. Source of truth: src/app/manifest.ts + env example |

## docs/design.md

Bytes: 9138 | Lines: 200 | Auto-loaded: no | Claims: 30

| ID | Claim | Class | Evidence | Proposed enforcement |
|---|---|---|---|---|
| DE-01 | Quizify feels like a study instrument: paper in light, ink in dark, warm but never AI magic. | judgment (concise) | docs/design.md:8-13 | Keep (irreducible context) |
| DE-02 | No purple gradients, glowing controls, decorative motion, or a wall of rounded containers. | enforceable | docs/design.md:10-13; no lint/test; heuristic scan of className possible | Add lint: tools/oxlint/anti-slop/rules/no-decorative-ui-patterns.ts |
| DE-03 | Light and dark modes ship with a persistent top-bar toggle and the same hierarchy. | restates_code | docs/design.md:15-17; src/components/theme-toggle.tsx; src/app/layout.tsx; test/e2e/accessibility.spec.ts:78-102,331-340 | Delete as prose; keep only a pointer. Source of truth: test/e2e/accessibility.spec.ts |
| DE-04 | Dial: ENERGY 2 / RHYTHM 2 / MOTION 1. | judgment (concise) | docs/design.md:19 | Keep (irreducible context) |
| DE-05 | Light palette: background #ffffff, text #1a1a1a, muted #8a8a8a, border #b8b8b8, primary #3b7dd8, accent #d68c27, purple #7b5bb6, green #3d9a57, red #d1383d, cyan #318795. | restates_code | docs/design.md:29-40; src/app/globals.css:9-61 HSL tokens | Delete as prose; keep only a pointer. Source of truth: src/app/globals.css |
| DE-06 | Light contrast: muted #6b6b6b 5.33:1, #8a8a8a 3.45:1, #b8b8b8 card outlines, #0a0a0a on #3b7dd8 4.82:1, links #7b5bb6 5.23:1. | enforceable | docs/design.md:42-48; test/e2e/accessibility.spec.ts:78-127,198-228 Axe wcag2aa | Already enforced: test -> test/e2e/accessibility.spec.ts Axe contrast |
| DE-07 | Dark palette: background #0a0a0a, panel #141414, element #1e1e1e, border #484848, text #eeeeee, muted #808080, primary #fab283, accent #9d7cd8, blue #5c9cf5, green #7fd88f, red #e06c75, cyan #56b6c2, yellow #e5c07b, warning #f5a742. | restates_code | docs/design.md:52-67; src/app/globals.css:78-130 HSL tokens | Delete as prose; keep only a pointer. Source of truth: src/app/globals.css |
| DE-08 | Dark contrast: muted #808080 on #141414 4.66:1, control edges 5.01:1, fills with #0a0a0a text all above 4.5:1, red fill 6.2:1. | enforceable | docs/design.md:69-72; test/e2e/accessibility.spec.ts:198-228 | Already enforced: test -> test/e2e/accessibility.spec.ts Axe contrast |
| DE-09 | Chrome palette: page #0c0c0c, text #fafafa, muted #8f8f8f, borders #2e2e2e, link #4f8bff, favicon #131010, logo #5a5858. | restates_code | docs/design.md:74-84; src/app/globals.css:110-121 tokens | Delete as prose; keep only a pointer. Source of truth: src/app/globals.css |
| DE-10 | State must be understandable by label, icon, and border, not color alone; do not add a new accent without a concrete interaction. | judgment (concise) | docs/design.md:86-88; test/e2e/accessibility.spec.ts:124-125 data-answer-state | Keep (irreducible context) |
| DE-11 | Treat canvas as desk and cards as paper; ink border plus hard offset shadow; opaque surfaces, translucency only for overlays; dot-screen identity motif. | judgment (bloated) | docs/design.md:90-99; src/app/globals.css:1219 dot screen | Trim to <=2 sentences; keep only if eval shows value |
| DE-12 | Do not use large decorative gradients, gradient text, neon glows, or mesh backgrounds. | enforceable | docs/design.md:100-101; no lint/test; grep finds only functional gradients in globals.css | Add lint: tools/oxlint/anti-slop/rules/no-decorative-ui-patterns.ts |
| DE-13 | Buttons are compact rectangles; pill shapes only for status badges and compact filters. | enforceable | docs/design.md:102-103; no lint/test; rounded-full appears on badges/chips and toggle controls | Add lint: tools/oxlint/anti-slop/rules/no-all-pill-actions.ts |
| DE-14 | Icons are supporting marks, close to text, aria-hidden when decorative. | enforceable | docs/design.md:104-106; src/components/**/*.tsx aria-hidden usage; Axe audit test/e2e/accessibility.spec.ts:198-228 | Already enforced: test -> test/e2e/accessibility.spec.ts Axe |
| DE-15 | Use the humanist system sans stack Avenir Next, Segoe UI Variable, Segoe UI, sans-serif. | restates_code | docs/design.md:110-111; src/app/globals.css:150; tailwind.config.ts:18-19 | Delete as prose; keep only a pointer. Source of truth: src/app/globals.css; tailwind.config.ts |
| DE-16 | Typography hierarchy: page title 2-3rem heavy, workspace 1.25-1.5rem, question 1-1.125rem, body 0.9375-1rem, metadata 0.75-0.8125rem; no display font or all-caps paragraphs. | judgment (bloated) | docs/design.md:113-126 | Trim to <=2 sentences; keep only if eval shows value |
| DE-17 | Readable single column around 60-72rem, not a marketing hero. | judgment (concise) | docs/design.md:128-132 | Keep (irreducible context) |
| DE-18 | Setup shows source input, then parameters, then generate. | judgment (concise) | docs/design.md:134-135; src/components/quiz/quiz-setup.tsx structure | Keep (irreducible context) |
| DE-19 | Paste area reports characters/words and makes the 100-character minimum explicit. | restates_code | docs/design.md:136-137; src/components/quiz/quiz-setup.tsx:111,303,312-316; test/e2e/setup.spec.ts | Delete as prose; keep only a pointer. Source of truth: test/e2e/setup.spec.ts short-text toast |
| DE-20 | Runner header stays compact; on small screens secondary actions live in a More menu. | enforceable | docs/design.md:138-139; test/e2e/runner.mobile.spec.ts:7-40 | Already enforced: test -> test/e2e/runner.mobile.spec.ts |
| DE-21 | Preserve the current quiz during regeneration; show progress, cancel, and retry in context. | enforceable | docs/design.md:140-141; test/generation-recovery.test.ts; no e2e assertion that the old quiz stays mounted during regen | Add test: test/e2e/generation.spec.ts assert old questions remain during regenerate |
| DE-22 | On mobile, content sizes to contents; never give a column child a desktop flex basis that creates a tall empty card. | judgment (concise) | docs/design.md:142-143 | Keep (irreducible context) |
| DE-23 | Use real links for navigation and buttons for state changes/submissions. | judgment (concise) | docs/design.md:144-145; Axe catches some link/button role misuse | Keep (irreducible context) |
| DE-24 | Setup accepts upload/paste/web/camera; loading distinguishes reading from generating; generation exposes cancel; failure keeps input and exposes retry. | judgment (bloated) | docs/design.md:149-154; src/components/quiz/quiz-setup.tsx; test/generation-recovery.test.ts | Trim to <=2 sentences; keep only if eval shows value |
| DE-25 | Runner header keeps title, count, format, language; mobile More holds export/share/visibility/summary/settings. | restates_code | docs/design.md:156-161; src/components/quiz/quiz-runner.tsx:280-330; test/e2e/runner.mobile.spec.ts:29-40 | Delete as prose; keep only a pointer. Source of truth: test/e2e/runner.mobile.spec.ts |
| DE-26 | History deletion asks for confirmation and empty/loading/error/filtered states explain what happened next. | enforceable | docs/design.md:163-167; src/components/quiz/history-panel.tsx; test/e2e/share-history.spec.ts:185 | Already enforced: test -> test/e2e/share-history.spec.ts |
| DE-27 | Score card leads with result and next actions; no celebration icon, emoji, rotating quote, or green halo; feedback uses text/border/contrast. | judgment (concise) | docs/design.md:169-174; src/components/quiz/score-card.tsx | Keep (irreducible context) |
| DE-28 | Motion is functional, avoids ambient animation, respects prefers-reduced-motion, and never hides focus indicators. | enforceable | docs/design.md:176-181; src/app/globals.css:1200,1720 prefers-reduced-motion; test/e2e/accessibility.spec.ts reduced-motion and 3px focus-ring tests | Already enforced: test -> test/e2e/accessibility.spec.ts |
| DE-29 | Controls need labels/accessible names, fields need labels/descriptions, async status uses status/alert, destructive actions need confirmation or undo. | enforceable | docs/design.md:183-187; test/e2e/accessibility.spec.ts:198-228 Axe; aria-live/role usage in src/components | Already enforced: test -> test/e2e/accessibility.spec.ts Axe |
| DE-30 | Review checklist: recognizable in both themes, obvious next action, icons earn space, mobile compact, recover without data loss, keyboard/reduced-motion/no color-only cues. | judgment (bloated) | docs/design.md:189-200 | Trim to <=2 sentences; keep only if eval shows value |

## docs/SECURITY-ENV.md

Bytes: 13728 | Lines: 214 | Auto-loaded: no | Claims: 33

| ID | Claim | Class | Evidence | Proposed enforcement |
|---|---|---|---|---|
| SE-01 | This file contains no secret values, only placeholders. | judgment (concise) | docs/SECURITY-ENV.md:3; git grep finds no keys | Keep (irreducible context) |
| SE-02 | Upstash sliding-window limiting is used only when both REST vars are set; missing/error falls back to per-instance in-memory; E2E skips limiting. | restates_code | docs/SECURITY-ENV.md:7; src/lib/rate-limit.ts:89-147,123-126; test/security-hardening.test.ts:91-119 | Delete as prose; keep only a pointer. Source of truth: test/security-hardening.test.ts |
| SE-03 | IP key prefers x-nf-client-connection-ip, then validated x-real-ip, then one shared bucket; x-forwarded-for is never trusted. | restates_code | docs/SECURITY-ENV.md:9; src/lib/rate-limit.ts:178-203; test/client-ip.test.ts | Delete as prose; keep only a pointer. Source of truth: test/client-ip.test.ts |
| SE-04 | Upstash setup steps: create DB near functions, copy REST URL/token, set Functions/Runtime-scoped vars in Netlify, redeploy. | judgment (bloated) | docs/SECURITY-ENV.md:11-30 | Trim to <=2 sentences; keep only if eval shows value |
| SE-05 | Use the REST client, not a TCP or redis:// URL. | restates_code | docs/SECURITY-ENV.md:20; src/lib/rate-limit.ts:7-8,97-100 imports @upstash/redis REST client | Delete as prose; keep only a pointer. Source of truth: src/lib/rate-limit.ts |
| SE-06 | Do not claim Upstash is active until setup and checks pass. | judgment (concise) | docs/SECURITY-ENV.md:30 | Keep (irreducible context) |
| SE-07 | Confirm Upstash via Netlify function logs, Upstash dashboard, and a two-network shared-budget check. | judgment (bloated) | docs/SECURITY-ENV.md:32-38 | Trim to <=2 sentences; keep only if eval shows value |
| SE-08 | Turnstile is opt-in; verification is a no-op only while TURNSTILE_SECRET_KEY is unset. | restates_code | docs/SECURITY-ENV.md:42; src/lib/rate-limit.ts:255-274; test/security-hardening.test.ts:46-48 | Delete as prose; keep only a pointer. Source of truth: test/security-hardening.test.ts |
| SE-09 | When the secret is set, verification checks success, hostname, and the quizify action, and fails closed on network errors. | enforceable | docs/SECURITY-ENV.md:44; src/lib/rate-limit.ts:277-295; test/security-hardening.test.ts:50-76 | Already enforced: test -> test/security-hardening.test.ts |
| SE-10 | A successful check exchanges a single-use token for a signed quizify_bot cookie (HttpOnly, Secure in production, SameSite=Lax) that expires after two hours. | restates_code | docs/SECURITY-ENV.md:46; src/lib/device-cookie.ts:9-10,34-42,49-68; src/app/actions.ts:63-74 | Delete as prose; keep only a pointer. Source of truth: test/device-cookie.test.ts |
| SE-11 | Env vars are TURNSTILE_SECRET_KEY, TURNSTILE_EXPECTED_HOSTNAME (host only), and NEXT_PUBLIC_TURNSTILE_SITE_KEY. | restates_code | docs/SECURITY-ENV.md:48-52; src/lib/rate-limit.ts:267,288; src/components/quiz-client.tsx:27 | Delete as prose; keep only a pointer. Source of truth: source env reads |
| SE-12 | Production keys are configured in Netlify and never committed. | restates_code | docs/SECURITY-ENV.md:54; .gitignore .env.local; .env.local.example placeholders | Delete as prose; keep only a pointer. Source of truth: .gitignore |
| SE-13 | To enable Turnstile: create widget, set Netlify vars, redeploy, confirm valid token succeeds and bad/missing token is rejected. | judgment (bloated) | docs/SECURITY-ENV.md:56-61 | Trim to <=2 sentences; keep only if eval shows value |
| SE-14 | Three historical OpenAI/OpenRouter keys were checked on 2026-11-11 and all returned 401, so they are revoked. | judgment (concise) | docs/SECURITY-ENV.md:63-65; external provider state, not verifiable from repo | Keep (irreducible context) |
| SE-15 | Remaining work: enable GitHub secret scanning/push protection, optionally purge history, never commit .env.local, rotate any uncovered key. | judgment (bloated) | docs/SECURITY-ENV.md:67-72 | Trim to <=2 sentences; keep only if eval shows value |
| SE-16 | Enable secret scanning and push protection with gh api PATCH or the GitHub Security settings UI. | judgment (bloated) | docs/SECURITY-ENV.md:74-105 | Trim to <=2 sentences; keep only if eval shows value |
| SE-17 | Verify a suspected leaked key with curl to OpenAI/OpenRouter: 401 means dead, 200 means live. | judgment (bloated) | docs/SECURITY-ENV.md:107-128 | Trim to <=2 sentences; keep only if eval shows value |
| SE-18 | The attempt-limit migration caps quiz_attempts at 200 rows per device with an advisory lock and rejects rows over 512 KiB. | restates_code | docs/SECURITY-ENV.md:132; supabase/migrations/20261111000000_attempt_limits.sql:10-40 | Delete as prose; keep only a pointer. Source of truth: supabase/tests/attempt_limits.sql |
| SE-19 | The migration is verified applied as of 2026-11-19 and must not be re-run against production. | judgment (concise) | docs/SECURITY-ENV.md:134; external remote migration state | Keep (irreducible context) |
| SE-20 | Read-only verification is select tgname from pg_trigger where tgname = quiz_attempts_limits. | restates_code | docs/SECURITY-ENV.md:136-142; supabase/migrations/20261111000000_attempt_limits.sql:38-40 | Delete as prose; keep only a pointer. Source of truth: migration trigger name |
| SE-21 | Local verification is supabase start plus psql -f supabase/tests/attempt_limits.sql. | restates_code | docs/SECURITY-ENV.md:144-150; supabase/tests/attempt_limits.sql | Delete as prose; keep only a pointer. Source of truth: supabase/tests/attempt_limits.sql |
| SE-22 | The SQL test inserts 200 rows, rejects the 201st and an oversized payload, rolls back, and prints attempt_limits_ok. | restates_code | docs/SECURITY-ENV.md:152; supabase/tests/attempt_limits.sql | Delete as prose; keep only a pointer. Source of truth: supabase/tests/attempt_limits.sql |
| SE-23 | Two hardening migrations were auto-applied by the Supabase GitHub integration on PR #46; both versions are in schema_migrations, the covering index exists, and enforce_attempt_limits has search_path="". | judgment (concise) | docs/SECURITY-ENV.md:154-161; supabase/migrations/20261119000001_*.sql, 20261119000002_*.sql; remote state external | Keep (irreducible context) |
| SE-24 | A merge to master is a production migration trigger; review migration files in the PR before merging. | judgment (concise) | docs/SECURITY-ENV.md:158 | Keep (irreducible context) |
| SE-25 | The 20261119 migrations pin search_path on enforce_attempt_limits and add a covering index on quiz_attempts(quiz_id). | restates_code | docs/SECURITY-ENV.md:160-161; supabase/migrations/20261119000001_secure_function_search_path.sql; 20261119000002_quiz_attempts_quiz_id_index.sql | Delete as prose; keep only a pointer. Source of truth: migration files |
| SE-26 | RLS stays enabled with no policies on quizzes and quiz_attempts; all access uses the server-only service-role client. | enforceable | docs/SECURITY-ENV.md:163; supabase/migrations/20260815054310_init_quizzes_and_quiz_attempts.sql:51-52; src/lib/supabase-server.ts:1-2 | Add test: supabase/tests/rls_invariant.sql asserting relrowsecurity and zero policies |
| SE-27 | The deployment checklist marks migration/rate-limit/Turnstile/server-only items done and leaves Upstash, Turnstile keys, GitHub scanning, and service-role scoping unchecked. | judgment (bloated) | docs/SECURITY-ENV.md:167-178 | Trim to <=2 sentences; keep only if eval shows value |
| SE-28 | Owner must set the listed Netlify env vars (Upstash, Turnstile, Supabase, site URL, AI keys, Umami). | enforceable | docs/SECURITY-ENV.md:182-193; .env.local.example; src reads DEVICE_COOKIE_SECRET (device-cookie.ts:16) and NEXT_PUBLIC_UMAMI_SCRIPT_URL (layout.tsx:18) which are omitted | Add test: test/env-doc-sync.test.ts comparing process.env names in src to .env.local.example and docs |
| SE-29 | GitHub settings should have secret scanning, push protection, and private vulnerability reporting enabled. | judgment (concise) | docs/SECURITY-ENV.md:195-200; external repo settings | Keep (irreducible context) |
| SE-30 | Prompt injection defense in depth: inert delimiters around untrusted material, strict Zod validation per flow, JSON-only response formats and output-token caps where supported. | restates_code | docs/SECURITY-ENV.md:206-208; src/ai/flows/*.ts; test/chunks-and-schemas.test.ts; test/quiz-validators.test.ts | Delete as prose; keep only a pointer. Source of truth: test/quiz-validators.test.ts + chunks-and-schemas.test.ts |
| SE-31 | AI output is untrusted text; schema validation and output budgets must stay, but injection is not fully preventable. | judgment (concise) | docs/SECURITY-ENV.md:208 | Keep (irreducible context) |
| SE-32 | The server recomputes score and correct flags from selectedIndex/matches, requires total == question count, and rejects duplicate/out-of-range indices or score > total. | enforceable | docs/SECURITY-ENV.md:212; src/lib/save-attempt.ts:49-75,108-130; test/security-hardening.test.ts:123-153 | Already enforced: test -> test/security-hardening.test.ts + save-attempt-guard.test.ts |
| SE-33 | Anonymous generated quizzes have client-supplied question sets, so integrity is internal only; do not treat device history as authoritative or a leaderboard. | judgment (concise) | docs/SECURITY-ENV.md:214; src/app/actions.ts generateQuiz accepts client text | Keep (irreducible context) |

## public/llms.txt

Bytes: 1312 | Lines: 23 | Auto-loaded: no | Claims: 3

| ID | Claim | Class | Evidence | Proposed enforcement |
|---|---|---|---|---|
| LL-01 | Quizify turns notes/documents into AI quizzes with PDF/DOCX upload, formats, difficulty, explanations, summaries. | restates_code | public/llms.txt:1-9; README.md:11-35 | Delete as prose; keep only a pointer. Source of truth: README/implementation |
| LL-02 | Features: six formats, easy/medium/hard, 1-50 questions, explanations, summaries, scoring, dark/light. | restates_code | public/llms.txt:10-17; README.md:17-35; src/components/quiz/quiz-setup.tsx | Delete as prose; keep only a pointer. Source of truth: README/implementation |
| LL-03 | Usage requires at least 100 characters; built with Next.js/TypeScript/Tailwind; documents parsed locally, only text sent, nothing stored. | restates_code | public/llms.txt:18-23; src/components/quiz/quiz-setup.tsx:111; README.md:92-94 | Delete as prose; keep only a pointer. Source of truth: README/implementation |

## .omo/plans/clean-and-test-before-github.md

Bytes: 38105 | Lines: 204 | Auto-loaded: no | Claims: 8

| ID | Claim | Class | Evidence | Proposed enforcement |
|---|---|---|---|---|
| CP-01 | Goal: clean tested repo, gitignore .omo, fix 20 e2e failures, green gates, push four commits. | judgment (bloated) | .omo/plans/clean-and-test-before-github.md:5-11; completed historical plan | Trim to <=2 sentences; keep only if eval shows value |
| CP-02 | Must-have scope: .omo gitignore, 66 e2e tests green, six gates, docs accuracy, 22+8 files committed and pushed. | judgment (bloated) | .omo/plans/clean-and-test-before-github.md:24-30 | Trim to <=2 sentences; keep only if eval shows value |
| CP-03 | Must-not scope: no new unit tests, no Prettier/.nvmrc, no history rewrite, no dependency upgrades, no feature work, no weakened assertions, no committing agent state. | judgment (bloated) | .omo/plans/clean-and-test-before-github.md:32-39 | Trim to <=2 sentences; keep only if eval shows value |
| CP-04 | Verification is agent-executed through six gates and per-task evidence files. | judgment (concise) | .omo/plans/clean-and-test-before-github.md:41-46; package.json:8-17; .github/workflows/ci.yml | Keep (irreducible context) |
| CP-05 | Execution waves and dependency matrix: hygiene, e2e fixes, gates, commit/push; Playwright runs serialized. | judgment (bloated) | .omo/plans/clean-and-test-before-github.md:48-69 | Trim to <=2 sentences; keep only if eval shows value |
| CP-06 | Twelve tasks with exact file targets, QA commands, and acceptance criteria (gitignore, docs, env, diagnosis, fixes, gates, commit, push). | judgment (bloated) | .omo/plans/clean-and-test-before-github.md:71-182 | Trim to <=2 sentences; keep only if eval shows value |
| CP-07 | Final verification wave F1-F4 requires plan compliance, code quality, manual QA, and scope fidelity. | judgment (concise) | .omo/plans/clean-and-test-before-github.md:184-189 | Keep (irreducible context) |
| CP-08 | Commit strategy: four explicit-path commits; no amend/force-push; push origin master last. | judgment (bloated) | .omo/plans/clean-and-test-before-github.md:191-203 | Trim to <=2 sentences; keep only if eval shows value |

## .omo/plans/e2e-suite-speedup.md

Bytes: 17805 | Lines: 130 | Auto-loaded: no | Claims: 8

| ID | Claim | Class | Evidence | Proposed enforcement |
|---|---|---|---|---|
| EP-01 | Goal: cut warm e2e from ~10 min to 30-60s using a production build, 4 workers, fail-fast readiness. | judgment (concise) | .omo/plans/e2e-suite-speedup.md:5-13; completed historical plan | Keep (irreducible context) |
| EP-02 | Scope: add /api/e2e-mock-status, batch helpers, trim counts, update TESTING.md, verify cold/warm. | judgment (bloated) | .omo/plans/e2e-suite-speedup.md:21-37; src/app/api/e2e-mock-status/route.ts; test/e2e/helpers.ts | Trim to <=2 sentences; keep only if eval shows value |
| EP-03 | Guardrails: do not edit playwright.config, count-sensitive tests, production code, unit tests, or add deps; no networkidle. | judgment (bloated) | .omo/plans/e2e-suite-speedup.md:29-37 | Trim to <=2 sentences; keep only if eval shows value |
| EP-04 | Verification strategy is test-after using Playwright/Vitest with evidence under .omo/evidence. | judgment (concise) | .omo/plans/e2e-suite-speedup.md:39-42 | Keep (irreducible context) |
| EP-05 | Parallel waves T1-T5 with a dependency matrix and F1-F4 review wave. | judgment (bloated) | .omo/plans/e2e-suite-speedup.md:44-58 | Trim to <=2 sentences; keep only if eval shows value |
| EP-06 | Five todos with exact acceptance criteria and curl/Playwright QA commands. | judgment (bloated) | .omo/plans/e2e-suite-speedup.md:60-108 | Trim to <=2 sentences; keep only if eval shows value |
| EP-07 | Final review requires compliance, quality, manual QA, and scope fidelity; commit in five conventional commits. | judgment (bloated) | .omo/plans/e2e-suite-speedup.md:110-123 | Trim to <=2 sentences; keep only if eval shows value |
| EP-08 | Success: warm e2e 30-60s, no 100s hangs, 3 green runs, gates clean, TESTING.md accurate. | judgment (concise) | .omo/plans/e2e-suite-speedup.md:125-130 | Keep (irreducible context) |

## .omo/drafts/clean-and-test-before-github.md

Bytes: 9827 | Lines: 139 | Auto-loaded: no | Claims: 5

| ID | Claim | Class | Evidence | Proposed enforcement |
|---|---|---|---|---|
| CD-01 | Frontmatter says intent unclear, review required, plan awaiting approval. | judgment (concise) | .omo/drafts/clean-and-test-before-github.md:1-32 | Keep (irreducible context) |
| CD-02 | Components: repo hygiene, e2e green, gates green, commit/push. | judgment (concise) | .omo/drafts/clean-and-test-before-github.md:36-45 | Keep (irreducible context) |
| CD-03 | Adopted assumptions: clean means gitignore/secrets/docs; everything tested means six gates; 3-4 conventional commits; push; no new tooling or history rewrite. | judgment (bloated) | .omo/drafts/clean-and-test-before-github.md:47-59 | Trim to <=2 sentences; keep only if eval shows value |
| CD-04 | Findings: six gates baseline, 20 e2e failures, git hygiene, pending change themes, doc inconsistencies. | judgment (bloated) | .omo/drafts/clean-and-test-before-github.md:61-101 | Trim to <=2 sentences; keep only if eval shows value |
| CD-05 | Decisions D1-D5: fix e2e, gitignore .omo, 3-4 commits, push, no adjacent scope; approval/review receipts. | judgment (bloated) | .omo/drafts/clean-and-test-before-github.md:103-139 | Trim to <=2 sentences; keep only if eval shows value |

## .omo/drafts/e2e-suite-speedup.md

Bytes: 10472 | Lines: 88 | Auto-loaded: no | Claims: 4

| ID | Claim | Class | Evidence | Proposed enforcement |
|---|---|---|---|---|
| ED-01 | Frontmatter: awaiting approval; approach is verify config, add route, batch helpers, trim counts, update docs, verify. | judgment (concise) | .omo/drafts/e2e-suite-speedup.md:1-21 | Keep (irreducible context) |
| ED-02 | Assumptions: trim accessibility, keep Restart/Cram Sheet at 10, replace sleeps with polls/rAF, keep matching tests. | judgment (bloated) | .omo/drafts/e2e-suite-speedup.md:23-35 | Trim to <=2 sentences; keep only if eval shows value |
| ED-03 | Findings: config target state, missing route, mock clamp 1-8, DB queries scoped, mock stores, mock gates, sleeps. | judgment (bloated) | .omo/drafts/e2e-suite-speedup.md:37-50; src/ai/llm.ts:667-683; src/app/actions.ts | Trim to <=2 sentences; keep only if eval shows value |
| ED-04 | Decisions and scope IN/OUT with exact call-site matrix and commit plan. | judgment (bloated) | .omo/drafts/e2e-suite-speedup.md:52-88 | Trim to <=2 sentences; keep only if eval shows value |

## .omo/evidence/e2e-diagnosis.md

Bytes: 6085 | Lines: 58 | Auto-loaded: no | Claims: 5

| ID | Claim | Class | Evidence | Proposed enforcement |
|---|---|---|---|---|
| EV-01 | Full run 2026-08-16: 66 tests, 20 failed/46 passed, 13.6m. | judgment (concise) | .omo/evidence/e2e-diagnosis.md:3 | Keep (irreducible context) |
| EV-02 | Cluster A shared-page timeouts caused by div[class*=break-all] selector vs <p>; latent Quiz Active heading bug. | judgment (bloated) | .omo/evidence/e2e-diagnosis.md:6-17 | Trim to <=2 sentences; keep only if eval shows value |
| EV-03 | Cluster B focus timeouts because Regenerate/Start Over only render in ScoreCard; Radix tab unmount secondary bug. | judgment (bloated) | .omo/evidence/e2e-diagnosis.md:19-27 | Trim to <=2 sentences; keep only if eval shows value |
| EV-04 | Cluster C nine UI assertions and Cluster D hydration race with root causes/fixes. | judgment (bloated) | .omo/evidence/e2e-diagnosis.md:29-46 | Trim to <=2 sentences; keep only if eval shows value |
| EV-05 | Cluster E history timeouts because New Quiz re-shows completed ScoreCard; click Start Over first; verification order A-E. | judgment (bloated) | .omo/evidence/e2e-diagnosis.md:48-58 | Trim to <=2 sentences; keep only if eval shows value |

## .omo/notepads/e2e-suite-speedup/learnings.md

Bytes: 5207 | Lines: 53 | Auto-loaded: no | Claims: 4

| ID | Claim | Class | Evidence | Proposed enforcement |
|---|---|---|---|---|
| LN-01 | Helper changes: generateQuiz(count), allInnerTexts batching, match semantics preserved. | judgment (bloated) | .omo/notepads/e2e-suite-speedup/learnings.md:9-15; test/e2e/helpers.ts:49-171 | Trim to <=2 sentences; keep only if eval shows value |
| LN-02 | TESTING.md architecture update: production build, readiness probe, workers, ~30-60s warm. | judgment (bloated) | .omo/notepads/e2e-suite-speedup/learnings.md:19-24; TESTING.md:95-110 | Trim to <=2 sentences; keep only if eval shows value |
| LN-03 | Count trimming matrix across five spec files and deterministic sleep replacements. | judgment (bloated) | .omo/notepads/e2e-suite-speedup/learnings.md:28-43 | Trim to <=2 sentences; keep only if eval shows value |
| LN-04 | Correction: undefined passed to a default param becomes 3, so Restart must pass 10; four green runs; linters did not flag shadowing. | judgment (concise) | .omo/notepads/e2e-suite-speedup/learnings.md:47-53 | Keep (irreducible context) |

## .omo/notepads/e2e-suite-speedup/decisions.md

Bytes: 193 | Lines: 7 | Auto-loaded: no | Claims: 1

| ID | Claim | Class | Evidence | Proposed enforcement |
|---|---|---|---|---|
| DN-01 | Auto-scaffolded placeholder; no decisions recorded. | judgment (concise) | .omo/notepads/e2e-suite-speedup/decisions.md:1-7 | Keep (irreducible context) |

## .omo/notepads/e2e-suite-speedup/issues.md

Bytes: 175 | Lines: 7 | Auto-loaded: no | Claims: 1

| ID | Claim | Class | Evidence | Proposed enforcement |
|---|---|---|---|---|
| IN-01 | Auto-scaffolded placeholder; no issues recorded. | judgment (concise) | .omo/notepads/e2e-suite-speedup/issues.md:1-7 | Keep (irreducible context) |

## .omo/notepads/e2e-suite-speedup/problems.md

Bytes: 194 | Lines: 7 | Auto-loaded: no | Claims: 1

| ID | Claim | Class | Evidence | Proposed enforcement |
|---|---|---|---|---|
| PN-01 | Auto-scaffolded placeholder; no problems recorded. | judgment (concise) | .omo/notepads/e2e-suite-speedup/problems.md:1-7 | Keep (irreducible context) |

## benchmarks/opencode-latency/REPORT.md

Bytes: 11627 | Lines: 97 | Auto-loaded: no | Claims: 6

| ID | Claim | Class | Evidence | Proposed enforcement |
|---|---|---|---|---|
| BM-01 | DeepSeek V4.1 Flash with thinking disabled was fastest; app sends no thinking setting and inherits defaults. | judgment (concise) | benchmarks/opencode-latency/REPORT.md:3-5,58 | Keep (irreducible context) |
| BM-02 | Method: commit e14ae72, 90k-char source, 20 MC questions, three parallel calls, two runs per config, sequential configs. | judgment (bloated) | benchmarks/opencode-latency/REPORT.md:7-19 | Trim to <=2 sentences; keep only if eval shows value |
| BM-03 | Results: means 22.24s DeepSeek default, 28.01s Muse, 8.89s DeepSeek non-thinking; reasoning token tables. | judgment (bloated) | benchmarks/opencode-latency/REPORT.md:21-41 | Trim to <=2 sentences; keep only if eval shows value |
| BM-04 | Streaming probes and code findings: timeout body bug fixed locally, reasoning uncontrolled, batching latency waves, no partial results, cancel does not abort, incomplete quizzes accepted, long docs sampled, no CPU bottleneck, output limits. | judgment (bloated) | benchmarks/opencode-latency/REPORT.md:43-65 | Trim to <=2 sentences; keep only if eval shows value |
| BM-05 | Optimization order: keep timeout fix, evaluate non-thinking mode, keep concurrency cap, add progress, per-stage timing, benchmark output caps, telemetry. | judgment (bloated) | benchmarks/opencode-latency/REPORT.md:67-75 | Trim to <=2 sentences; keep only if eval shows value |
| BM-06 | Reproduce via npm run evals and npm test; nothing was committed; verification was 122 unit tests plus gates. | judgment (concise) | benchmarks/opencode-latency/REPORT.md:85-97 | Keep (irreducible context) |

