#!/usr/bin/env node
// Apply the pre-registered prune rule to the finished runs.
//
//   node audit/eval/decide.mjs
//
// Reads runs/<cond>/<task>/repN/{meta,judge,probes,transcript_audit}.json,
// writes results/decision.json and prints the scorecard with the decision.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exists, mean, median, readJson, round, writeJson } from './lib/util.mjs';

const evalDir = path.dirname(fileURLToPath(import.meta.url));
const RUNS = path.join(evalDir, 'runs');
const TASKS = ['T1', 'T2'];
const CONDITIONS = ['A', 'B', 'C'];

function readRun(condition, task, rep) {
  const dir = path.join(RUNS, condition, task, `rep${rep}`);
  if (!exists(path.join(dir, 'meta.json'))) return null;
  const meta = readJson(path.join(dir, 'meta.json'));
  const judge = exists(path.join(dir, 'judge.json')) ? readJson(path.join(dir, 'judge.json')) : null;
  const probes = exists(path.join(dir, 'probes.json')) ? readJson(path.join(dir, 'probes.json')) : null;
  const audit = exists(path.join(dir, 'transcript_audit.json'))
    ? readJson(path.join(dir, 'transcript_audit.json'))
    : null;
  const criteria = judge && Array.isArray(judge.criteria) ? judge.criteria : [];
  const zero = criteria.some((criterion) => criterion && criterion.score === 0);
  const typecheck = probes && Array.isArray(probes.results)
    ? probes.results.find((probe) => probe.id === 'typecheck')
    : null;
  const npmTest = probes && Array.isArray(probes.results)
    ? probes.results.find((probe) => probe.id === 'npm-test')
    : null;
  return {
    runId: meta.runId,
    condition,
    task,
    rep,
    dir,
    status: meta.status,
    durationMs: meta.durationMs ?? null,
    score: judge && judge.valid ? judge.total10 : null,
    judgeValid: Boolean(judge && judge.valid),
    zeroCriterion: zero,
    probePassRate: probes && !probes.skipped ? probes.passRate : null,
    probes: probes && Array.isArray(probes.results)
      ? probes.results.map((probe) => ({ id: probe.id, pass: Boolean(probe.pass) }))
      : [],
    typecheckPassed: typecheck ? Boolean(typecheck.pass) : null,
    npmTestPassed: npmTest ? Boolean(npmTest.pass) : null,
    tokensIn: audit ? audit.tokensIn : null,
    tokensOut: audit ? audit.tokensOut : null,
    instructedFiles: audit && Array.isArray(audit.instructedFiles) ? audit.instructedFiles : [],
    openedFiles: audit && Array.isArray(audit.openedFiles) ? audit.openedFiles : [],
    repaired: Boolean(meta.probes && meta.probes.repaired),
  };
}

const runs = [];
for (const condition of CONDITIONS) {
  for (const task of TASKS) {
    for (let rep = 1; rep <= 3; rep += 1) {
      const run = readRun(condition, task, rep);
      if (run) runs.push(run);
    }
  }
}

const byTask = {};
for (const task of TASKS) {
  byTask[task] = {};
  for (const condition of CONDITIONS) {
    const group = runs.filter((run) => run.task === task && run.condition === condition);
    if (group.length === 0) continue;
    const scores = group.filter((run) => run.judgeValid).map((run) => run.score);
    byTask[task][condition] = {
      n: group.length,
      validScores: scores.length,
      scores,
      median: median(scores),
      mean: mean(scores),
      probeRate: mean(group.map((run) => run.probePassRate).filter((value) => value !== null)),
      catastrophic: group.some(
        (run) => run.status !== 'completed' || !run.judgeValid || run.zeroCriterion || run.typecheckPassed === false,
      ),
      zeroCriterionReps: group.filter((run) => run.zeroCriterion).map((run) => run.rep),
      failedReps: group.filter((run) => run.status !== 'completed' || !run.judgeValid).map((run) => run.rep),
      meanTokensIn: mean(group.map((run) => run.tokensIn)),
    };
  }
}

const overall = {};
for (const condition of CONDITIONS) {
  const taskMedians = TASKS.map((task) => byTask[task][condition] && byTask[task][condition].median).filter(
    (value) => value !== null && value !== undefined,
  );
  const group = runs.filter((run) => run.condition === condition);
  overall[condition] = {
    tasksScored: taskMedians.length,
    median: mean(taskMedians),
    probeRate: mean(group.map((run) => run.probePassRate).filter((value) => value !== null)),
    catastrophic: Object.values(byTask).some((perTask) => perTask[condition] && perTask[condition].catastrophic),
    meanTokensIn: mean(group.map((run) => run.tokensIn)),
  };
}

