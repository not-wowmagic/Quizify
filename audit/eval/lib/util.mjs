// Shared utilities for the ablation-eval harness.
// Plain Node >= 22, no dependencies. Windows-first, but not Windows-only.

import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const isWin = process.platform === 'win32';

// Keep index/worktree bytes stable regardless of the host repo's autocrlf.
export const GIT_TEXT = ['-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false'];

export function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

export function exists(p) {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

export function readText(p) {
  return fs.readFileSync(p, 'utf8');
}

export function writeText(p, text) {
  ensureDir(path.dirname(p));
  fs.writeFileSync(p, text, 'utf8');
}

export function readJson(p) {
  return JSON.parse(readText(p));
}

export function writeJson(p, value) {
  writeText(p, `${JSON.stringify(value, null, 2)}\n`);
}

export function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

export function nowIso() {
  return new Date().toISOString();
}

export function sanitizeName(value) {
  return String(value).replace(/[^A-Za-z0-9._-]+/g, '_');
}

export function toBool(value, fallback = false) {
  if (value === undefined || value === null) return fallback;
  if (value === true || value === 'true' || value === '1' || value === 'yes') return true;
  if (value === false || value === 'false' || value === '0' || value === 'no') return false;
  return fallback;
}

export function toInt(value, fallback) {
  const n = Number.parseInt(String(value), 10);
  return Number.isFinite(n) ? n : fallback;
}

export function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      out._.push(arg);
      continue;
    }
    const eq = arg.indexOf('=');
    if (eq !== -1) {
      out[arg.slice(2, eq)] = arg.slice(eq + 1);
      continue;
    }
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      out[key] = next;
      i += 1;
    } else {
      out[key] = true;
    }
  }
  return out;
}

