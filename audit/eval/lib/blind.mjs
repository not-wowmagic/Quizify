// Blind a worker diff for the judge: strip metadata that identifies the run,
// the condition, or the tooling, and normalize machine-specific paths.

import fs from 'node:fs';
import path from 'node:path';
import { ensureDir, exists, readJson, sha256, writeJson, writeText } from './util.mjs';

function stripMetadataLine(line) {
  if (/^index [0-9a-f]+\.\.[0-9a-f]+/.test(line)) return null;
  if (/^From [0-9a-f]{7,}/.test(line)) return null;
  if (/^commit [0-9a-f]{7,}/.test(line)) return null;
  if (/^Author:/.test(line)) return null;
  if (/^Date:/.test(line)) return null;
  if (/^Subject:/.test(line)) return null;
  if (/^similarity index \d+%$/.test(line)) return null;
  return line;
}

export function blindDiff(diff, { repo, worktree }) {
  let text = String(diff || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (repo) {
    const repoVariants = [repo, repo.replace(/\\/g, '/'), repo.replace(/\//g, '\\')];
    for (const value of repoVariants) {
      text = text.split(value).join('<repo>');
    }
  }
  if (worktree) {
    const wtVariants = [worktree, worktree.replace(/\\/g, '/'), worktree.replace(/\//g, '\\')];
    for (const value of wtVariants) {
      text = text.split(value).join('<worktree>');
    }
  }
  // Any remaining absolute path that points into the eval temp tree.
  text = text.replace(/[A-Za-z]:[\\/][^\s"'<>|]*quizify-eval[\\/][^\s"'<>|]*/gi, '<worktree>');
  text = text.replace(/[A-Za-z]:[\\/][^\s"'<>|]*quizify-eval[\\/][^\s"'<>|]*/gi, '<worktree>');

  const lines = text.split('\n');
  const kept = [];
  for (const line of lines) {
    const cleaned = stripMetadataLine(line);
    if (cleaned !== null) kept.push(cleaned);
  }
  // Collapse runs of blank lines at the ends but keep internal separation.
  while (kept.length > 0 && kept[0].trim() === '') kept.shift();
  while (kept.length > 0 && kept[kept.length - 1].trim() === '') kept.pop();
  return `${kept.join('\n')}\n`;
}

export function blindRun({ runId, task, diff, repo, worktree, blindDir }) {
  const normalized = blindDiff(diff, { repo, worktree });
  const hash = sha256(`${normalized}\n---\n${task}\n---\n${runId}`);
  const blindId = `b-${hash.slice(0, 12)}`;
  ensureDir(blindDir);
  const patchPath = path.join(blindDir, `${blindId}.patch`);
  writeText(patchPath, normalized);

  const keyPath = path.join(blindDir, 'key.json');
  const key = exists(keyPath) ? readJson(keyPath) : { generatedAt: new Date().toISOString(), runs: {} };
  key.runs[blindId] = {
    runId,
    task,
    patchPath: path.relative(blindDir, patchPath).replace(/\\/g, '/'),
    diffSha256: sha256(normalized),
    addedAt: new Date().toISOString(),
  };
  writeJson(keyPath, key);

  return { blindId, patchPath, diffSha256: sha256(normalized), normalized };
}

export function readBlindPatch(blindDir, blindId) {
  const keyPath = path.join(blindDir, 'key.json');
  if (!exists(keyPath)) throw new Error(`Blind key not found: ${keyPath}`);
  const key = readJson(keyPath);
  const entry = key.runs[blindId];
  if (!entry) throw new Error(`Unknown blind id: ${blindId}`);
  const patchPath = path.resolve(blindDir, entry.patchPath);
  return { entry, patch: fs.readFileSync(patchPath, 'utf8') };
}
