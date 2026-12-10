#!/usr/bin/env node
// Aggregate run artifacts into a condition/task summary.
//
//   node audit/eval/report.mjs
//   node audit/eval/report.mjs --json

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exists, mean, median, nowIso, parseArgs, readJson, round, writeJson } from './lib/util.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const evalDir = scriptDir;

function collectRunDirs(root) {
  const out = [];
  if (!exists(root)) return out;
  const stack = [root];
  while (stack.length > 0) {
    const dir = stack.pop();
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

function readOptional(p) {
  return exists(p) ? readJson(p) : null;
}

function probePassed(probes, id) {
  const probe =
    probes && Array.isArray(probes.results)
      ? probes.results.find((entry) => entry.id === id)
      : null;
  return probe ? Boolean(probe.pass) : null;
}

function fmt(value, digits = 2) {
  return value === null || value === undefined ? '-' : String(round(value, digits));
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const runDirs = collectRunDirs(path.join(evalDir, 'runs'));
  const runs = [];
  for (const runDir of runDirs) {
    const meta = readJson(path.join(runDir, 'meta.json'));
    if (!args.all && ['smoke', 'isolation', 'dryrun'].includes(meta.task)) continue;
    const judge = readOptional(path.join(runDir, 'judge.json'));
    const probes = readOptional(path.join(runDir, 'probes.json'));
    const audit = readOptional(path.join(runDir, 'transcript_audit.json'));
    const isolation = readOptional(path.join(runDir, 'isolation.json'));
    runs.push({
      runId: meta.runId,
      condition: meta.condition,
      task: meta.task,
      rep: meta.rep,
      status: meta.status,
      judgeValid: Boolean(judge && judge.valid),
      score: judge && judge.valid ? judge.total10 : null,
      scoreRaw: judge && judge.valid ? judge.totalRaw : null,
      maxTotal: judge && judge.maxTotal ? judge.maxTotal : null,
      judgeModel: judge ? judge.modelUsed : null,
      probePassRate: probes && !probes.skipped ? probes.passRate : null,
      probesPassed: probes && !probes.skipped ? probes.passed : null,
      probesTotal: probes && !probes.skipped ? probes.total : null,
      npmTestPassed: probePassed(probes, 'npm-test'),
      leakedGlobalInstructions:
        isolation && isolation.leakedGlobalInstructions !== undefined
          ? isolation.leakedGlobalInstructions
          : meta.isolation
            ? meta.isolation.leakedGlobalInstructions
            : null,
      repoInstructionsLoaded:
        isolation && isolation.repoInstructionsLoaded !== undefined
          ? isolation.repoInstructionsLoaded
          : null,
      tokensIn: audit ? audit.tokensIn : meta.tokens ? meta.tokens.input : null,
      tokensOut: audit ? audit.tokensOut : meta.tokens ? meta.tokens.output : null,
      durationMs: meta.durationMs || null,
      worktree: meta.worktree || (meta.paths && meta.paths.worktree) || null,
    });
  }

  const tasks = [...new Set(runs.map((r) => r.task))].sort();
  const conditions = [...new Set(runs.map((r) => r.condition))].sort();
  const byTask = {};
  for (const task of tasks) {
    byTask[task] = {};
    for (const condition of conditions) {
      const group = runs.filter((r) => r.task === task && r.condition === condition);
      if (group.length === 0) continue;
      const scores = group.filter((r) => r.judgeValid).map((r) => r.score);
      byTask[task][condition] = {
        n: group.length,
        validScores: scores.length,
        medianScore: median(scores),
        meanScore: mean(scores),
        scores,
        medianProbePassRate: median(group.map((r) => r.probePassRate).filter((v) => v !== null)),
        meanTokensIn: mean(group.map((r) => r.tokensIn)),
        meanTokensOut: mean(group.map((r) => r.tokensOut)),
        leaked: group.filter((r) => r.leakedGlobalInstructions === true).length,
        invalidJudges: group.filter((r) => !r.judgeValid).length,
      };
    }
  }

  const byCondition = {};
  for (const condition of conditions) {
    const taskMedians = tasks
      .map((task) => byTask[task][condition] && byTask[task][condition].medianScore)
      .filter((v) => v !== null && v !== undefined);
    const all = runs.filter((r) => r.condition === condition);
    byCondition[condition] = {
      runs: all.length,
      taskMedians,
      overallScore: mean(taskMedians),
      medianProbePassRate: median(
        all.map((r) => r.probePassRate).filter((v) => v !== null && v !== undefined),
      ),
      leaked: all.filter((r) => r.leakedGlobalInstructions === true).length,
      meanTokensIn: mean(all.map((r) => r.tokensIn)),
      meanTokensOut: mean(all.map((r) => r.tokensOut)),
    };
  }

  const summary = {
    generatedAt: nowIso(),
    evalDir,
    runs,
    byTask,
    byCondition,
    tasks,
    conditions,
  };
  const resultsDir = path.join(evalDir, 'results');
  writeJson(path.join(resultsDir, 'summary.json'), summary);

  if (args.json) {
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    return;
  }

  const header = ['run', 'task', 'cond', 'rep', 'score', 'probes', 'npm test', 'tokens in/out', 'leak', 'judge'];
  const rows = runs.map((r) => [
    r.runId,
    r.task,
    r.condition,
    String(r.rep),
    r.judgeValid ? `${fmt(r.score, 1)}/10` : 'invalid',
    r.probesTotal ? `${r.probesPassed}/${r.probesTotal}` : '-',
    r.npmTestPassed === true ? 'pass' : r.npmTestPassed === false ? 'FAIL' : '-',
    `${fmt(r.tokensIn, 0)}/${fmt(r.tokensOut, 0)}`,
    r.leakedGlobalInstructions === true ? 'LEAK' : r.leakedGlobalInstructions === false ? 'ok' : '-',
    r.judgeModel || '-',
  ]);
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((row) => row[i].length)));
  const line = (cells) => cells.map((c, i) => c.padEnd(widths[i])).join('  ');
  process.stdout.write(`${line(header)}\n`);
  process.stdout.write(`${widths.map((w) => '-'.repeat(w)).join('  ')}\n`);
  for (const row of rows) process.stdout.write(`${line(row)}\n`);

  process.stdout.write('\nCondition summary (median rubric score per task, mean over tasks):\n');
  for (const condition of conditions) {
    const c = byCondition[condition];
    const perTask = tasks
      .map((task) => {
        const t = byTask[task][condition];
        return t ? `${task}=${fmt(t.medianScore, 1)}` : null;
      })
      .filter(Boolean)
      .join(' ');
    process.stdout.write(
      `  ${condition}: overall=${fmt(c.overallScore, 2)}/10  ${perTask}  probe=${fmt(c.medianProbePassRate, 2)}  leaks=${c.leaked}\n`,
    );
  }
  process.stdout.write(`\nWrote ${path.join(resultsDir, 'summary.json')}\n`);
}

main();
