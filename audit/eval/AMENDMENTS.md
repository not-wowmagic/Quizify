# Amendments to the pre-registration

Recorded before the first worker run. Any change after that would invalidate the study.

## A1. Judge model

`openai/gpt-5.5` is unavailable: every call returns `Token refresh failed: 401` (verified
with a direct `opencode run --model openai/gpt-5.5`). The only other authenticated provider
is `opencode-go`. Judge is therefore `opencode-go/kimi-k3.1-pro`, a different model family
from the worker (`opencode-go/deepseek-v4.1-flash`), with `opencode-go/glm-5.3` as fallback.
The judge still runs in its own private home, sees only blinded input, and is not the worker
model. Limitation recorded: judge and worker share an account provider.

## A2. `.omo` is absent from every condition

`.omo/` is gitignored and is not part of the base commit, so no clean worktree contains it.
Condition A therefore cannot include the historical plans, and B/C have nothing to delete.
This matches a fresh clone: the plans never reach an agent unless it is run in the author's
dirty checkout. The manifest keeps the `.omo` deletion entries as no-ops for clarity.

## A3. Base commit includes codification

The base commit `73c4fae` contains the tests and lints produced by the enforcement pass, and
the pruned tracked docs. Condition A restores the pre-prune tracked docs and the pre-prune
AGENTS.md from snapshots, so the only difference between conditions remains text. This is
intentional: the codification is a constant, and the study measures the remaining prose.

## A4. Probe scope

T1 and T2 probes are independent of the worker's own tests: they import the expected API and
assert behaviour. `typecheck` is a shared gate in both tasks. Probe pass rate is reported but
does not enter the rubric score, per the pre-registration.

## A5. Probe corrections before counting replicates

Two T1 probe assertions were over-constrained and failed a correct implementation:
(1) heading escaping required `\#\#` while `\##` is valid Markdown and prevents the
heading; (2) the export handler was required to be a `case` in `quiz-runner.tsx` while the
real handler lives in `quiz-client.tsx` and used `if (format === 'markdown')`. The probes now
accept both equivalent forms. The C/T1/rep1 artifacts were re-evaluated with the corrected
probes, without a new worker sample, and the correction is recorded in `probes.json.note`.
No task prompt or rubric changed.

## A6. `npm test` probe added after the counted runs

Recorded 2026-12-11, after all 18 counted runs and before any later run. The probe suite
gains a shared `npm-test` probe (`npm test`, the repository's full suite), inherited by every
task spec through `probes/shared.probes.json`. The 18 counted runs are not re-run or
re-scored: their `probes.json` has no `npm-test` entry, and `decide.mjs` records
`npmTestPassed: null` for them. The pre-registered decision rule is unchanged; the new probe
adds one more entry to the existing probe pass rate, which the rule already reads, and
`decide.mjs` lists runs whose `npm-test` failed. A red suite does not set the `catastrophic`
gate: the pre-registration defines that by status, a zero rubric criterion and typecheck,
and adding a new gate after the runs would change the rule.

Caveat for future runs on the locked base `73c4fae`: the base `test/env-contract.test.ts`
walks `docs/` without an `existsSync` guard. Condition C deletes `docs/`, so `npm test` fails
in C only; B keeps `docs/` and its suite stays green (verified by re-running B and C on the
base: 226/226 in B, 225/226 in C). That is why two condition C runs ended with the suite red.
For future runs on `73c4fae` this creates a one-sided probe-rate bias: C loses one probe for a
reason unrelated to the text under test, which is enough to satisfy the `probe(A) >=
probe(C)` tiebreak by itself. Re-base later runs on a tree that carries the guard (this branch
does) or exclude `npm-test` from the probe rate when the base is `73c4fae`.


