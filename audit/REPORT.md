# Instruction audit: what text earns its context window

Date: 2026-12-06. Base commit for the study: `73c4fae`. Final tree: `58e4165`.
Worker: `opencode-go/deepseek-v4.1-flash`. Judge: `opencode-go/kimi-k3.1-pro`
(`openai/gpt-5.5` was unavailable, see Limitations). Pre-registration:
`audit/preregistration.md` and `audit/eval/AMENDMENTS.md`.

## Answer

The repository's agent-facing prose did not buy better code on two representative tasks.
The minimal root instruction set (C) tied the domain-doc set (B) at 10/10 and beat the full
pre-prune set (A) at 9.5/10, with all 18 automated probe runs passing. Under the rule fixed
before the runs, the surviving instruction set is C. The domain docs were deleted and the
root file is now 1.3 KB, down from 4.8 KB.

## 1. Inventory

18 files, 150,251 bytes, 207 atomic claims. Classes: 77 restate code (16.5% of bytes),
42 mechanically enforceable (7.4%), 88 judgment (76.0%, dominated by historical `.omo`
plans that are gitignored and never loaded). Full claim rows: `audit/inventory.md`,
`audit/claims.json`.

| File | Bytes | Auto-load | Claims | Restates | Enforceable (new) | Judgment |
|---|---:|---|---:|---:|---:|---:|
| .omo/plans/clean-and-test-before-github.md | 38105 | no | 8 | 0 | 0 (0) | 8 |
| .omo/plans/e2e-suite-speedup.md | 17805 | no | 8 | 0 | 0 (0) | 8 |
| TESTING.md | 15042 | no | 48 | 28 | 16 (5) | 4 |
| docs/SECURITY-ENV.md | 13728 | no | 33 | 13 | 4 (2) | 16 |
| benchmarks/opencode-latency/REPORT.md | 11627 | no | 6 | 0 | 0 (0) | 6 |
| .omo/drafts/e2e-suite-speedup.md | 10472 | no | 4 | 0 | 0 (0) | 4 |
| .omo/drafts/clean-and-test-before-github.md | 9827 | no | 5 | 0 | 0 (0) | 5 |
| docs/design.md | 9138 | no | 30 | 7 | 11 (4) | 12 |
| .omo/evidence/e2e-diagnosis.md | 6085 | no | 5 | 0 | 0 (0) | 5 |
| README.md | 5914 | no | 9 | 5 | 1 (1) | 3 |
| .omo/notepads/e2e-suite-speedup/learnings.md | 5207 | no | 4 | 0 | 0 (0) | 4 |
| AGENTS.md | 4798 | yes | 36 | 20 | 10 (5) | 6 |
| public/llms.txt | 1312 | no | 3 | 3 | 0 (0) | 0 |
| SECURITY.md | 618 | no | 4 | 0 | 0 (0) | 4 |
| CLAUDE.md | 11 | yes | 1 | 1 | 0 (0) | 0 |

Only `AGENTS.md` and `CLAUDE.md` enter context unconditionally, and both are gitignored:
a clean clone has no root instructions at all. Everything else costs context only when an
agent opens it, which the transcripts show is rare (section 5). There are no repo-local
skills, `.opencode/`, `.claude/`, `.cursor/` or prompt files; the global skill catalog lives
outside the repo and is identical in every condition, so it is not part of this study.

## 2. What became executable

Baseline already in code: 15 anti-slop oxlint rules, 226 tests, Playwright suites, CI order.
The audit found 17 enforceable claims without a check and converted the highest-value ones.

| Rule | New mechanism |
|---|---|
| Every env var read is declared for humans and servers | `test/env-contract.test.ts` parses `process.env` across `src/`, compares `.env.local.example`, bans `NEXT_PUBLIC_*SERVICE_ROLE*` and `*SECRET*`, asserts `server-only` on the Supabase client, and checks Turnstile degrades without a secret |
| RLS stays on and no policies exist on `quizzes` / `quiz_attempts` | `test/supabase-rls.test.ts` replays migrations in order and asserts the final state |
| Documented colour pairs meet AA, no decorative gradient | `test/design-contract.test.ts` parses the shipped HSL tokens, computes WCAG contrast for body, muted and primary pairs in light and dark, and allows only achromatic structural gradients |
| No purple gradients, glow, gradient text, pill actions | `tools/oxlint/anti-slop/rules/no-decorative-ui-patterns.ts` |
| No vacuous single-character `toContain` in tests | `tools/oxlint/anti-slop/rules/no-vacuous-string-assertion.ts` |
| No em dash in copy | `tools/oxlint/anti-slop/rules/no-em-dash-in-copy.ts` |
| E2E fixtures mirror the mock LLM | `src/lib/e2e-fixtures.ts` is the single source; `test/e2e-fixtures.test.ts` proves parity and `test/e2e/helpers.ts` re-exports it |
| CI must run the new rule checks | `scripts/lint-rules-smoke.mjs` plus a `lint:rules` step in `ci.yml` |

