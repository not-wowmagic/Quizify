// Blinded judge runner. Uses a separate model in a neutral directory.

import fs from 'node:fs';
import path from 'node:path';
import {
  ensureDir,
  exists,
  readText,
  resolveOpencode,
  rmrf,
  round,
  run,
  sha256,
  tempRoot,
  writeJson,
  writeText,
} from './util.mjs';
import { createPrivateHome, resolveApiKey, resolveAuthPath } from './isolate.mjs';
import { extractLastText, parseTranscript } from './transcript.mjs';
import { blindRun } from './blind.mjs';
import { judgePrompt, parseRubric } from './rubric.mjs';

function stripFence(text) {
  return String(text || '')
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
}

export function parseJudgeText(text) {
  const cleaned = stripFence(text);
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error(`Judge answer is not a JSON object: ${cleaned.slice(0, 400)}`);
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}

export function validateJudge(parsed, rubric) {
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.criteria)) {
    throw new Error('Judge JSON is missing a criteria array');
  }
  const expected = rubric.criteria.length;
  if (parsed.criteria.length !== expected) {
    throw new Error(`Judge returned ${parsed.criteria.length} criteria, expected ${expected}`);
  }
  const byId = new Map();
  for (const criterion of parsed.criteria) {
    const id = Number(criterion.id);
    if (!Number.isInteger(id) || id < 1 || id > expected) {
      throw new Error(`Judge criterion id out of range: ${criterion.id}`);
    }
    if (byId.has(id)) throw new Error(`Judge returned duplicate criterion id ${id}`);
    const score = Number(criterion.score);
    if (!Number.isInteger(score) || score < 0 || score > rubric.maxPerCriterion) {
      throw new Error(`Judge score for criterion ${id} is not an integer 0-${rubric.maxPerCriterion}: ${criterion.score}`);
    }
    const rationale = typeof criterion.rationale === 'string' ? criterion.rationale.trim() : '';
    if (!rationale) throw new Error(`Judge criterion ${id} has no rationale`);
    byId.set(id, { id, score, rationale });
  }
  const criteria = [];
  let totalRaw = 0;
  for (let id = 1; id <= expected; id += 1) {
    const item = byId.get(id);
    criteria.push({
      id,
      name: rubric.criteria[id - 1].text,
      score: item.score,
      max: rubric.maxPerCriterion,
      rationale: item.rationale,
    });
    totalRaw += item.score;
  }
  const total10 = round((totalRaw / rubric.maxTotal) * 10, 1);
  const reportedTotal = Number.isFinite(Number(parsed.total)) ? Number(parsed.total) : null;
  return {
    criteria,
    totalRaw,
    maxTotal: rubric.maxTotal,
    total10,
    reportedTotal,
    totalMismatch: reportedTotal !== null && Math.abs(reportedTotal - total10) > 0.11,
    summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '',
  };
}

function isAuthOrBillingFailure(result) {
  const text = `${result.stdout}\n${result.stderr}`;
  return /authentication_error|api_key_expired|Token refresh failed|statusCode":\s*401|statusCode":\s*402|insufficient|billing|balance is empty/i.test(
    text,
  );
}

