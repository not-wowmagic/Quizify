// Collect the worker's changes from the variant worktree.

import path from 'node:path';
import { GIT_TEXT, git, gitAllow, writeJson, writeText } from './util.mjs';

function parseNameStatus(text) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    const status = parts[0];
    if (status.startsWith('R') || status.startsWith('C')) {
      out.push({ status, oldPath: parts[1], path: parts[2] });
    } else {
      out.push({ status, path: parts[1] });
    }
  }
  return out;
}

function parseNumstat(text) {
  const map = new Map();
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    const added = parts[0] === '-' ? null : Number(parts[0]);
    const deleted = parts[1] === '-' ? null : Number(parts[1]);
    const file = parts[2];
    map.set(file, { added, deleted, binary: parts[0] === '-' });
  }
  return map;
}

export function collectRun({ worktree, baseSha, variantSha, runDir }) {
  const statusBefore = git(worktree, ['status', '--porcelain']);
  const headBefore = git(worktree, ['rev-parse', 'HEAD']).trim();

  git(worktree, [...GIT_TEXT, 'add', '-A']);

  const headSha = git(worktree, ['rev-parse', 'HEAD']).trim();
  const diff = git(worktree, [...GIT_TEXT, 'diff', '--cached', '--no-color', '--no-ext-diff', variantSha]);
  const worktreeDiff = git(worktree, [...GIT_TEXT, 'diff', '--no-color', '--no-ext-diff', variantSha]);
  const unstaged = git(worktree, [...GIT_TEXT, 'diff', '--no-color', '--no-ext-diff']);
  const committed = git(worktree, [...GIT_TEXT, 'diff', '--no-color', '--no-ext-diff', variantSha, headSha]);
  const stat = git(worktree, [...GIT_TEXT, 'diff', '--cached', '--stat', variantSha]);
  const nameStatus = parseNameStatus(
    git(worktree, [...GIT_TEXT, 'diff', '--cached', '--name-status', '-M', variantSha]),
  );
  const numstat = parseNumstat(git(worktree, [...GIT_TEXT, 'diff', '--cached', '--numstat', '-M', variantSha]));

  const untrackedBefore = gitAllow(worktree, ['ls-files', '--others', '--exclude-standard']).stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const commits = gitAllow(worktree, ['log', '--format=%h%x09%s', `${variantSha}..HEAD`]).stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const changed = nameStatus.map((entry) => {
    const stats = numstat.get(entry.path) || numstat.get(entry.oldPath) || {
      added: null,
      deleted: null,
      binary: false,
    };
    return { ...entry, ...stats };
  });

  writeText(path.join(runDir, 'diff.patch'), diff);
  writeText(path.join(runDir, 'diff_worktree.patch'), worktreeDiff);
  writeText(path.join(runDir, 'diff_unstaged.patch'), unstaged);
  writeText(path.join(runDir, 'diff_committed.patch'), committed);
  writeText(path.join(runDir, 'status.txt'), statusBefore);
  writeText(path.join(runDir, 'diff.stat.txt'), stat);
  writeText(path.join(runDir, 'git.log'), `${commits.join('\n')}\n`);

  const files = {
    baseSha,
    variantSha,
    headBefore,
    headSha,
    changed,
    untrackedBefore,
    commits,
    diffBytes: Buffer.byteLength(diff, 'utf8'),
    statusBefore: statusBefore.trim(),
    clean: statusBefore.trim() === '',
  };
  writeJson(path.join(runDir, 'files.json'), files);
  return files;
}
