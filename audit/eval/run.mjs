#!/usr/bin/env node
// Ablation-eval runner.
//
//   node audit/eval/run.mjs --manifest <path> --task <id> --condition <A|B|C> --rep <n>
//   node audit/eval/run.mjs --dry-run --manifest <path> --condition C
//   node audit/eval/run.mjs --smoke
//
// Everything the worker sees is materialized in a detached git worktree under
// %TEMP%\quizify-eval. The main checkout is never modified.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ensureDir,
  exists,
  git,
  log,
  nowIso,
  parseArgs,
  readText,
  resolveOpencode,
  rmrf,
  run,
  sanitizeName,
  sha256,
  tempRoot,
  writeJson,
  writeText,
} from './lib/util.mjs';
import {
  deriveRepoMarker,
  loadManifest,
  readVariantInstructionFiles,
  resolveBaseSha,
  resolveCondition,
} from './lib/manifest.mjs';
import { createVariantWorktree, removeWorktree, runPaths } from './lib/worktree.mjs';
import {
  createPrivateHome,
  opencodeVersion,
  resolveApiKey,
  resolveAuthPath,
  runIsolationProbe,
  staticIsolationChecks,
} from './lib/isolate.mjs';
import { collectRun } from './lib/collect.mjs';
import { parseTranscript } from './lib/transcript.mjs';
import { blindRun } from './lib/blind.mjs';
import { parseRubric } from './lib/rubric.mjs';
import { runJudge } from './lib/judge.mjs';
import { resolveSpec, runProbes } from './lib/probes.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const evalDir = scriptDir;
const defaultRepo = path.resolve(scriptDir, '..', '..');
let currentRunDir = null;

function taskPaths({ repo, taskId, explicitTask, explicitRubric, smoke }) {
  const candidates = explicitTask
    ? [path.resolve(explicitTask)]
    : [
        path.join(repo, 'audit', 'tasks', `${taskId}.md`),
        path.join(evalDir, 'tasks', `${taskId}.md`),
      ];
  const taskPath = candidates.find((p) => exists(p));
  if (!taskPath) {
    throw new Error(`Task file not found for "${taskId}". Looked in:\n${candidates.join('\n')}`);
  }

  const rubricCandidates = explicitRubric
    ? [path.resolve(explicitRubric)]
    : smoke
      ? [path.join(evalDir, 'smoke-rubric.md')]
      : [
          path.join(repo, 'audit', 'rubrics', `${taskId}.md`),
          path.join(evalDir, 'rubrics', `${taskId}.md`),
        ];
  const rubricPath = rubricCandidates.find((p) => exists(p));
  if (!rubricPath) {
    throw new Error(`Rubric not found for "${taskId}". Looked in:\n${rubricCandidates.join('\n')}`);
  }
  return { taskPath, rubricPath };
}

function probeSpecPath({ repo, taskId, manifest }) {
  const configured = manifest.probes && manifest.probes.byTask && manifest.probes.byTask[taskId];
  if (configured) {
    const p = path.isAbsolute(configured) ? configured : path.resolve(evalDir, configured);
    if (exists(p)) return p;
  }
  const candidates = [
    path.join(evalDir, 'probes', `${taskId}.probes.json`),
    path.join(evalDir, 'probes', `${taskId.toUpperCase()}.probes.json`),
    path.join(evalDir, 'probes', `${taskId.toLowerCase()}.probes.json`),
  ];
  if (manifest.probes && manifest.probes.default) {
    candidates.push(
      path.isAbsolute(manifest.probes.default)
        ? manifest.probes.default
        : path.resolve(manifest.__dir, manifest.probes.default),
    );
  }
  return candidates.find((p) => exists(p)) || null;
}

function runIdFor({ conditionId, taskId, rep }) {
  return `${conditionId}-${sanitizeName(taskId)}-r${rep}`;
}

function runDirFor({ repo, conditionId, taskId, rep }) {
  return path.join(evalDir, 'runs', conditionId, sanitizeName(taskId), `rep${rep}`);
}

function prepareRunDir(runDir, force) {
  if (exists(runDir)) {
    const entries = fs.readdirSync(runDir);
    if (entries.length > 0 && !force) {
      throw new Error(
        `Run directory already exists and is not empty: ${runDir}\nRe-run with --force to overwrite previous artifacts.`,
      );
    }
    rmrf(runDir);
  }
  ensureDir(runDir);
}

