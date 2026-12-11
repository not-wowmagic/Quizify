# Tear bug hunt findings

Written with [`@anomaly/tear`](https://github.com/anomalyco/tear) tests:
property tests in `test/tear-properties.test.ts` (100 runs each, small
generators) and two model tests in `test/cache.tear.ts` and
`test/web-redirect.tear.ts` (`npm run test:tear`). No shadow models:
properties assert round-trips and invariants of the real functions; the
cache model asserts what the host probed from the real cache before/after
each `set`, and the web model asserts what the real fetcher requested
through its injected seams. A second pass (see "Pass 2" below) added the web
model and seven more properties; it found no further bugs.

Bugs 1-9 are **fixed** (see each bug's "Fixed" note and the guard table);
every guard is unmasked and the shrunk minimal inputs remain as plain
`.example(...)` regression pins. The original guards worked like this and are
kept here for context:

- `xfailExample(...)` properties generated from the healthy region and pinned
  the shrunk minimal input. A fix produced tear's `UnexpectedPass` health
  failure, which is how each fix was detected before the pin became an
  `.example(...)`.
- `(known bug)` properties used vitest `test.fails` (via tear's
  `createVitestPropTest`) because the contract failed on every input in their
  domain. A fix produced vitest's "Expect test to fail" failure; those tests
  now run as plain `propTest` (the helper and its import are removed).
- The cache model used tear `knownBug(...)`; it is now a plain
  `assert(..., 'update-keeps-others', ...)` and `--masks run` is no longer
  needed.

Every previously-passing property was also proven able to fail by planting a
bug in the code under test, running it red, and reverting (`src/` untouched).
The model's planted variant (`--plant-bug`, overfilling cache) fails
`cache-size-within-capacity` in 2 shrunk steps.

## Bugs found

| # | Severity | Location | Guard (all unmasked) |
|---|---|---|---|
| 1 | Medium | `splitTextIntoChunks` drops trailing unterminated fragment | `.example` pin + full generator |
| 2 | Medium | Non-Latin options all normalize to `''`, questions dropped as duplicates | property (`propTest`) |
| 3 | Low | `validateQuestions` moves matching questions after standard ones | `.example` pin + mixed generator |
| 4 | Medium | `buildAnkiTxt` is not one-note-per-line; fields unquoted | property (`propTest`) |
| 5 | Medium | CSV formula neutralization bypassed by leading space/tab | `.example` pin + prefix generator |
| 6 | Low | `extractJSON` fails when prose before the JSON contains `{` | `.example` pin + prefix generator |
| 7 | Low | `checkRateLimit` (Upstash) returns `retryAfterSec > 0` when allowed | property (`propTest`) |
| 8 | Low | `normalizeQuizTitle` truncation can end with punctuation | `.example` pin + long-string generator |
| 9 | Low | `TtlCache.set` on an existing key in a full cache evicts another key | model `assert:update-keeps-others` |

### 1. `splitTextIntoChunks` loses the document tail

`src/ai/flows/generate-quiz.ts:144` takes sentences with
`/[^.!?]+[.!?]+/g`; a trailing fragment without terminal punctuation never
matches and is dropped whenever any punctuated sentence exists.

```ts
splitTextIntoChunks('a. a', 5); // ['a.'] — trailing 'a' lost
```

Impact: the last fragment of a document (e.g. a final line without a period)
is never sampled for question generation. Minimal shrunk input:
`[{ word: 'a', end: '.' }, { word: 'a', end: '' }]`, maxLength 5.

**Fixed (FIXED):** `src/ai/flows/generate-quiz.ts`, `splitTextIntoChunks`
matches `/[^.!?]+(?:[.!?]+|$)/g` so an unterminated tail is kept as a final
sentence; maxLength, non-empty-chunk, and hard-split paths are unchanged.
(A document with no `[.!?]` at all now matches as one sentence, so the
punctuation-free `split('\n+')` fallback is no longer reached: bullet lists are
hard-split at spaces instead of by line, still within maxLength and without
losing content.) Guard: `.xfailExample(...)` -> `.example(...)` with the
generator end charset broadened back to include `''`.

### 2. Non-Latin scripts are stripped before duplicate detection

`normalizeForCompare` (`src/ai/flows/generate-quiz.ts:213`) keeps only
`[a-z0-9\s]`, so CJK/Arabic/Cyrillic/etc. text normalizes to `''`. Two
distinct options become "identical", `stringSimilarity` returns 1, and
`dedupeQuestionOptions` drops the whole question.

```ts
stringSimilarity('光合作用', '呼吸作用'); // 1
```

Impact: any standard question with two or more options in such a script is
dropped during generation, in every non-Latin language the app offers.
Replay: `PBT_REPLAY=tpbt1_VFBCVAEAlJbI0vIeoFABAAUAAgAAAQMAAfEs7mk npx vitest run test/tear-properties.test.ts -t 'distinct non-Latin'`

**Fixed (FIXED):** `src/ai/flows/generate-quiz.ts`, `normalizeForCompare`
folds with `/[^\p{L}\p{N}\s]/gu` instead of `/[^a-z0-9\s]/g`, so distinct
scripts stay distinct while case/punctuation-insensitive Latin dedupe still
works. Guard: `propTestKnownBug` -> `propTest` for the non-Latin property.

### 3. `validateQuestions` reorders mixed quizzes

`src/ai/flows/generate-quiz.ts:322` returns `[...deduped, ...matching]`,
discarding the interleaved order `processMixedChunk` shuffled into place.
Downstream `slice(0, numQuestions)` then under-represents matching questions.

```ts
validateQuestions([matching('M0'), standard('S0')]).map(q => q.question);
// ['S0', 'M0']
```

**Fixed (FIXED):** `src/ai/flows/generate-quiz.ts`, `validateQuestions`
dedupes standard questions into a `Set` and filters the original first-pass
array, so kept standard and matching questions retain the input (interleaved)
order end to end. Guard: `.xfailExample(...)` -> `.example(...)` and the mixed
generator restored to `matching: gen.bool()`.

### 4. Anki export does not produce one note per line

`buildAnkiTxt` (`src/lib/quiz-export.ts:10`) documents "one note per line:
Front<TAB>Back" but joins the front with `\n` (question, blank line, each
option) and puts the tab only before the back on the last line, unquoted.
Per the Anki manual, unquoted newlines split records and the first line sets
the field count, so an import reads the question as a 1-field note and drops
the answer. Embedded tabs/newlines in question or option text are likewise
unescaped. Minimal case: one standard question with 3 options yields 5 lines
with a single tab on the last line.
Replay: `PBT_REPLAY=tpbt1_VFBCVAEAVztxMpNZa1QFAAEAAAEAAAUAAAIAAAIABgAABQEABQIABAEBAwIBAgMCAQy0asY npx vitest run test/tear-properties.test.ts -t 'buildAnkiTxt'`
(The token printed by the original report had lost one `A` after `VFBCVAE`;
this is the token saved in `.tear-failures/`.)

**Fixed (FIXED):** `src/lib/quiz-export.ts`, `buildAnkiTxt` encodes each field
(standard front/back and matching front/back) through a new `ankiField`
helper. Chosen Anki-safe mapping: tab -> space, CR/LF/CRLF -> `<br>`; the
field is quoted (with `"` doubled) when it contains a quote or contained an
embedded tab/newline, so every note stays one line with exactly one
tab-separated field pair. Guard: `propTestKnownBug` -> `propTest`; the
`lines.length === questions.length` and two-field-per-line assertions are
unchanged.

### 5. CSV formula injection still possible after a leading space or tab

`beginsFormula` checks only the first character (`src/lib/quiz-export.ts:32`).
A question or topic cell starting with `" =SUM(A1)"` or `"\t=cmd"` passes
through unneutralized and unquoted.

Minimal shrunk input: prefix `' '`, lead `'='`, rest `'SUM(A1)'`, in both the
question and topic cells.

**Fixed (FIXED):** `src/lib/quiz-export.ts`, `beginsFormula` now tests
`/^[ \t\r\n]*[=+@-]/`, so `csvEscape`/`csvToken` neutralize every cell
(question, options, answer, topic) after leading spaces, tabs, or CR (a leading
newline is neutralized too); quoted-comma/quote behavior is unchanged. Guard:
`.xfailExample(...)` -> `.example(...)` and the prefix generator restored to
`('', ' ', '\t', '  ', '\r')` (no `'\n'`: the guard treats an unquoted newline
as a row boundary, so it only generates space/tab/CR prefixes).

### 6. `extractJSON` gives up when prose contains an unmatched `{`

`extractJSON` (`src/ai/llm.ts:79`) starts scanning at the first `{` and never
retries later candidates. Minimal shrunk input: prefix `'{'` before
`{"text":"","n":0}` throws `No balanced JSON structure found in the response.`

**Fixed (FIXED):** `src/ai/llm.ts`, `extractJSON` now collects every `{`/`[`
candidate, scans each balanced span (keeping escaped-quote/brace-in-string
handling), and retries later candidates when a span does not parse; it still
throws when no JSON structure exists. Guard: `.xfailExample(...)` ->
`.example(...)` and the prefix generator's braces/brackets/quotes restored.
Spec conflict resolved: a prefix that is itself a complete JSON value (e.g.
`'{}'`) is not prose, so the restored generator filters prefixes containing a
complete balanced span; the assertion is unchanged and unbalanced prefixes
such as `'{'` still exercise the bug.

### 7. `retryAfterSec` is non-zero when Upstash allows the request

The interface promises `retryAfterSec` is "0 when allowed"
(`src/lib/rate-limit.ts:40`), but the Upstash branch returns
`ceil((reset - now) / 1000)` unconditionally (`src/lib/rate-limit.ts:141`).
Current callers only read it on denial, so impact today is contract-only.
Replay: `PBT_REPLAY=tpbt1_VFBCVAEA8h054HAxoZ8BAJAcAAEAAAEpvspF npx vitest run test/tear-properties.test.ts -t 'retryAfterSec 0 when the limiter allows'`

**Fixed (FIXED):** `src/lib/rate-limit.ts`, the Upstash branch of
`checkRateLimit` returns `retryAfterSec: 0` when `result.success`, and a
positive clamped value otherwise; the in-memory fallback is unchanged. Guard:
`propTestKnownBug` -> `propTest` for the allowed-path property (deny-path
property untouched).

### 8. Truncated titles can end with punctuation

`normalizeQuizTitle` strips trailing punctuation, then truncates overlong
titles (`src/lib/quiz-title.ts:32`) without re-stripping, so the result can
end with `.` (or similar). Minimal shrunk input:
`aaaaaaaaaaaaaaa1/2/2026abcdefghijabcdefghij. aaaaaaabcdefghijabcdefghijabcdefghij`

**Fixed (FIXED):** `src/lib/quiz-title.ts`, `normalizeQuizTitle` re-strips
`[\s.,:;!?-]` (and re-trims) after the 80-char truncation, and falls back when
a truncated title collapses to a generic one (`quiz`, etc.); the `<= 80` cap,
generic-title fallback, and idempotence are preserved. Guard:
`.xfailExample(...)` -> `.example(...)` with the long-string generator
restored (`minLength 12`, `maxLength 40`, long units included).

### 9. `TtlCache.set` evicts a different key when updating in a full cache

`set` evicts the oldest entry whenever `size >= maxEntries`, including when
the key already exists. Model test shrunk to 2 steps: `[set b | set a]`, then
`set a` evicts `b` (present: `{a}`).

Replay (unmasked, verified with `--twice`):

```sh
npx tear test test/cache.tear.ts --test ttl-cache --conditions react-server --masks run --replay tpbt1_VFBCVAEBsxiADk5zZUMCAAEDAAAAAgECAAADAAAAAwAAAAEAAgDMbtYG
```

Impact is cache-efficiency only (quiz/web caches in `src/app/actions.ts`):
an update can evict a live entry, causing a later miss and regeneration.

**Fixed (FIXED):** `src/lib/rate-limit.ts`, `TtlCache.set` deletes + reinserts
an existing key (moving it to the newest insertion slot, refreshing value and
TTL) and never evicts on an update; eviction of the oldest only happens for a
new key in a full cache. Guard: model `knownBug('update-evicts-other')` ->
`assert(..., 'update-keeps-others', ...)`, `knownBug` dropped from the import;
the `--plant-bug` overfill variant and `cache-size-within-capacity` check are
untouched. Replay above passes in 2 steps with `--masks run`.

## Pass 2: deeper models, no new bugs

A second model test, `test/web-redirect.tear.ts`, drives the real
`fetchPublicPage` through scripted redirect chains (public, relative, and
private-resolving hops) via its injected DNS/fetch/Agent seams. Seeded
sequences assert the fetcher never requests a private-resolving hop, makes
at most 4 requests per call, and only succeeds on the public host. It passes
200 runs; its planted variant (`--plant-bug`, lookup waves private addresses
through) fails `never-fetches-private` shrunk to 2 steps (`queue-redirect-private`, `fetch`).

Seven more properties were added and pass (100 runs each, each proven by a
planted bug): `createGenerationTasks` count distribution over real chunks,
`readBoundedText` byte-cap boundary, signed-cookie/bot-proof single-character
tamper rejection, `sanitizeText` control stripping, `resolveClientIp`
header priority, `saveAttemptForClient` payload guards, and
`verifyTurnstile` hostname/action gating. No new bugs were found in this pass.

## Properties that passed (100 runs each, planted-bug proven)

- `recomputeAttemptScore` (standard): score equals correct-answer count;
  selecting `correctAnswerIndex` is credited, duplicates cannot inflate.
- `recomputeAttemptScore` (matching): credited iff every premise maps to
  itself under generated swaps of an identity permutation.
- `checkRateLimit` deny path: `retryAfterSec` positive and within the reset.
- `readBoundedText`: UTF-8 reassembled exactly across arbitrary byte splits.
- `isBlockedAddress`: curated global/private/reserved/mapped/garbage table.
- `dedupeQuestionOptions` drops normalized-identical Latin options; distinct
  Latin options kept.
- `normalizeQuizTitle` (short inputs): length, trim, idempotence.

## Environment notes

- `tear test` needs Bun on PATH as a real `bun.exe`. The npm `bun.cmd` shim
  was not detected by `tear doctor`; copying the real binary to
  `C:\Users\Gab\.bun\bin\bun.exe` (already on PATH) fixed detection.
- Model tests import server modules, so `server-only` is now a devDependency
  and the script passes `--conditions react-server` for Bun processes.
- Replay runs of the formerly `(known bug)` properties now pass (all guards
  are unmasked); the original failure records remain under `.tear-failures/`
  (gitignored).
