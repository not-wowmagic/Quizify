#!/usr/bin/env node
// Grade existing runs with the blinded judge.
//
//   node audit/eval/grade.mjs --task T1
//   node audit/eval/grade.mjs --task T1 --condition C --rep 1 --force
//   node audit/eval/grade.mjs --all

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exists, log, parseArgs, readJson, readText } from './lib/util.mjs';
import { loadManifest } from './lib/manifest.mjs';
import { gradeRun } from './lib/judge.mjs';
import { parseRubric } from './lib/rubric.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const evalDir = scriptDir;
const defaultRepo = path.resolve(scriptDir, '..', '..');

function collectRuns(runsDir) {
  const out = [];
  const stack = [runsDir];
  while (stack.length > 0) {
    const dir = stack.pop();
    if (!exists(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (exists(path.join(full, 'meta.json'))) out.push(full);
        else stack.push(full);
      }
    }
  }
  return out.sort();
}

function findFile(candidates) {
  return candidates.find((p) => exists(p)) || null;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const repo = path.resolve(args.repo || defaultRepo);
  const taskFilter = args.task ? String(args.task) : null;
  const conditionFilter = args.condition ? String(args.condition).toUpperCase() : null;
  const repFilter = args.rep ? Number.parseInt(String(args.rep), 10) : null;
  const runFilter = args.run ? String(args.run) : null;
  if (!taskFilter && !args.all && !runFilter) {
    throw new Error('Pass --task <id>, --all, or --run <runId>');
  }

  const runsDir = path.join(evalDir, 'runs');
  const runDirs = collectRuns(runsDir);
  const selected = [];
  for (const runDir of runDirs) {
    const meta = readJson(path.join(runDir, 'meta.json'));
    if (runFilter && meta.runId !== runFilter) continue;
    if (taskFilter && meta.task !== taskFilter) continue;
    if (conditionFilter && meta.condition !== conditionFilter) continue;
    if (repFilter !== null && meta.rep !== repFilter) continue;
    selected.push({ runDir, meta });
  }
  if (selected.length === 0) {
    throw new Error('No matching runs found.');
  }

  const results = [];
  for (const { runDir, meta } of selected) {
    const taskPath =
      meta.taskPath ||
      findFile([
        path.join(repo, 'audit', 'tasks', `${meta.task}.md`),
        path.join(evalDir, 'tasks', `${meta.task}.md`),
      ]);
    if (!taskPath || !exists(taskPath)) {
      log(`SKIP ${meta.runId}: task file not found`);
      continue;
    }
    const rubricPath =
      meta.rubricPath ||
      findFile([
        path.join(repo, 'audit', 'rubrics', `${meta.task}.md`),
        path.join(evalDir, 'smoke-rubric.md'),
      ]);
    if (!rubricPath || !exists(rubricPath)) {
      log(`SKIP ${meta.runId}: rubric not found`);
      continue;
    }

    let manifest;
    const manifestPath = args.manifest || meta.manifestPath;
    if (manifestPath && exists(manifestPath)) {
      manifest = loadManifest(manifestPath);
    } else {
      manifest = {
        __dir: evalDir,
        judgeTimeoutMs: 300000,
        auth: { apiKeyEnvFile: '.env.local', apiKeyEnv: 'OPENCODE_API_KEY' },
        judgeFallbackModels: [],
      };
    }

    const models = args['judge-model']
      ? [String(args['judge-model'])]
      : [manifest.judgeModel, ...(manifest.judgeFallbackModels || [])].filter(Boolean);
    if (models.length === 0) models.push(meta.judgeModels && meta.judgeModels[0]);

    const taskText = readText(taskPath).replace(/\r\n/g, '\n');
    const rubric = parseRubric(readText(rubricPath), 3);
    log(
      `[${meta.runId}] judge ${models.join(' -> ')} (${rubric.criteria.length} criteria, 0-${rubric.maxPerCriterion})`,
    );
    const graded = await gradeRun({
      runDir,
      taskText,
      rubricPath,
      taskId: meta.task,
      manifest,
      repo,
      blindDir: path.join(evalDir, 'blind'),
      models,
      force: Boolean(args.force),
    });
    const judge = graded.judge;
    results.push({
      runId: meta.runId,
      skipped: Boolean(graded.skipped),
      valid: judge.valid,
      modelUsed: judge.modelUsed,
      total10: judge.total10,
      totalRaw: judge.totalRaw,
      maxTotal: judge.maxTotal,
      error: judge.error,
      blindId: judge.blindId || (graded.blind && graded.blind.blindId),
    });
    log(
      `[${meta.runId}] ${judge.valid ? `score ${judge.total10}/10 (${judge.totalRaw}/${judge.maxTotal}) via ${judge.modelUsed}` : `INVALID: ${judge.error}`}`,
    );
  }

  process.stdout.write(`${JSON.stringify({ graded: results }, null, 2)}\n`);
  if (results.some((r) => !r.valid)) process.exitCode = 1;
}

main().catch((error) => {
  log(`ERROR: ${error && error.stack ? error.stack : error}`);
  process.exit(1);
});
