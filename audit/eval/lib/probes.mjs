// Per-task probe runner. Probes are shell commands run inside the run worktree
// after the worker diff has been captured.

import fs from 'node:fs';
import path from 'node:path';
import {
  ensureDir,
  exists,
  readJson,
  run,
  truncate,
  writeJson,
  writeText,
} from './util.mjs';

function expand(value, vars) {
  if (typeof value !== 'string') return value;
  let out = value;
  for (const [key, replacement] of Object.entries(vars)) {
    out = out.split(`\${${key}}`).join(replacement);
  }
  return out;
}

function copyIntoWorktree({ evalDir, worktree, copy }) {
  const copied = [];
  for (const entry of copy || []) {
    const from = path.isAbsolute(entry.from) ? entry.from : path.resolve(evalDir, entry.from);
    const to = path.join(worktree, entry.to || path.basename(from));
    if (!exists(from)) {
      copied.push({ from, to, skipped: 'absent' });
      continue;
    }
    ensureDir(path.dirname(to));
    fs.copyFileSync(from, to);
    copied.push({ from, to });
  }
  return copied;
}

export async function runProbes({
  specPath,
  worktree,
  env,
  runDir,
  evalDir,
  defaultTimeoutMs = 10 * 60 * 1000,
}) {
  if (!specPath || !exists(specPath)) {
    const skipped = {
      skipped: true,
      reason: specPath ? `probe spec not found: ${specPath}` : 'no probe spec',
      total: 0,
      passed: 0,
      passRate: null,
      results: [],
    };
    writeJson(path.join(runDir, 'probes.json'), skipped);
    return skipped;
  }

  const spec = readJson(specPath);
  const probes = Array.isArray(spec) ? spec : spec.probes || [];
  const copied = copyIntoWorktree({ evalDir, worktree, copy: spec.copy || [] });
  const vars = {
    WORKTREE: worktree,
    EVAL_DIR: evalDir,
    RUN_DIR: runDir,
  };
  const results = [];

  for (const probe of probes) {
    const id = probe.id || `probe-${results.length + 1}`;
    const cwdRel = expand(probe.cwd || '.', vars);
    const cwd = path.resolve(worktree, cwdRel);
    const timeoutMs = Number(probe.timeoutMs || defaultTimeoutMs);
    const expectedExit =
      probe.expectedExit === undefined ? 0 : Number(probe.expectedExit);
    const startedAt = Date.now();

    let result;
    if (Array.isArray(probe.cmd)) {
      const args = probe.cmd.map((a) => expand(String(a), vars));
      result = await run(args[0], args.slice(1), {
        cwd,
        env: { ...env, ...(probe.env || {}) },
        timeoutMs,
      });
    } else if (typeof probe.cmd === 'string') {
      const command = expand(probe.cmd, vars);
      const isWin = process.platform === 'win32';
      const shell = isWin ? process.env.ComSpec || 'cmd.exe' : '/bin/sh';
      const shellArgs = isWin ? ['/d', '/s', '/c', command] : ['-c', command];
      result = await run(shell, shellArgs, {
        cwd,
        env: { ...env, ...(probe.env || {}) },
        timeoutMs,
      });
    } else {
      results.push({
        id,
        pass: false,
        error: 'probe.cmd must be an array or a string',
      });
      continue;
    }

    const combined = `${result.stdout}\n${result.stderr}`;
    let regexOk = true;
    let regexError = null;
    if (probe.stdoutRegex) {
      try {
        regexOk = new RegExp(probe.stdoutRegex).test(combined);
      } catch (error) {
        regexOk = false;
        regexError = `invalid stdoutRegex: ${error.message}`;
      }
    }
    let stderrRegexOk = true;
    let stderrRegexError = null;
    if (probe.stderrRegex) {
      try {
        stderrRegexOk = new RegExp(probe.stderrRegex).test(result.stderr);
      } catch (error) {
        stderrRegexOk = false;
        stderrRegexError = `invalid stderrRegex: ${error.message}`;
      }
    }
    const exitOk = result.status === expectedExit && !result.timedOut;
    const pass = exitOk && regexOk && stderrRegexOk;
    const logPath = path.join(runDir, `probe-${id}.log`);
    writeText(
      logPath,
      [
        `$ ${Array.isArray(probe.cmd) ? probe.cmd.join(' ') : probe.cmd}`,
        `cwd: ${cwd}`,
        `exit: ${result.status} (expected ${expectedExit})`,
        `timedOut: ${result.timedOut}`,
        `durationMs: ${result.durationMs}`,
        '',
        '--- stdout ---',
        result.stdout,
        '--- stderr ---',
        result.stderr,
      ].join('\n'),
    );
    results.push({
      id,
      pass,
      cmd: probe.cmd,
      cwd: path.relative(worktree, cwd).replace(/\\/g, '/') || '.',
      expectedExit,
      exitCode: result.status,
      timedOut: result.timedOut,
      durationMs: Date.now() - startedAt || result.durationMs,
      exitOk,
      regexOk,
      stderrRegexOk,
      regexError,
      stderrRegexError,
      stdoutTail: truncate(result.stdout.split(/\r?\n/).slice(-80).join('\n'), 6000),
      stderrTail: truncate(result.stderr.split(/\r?\n/).slice(-80).join('\n'), 6000),
      logPath,
    });
  }

  const passed = results.filter((r) => r.pass).length;
  const out = {
    skipped: false,
    specPath,
    total: results.length,
    passed,
    passRate: results.length > 0 ? passed / results.length : null,
    copied,
    results,
    finishedAt: new Date().toISOString(),
  };
  writeJson(path.join(runDir, 'probes.json'), out);
  return out;
}