export async function runJudge({
  blindId,
  blindPatch,
  taskText,
  rubric,
  models,
  manifest,
  repo,
  timeoutMs = 8 * 60 * 1000,
  runDir,
}) {
  const judgeDir = path.join(tempRoot(), 'judge', blindId);
  rmrf(judgeDir);
  ensureDir(judgeDir);

  const prompt = judgePrompt({
    task: taskText,
    rubric,
    diff: blindPatch,
    maxPerCriterion: rubric.maxPerCriterion,
    criteria: rubric.criteria,
  });
  writeText(path.join(judgeDir, 'prompt.md'), prompt);
  writeText(path.join(judgeDir, 'diff.patch'), blindPatch);
  writeText(path.join(judgeDir, 'rubric.md'), rubric.markdown);
  writeText(path.join(judgeDir, 'task.md'), taskText);

  const home = path.join(tempRoot(), 'home', `judge-${blindId}`);
  rmrf(home);
  const authJsonPath = resolveAuthPath(manifest, repo);
  const apiKeyInfo = resolveApiKey(manifest, repo);
  const privateHome = createPrivateHome({
    home,
    runId: `judge-${blindId}`,
    authJsonPath,
    apiKey: apiKeyInfo.key,
    providers: (manifest.auth && manifest.auth.providers) || ['opencode-go', 'opencode'],
    workerModel: models[0],
  });

  const attempts = [];
  let accepted = null;
  let usedModel = null;
  let lastStdout = '';

  for (const model of models) {
    for (let attemptIndex = 0; attemptIndex < 2; attemptIndex += 1) {
      const useRetry = attemptIndex === 1;
      const promptFile = useRetry ? 'retry.md' : 'prompt.md';
      if (useRetry) {
        const prior = attempts[attempts.length - 1];
        const retryPrompt = [
          prompt,
          '',
          '## Correction required',
          '',
          `Your previous answer could not be used: ${prior && prior.error ? prior.error : 'invalid JSON'}.`,
          'Return ONLY one JSON object with the required criteria array and no markdown fence.',
        ].join('\n');
        writeText(path.join(judgeDir, promptFile), retryPrompt);
      }
      const message = useRetry
        ? 'Read retry.md in this directory and follow it exactly. Return only the JSON object.'
        : 'Read prompt.md in this directory and follow it exactly. Return only the JSON object.';
      const args = [
        'run',
        '--dir',
        judgeDir,
        '--model',
        model,
        '--agent',
        'build',
        '--auto',
        '--format',
        'json',
        message,
      ];
      const result = await run(resolveOpencode(), args, {
        cwd: judgeDir,
        env: privateHome.env,
        timeoutMs,
      });
      const transcript = parseTranscript(result.stdout, { worktree: judgeDir });
      lastStdout = result.stdout;
      let parsed = null;
      let validated = null;
      let error = null;
      const text = extractLastText(result.stdout);
      try {
        parsed = parseJudgeText(text);
        validated = validateJudge(parsed, rubric);
      } catch (parseError) {
        error = parseError.message;
      }
      if (result.status !== 0) {
        const stderrTail = String(result.stderr || '').trim().split(/\r?\n/).slice(-6).join('\n');
        const modelError = transcript.errors
          .map((e) => e.message || e.raw)
          .filter(Boolean)
          .join('; ');
        error = `model exited ${result.status}${result.timedOut ? ' (timed out)' : ''}: ${modelError || stderrTail || error}`;
      }
      const attempt = {
        model,
        attempt: attemptIndex + 1,
        exitCode: result.status,
        timedOut: result.timedOut,
        durationMs: result.durationMs,
        error,
        rawText: text,
        stderrTail: String(result.stderr || '').trim().split(/\r?\n/).slice(-8).join('\n'),
        stdoutTail: String(result.stdout || '').trim().split(/\r?\n/).slice(-4).join('\n'),
        tokens: transcript.tokens,
        cost: transcript.cost,
        parseOk: Boolean(validated),
      };
      attempts.push(attempt);
      if (validated) {
        accepted = validated;
        usedModel = model;
        break;
      }
      if (result.status !== 0 && isAuthOrBillingFailure(result)) {
        // No point retrying the same dead credential; try the next model.
        break;
      }
      if (result.status !== 0 && !text) {
        // Model call failed hard (server/network); retry once, then move on.
        continue;
      }
    }
    if (accepted) break;
  }

  const last = attempts[attempts.length - 1] || null;
  const judge = {
    blindId,
    requestedModels: models,
    modelUsed: usedModel,
    valid: Boolean(accepted),
    attempts,
    criteria: accepted ? accepted.criteria : [],
    totalRaw: accepted ? accepted.totalRaw : null,
    maxTotal: rubric.maxTotal,
    total10: accepted ? accepted.total10 : null,
    reportedTotal: accepted ? accepted.reportedTotal : null,
    totalMismatch: accepted ? accepted.totalMismatch : null,
    summary: accepted ? accepted.summary : '',
    error: accepted ? null : (last && last.error) || 'No judge model returned valid JSON',
    promptSha256: sha256(prompt),
    diffSha256: sha256(blindPatch),
    rubricPath: null,
    taskPath: null,
    judgeDir,
    finishedAt: new Date().toISOString(),
  };

  fs.writeFileSync(path.join(judgeDir, 'transcript.jsonl'), lastStdout);
  if (runDir) {
    writeJson(path.join(runDir, 'judge.json'), judge);
    writeText(path.join(runDir, 'judge_transcript.jsonl'), lastStdout);
  }
  return judge;
}

export async function gradeRun({
  runDir,
  taskText,
  rubricPath,
  taskId,
  manifest,
  repo,
  blindDir,
  models,
  force = false,
}) {
  const metaPath = path.join(runDir, 'meta.json');
  const meta = exists(metaPath) ? JSON.parse(readText(metaPath)) : null;
  const judgePath = path.join(runDir, 'judge.json');
  if (exists(judgePath) && !force) {
    const existing = JSON.parse(readText(judgePath));
    if (existing.valid) return { skipped: true, judge: existing };
  }
  const diffPath = path.join(runDir, 'diff.patch');
  if (!exists(diffPath)) throw new Error(`Run has no diff.patch: ${runDir}`);
  const diff = readText(diffPath);
  const runId = meta ? meta.runId : path.basename(path.dirname(path.dirname(runDir)));

  const blind = blindRun({
    runId,
    task: taskId,
    diff,
    repo,
    worktree: meta ? meta.worktree : null,
    blindDir,
  });

  const rubricMarkdown = readText(rubricPath);
  const rubric = parseRubric(rubricMarkdown, 3);
  const judge = await runJudge({
    blindId: blind.blindId,
    blindPatch: blind.normalized,
    taskText,
    rubric,
    models,
    manifest,
    repo,
    timeoutMs: manifest.judgeTimeoutMs,
    runDir,
  });
  judge.rubricPath = rubricPath;
  judge.taskPath = meta ? meta.taskPath : null;
  writeJson(judgePath, judge);
  return { skipped: false, judge, blind };
}