export function median(values) {
  const nums = values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (nums.length === 0) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 === 1 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

export function mean(values) {
  const nums = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (nums.length === 0) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export function round(value, digits = 2) {
  if (value === null || value === undefined || !Number.isFinite(value)) return value;
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

export function truncate(text, max = 20000) {
  if (typeof text !== 'string') return '';
  if (text.length <= max) return text;
  const head = text.slice(0, Math.floor(max * 0.7));
  const tail = text.slice(-Math.floor(max * 0.25));
  return `${head}\n\n[... ${text.length - head.length - tail.length} chars truncated ...]\n\n${tail}`;
}

// Windows cmd.exe quoting. Only used for .cmd/.bat shims and shell probes.
export function quoteWin(arg) {
  const s = String(arg);
  if (s === '') return '""';
  if (!/[\s"&|<>^()%!]/.test(s)) return s;
  return `"${s.replace(/"/g, '""')}"`;
}

export function quotePosix(arg) {
  const s = String(arg);
  if (s === '') return "''";
  if (!/[\s"'$`\\!*?[\]{}()<>|&;]/.test(s)) return s;
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

export function quoteArg(arg) {
  return isWin ? quoteWin(arg) : quotePosix(arg);
}

export function commandLine(command, args) {
  return [command, ...args].map(quoteArg).join(' ');
}

export function resolveOpencode() {
  if (process.env.EVAL_OPENCODE_BIN) {
    return process.env.EVAL_OPENCODE_BIN;
  }
  const which = spawnSync(isWin ? 'where.exe' : 'which', ['opencode'], {
    encoding: 'utf8',
    windowsHide: true,
  });
  if (which.status === 0) {
    const lines = which.stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const exe = lines.find((l) => l.toLowerCase().endsWith('opencode.exe'));
    if (exe) return exe;
    const cmd = lines.find((l) => /opencode\.(cmd|bat)$/i.test(l)) || lines[0];
    if (cmd && isWin) {
      const candidate = path.join(path.dirname(cmd), 'node_modules', 'opencode-ai', 'bin', 'opencode.exe');
      if (exists(candidate)) return candidate;
    }
    if (cmd) return cmd;
  }
  return 'opencode';
}

/**
 * Run a command asynchronously, capturing stdout/stderr and enforcing a timeout.
 * Never rejects: resolves with {status, stdout, stderr, error, timedOut, durationMs}.
 */
export function run(command, args = [], opts = {}) {
  const {
    cwd,
    env,
    timeoutMs = 0,
    input = null,
    onStdout,
    onStderr,
    shell = false,
  } = opts;

  return new Promise((resolve) => {
    const startedAt = Date.now();
    const useCmdShim = isWin && !shell && /\.(cmd|bat)$/i.test(command);
    const spawnCommand = useCmdShim ? process.env.ComSpec || 'cmd.exe' : command;
    const spawnArgs = useCmdShim
      ? ['/d', '/s', '/c', commandLine(command, args)]
      : shell
        ? args
        : args;

    let child;
    try {
      child = spawn(spawnCommand, spawnArgs, {
        cwd,
        env,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch (error) {
      resolve({
        status: null,
        signal: null,
        stdout: '',
        stderr: String(error && error.stack ? error.stack : error),
        error,
        timedOut: false,
        durationMs: Date.now() - startedAt,
        command,
        args,
      });
      return;
    }

    const stdoutChunks = [];
    const stderrChunks = [];
    let timedOut = false;
    let settled = false;
    let timer = null;
    let killTimer = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      resolve({
        ...result,
        stdout: Buffer.concat(stdoutChunks).toString('utf8'),
        stderr: Buffer.concat(stderrChunks).toString('utf8'),
        timedOut,
        durationMs: Date.now() - startedAt,
        command,
        args,
      });
    };

    child.stdout.on('data', (chunk) => {
      stdoutChunks.push(chunk);
      if (onStdout) onStdout(chunk.toString('utf8'));
    });
    child.stderr.on('data', (chunk) => {
      stderrChunks.push(chunk);
      if (onStderr) onStderr(chunk.toString('utf8'));
    });
    child.on('error', (error) => {
      stderrChunks.push(Buffer.from(String(error && error.message ? error.message : error)));
      finish({ status: null, signal: null, error });
    });
    child.on('close', (status, signal) => {
      finish({ status, signal, error: null });
    });

    if (input !== null) {
      child.stdin.write(input);
    }
    child.stdin.end();

    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        if (!child.pid) return;
        if (isWin) {
          spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
            windowsHide: true,
            stdio: 'ignore',
          });
        } else {
          try {
            child.kill('SIGTERM');
          } catch {
            // ignore
          }
          killTimer = setTimeout(() => {
            try {
              child.kill('SIGKILL');
            } catch {
              // ignore
            }
          }, 2000);
        }
      }, timeoutMs);
    }
  });
}

export function runSync(command, args = [], opts = {}) {
  const result = spawnSync(command, args, {
    cwd: opts.cwd,
    env: opts.env,
    encoding: 'utf8',
    windowsHide: true,
    timeout: opts.timeoutMs || 0,
    maxBuffer: opts.maxBuffer || 64 * 1024 * 1024,
    input: opts.input,
  });
  return {
    status: result.status,
    signal: result.signal,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    error: result.error || null,
  };
}

export function git(cwd, args, opts = {}) {
  const result = runSync('git', args, { ...opts, cwd });
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || '').trim();
    throw new Error(`git ${args.join(' ')} failed in ${cwd} (exit ${result.status}): ${detail}`);
  }
  return result.stdout;
}

export function gitAllow(cwd, args, opts = {}) {
  return runSync('git', args, { ...opts, cwd });
}

export function rmrf(p) {
  if (!p) return;
  fs.rmSync(p, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 });
}

export function isJunction(p) {
  try {
    const stat = fs.lstatSync(p);
    return stat.isSymbolicLink();
  } catch {
    return false;
  }
}

export function removeJunction(p) {
  if (!exists(p)) return;
  if (!isJunction(p)) {
    rmrf(p);
    return;
  }
  const result = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `rmdir ${quoteWin(p)}`], {
    windowsHide: true,
    encoding: 'utf8',
  });
  if (result.status !== 0 && exists(p)) {
    // Last resort; never recurse into a junction target.
    try {
      fs.unlinkSync(p);
    } catch {
      throw new Error(`Could not remove junction ${p}: ${result.stderr}`);
    }
  }
}

export function copyFileSafe(from, to) {
  ensureDir(path.dirname(to));
  fs.copyFileSync(from, to);
}

export function parseDotEnv(text) {
  const out = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

export function readEnvFile(p) {
  if (!p || !exists(p)) return {};
  return parseDotEnv(readText(p));
}

export function homeDir() {
  return process.env.USERPROFILE || process.env.HOME || os.homedir();
}

export function tempRoot() {
  if (process.env.EVAL_TMP) return path.resolve(process.env.EVAL_TMP);
  const base = process.env.LOCALAPPDATA || os.tmpdir();
  return path.join(base, 'Temp', 'quizify-eval');
}

export function log(message) {
  process.stderr.write(`${message}\n`);
}

export function jsonLine(value) {
  return `${JSON.stringify(value)}\n`;
}

export function findFilesRecursive(root, predicate, limit = 10000) {
  const out = [];
  const stack = [root];
  while (stack.length > 0 && out.length < limit) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (predicate(full)) out.push(full);
    }
  }
  return out;
}

export function safeRelative(root, target) {
  const rel = path.relative(root, target);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return target;
  return rel.split(path.sep).join('/');
}