const rule = [];
let decision = 'inconclusive';
if (overall.A.tasksScored === TASKS.length && overall.C.tasksScored === TASKS.length) {
  const aMinusC = overall.A.median - overall.C.median;
  const bMinusC = overall.B.median - overall.C.median;

  if (aMinusC >= 2 && overall.A.probeRate >= overall.C.probeRate && !overall.A.catastrophic) {
    decision = 'keep-full';
    rule.push(`KEEP A: median A (${round(overall.A.median)}) >= median C (${round(overall.C.median)}) + 2.`);
  } else if (bMinusC >= 1 && !overall.B.catastrophic) {
    decision = 'keep-domain';
    rule.push(
      `KEEP B: median B (${round(overall.B.median)}) >= median C (${round(overall.C.median)}) + 1. A did not clear +2.`,
    );
  } else {
    decision = 'keep-minimal';
    rule.push(
      `KEEP C: A delta ${round(aMinusC)} < 2 and B delta ${round(bMinusC)} < 1 versus C (${round(overall.C.median)}).`,
    );
  }

  for (const condition of CONDITIONS) {
    const harmful = overall[condition].median <= overall.C.median - 1;
    overall[condition].harmful = harmful;
    if (harmful) rule.push(`${condition} is harmful: median at least 1.0 below C; its unique text is deleted.`);
  }
} else {
  rule.push('Not enough scored replicates to apply the rule.');
}

// Which instructed files were never opened, per condition (Read tool only).
const neverOpened = {};
for (const condition of CONDITIONS) {
  const group = runs.filter((run) => run.condition === condition);
  const counts = new Map();
  for (const run of group) {
    for (const entry of run.instructedFiles) {
      const file = typeof entry === 'string' ? entry : entry.path;
      if (!file || file === 'AGENTS.md' || file === 'CLAUDE.md') continue;
      const record = counts.get(file) || { file, present: 0, opened: 0, runs: [] };
      record.present += 1;
      const opened =
        (Array.isArray(entry.openedByRun) && entry.openedByRun.includes(run.runId)) ||
        (typeof entry.opened === 'boolean' && entry.opened);
      if (opened) {
        record.opened += 1;
        record.runs.push(run.runId);
      }
      counts.set(file, record);
    }
  }
  neverOpened[condition] = [...counts.values()];
}

const output = {
  generatedAt: new Date().toISOString(),
  tasks: TASKS,
  conditions: CONDITIONS,
  overall,
  byTask,
  decision,
  rule,
  neverOpened,
  runs: runs.map((run) => ({
    runId: run.runId,
    condition: run.condition,
    task: run.task,
    rep: run.rep,
    status: run.status,
    score: run.score,
    judgeValid: run.judgeValid,
    probePassRate: run.probePassRate,
    typecheckPassed: run.typecheckPassed,
    npmTestPassed: run.npmTestPassed,
    tokensIn: run.tokensIn,
    tokensOut: run.tokensOut,
    durationMs: run.durationMs,
    openedFiles: run.openedFiles,
  })),
};

writeJson(path.join(evalDir, 'results', 'decision.json'), output);

const header = ['task', ...CONDITIONS].join('\t');
console.log(header);
for (const task of TASKS) {
  const cells = CONDITIONS.map((condition) => {
    const entry = byTask[task][condition];
    if (!entry) return '-';
    return `${entry.median} (${entry.scores.join(',')}) probe=${round(entry.probeRate)}`;
  });
  console.log([task, ...cells].join('\t'));
}
console.log('');
for (const condition of CONDITIONS) {
  console.log(
    `${condition}: median=${round(overall[condition].median)} probe=${round(overall[condition].probeRate)} tokensIn=${Math.round(overall[condition].meanTokensIn ?? 0)}`,
  );
}
console.log('');
console.log(`DECISION: ${decision}`);
for (const line of rule) console.log(`- ${line}`);
const npmTestFailures = runs.filter((run) => run.npmTestPassed === false).map((run) => run.runId);
if (npmTestFailures.length > 0) {
  console.log(`npm test failures (probe id "npm-test"): ${npmTestFailures.join(', ')}`);
}