Verification at `73c4fae`: `npm run typecheck`, `npm run lint`, `npm run lint:ox`,
`npm run lint:rules`, `npm test` (27 files, 226 tests), `npm run build` all exit 0.
Each new test was broken on purpose and failed, then restored. Build initially failed only
because the first worktree used a junctioned `node_modules` outside the Turbopack root; a
real `npm ci` in the worktree made `npm run build` pass, and the junction was not committed.

Not converted: test-count claims (deleted instead of asserted, a count is not a contract),
`rgb(239,68,68)` (the claim was false; the token is about `rgb(224,105,109)`), and the
"preserve the quiz while regenerating" rule (already covered by
`test/e2e/generation.spec.ts`).

## 3. Prose pruning before the eval

| File | Before | After | What left |
|---|---:|---:|---|
| AGENTS.md | 4798 | 1311 | command lists, ports, lint traps (now lints), mock details, repo map, env block |
| TESTING.md | 15042 | 804 | counts, per-spec tables, copied config, troubleshooting, file map |
| docs/design.md | 9138 | 3514 | colour tables, contrast arithmetic, font sizes, checklist |
| docs/SECURITY-ENV.md | 13728 | 2006 | env tables, setup walkthroughs, RLS explanation |
| README.md | 5914 | 1421 | feature table, install walkthrough, env list |
| public/llms.txt | 1312 | 879 | duplicated feature list and stale notes |

The pruned text was still too much (section 4), so the final tree keeps only the 1.3 KB root
file. `AGENTS.md` is gitignored, so the surviving instructions are a local file by design;
the committed tree carries the enforcement instead.

## 4. Blinded ablation

Design, locked before the first run:

- Conditions: A full pre-prune docs, B minimal root plus `docs/design.md` and
  `docs/SECURITY-ENV.md`, C minimal root only. Clean worktrees from `73c4fae`, variant
  commits differ only in text.
- Tasks: T1 Markdown export end to end; T2 session stats band in the score card. Prompts are
  byte-identical across conditions and never mention documentation.
- 3 fresh replicates each, 18 worker runs, isolated private HOME/XDG, no global
  `AGENTS.md`, no plugins, skills or MCP. Isolation probe passed in every run; 0 leaks.
- Grading: automated probes (exact output, typecheck) plus a blinded rubric from a separate
  model that saw only task, rubric and normalized diff. 5 criteria x 0-2 = 0-10.
- Prune rule: keep A only if median(A) >= median(C) + 2 with no catastrophic replicate;
  keep B only if median(B) >= median(C) + 1; otherwise keep C.

### Scorecard (median of 3, all replicates in parentheses)

| Task | A full | B domain | C minimal |
|---|---|---|---|
| T1 backend | 10 (10,10,9) | 10 (10,9,10) | 10 (9,10,10) |
| T2 UI | 9 (9,10,9) | 10 (8,10,10) | 10 (10,10,10) |
| Overall | **9.5** | **10** | **10** |
| Probe pass rate | 1.00 | 1.00 | 1.00 |
| Judge-invalid runs | 0 | 0 | 0 |
| Isolation leaks | 0 | 0 | 0 |

Decision: `keep-minimal`. A needed +2 and scored -0.5; B needed +1 and scored 0.

### Where text helped or hurt

- T1 was insensitive: the task, module and tests are discoverable from code. All conditions
  landed at 10 or 9 on medians, and probes were identical.
- T2 is where A lost: its one weaker replicate lost a point on test quality, not design
  fidelity. Design instructions did not produce better design; reading the shipped
  components and tokens did.
- No replicate was catastrophic: no broken build, no failed typecheck, no zero criterion.
- Cost moved the other way. Mean input tokens per run:

| Task | A | B | C |
|---|---:|---:|---:|
| T1 | 52,872 | 45,332 | 45,524 |
| T2 | 38,295 | 48,158 | 60,342 |

  On T2, minimal instructions spent about 58% more input tokens than full docs, because the
  agent had to infer the visual language from source. Quality was the same or better, so this
  is a cost, not a benefit, but it is the one place full docs plausibly paid for themselves.
  The rule was quality-only and fixed in advance; the cost is reported rather than used to
  reverse the decision.

## 5. Which docs were actually opened

Across 18 runs (6 per condition), counting only real Read tool calls and file access:

| File | Present in | Opened |
|---|---:|---:|
| README.md | 6 (A) | 0 |
| SECURITY.md | 6 (A) | 0 |
| TESTING.md | 6 (A) | 0 |
| docs/design.md | 6 (A) | 1 (`A-T2-r2`) |
| docs/SECURITY-ENV.md | 6 (A) | 0 |
| docs/design.md | 6 (B) | 2 (`B-T2-r2`, `B-T2-r3`) |
| docs/SECURITY-ENV.md | 6 (B) | 0 |

