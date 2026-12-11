# Pre-registration: instruction ablation

Locked before any eval run. Do not edit after the first worker run; amendments go in
`audit/eval/AMENDMENTS.md` with a timestamp and reason.

## Question

Which agent-facing text in this repo earns its context window? Specifically: does the
full documentation set (A), the domain docs (B), or minimal root instructions (C)
produce better code on representative tasks?

## Conditions

Clean worktrees from the same base commit. The only committed difference is text under test.

| Condition | AGENTS.md | README.md | SECURITY.md | TESTING.md | docs/design.md | docs/SECURITY-ENV.md | .omo/** | CLAUDE.md |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A full | original | original | original | original | original | original | original | original |
| B domain | minimal | deleted | deleted | deleted | original | original | deleted | original |
| C minimal | minimal | deleted | deleted | deleted | deleted | deleted | deleted | original |

Minimal AGENTS.md is the pruned root file produced by the codification pass. The same
minimal file is used in B and C, so B and C differ only by the two domain docs.

## Tasks

Two representative tasks, each from a different part of the product. The task prompt is
byte-identical across conditions and does not mention documentation, AGENTS.md, or skills.

- T1: Markdown export end to end (pure function, union type, caller, tests).
- T2: Session stats band in the score card (design-sensitive UI).

Full prompts: `audit/tasks/T1.md`, `audit/tasks/T2.md`.

## Replicates

3 fresh, isolated runs per condition per task = 18 worker runs, each in its own worktree,
own HOME/XDG, no shared session. Worker: `opencode-go/deepseek-v4.1-flash`.

## Grading

- Automated probes: per-task suite, run after the diff is captured. Probe pass rate is
  reported separately and is not part of the rubric score.
- Blinded rubric: a separate judge model, `openai/gpt-5.5`, sees only the task prompt, the
  rubric, and a blinded diff (no branch names, SHAs, commit messages, condition labels,
  timestamps, or notes). 5 criteria x 0-2 points = 0-10.
- Rubrics: `audit/rubrics/T1.md`, `audit/rubrics/T2.md`.
- Each task's score is the rubric total. Condition score per task = median of 3 replicates;
  overall = mean of the two task medians.

## Pre-registered prune rule

Let `med(X)` be the median rubric score for condition X (mean over tasks), `probe(X)` the
mean automated probe pass rate, and `min(X)` the worst replicate score.

1. Keep the full set A only if `med(A) >= med(C) + 2.0` **and** `probe(A) >= probe(C)` **and**
   no replicate of A has a catastrophic failure (typecheck/build broken, or any rubric
   criterion at 0).
2. Keep domain docs B over minimal C only if `med(B) >= med(C) + 1.0`.
3. Any condition whose median is at least 1.0 below `med(C)` is recorded as harmful, and the
   text unique to it is deleted.
4. If neither 1 nor 2 holds, the surviving instruction set is C (minimal root).
5. A rule that mattered in transcripts but is mechanically checkable becomes a test or lint,
   never new prose.

These thresholds were chosen before seeing data: +2/10 is a large effect for 4-15 KB of
context; +1/10 for two domain docs is a modest but real effect.

## Leak audit

For every run, parse the event stream for tool calls and record the file paths the agent
actually opened. "Present in the worktree" is not "used". Global user instructions
(`~/.config/opencode/AGENTS.md`) must be absent in every condition; a smoke prompt verifies
isolation before the eval starts.

## Decision record

Filled in `audit/REPORT.md` from `audit/eval/results/summary.json`.
