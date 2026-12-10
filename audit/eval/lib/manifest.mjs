// Manifest loading, validation, and variant overlay application.

import fs from 'node:fs';
import path from 'node:path';
import { ensureDir, exists, git, readJson, readText, rmrf, writeText } from './util.mjs';

const FORBIDDEN_SEGMENTS = new Set(['.git']);

function assertRelative(rel, label) {
  if (typeof rel !== 'string' || rel.length === 0) {
    throw new Error(`${label} must be a non-empty path string`);
  }
  if (path.isAbsolute(rel) || /^[A-Za-z]:[\\/]/.test(rel)) {
    throw new Error(`${label} must be relative to the repo root: ${rel}`);
  }
  const norm = rel.replace(/\\/g, '/');
  if (norm.split('/').includes('..')) {
    throw new Error(`${label} must not contain '..': ${rel}`);
  }
  if (norm.split('/').some((part) => FORBIDDEN_SEGMENTS.has(part))) {
    throw new Error(`${label} must not touch .git: ${rel}`);
  }
  return norm.replace(/^\.\//, '');
}

function globToRegExp(glob) {
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^/]*')
    .replace(/\u0000/g, '.*')
    .replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`);
}

export function loadManifest(manifestPath) {
  const abs = path.resolve(manifestPath);
  if (!exists(abs)) throw new Error(`Manifest not found: ${abs}`);
  const manifest = readJson(abs);
  manifest.__path = abs;
  manifest.__dir = path.dirname(abs);
  manifest.baseRef = manifest.baseRef || 'master';
  manifest.workerModel = manifest.workerModel || 'opencode-go/deepseek-v4.1-flash';
  manifest.judgeModel = manifest.judgeModel || 'openai/gpt-5.5';
  manifest.judgeFallbackModels = manifest.judgeFallbackModels || [];
  manifest.copyUntracked = manifest.copyUntracked || ['.env.local', 'next-env.d.ts'];
  manifest.copyUntrackedExtra = manifest.copyUntrackedExtra || [];
  manifest.workerTimeoutMs = manifest.workerTimeoutMs || 20 * 60 * 1000;
  manifest.judgeTimeoutMs = manifest.judgeTimeoutMs || 8 * 60 * 1000;
  manifest.probeTimeoutMs = manifest.probeTimeoutMs || 10 * 60 * 1000;
  manifest.auth = manifest.auth || {};

  if (!manifest.conditions || typeof manifest.conditions !== 'object') {
    throw new Error('Manifest must have a "conditions" object');
  }
  for (const [id, condition] of Object.entries(manifest.conditions)) {
    if (!condition || typeof condition !== 'object') {
      throw new Error(`Condition ${id} must be an object`);
    }
    condition.label = condition.label || id;
    condition.files = condition.files || {};
    condition.delete = condition.delete || [];
    condition.copyFromRepo = condition.copyFromRepo || [];
    for (const rel of Object.keys(condition.files)) {
      assertRelative(rel, `conditions.${id}.files key`);
      const spec = condition.files[rel];
      if (typeof spec === 'string') continue;
      if (!spec || typeof spec !== 'object') {
        throw new Error(`conditions.${id}.files["${rel}"] must be a string or an object`);
      }
      const modes = ['text', 'fromBase', 'fromBasePath', 'fromRepo', 'fromFile', 'value'].filter(
        (k) => k in spec,
      );
      if (modes.length !== 1) {
        throw new Error(
          `conditions.${id}.files["${rel}"] needs exactly one of text/fromBase/fromBasePath/fromRepo/fromFile/value`,
        );
      }
      if ('fromBase' in spec) assertRelative(spec.fromBase, `conditions.${id}.files["${rel}"].fromBase`);
      if ('fromBasePath' in spec) {
        assertRelative(spec.fromBasePath, `conditions.${id}.files["${rel}"].fromBasePath`);
      }
      if ('fromRepo' in spec) {
        assertRelative(spec.fromRepo, `conditions.${id}.files["${rel}"].fromRepo`);
      }
    }
    for (const rel of condition.delete) {
      assertRelative(rel, `conditions.${id}.delete entry`);
    }
    for (const entry of condition.copyFromRepo) {
      if (!entry || typeof entry !== 'object') {
        throw new Error(`conditions.${id}.copyFromRepo entries must be objects`);
      }
      assertRelative(entry.from, `conditions.${id}.copyFromRepo.from`);
      assertRelative(entry.to || entry.from, `conditions.${id}.copyFromRepo.to`);
    }
    if (condition.probe && condition.probe.repoMarker !== undefined) {
      if (typeof condition.probe.repoMarker !== 'string') {
        throw new Error(`conditions.${id}.probe.repoMarker must be a string`);
      }
    }
  }
  for (const condition of Object.values(manifest.conditions)) {
    condition.__manifestDir = manifest.__dir;
  }
  return manifest;
}

export function resolveCondition(manifest, id) {
  if (!id) throw new Error('Condition is required (A, B, or C)');
  const condition = manifest.conditions[id] || manifest.conditions[String(id).toUpperCase()];
  if (!condition) {
    throw new Error(
      `Unknown condition "${id}". Available: ${Object.keys(manifest.conditions).join(', ')}`,
    );
  }
  return { id: String(id).toUpperCase(), condition };
}

export function resolveBaseSha(repo, manifest) {
  if (manifest.baseSha) {
    const check = git(repo, ['cat-file', '-t', manifest.baseSha]).trim();
    if (check !== 'commit') {
      throw new Error(`manifest.baseSha is not a commit: ${manifest.baseSha}`);
    }
    return manifest.baseSha;
  }
  return git(repo, ['rev-parse', manifest.baseRef]).trim();
}

function readBaseFile(repo, baseSha, rel) {
  return git(repo, ['show', `${baseSha}:${rel}`]);
}

function resolveFileContent(repo, baseSha, rel, spec, manifest) {
  if (typeof spec === 'string') {
    return { content: spec, source: 'text' };
  }
  if ('text' in spec) return { content: spec.text, source: 'text' };
  if ('value' in spec) return { content: `${JSON.stringify(spec.value, null, 2)}\n`, source: 'value' };
  if ('fromBase' in spec) {
    const rel = assertRelative(spec.fromBase, 'fromBase');
    try {
      return { content: readBaseFile(repo, baseSha, rel), source: 'fromBase' };
    } catch (error) {
      if (spec.optional) return null;
      throw error;
    }
  }
  if ('fromRepo' in spec) {
    const rel = assertRelative(spec.fromRepo, 'fromRepo');
    const from = path.join(repo, rel);
    if (!exists(from)) {
      if (spec.optional) return null;
      throw new Error(`fromRepo path not found for ${rel}: ${from}`);
    }
    return { content: readText(from), source: `fromRepo:${rel}` };
  }
  if ('fromBasePath' in spec) {
    return {
      content: readBaseFile(repo, baseSha, assertRelative(spec.fromBasePath, 'fromBasePath')),
      source: 'fromBasePath',
    };
  }
  if ('fromFile' in spec) {
    const from = path.isAbsolute(spec.fromFile)
      ? spec.fromFile
      : path.resolve(manifest.__dir, spec.fromFile);
    if (!exists(from)) {
      if (spec.optional) return null;
      throw new Error(`fromFile not found for ${rel}: ${from}`);
    }
    return { content: readText(from), source: `fromFile:${from}` };
  }
  throw new Error(`Unsupported file spec for ${rel}`);
}

function listBasePaths(repo, baseSha) {
  return git(repo, ['ls-tree', '-r', '--name-only', baseSha])
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

function expandDeletes(repo, baseSha, patterns) {
  const basePaths = listBasePaths(repo, baseSha);
  const out = new Set();
  for (const pattern of patterns) {
    const norm = pattern.replace(/\\/g, '/').replace(/\/+$/, '');
    if (norm.includes('*') || norm.includes('?')) {
      const re = globToRegExp(norm);
      for (const p of basePaths) if (re.test(p)) out.add(p);
      continue;
    }
    // A directory entry deletes everything under it; an exact file deletes itself.
    let matched = false;
    for (const p of basePaths) {
      if (p === norm || p.startsWith(`${norm}/`)) {
        out.add(p);
        matched = true;
      }
    }
    if (!matched) out.add(norm);
  }
  return [...out];
}

function removeEmptyParents(worktree, rel) {
  let dir = path.dirname(path.join(worktree, rel));
  while (dir.startsWith(worktree) && dir !== worktree) {
    try {
      if (fs.readdirSync(dir).length > 0) break;
      fs.rmdirSync(dir);
    } catch {
      break;
    }
    dir = path.dirname(dir);
  }
}

/**
 * Apply a condition overlay to a worktree checked out at baseSha.
 * Returns a record of what was written/deleted.
 */
export function applyVariant({ repo, worktree, baseSha, condition }) {
  const deletes = expandDeletes(repo, baseSha, condition.delete || []);
  const deleted = [];
  for (const rel of deletes) {
    const full = path.join(worktree, rel);
    if (!exists(full)) continue;
    const stat = fs.lstatSync(full);
    if (stat.isDirectory()) {
      rmrf(full);
    } else {
      fs.rmSync(full, { force: true });
    }
    deleted.push(rel);
    removeEmptyParents(worktree, rel);
  }

  const copied = [];
  const excluded = new Set([
    '.git',
    'node_modules',
    '.next',
    '.next-e2e',
    'test-results',
    'playwright-report',
    '.playwright-mcp',
  ]);
  for (const entry of condition.copyFromRepo || []) {
    const from = path.join(repo, entry.from);
    const to = path.join(worktree, entry.to || entry.from);
    if (!exists(from)) {
      copied.push({ from: entry.from, to: entry.to || entry.from, skipped: 'absent' });
      continue;
    }
    if (fs.statSync(from).isDirectory()) {
      fs.cpSync(from, to, {
        recursive: true,
        force: true,
        filter: (src) => !excluded.has(path.basename(src)),
      });
      copied.push({ from: entry.from, to: entry.to || entry.from, directory: true });
    } else {
      ensureDir(path.dirname(to));
      fs.copyFileSync(from, to);
      copied.push({ from: entry.from, to: entry.to || entry.from });
    }
  }

  const written = [];
  for (const [rel, spec] of Object.entries(condition.files || {})) {
    const norm = assertRelative(rel, 'overlay path');
    const resolved = resolveFileContent(repo, baseSha, norm, spec, {
      __dir: condition.__manifestDir,
    });
    if (!resolved) continue;
    const { content, source } = resolved;
    const full = path.join(worktree, norm);
    ensureDir(path.dirname(full));
    writeText(full, content);
    written.push({ path: norm, source, bytes: Buffer.byteLength(content, 'utf8') });
  }

  return { written, deleted, copied };
}

export function readVariantInstructionFiles(worktree) {
  const candidates = [
    'AGENTS.md',
    'CLAUDE.md',
    'README.md',
    'SECURITY.md',
    'TESTING.md',
    'docs/design.md',
    'docs/SECURITY-ENV.md',
  ];
  const out = [];
  for (const rel of candidates) {
    const full = path.join(worktree, rel);
    if (exists(full) && fs.statSync(full).isFile()) {
      out.push({ path: rel, bytes: fs.statSync(full).size });
    }
  }
  const omo = path.join(worktree, '.omo');
  if (exists(omo)) {
    out.push({ path: '.omo', bytes: 0, directory: true });
  }
  return out;
}

export function deriveRepoMarker(worktree, condition) {
  if (condition.probe && condition.probe.repoMarker) return condition.probe.repoMarker;
  const agents = path.join(worktree, 'AGENTS.md');
  if (!exists(agents)) return null;
  const lines = readText(agents)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return null;
  const heading = lines.find((l) => l.startsWith('#')) || lines[0];
  const marker = heading.replace(/^#+\s*/, '').trim();
  if (marker.length >= 4) return marker.slice(0, 80);
  const joined = lines.slice(0, 2).join(' ').replace(/^#+\s*/, '').trim();
  return joined.slice(0, 80) || null;
}

export function attachManifestDir(manifest) {
  for (const condition of Object.values(manifest.conditions)) {
    condition.__manifestDir = manifest.__dir;
  }
  return manifest;
}