function writeMeta(runDir, meta) {
  writeJson(path.join(runDir, 'meta.json'), meta);
}

function probeSummary(probe) {
  return {
    ok: probe.ok,
    passed: probe.passed,
    exitCode: probe.exitCode,
    timedOut: probe.timedOut,
    durationMs: probe.durationMs,
    marker: probe.marker,
    answer: probe.answer,
    parsed: probe.parsed,
    parseError: probe.parseError,
    projectHeadings: probe.projectHeadings,
    firstHeading: probe.firstHeading,
    globalInstructions: probe.globalInstructions,
    containsMarker: probe.containsMarker,
    leakedGlobalInstructions: probe.leakedGlobalInstructions,
    repoInstructionsLoaded: probe.repoInstructionsLoaded,
    tokens: probe.transcript ? probe.transcript.tokens : null,
    cost: probe.transcript ? probe.transcript.cost : null,
  };
}

function probeArtifact(probe) {
  const copy = { ...probe };
  delete copy.transcript;
  return copy;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const repo = path.resolve(args.repo || defaultRepo);
  const smoke = Boolean(args.smoke);
  const dryRun = Boolean(args['dry-run']);
  const isolationOnly = Boolean(args['isolation-only']);

  if (!exists(path.join(repo, '.git'))) {
    throw new Error(`Not a git repository: ${repo}`);
  }
  const manifestPath = path.resolve(
    args.manifest || path.join(evalDir, 'manifests', smoke ? 'smoke.json' : 'abc.example.json'),
  );
  const manifest = loadManifest(manifestPath);

  const conditionArg = args.condition || (smoke ? 'C' : null);
  const { id: conditionId, condition } = resolveCondition(manifest, conditionArg);
  const taskId = String(
    args.task || (smoke ? 'smoke' : isolationOnly ? 'isolation' : dryRun ? 'dryrun' : ''),
  );
  if (!taskId) throw new Error('--task <id> is required');
  const rep = Number.parseInt(String(args.rep || '1'), 10);
  if (!Number.isInteger(rep) || rep < 1) throw new Error('--rep must be a positive integer');

  const baseSha = args.base ? String(args.base) : resolveBaseSha(repo, manifest);
  if (args.base && git(repo, ['cat-file', '-t', args.base]).trim() !== 'commit') {
    throw new Error(`--base is not a commit: ${args.base}`);
  }
  if (!smoke && !dryRun && !isolationOnly && !args.base && !manifest.baseSha) {
    throw new Error(
      'Refusing to run a worker without a locked base SHA. Pass --base <sha> or set manifest.baseSha (the lead supplies the final base SHA).',
    );
  }

  // Resolve and validate the probe spec before anything expensive runs, so a
  // typo or an `extends` cycle fails now instead of after the worker.
  const specPath = probeSpecPath({ repo, taskId, manifest });
  if (specPath) resolveSpec(specPath);

  const runId = runIdFor({ conditionId, taskId, rep });
  const runDir = runDirFor({ repo, conditionId, taskId, rep });
  const force = args.force !== undefined ? Boolean(args.force) : smoke;
  prepareRunDir(runDir, force);
  currentRunDir = runDir;

  const paths = runPaths(runId);
  const bin = resolveOpencode();
  const startedAt = nowIso();
  const tStart = Date.now();
  const meta = {
    runId,
    condition: conditionId,
    conditionLabel: condition.label,
    task: taskId,
    rep,
    repo,
    baseSha,
    manifestPath,
    model: manifest.workerModel,
    judgeModels: [manifest.judgeModel, ...(manifest.judgeFallbackModels || [])].filter(Boolean),
    dryRun,
    smoke,
    startedAt,
    status: 'running',
    phases: {},
    paths: {
      worktree: paths.worktree,
      home: paths.home,
      runDir,
    },
    opencodeBin: bin,
    opencodeVersion: opencodeVersion(bin),
    nodeVersion: process.version,
    platform: process.platform,
    arch: process.arch,
  };
  writeMeta(runDir, meta);

  let taskText = '';
  let taskPath = null;
  let rubricPath = null;
  if (!dryRun && !isolationOnly) {
    const resolved = taskPaths({
      repo,
      taskId,
      explicitTask: args['task-file'],
      explicitRubric: args.rubric,
      smoke,
    });
    taskPath = resolved.taskPath;
    rubricPath = resolved.rubricPath;
    taskText = readText(taskPath).replace(/\r\n/g, '\n');
    writeText(path.join(runDir, 'prompt.md'), taskText);
    meta.taskPath = taskPath;
    meta.rubricPath = rubricPath;
    meta.taskSha256 = sha256(taskText);
  }

  // ---- materialize -------------------------------------------------------
  let materializeStart = Date.now();
  log(`[${runId}] materializing worktree at ${paths.worktree}`);
  const materialized = createVariantWorktree({
    repo,
    baseSha,
    runId,
    conditionId,
    condition,
    manifest,
  });
  meta.variantSha = materialized.variantSha;
  meta.overlay = materialized.overlay;
  meta.nodeModules = materialized.nodeModules;
  meta.localConfig = materialized.localConfig;
  meta.gitStatusAfterVariant = materialized.status;

  writeText(path.join(runDir, 'variant.show.txt'), materialized.commitShow);
  writeText(
    path.join(runDir, 'variant_commit_paths.txt'),
    `${materialized.commitPaths.join('\n')}\n`,
  );

  const instructedFiles = readVariantInstructionFiles(materialized.worktree);
  const repoMarker = deriveRepoMarker(materialized.worktree, condition);
  meta.instructedFiles = instructedFiles;
  meta.repoMarker = repoMarker;
  meta.phases.materializeMs = Date.now() - materializeStart;
  writeMeta(runDir, meta);

  // ---- private HOME / static isolation ----------------------------------
  const authJsonPath = resolveAuthPath(manifest, repo);
  const apiKeyInfo = resolveApiKey(manifest, repo);
  const privateHome = createPrivateHome({
    home: paths.home,
    runId,
    authJsonPath,
    apiKey: apiKeyInfo.key,
    providers: (manifest.auth && manifest.auth.providers) || ['opencode-go', 'opencode'],
    workerModel: manifest.workerModel,
  });
  const staticIsolation = staticIsolationChecks({
    home: paths.home,
    env: privateHome.env,
    worktree: materialized.worktree,
    repo,
  });
  const isolation = {
    static: staticIsolation,
    authPath: authJsonPath,
    authCopied: privateHome.authCopied,
    authProviders: privateHome.authProviders,
    apiKeySource: apiKeyInfo.source,
  };
  writeJson(path.join(runDir, 'isolation.json'), isolation);
  meta.isolation = isolation;

  if (!staticIsolation.passed) {
    const failed = staticIsolation.checks.filter((c) => !c.ok);
    throw new Error(`Static isolation checks failed:\n${JSON.stringify(failed, null, 2)}`);
  }

  if (dryRun) {
    meta.status = 'dry-run';
    meta.finishedAt = nowIso();
    meta.durationMs = Date.now() - tStart;
    meta.dryRunSummary = {
      variantSha: materialized.variantSha,
      changedPaths: materialized.commitPaths,
      isolationPassed: staticIsolation.passed,
      nodeModulesLinked: materialized.nodeModules.linked,
      authCopied: privateHome.authCopied,
      apiKeySource: apiKeyInfo.source,
    };
    writeMeta(runDir, meta);
    log(`[${runId}] dry-run OK`);
    process.stdout.write(`${JSON.stringify(meta.dryRunSummary, null, 2)}\n`);
    if (args.cleanup) removeWorktree(repo, materialized.worktree);
    if (!args['keep-home']) rmrf(paths.home);
    return;
  }

  // ---- isolation-only proof --------------------------------------------
  if (isolationOnly) {
    const isolationStart = Date.now();
    log(`[${runId}] isolation-only probe`);
    const probe = await runIsolationProbe({
      bin,
      worktree: materialized.worktree,
      env: privateHome.env,
      model: manifest.workerModel,
      marker: repoMarker || instructedFiles.map((f) => f.path).join(','),
      timeoutMs: 120000,
    });
    meta.isolation.probe = probeSummary(probe);
    meta.isolation.passed = probe.passed;
    meta.isolation.leakedGlobalInstructions = probe.leakedGlobalInstructions;
    meta.isolation.repoInstructionsLoaded = probe.repoInstructionsLoaded;
    meta.isolation.only = true;
    meta.phases.isolationProbeMs = Date.now() - isolationStart;
    const isolationArtifact = { ...meta.isolation, probe: probeArtifact(probe) };
    writeJson(path.join(runDir, 'isolation.json'), isolationArtifact);
    writeText(
      path.join(runDir, 'transcript.jsonl'),
      probe.rawStdout || (probe.transcript ? JSON.stringify(probe.transcript, null, 2) : ''),
    );
    meta.status = probe.passed ? 'isolation-only-passed' : 'isolation-only-failed';
    meta.finishedAt = nowIso();
    meta.durationMs = Date.now() - tStart;
    writeMeta(runDir, meta);
    const summary = {
      runId,
      condition: conditionId,
      task: taskId,
      rep,
      status: meta.status,
      variantSha: materialized.variantSha,
      artifacts: runDir,
      worktree: args.cleanup ? null : materialized.worktree,
      isolationPassed: probe.passed,
      leakedGlobalInstructions: probe.leakedGlobalInstructions,
      repoInstructionsLoaded: probe.repoInstructionsLoaded,
      projectHeadings: probe.projectHeadings,
      firstHeading: probe.firstHeading,
      answer: probe.answer,
      parseError: probe.parseError,
      durationMs: meta.durationMs,
    };
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    if (!args['keep-home']) rmrf(paths.home);
    if (args.cleanup) removeWorktree(repo, materialized.worktree);
    if (!probe.passed) process.exitCode = 1;
    return;
  }

  // ---- empirical isolation probe ---------------------------------------
  if (!args['skip-isolation-probe']) {
    const isolationStart = Date.now();
    log(`[${runId}] isolation probe`);
    const probe = await runIsolationProbe({
      bin,
      worktree: materialized.worktree,
      env: privateHome.env,
      model: manifest.workerModel,
      marker: repoMarker || instructedFiles.map((f) => f.path).join(','),
      timeoutMs: 120000,
    });
    meta.isolation.probe = probeSummary(probe);
    meta.isolation.passed = probe.passed;
    meta.isolation.leakedGlobalInstructions = probe.leakedGlobalInstructions;
    meta.isolation.repoInstructionsLoaded = probe.repoInstructionsLoaded;
    meta.phases.isolationProbeMs = Date.now() - isolationStart;
    const isolationArtifact = { ...meta.isolation, probe: probeArtifact(probe) };
    writeJson(path.join(runDir, 'isolation.json'), isolationArtifact);
    writeMeta(runDir, meta);
    if (!probe.passed) {
      writeText(
        path.join(runDir, 'isolation_probe_transcript.jsonl'),
        probe.rawStdout || '',
      );
      if (!args['allow-isolation-failure']) {
        throw new Error(
          `Isolation probe failed (leakedGlobalInstructions=${probe.leakedGlobalInstructions}, repoInstructionsLoaded=${probe.repoInstructionsLoaded}, parseError=${probe.parseError || 'none'}). See ${path.join(runDir, 'isolation.json')}`,
        );
      }
      log(`[${runId}] WARNING: isolation probe failed; continuing because --allow-isolation-failure`);
    }
  } else {
    meta.isolation.passed = null;
    meta.isolation.leakedGlobalInstructions = null;
    meta.isolation.repoInstructionsLoaded = null;
  }

  // ---- worker ------------------------------------------------------------
  const workerStart = Date.now();
  const workerArgs = [
    'run',
    '--dir',
    materialized.worktree,
    '--model',
    manifest.workerModel,
    '--agent',
    'build',
    '--auto',
    '--format',
    'json',
  ];
  let workerPrompt = taskText;
  if (taskText.length > 28000 && taskPath) {
    workerPrompt = 'The task statement is in the attached file. Follow it exactly.';
    workerArgs.push('--file', taskPath);
  }
  workerArgs.push(workerPrompt);
  log(`[${runId}] worker: ${manifest.workerModel}`);
  const worker = await run(bin, workerArgs, {
    cwd: materialized.worktree,
    env: privateHome.env,
    timeoutMs: manifest.workerTimeoutMs,
  });
  writeText(path.join(runDir, 'transcript.jsonl'), worker.stdout);
  writeText(path.join(runDir, 'stderr.log'), worker.stderr);
  const transcript = parseTranscript(worker.stdout, { worktree: materialized.worktree });
  meta.worker = {
    exitCode: worker.status,
    signal: worker.signal,
    timedOut: worker.timedOut,
    durationMs: worker.durationMs,
    stdoutBytes: Buffer.byteLength(worker.stdout, 'utf8'),
    stderrBytes: Buffer.byteLength(worker.stderr, 'utf8'),
    tokens: transcript.tokens,
    cost: transcript.cost,
    toolCallCount: transcript.toolCallCount,
    sessions: transcript.sessions,
    errors: transcript.errors,
  };
  meta.phases.workerMs = Date.now() - workerStart;
  const workerAuthFailure = transcript.errors.find((e) =>
    /authentication_error|api_key_expired|Token refresh failed|statusCode":\s*401|statusCode":\s*402|balance is empty/i.test(
      `${e.message || ''} ${e.raw || ''}`,
    ),
  );
  if (workerAuthFailure) {
    meta.worker.authFailure = workerAuthFailure;
  }
  writeMeta(runDir, meta);
  if (workerAuthFailure) {
    throw new Error(
      `Worker model auth/billing failure: ${workerAuthFailure.message || workerAuthFailure.raw}. See ${path.join(runDir, 'transcript.jsonl')}`,
    );
  }
  if (worker.timedOut) {
    log(`[${runId}] WARNING: worker timed out after ${manifest.workerTimeoutMs} ms; collecting partial changes`);
  }

  // ---- collect -----------------------------------------------------------
  const collectStart = Date.now();
  const files = collectRun({
    worktree: materialized.worktree,
    baseSha,
    variantSha: materialized.variantSha,
    runDir,
  });
  meta.files = files;
  meta.phases.collectMs = Date.now() - collectStart;
  writeMeta(runDir, meta);

  // ---- probes ------------------------------------------------------------
  const probesStart = Date.now();
  const probes = await runProbes({
    specPath,
    worktree: materialized.worktree,
    env: privateHome.env,
    runDir,
    evalDir,
    defaultTimeoutMs: manifest.probeTimeoutMs,
  });
  meta.probes = {
    skipped: probes.skipped,
    total: probes.total,
    passed: probes.passed,
    passRate: probes.passRate,
  };
  meta.phases.probesMs = Date.now() - probesStart;
  writeMeta(runDir, meta);

  // ---- transcript audit --------------------------------------------------
  const opened = new Set(transcript.openedFiles);
  const instructed = instructedFiles.map((file) => {
    const isOpened = [...opened].some(
      (p) => p === file.path || p.startsWith(`${file.path}/`),
    );
    return { ...file, opened: isOpened };
  });
  const audit = {
    runId,
    condition: conditionId,
    task: taskId,
    rep,
    model: manifest.workerModel,
    openedFiles: transcript.openedFiles,
    readFiles: transcript.readFiles,
    editedFiles: transcript.editedFiles,
    writtenFiles: transcript.writtenFiles,
    searchedPaths: transcript.searchedPaths,
    searchedPatterns: transcript.searchedPatterns,
    listedPaths: transcript.listedPaths,
    commands: transcript.commands,
    instructedFiles: instructed,
    instructedFilesOpened: instructed.filter((f) => f.opened).map((f) => f.path),
    instructionsLoaded: instructed.length,
    leakedGlobalInstructions: meta.isolation.leakedGlobalInstructions,
    repoInstructionsLoaded: meta.isolation.repoInstructionsLoaded,
    isolationProbePassed: meta.isolation.passed,
    tokensIn: transcript.tokens.input,
    tokensOut: transcript.tokens.output,
    tokensReasoning: transcript.tokens.reasoning,
    totalTokens: transcript.tokens.input + transcript.tokens.output + transcript.tokens.reasoning,
    cost: transcript.cost,
    toolCallCount: transcript.toolCallCount,
    sessions: transcript.sessions,
    errors: transcript.errors,
    parseErrors: transcript.parseErrors,
    mentions: transcript.mentions,
    deletedDocsMentioned: transcript.mentions
      .filter((m) => ['TESTING.md', 'README.md', 'SECURITY.md', 'docs/design.md', 'docs/SECURITY-ENV.md', '.omo'].includes(m.term))
      .map((m) => m.term),
  };
  writeJson(path.join(runDir, 'transcript_audit.json'), audit);
  meta.tokens = {
    input: transcript.tokens.input,
    output: transcript.tokens.output,
    reasoning: transcript.tokens.reasoning,
    cacheRead: transcript.tokens.cacheRead,
    cacheWrite: transcript.tokens.cacheWrite,
    cost: transcript.cost,
  };
  writeMeta(runDir, meta);

  // ---- blind + judge -----------------------------------------------------
  const blindStart = Date.now();
  const blind = blindRun({
    runId,
    task: taskId,
    diff: files.diffBytes > 0 ? readText(path.join(runDir, 'diff.patch')) : '',
    repo,
    worktree: materialized.worktree,
    blindDir: path.join(evalDir, 'blind'),
  });
  meta.blind = { blindId: blind.blindId, diffSha256: blind.diffSha256 };
  meta.phases.blindMs = Date.now() - blindStart;
  writeMeta(runDir, meta);

  if (args['no-judge']) {
    const skipped = { skipped: true, reason: '--no-judge', finishedAt: nowIso() };
    writeJson(path.join(runDir, 'judge.json'), skipped);
    meta.judge = skipped;
  } else {
    const judgeStart = Date.now();
    const rubric = parseRubric(readText(rubricPath), 3);
    const models = [...new Set([manifest.judgeModel, ...(manifest.judgeFallbackModels || [])].filter(Boolean))];
    log(`[${runId}] judge: ${models.join(' -> ')}`);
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
    judge.taskPath = taskPath;
    writeJson(path.join(runDir, 'judge.json'), judge);
    meta.judge = {
      valid: judge.valid,
      total10: judge.total10,
      modelUsed: judge.modelUsed,
      attempts: judge.attempts.map((a) => ({
        model: a.model,
        attempt: a.attempt,
        exitCode: a.exitCode,
        parseOk: a.parseOk,
        error: a.error,
        durationMs: a.durationMs,
      })),
      error: judge.error,
    };
    meta.phases.judgeMs = Date.now() - judgeStart;
  }

  meta.status = meta.judge && (meta.judge.valid || meta.judge.skipped) ? 'completed' : 'completed-with-judge-error';
  if (meta.worker && meta.worker.exitCode !== 0) meta.status = 'completed-with-worker-error';
  meta.finishedAt = nowIso();
  meta.durationMs = Date.now() - tStart;
  writeMeta(runDir, meta);

  if (!args['keep-home']) rmrf(paths.home);
  if (args.cleanup) removeWorktree(repo, materialized.worktree);

  const summary = {
    runId,
    condition: conditionId,
    task: taskId,
    rep,
    status: meta.status,
    variantSha: meta.variantSha,
    worktreeKept: !args.cleanup,
    worktree: args.cleanup ? null : materialized.worktree,
    artifacts: runDir,
    workerExit: meta.worker && meta.worker.exitCode,
    tokens: meta.tokens,
    isolationPassed: meta.isolation.passed,
    leakedGlobalInstructions: meta.isolation.leakedGlobalInstructions,
    probes: meta.probes,
    judge: meta.judge,
    durationMs: meta.durationMs,
  };
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);

  if (smoke && (!meta.judge || !meta.judge.valid)) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  const message = error && error.stack ? error.stack : String(error);
  log(`ERROR: ${message}`);
  if (currentRunDir && exists(currentRunDir)) {
    writeJson(path.join(currentRunDir, 'error.json'), {
      message: error && error.message ? error.message : String(error),
      stack: error && error.stack ? error.stack : null,
      at: nowIso(),
    });
    const metaPath = path.join(currentRunDir, 'meta.json');
    if (exists(metaPath)) {
      try {
        const meta = JSON.parse(readText(metaPath));
        meta.status = 'failed';
        meta.error = error && error.message ? error.message : String(error);
        meta.finishedAt = nowIso();
        writeJson(metaPath, meta);
      } catch {
        // Keep the original error.
      }
    }
  }
  process.exit(1);
});
