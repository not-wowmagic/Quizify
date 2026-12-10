// Isolated git worktrees for each eval run.

import fs from 'node:fs';
import path from 'node:path';
import {
  copyFileSafe,
  ensureDir,
  exists,
  GIT_TEXT,
  git,
  gitAllow,
  isJunction,
  removeJunction,
  rmrf,
  runSync,
  tempRoot,
  quoteWin,
} from './util.mjs';
import { applyVariant } from './manifest.mjs';

const IDENTITY = ['-c', 'user.name=Quizify Eval', '-c', 'user.email=eval@localhost'];

export function runPaths(runId) {
  const root = tempRoot();
  return {
    root,
    worktree: path.join(root, 'wt', runId),
    home: path.join(root, 'home', runId),
    judge: path.join(root, 'judge', runId),
  };
}

function listWorktrees(repo) {
  const out = git(repo, ['worktree', 'list', '--porcelain']);
  const entries = [];
  let current = null;
  for (const line of out.split(/\r?\n/)) {
    if (line.startsWith('worktree ')) {
      if (current) entries.push(current);
      current = { path: line.slice('worktree '.length) };
    } else if (line.startsWith('branch ') && current) {
      current.branch = line.slice('branch '.length);
    } else if (line === 'detached' && current) {
      current.detached = true;
    }
  }
  if (current) entries.push(current);
  return entries;
}

export function removeWorktree(repo, worktreePath) {
  if (!exists(worktreePath)) {
    // Still prune stale registrations.
    gitAllow(repo, ['worktree', 'prune']);
    return;
  }
  const link = path.join(worktreePath, 'node_modules');
  if (exists(link) && isJunction(link)) {
    removeJunction(link);
  }
  const registered = listWorktrees(repo).some(
    (w) => path.resolve(w.path).toLowerCase() === path.resolve(worktreePath).toLowerCase(),
  );
  if (registered) {
    gitAllow(repo, ['worktree', 'remove', '--force', worktreePath]);
  }
  rmrf(worktreePath);
  gitAllow(repo, ['worktree', 'prune']);
}

function linkNodeModules(repo, worktree) {
  const target = path.join(repo, 'node_modules');
  const link = path.join(worktree, 'node_modules');
  if (!exists(target)) {
    throw new Error(`Repo node_modules not found: ${target}`);
  }
  if (exists(link)) {
    if (isJunction(link)) return { linked: true, already: true, target };
    throw new Error(`worktree already has a non-junction node_modules: ${link}`);
  }
  const result = runSync(
    process.env.ComSpec || 'cmd.exe',
    ['/d', '/s', '/c', `mklink /J ${quoteWin(link)} ${quoteWin(target)}`],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) {
    throw new Error(
      `mklink /J failed (exit ${result.status}) linking ${link} -> ${target}: ${result.stderr || result.stdout}`,
    );
  }
  const probe = path.join(link, 'vitest', 'package.json');
  if (!exists(probe)) {
    throw new Error(`node_modules junction does not resolve: ${link} (missing vitest)`);
  }
  return { linked: true, already: false, target };
}

function copyLocalConfig(repo, worktree, names) {
  const copied = [];
  const skipped = [];
  for (const rel of names || []) {
    const from = path.join(repo, rel);
    const to = path.join(worktree, rel);
    if (!exists(from)) {
      skipped.push({ path: rel, reason: 'absent' });
      continue;
    }
    if (exists(to)) {
      skipped.push({ path: rel, reason: 'already exists' });
      continue;
    }
    copyFileSafe(from, to);
    copied.push(rel);
  }
  return { copied, skipped };
}

function walkFiles(root, base = root, out = []) {
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) walkFiles(full, base, out);
    else out.push(path.relative(base, full).replace(/\\/g, '/'));
  }
  return out;
}

function isTextFile(full) {
  const stat = fs.statSync(full);
  if (!stat.isFile()) return true;
  const buf = fs.readFileSync(full);
  const sample = buf.length > 2_000_000 ? buf.subarray(0, 2_000_000) : buf;
  if (sample.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(sample);
    return true;
  } catch {
    return false;
  }
}

function expectedVariantPaths(worktree, overlay) {
  const expected = new Set();
  for (const entry of overlay.written) expected.add(entry.path);
  for (const entry of overlay.deleted) expected.add(entry);
  for (const entry of overlay.copied) {
    if (entry.skipped) continue;
    const to = entry.to;
    const full = path.join(worktree, to);
    if (!exists(full)) continue;
    if (entry.directory || fs.statSync(full).isDirectory()) {
      for (const file of walkFiles(full)) expected.add(`${to.replace(/\/+$/, '')}/${file}`);
    } else {
      expected.add(to);
    }
  }
  return expected;
}