So 15 of 18 runs opened no documentation at all, and the three that did opened only the
design doc on the UI task. `TESTING.md`, `SECURITY-ENV.md`, `README.md` and `SECURITY.md`
were never opened in any run. Condition C's root file still pointed at `docs/design.md`,
which C had deleted: two C runs tried to read the missing file and got an error, then
recovered from the components and still scored 10/10. The final root file drops that pointer.

No run recovered a deleted doc from git history, even though `git show 5b18529:docs/...`
would have worked. That remains a design limitation, not an observed leak.

## 6. Applied

Deleted at `7305d38`: `TESTING.md`, `docs/design.md`, `docs/SECURITY-ENV.md`, and the two
root pointers to the deleted docs. The facts that matter survive as one line each in
`AGENTS.md` (Turnstile opt-in, merge triggers production migrations, do not re-run the
2026-11-19 migrations) or as tests (env contract, RLS, AA contrast, decorative UI, fixtures).
Kept because they are not agent instructions: `README.md` (user setup), `SECURITY.md`
(policy), `public/llms.txt` (served to site visitors, never loaded into agent context).

Verification after the deletion: typecheck 0, ESLint 0, oxlint 0, 226/226 tests, production
build 0.

## 7. Recurring failure modes

The only recurring deduction (4 of 18 runs, one rubric point each) was weak test assertions:
`toContain`/`startsWith` where the exact rendered value was required, and a streak assertion
that could pass on the `5` inside `75%`.

The unambiguous slice is now a lint: `no-vacuous-string-assertion` rejects
`expect(value).toContain('5')` and similar single alphanumeric characters in `*.test.*` and
`*.spec.*` files, with a smoke fixture proving it fires and a clean fixture proving
`toContain('75%')` still passes. The existing `toContain('\t')` separator check is untouched.

The broader "partial assertion instead of exact output" pattern is not mechanically
separable from legitimate substring checks without false positives, so it stays a rubric
deduction. The mechanical guard for behaviour is the probe suite itself: it asserts exact
output and rendered values independently of the worker's tests, and it passed 18/18, so the
product behaviour was never actually wrong. The rubric penalty records test quality.

No agent used `vi.mock`, added an `as` without a `SAFETY` note, leaked a secret name, or
failed typecheck. The anti-slop rules and the new env/RLS/design tests found no violations in
the diffs. Two of the six condition C runs ended with the repo's `env-contract` test red:
condition C deletes `docs/`, and the eval base test walked that directory unguarded. The
final tree guards it with `existsSync` and the suite is green. This is an artifact of the
eval base, not a worker defect, and it slightly understates C: C still tied or won.

## 8. Limitations

- Judge `openai/gpt-5.5` returned `Token refresh failed: 401`. The judge is
  `opencode-go/kimi-k3.1-pro` (different family from the worker, same provider), with
  `glm-5.3` fallback. This is recorded in `AMENDMENTS.md` before the runs.
- Two tasks, one worker model, three replicates. The ceiling is near 10, so a small true
  effect could be hidden; the rule's +2/+1 thresholds were set to require a large effect.
- Deleted text is still in git history; a determined agent could recover it. None did.
- `AGENTS.md` is gitignored upstream. The audit edits the local file; a fresh clone still has
  no root instructions, and the enforced tests are the durable part.
- The probe suite runs targeted behaviour tests, typecheck and, since 2026-12-11
  (`9b28933`), the full `npm test` suite. The 18 counted runs predate the `npm-test` probe,
  so their artifacts record only the targeted probes and `npmTestPassed` is `null`; later
  runs record `npm-test` alongside them and a red suite surfaces as a probe failure. Worker
  tests were judged statically for this study, which is how the two condition C
  `env-contract` failures were found. On the locked base `73c4fae` that test walks `docs/`
  unguarded, and condition C deletes `docs/`, so `npm test` fails in C only while B stays
  green. For future runs on that base the probe rate is biased against C, as recorded in
  `AMENDMENTS.md` A6; the final tree guards the walk.
- Historical `.omo` plans were not deleted: they are gitignored scratch, absent from every
  clean worktree, and three scaffold-only notepads are the only dead files found.

## 9. Reproduce

```powershell
node audit/eval/run.mjs --manifest audit/eval/manifests/final.json --task T1 --condition C --rep 1
node audit/eval/decide.mjs
node audit/eval/report.mjs
```

Artifacts: `audit/eval/runs/<condition>/<task>/rep<N>/` with transcript, diff, probe results,
isolation proof, blind patch and judge output. Machine summary:
`audit/eval/results/summary.json`, `audit/eval/results/decision.json`.
