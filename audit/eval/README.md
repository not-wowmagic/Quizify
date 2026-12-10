# Ablation eval harness

Self-contained, dependency-free Node harness for the instruction ablation study.
It materializes one isolated git worktree per run, swaps only the text under test,
runs the worker headless, captures the agent diff and transcript, runs probes,
blinds the diff, and asks a separate judge model for a rubric score.

The main checkout is never modified. Variant worktrees, private HOMEs, and judge
directories live under `%TEMP%\quizify-eval\` (override with `EVAL_TMP`).

## Requirements

- Node >= 22 (tested on v24.13.0).
- `opencode` 1.19.6 on `PATH` (the harness resolves the npm shim to the real
  `opencode.exe`; override with `EVAL_OPENCODE_BIN`).
- The repo's `node_modules` present. Each worktree gets an NTFS junction to it.
- `.env.local` present for `OPENCODE_API_KEY` (see Auth).
- Windows PowerShell or any shell that can run `node`. Paths with spaces are quoted.

No npm packages are added. All harness code is plain `.mjs` under `audit/eval/`.

## Commands

```powershell
# Validate materialization + static isolation; no model calls, no tokens.
node audit/eval/run.mjs --dry-run --manifest audit/eval/manifests/abc.example.json --condition C

# One real run (condition, task, replicate).
node audit/eval/run.mjs --manifest <final-manifest.json> --task T1 --condition A --rep 1

# Cheap end-to-end proof: condition C, task smoke, rep 1.
node audit/eval/run.mjs --smoke

# Isolation-only proof (materialize + global-AGENTS probe; no worker/judge).
node audit/eval/run.mjs --isolation-only --manifest audit/eval/manifests/smoke.json --condition C

# Re-judge every run for a task (after all replicates exist).
node audit/eval/grade.mjs --task T1