function parseNameStatus(text) {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split('\t');
      return { status: parts[0], path: parts[parts.length - 1] };
    });
}

export function createVariantWorktree({
  repo,
  baseSha,
  runId,
  conditionId,
  condition,
  manifest,
}) {
  const paths = runPaths(runId);
  const { worktree } = paths;
  ensureDir(path.dirname(worktree));

  if (exists(worktree)) {
    removeWorktree(repo, worktree);
  }

  const listed = listWorktrees(repo).some(
    (w) => path.resolve(w.path).toLowerCase() === path.resolve(worktree).toLowerCase(),
  );
  if (listed) removeWorktree(repo, worktree);

  git(repo, ['worktree', 'add', '--detach', worktree, baseSha]);

  const overlay = applyVariant({ repo, worktree, baseSha, condition });

  // AGENTS.md and CLAUDE.md are gitignored in this repo (`**/AGENTS.md`,
  // `**/CLAUDE.md`), and the base commit has no root AGENTS.md. Every variant
  // must force-add its own instructions.
  for (const rel of ['AGENTS.md', 'CLAUDE.md']) {
    if (exists(path.join(worktree, rel))) git(worktree, [...GIT_TEXT, 'add', '-f', rel]);
  }
  // Force-add the rest of the overlay (.omo and other ignored text too).
  git(worktree, [...GIT_TEXT, 'add', '-A', '-f']);

  // Fail loudly if the variant commit would contain anything that is not an
  // intended text file. node_modules is linked after this point, but a stray
  // binary or a path outside the overlay must never enter the variant commit.
  const staged = parseNameStatus(git(worktree, [...GIT_TEXT, 'diff', '--cached', '--name-status']));
  const expected = expectedVariantPaths(worktree, overlay);
  const unexpected = staged.filter((entry) => !expected.has(entry.path));
  const nonText = [];
  for (const entry of staged) {
    if (entry.status === 'D') continue;
    const full = path.join(worktree, entry.path);
    if (exists(full) && !isTextFile(full)) nonText.push(entry.path);
  }
  const binaryNumstat = git(worktree, [...GIT_TEXT, 'diff', '--cached', '--numstat'])
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((line) => {
      const parts = line.split('\t');
      return parts[0] === '-' && parts[1] === '-';
    })
    .map((line) => line.split('\t').slice(2).join('\t'));

  if (unexpected.length > 0 || nonText.length > 0 || binaryNumstat.length > 0) {
    const problems = [];
    if (unexpected.length > 0) {
      problems.push(`unexpected paths (not in condition overlay): ${unexpected.map((e) => `${e.status} ${e.path}`).join(', ')}`);
    }
    if (nonText.length > 0) problems.push(`non-text files: ${nonText.join(', ')}`);
    if (binaryNumstat.length > 0) problems.push(`binary numstat: ${binaryNumstat.join(', ')}`);
    throw new Error(`Variant commit rejected for condition ${conditionId}: ${problems.join('; ')}`);
  }

  git(worktree, [
    ...GIT_TEXT,
    ...IDENTITY,
    'commit',
    '--allow-empty',
    '-m',
    `eval variant ${conditionId}: ${condition.label}`,
  ]);
  const variantSha = git(worktree, ['rev-parse', 'HEAD']).trim();
  const commitShow = git(worktree, ['show', '--stat', '--name-status', '--format=', 'HEAD']);
  const commitPaths = git(worktree, ['show', '--name-only', '--format=', 'HEAD'])
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const nodeModules = linkNodeModules(repo, worktree);
  const localConfig = copyLocalConfig(repo, worktree, [
    ...(manifest.copyUntracked || []),
    ...(manifest.copyUntrackedExtra || []),
  ]);

  const status = git(worktree, ['status', '--porcelain']).trim();

  return {
    ...paths,
    worktree,
    variantSha,
    baseSha,
    overlay,
    commitShow,
    commitPaths,
    nodeModules,
    localConfig,
    status,
  };
}

export function commitVariantChanges(worktree) {
  git(worktree, ['add', '-A']);
  git(worktree, [...IDENTITY, 'commit', '--allow-empty', '-m', 'eval variant overlay']);
  return git(worktree, ['rev-parse', 'HEAD']).trim();
}