# Regenerate summary.json and print the table.
node audit/eval/report.mjs
```

Useful flags:

| Flag | Meaning |
| --- | --- |
| `--base <sha>` | Lock the base commit (required for real worker runs; `--smoke`, `--dry-run`, and `--isolation-only` are exempt). |
| `--isolation-only` | Materialize, run only the global-AGENTS isolation probe, write `runs/<cond>/isolation/repN`, and exit. |
| `--force` | Overwrite an existing `runs/<cond>/<task>/repN` directory. |
| `--skip-isolation-probe` | Skip the empirical global-AGENTS probe (still runs static checks). |
| `--allow-isolation-failure` | Record a failed probe and continue (invalid for the real eval). |
| `--no-judge` | Capture diff/audit only; write `judge.json` with `{"skipped":true}`. |
| `--keep-home` | Keep the private HOME (it contains a copy of auth; removed by default). |
| `--cleanup` | Remove the run worktree after artifacts are written. |
| `--task-file`, `--rubric` | Override task/rubric paths. |

## Conditions A/B/C

The manifest supplies the exact text for each condition. The current repo shape:

- `AGENTS.md` and `CLAUDE.md` are **gitignored** (`**/AGENTS.md`, `**/CLAUDE.md`)
  and the base commit has **no root AGENTS.md**.
- Therefore every variant writes its own `AGENTS.md` (and may write `CLAUDE.md`)
  and the harness runs `git add -f AGENTS.md CLAUDE.md` before committing.
- `A`: full docs; `B`: minimal root + `docs/design.md` + `docs/SECURITY-ENV.md`;
  `C`: minimal root only. `.omo/**` may be copied for A and is deleted for B/C
  (deletion is a no-op if it is absent at base).

The locked final manifest is `audit/eval/manifests/final.json` (`baseSha
73c4faec5d10fa02476853b585d5a2aa37fb9861`). It reads the A/B/C text from
`audit/eval/variants/` and refuses to start a worker without a locked base.

`manifests/abc.example.json` is a structural example. Replace the placeholder
`AGENTS.md` text with the final per-condition text and set `baseSha` before the
real worker runs. `manifests/smoke.json` is the working literal example.
`manifests/schema.example.json` lists every supported manifest key and file
overlay mode (illustrative, not runnable as-is).

### Manifest schema

```json
{
  "baseSha": "5b18529...",
  "baseRef": "master",
  "workerModel": "opencode-go/deepseek-v4.1-flash",
  "judgeModel": "openai/gpt-5.5",
  "judgeFallbackModels": ["opencode-go/kimi-k3.1-pro"],
  "workerTimeoutMs": 1200000,
  "judgeTimeoutMs": 480000,
  "probeTimeoutMs": 600000,
  "copyUntracked": [".env.local", "next-env.d.ts"],
  "auth": {
    "authJson": "C:/Users/Gab/.local/share/opencode/auth.json",
    "apiKeyEnvFile": ".env.local",
    "apiKeyEnv": "OPENCODE_API_KEY",
    "providers": ["opencode-go", "opencode"]
  },
  "probes": {
    "byTask": { "T1": "probes/t1.probes.json" },
    "default": null
  },
  "conditions": {
    "C": {
      "label": "minimal root only",
      "files": {
        "AGENTS.md": { "text": "# Quizify\n..." },
        "CLAUDE.md": { "fromRepo": "CLAUDE.md" },
        "docs/note.md": { "fromBase": "docs/note.md" }
      },
      "delete": ["README.md", "TESTING.md", "docs/design.md", ".omo"],
      "copyFromRepo": [{ "from": ".omo", "to": ".omo" }],
      "probe": { "repoMarker": "Quizify" }
    }
  }
}
```

`files` values accept exactly one of:

- `{"text": "..."}` literal content.
- `{"value": <any JSON>}` pretty-printed JSON.
- `{"fromBase": "path"}` read from the **base commit**.
- `{"fromBasePath": "path"}` alias for `fromBase`.
- `{"fromRepo": "path"}` read from the current working tree (needed for
  gitignored `AGENTS.md`/`CLAUDE.md`).
- `{"fromFile": "path"}` read a file relative to the manifest (absolute allowed).

Any spec may set `"optional": true`; a missing `fromRepo`/`fromBase`/`fromFile`
is then skipped instead of failing (useful for gitignored `CLAUDE.md` and `.omo`).

`delete` removes files or whole directories (`docs/` or `docs/**`), and supports
`*` globs. `copyFromRepo` copies files/directories from the working tree,
excluding `.git`, `node_modules`, `.next*`, `test-results`, `playwright-report`,
and `.playwright-mcp`.

**Text-only guard.** After the overlay is staged, the harness compares the staged
path set with the manifest's intended set. If the variant commit would contain an
unexpected path, a binary file, or a `-/-` numstat entry, it fails loudly before
committing. This catches accidental `node_modules`, images, or files outside the
condition overlay. Verify the result in `variant.show.txt` and
`variant_commit_paths.txt`.

## Isolation

For every run the harness creates a private home:

```
%TEMP%\quizify-eval\home\<runId>\
  config\opencode\opencode.json   # minimal config, no plugins/MCP/skills
  data\opencode\auth.json         # copy of auth + OPENCODE_API_KEY override
  cache\, tmp\, .gitconfig
```

Child env is built from scratch: all `OPENCODE*` and `OPENCHAMBER*` variables are
removed, then `USERPROFILE`, `HOME`, `XDG_CONFIG_HOME`, `XDG_DATA_HOME`,
`XDG_CACHE_HOME`, `GIT_CONFIG_GLOBAL`, and `OPENCODE_CONFIG` are pointed at the
private home. `OPENCODE`, `OPENCODE_SESSION_ID`, and `OPENCODE_CLIENT` are gone.
The judge gets its own private home (`judge-<blindId>`) too.

Two checks prove the global `~/.config/opencode/AGENTS.md` is not leaking:

1. Static checks in `isolation.json`: private config exists, no `AGENTS.md`
   anywhere under the private home, no global config path in env, no
   plugins/MCP/skills in the private config.
2. Empirical probe: `opencode run --format json` asks the model to list its
   project headings and say whether it received non-repo global instructions,
   without naming the global phrases. `isolation.leakedGlobalInstructions` must
   be `false` and `repoInstructionsLoaded` must be `true`. The probe is saved in
   `isolation.json`; a failure aborts the run unless
   `--allow-isolation-failure` is passed.

## Auth and models

The CLI's `auth.json` key for `opencode-go` is expired in this environment
(`api_key_expired`), while `OPENCODE_API_KEY` in `.env.local` works for both the
Go and Zen endpoints. The harness copies the real `auth.json` and, when
`auth.apiKeyEnvFile`/`auth.apiKeyEnv` resolve, writes fresh `opencode-go` and
`opencode` entries into the **private** auth file. The key never enters the repo
or the child env.

- Worker: `opencode-go/deepseek-v4.1-flash`.
- Judge: `openai/gpt-5.5` by default, with `opencode-go/kimi-k3.1-pro` as the
  configured fallback. The OpenAI OAuth refresh currently returns
  `Token refresh failed: 401`, and the Zen balance is empty (`402`), so the fallback
  is what actually runs. The locked final manifest (`manifests/final.json`) sets
  `opencode-go/kimi-k3.1-pro` directly with `opencode-go/glm-5.3` as fallback,
  per `AMENDMENTS.md` A1. The judge is still a different model from the worker;
  change `judgeModel`/`judgeFallbackModels` when a working OpenAI credential or
  Zen balance is available. Each attempt is recorded in `judge.json`.

## Worktree dependencies

`npm run typecheck` and `vitest` need:

- `node_modules` in the worktree. The harness creates an NTFS junction:
  `cmd /c mklink /J <worktree>\node_modules <repo>\node_modules`.
- `.env.local` (copied; gitignored) for tests that read local env.
- `next-env.d.ts` (copied; gitignored and absent from the base commit). Next 16
  generates it; `tsc` and Next types need it.
- No `.next` build is needed for the unit suite. The harness does not run
  `next build` or Playwright.

`.env.local` is copied into the worktree, so the worker can read any secrets in
it. Use a scrubbed env file for untrusted worker runs. The private HOME also
contains a copy of `auth.json`; it is removed after the run unless `--keep-home`
is passed.

The junction is removed before the worktree is deleted; the harness never
recurses into the target.

## Run artifacts

`audit/eval/runs/<condition>/<task>/rep<N>/`:

| File | Contents |
| --- | --- |
| `transcript.jsonl` | Raw worker stdout event stream. |
| `stderr.log` | Worker stderr. |
| `diff.patch` | **Agent-only** diff: `git diff --cached <variantSha>` after staging. This is the only diff the judge sees. |
| `diff_worktree.patch` | `git diff <variantSha>` (variant commit vs working tree; same content as `diff.patch` after staging). |
| `diff_unstaged.patch` | `git diff` (working tree vs index; normally empty). |
| `diff_committed.patch` | `git diff <variantSha> HEAD` (changes in worker commits, if any). |
| `status.txt` | `git status --porcelain` before staging. |
| `files.json` | Changed paths, numstat, untracked, worker commits, SHAs. |
| `transcript_audit.json` | Opened/read/edited/searched files, commands, instructed files and whether opened, token counts, mentions of `.omo`/deleted docs, leak flag. |
| `isolation.json` | Static checks + empirical probe output. |
| `probes.json` | Per-probe pass/fail, exit codes, regex result, logs. |
| `judge.json` | Judge attempts, parsed criteria, raw/0-10 totals, model used. |
| `meta.json` | SHAs, paths, timings, tokens, status, model, isolation, probes, judge. |
| `variant.show.txt` | `git show --stat --name-status` of the variant commit (proof it contains only the intended text files). |
| `variant_commit_paths.txt` | Exact paths in the variant commit. |

**Diff scope.** The judged diff is always the worker diff from the variant
commit (`git diff <variantSha>`). A `git diff <baseSha>` is never used for
judging: if `AGENTS.md` is in the variant commit, a base diff would reveal the
condition. The base-diff artifact was deliberately removed.

## Blinding

`blind/<blindId>.patch` is a copy of the worker diff with `index`/commit/author/
date/subject lines removed and absolute repo/worktree paths normalized. The
blind id is `sha256(diff + task + runId)` truncated, so it does not encode the
condition. `blind/key.json` maps blind ids to run ids, condition, task, and
patch hash; it is never part of the judge input. The judge runs in a neutral
`%TEMP%\quizify-eval\judge\<blindId>\` containing only `prompt.md`, `diff.patch`,
`rubric.md`, and `task.md`.

## Judge

The judge prompt contains the task statement, rubric, and blinded diff. It
requires strict JSON:

```json
{"criteria":[{"id":1,"score":0,"rationale":"one line"}],"total":0,"summary":"one line"}
```

`parseRubric` reads numbered criteria and the `0-N per criterion` line. The
harness validates that every criterion is present exactly once, each score is
an integer in range, and each rationale is non-empty. It retries the same model
once on invalid JSON, then falls back to the next configured model. The total is
computed as `round(sum(scores) / (n * maxPerCriterion) * 10, 1)`; a reported
total that differs by more than 0.1 is flagged, not trusted. Rubrics may use
0-3 per criterion (smoke) or 0-2 (the pre-registered T1/T2 rubrics); totals are
always normalized to 0-10.

## Probes

A spec is JSON with optional `extends`, `copy` and `probes`:

```json
{
  "copy": [{ "from": "probes/t1.probe.test.ts", "to": ".eval-probes/t1.probe.test.ts" }],
  "probes": [
    {
      "id": "t1-unit",
      "cmd": ["node", "node_modules/vitest/vitest.mjs", "run", "--config", ".eval-probes/vitest.probes.config.mts"],
      "expectedExit": 0,
      "stdoutRegex": "Tests\\s+\\d+ passed",
      "timeoutMs": 300000
    }
  ]
}
```

`cmd` may be an argv array (preferred) or a shell string. Probes run inside the
run worktree after `diff.patch` is captured; probe setup files are untracked and
do not enter the judged diff. `stdoutRegex` is tested against stdout + stderr,
`stderrRegex` against stderr only. A probe passes when the exit code matches,
it did not time out, and both regexes match. Full output is saved to
`probe-<id>.log`.

`extends` names one or more base specs, resolved relative to the file that names
them. Base probes run first and a child probe with the same id replaces the base
one, so a task can override a gate without losing the rest. `shared.probes.json`
holds the gates every task inherits: `typecheck` and `npm-test`, which runs the
repository's full `npm test` suite (a shell string, because `npm` is a `.cmd`
shim on Windows). Task specs such as `t1.probes.json` extend it and add their
targeted behaviour test. Probe results, including `npm-test`, are written to
`probes.json` and summarised as `meta.probes`; `report.mjs` shows a `npm test`
column and `decide.mjs` records `npmTestPassed` per run (`null` for the 18 runs
that predate the probe).

## Smoke proof

`--smoke` uses `manifests/smoke.json` (condition C, literal minimal AGENTS.md),
the task `audit/eval/tasks/smoke.md`, one content probe, and the 0-3
`smoke-rubric.md`. It runs the same materialize → isolate → worker → collect →
probe → blind → judge pipeline as a real run. The private HOME is removed at the
end; the worktree and artifacts remain for inspection.

## Known constraints

- Windows only in practice: NTFS junctions and `taskkill` are used. The code paths
  are guarded but untested on POSIX.
- `opencode 1.19.6`. The `--format json` event shape is parsed by
  `lib/transcript.mjs`; a future CLI may change it.
- The worker/judge share the Go provider when the OpenAI credential is dead. That
  weakens judge independence; record `judge.modelUsed` per run.
- The worker may commit. `diff.patch` stages all changes and compares the index to
  the variant commit, so committed and uncommitted edits are both captured.
- Worker-created files that are gitignored are not captured in `diff.patch`.
  `AGENTS.md` is tracked in the variant commit, so edits to it are captured.
- `git` line-ending normalization is disabled only in the variant worktree; the
  host repo config is untouched.
- `--cleanup` deletes the worktree. Do not pass it before inspecting a run.
