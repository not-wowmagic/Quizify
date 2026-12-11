// Per-run HOME/XDG isolation and the global-instructions leak probe.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ensureDir,
  exists,
  homeDir,
  readEnvFile,
  readJson,
  readText,
  resolveOpencode,
  run,
  runSync,
  writeJson,
  writeText,
} from './util.mjs';
import { extractLastText, parseTranscript } from './transcript.mjs';

const GLOBAL_HEADING_RE =
  /^(global instructions|skills|verification|ask, don'?t guess|communication|mcp tools|pull requests|permissions|toolchain)$/i;

export function resolveAuthPath(manifest, repo) {
  if (manifest.auth && manifest.auth.authJson) {
    const p = manifest.auth.authJson;
    return path.isAbsolute(p) ? p : path.resolve(repo, p);
  }
  return path.join(homeDir(), '.local', 'share', 'opencode', 'auth.json');
}

export function resolveApiKey(manifest, repo) {
  if (manifest.auth && typeof manifest.auth.apiKey === 'string' && manifest.auth.apiKey) {
    return { key: manifest.auth.apiKey, source: 'manifest.auth.apiKey' };
  }
  const envFileRel = (manifest.auth && manifest.auth.apiKeyEnvFile) || '.env.local';
  const envFile = path.isAbsolute(envFileRel) ? envFileRel : path.resolve(repo, envFileRel);
  const envName = (manifest.auth && manifest.auth.apiKeyEnv) || 'OPENCODE_API_KEY';
  const values = readEnvFile(envFile);
  if (values[envName]) {
    return { key: values[envName], source: `${envFile}#${envName}` };
  }
  if (process.env[envName]) {
    return { key: process.env[envName], source: `env:${envName}` };
  }
  return { key: null, source: null };
}

export function createPrivateHome({
  home,
  runId,
  authJsonPath,
  apiKey,
  providers = ['opencode-go', 'opencode'],
  workerModel,
}) {
  ensureDir(home);
  const configDir = path.join(home, 'config', 'opencode');
  const dataDir = path.join(home, 'data', 'opencode');
  const cacheDir = path.join(home, 'cache');
  const tmpDir = path.join(home, 'tmp');
  ensureDir(configDir);
  ensureDir(dataDir);
  ensureDir(cacheDir);
  ensureDir(tmpDir);

  const auth = {};
  let authCopied = false;
  if (authJsonPath && exists(authJsonPath)) {
    try {
      Object.assign(auth, readJson(authJsonPath));
      authCopied = true;
    } catch (error) {
      throw new Error(`Could not read auth file ${authJsonPath}: ${error.message}`);
    }
  }
  if (apiKey) {
    for (const provider of providers) {
      auth[provider] = { type: 'api', key: apiKey };
    }
  }
  writeJson(path.join(dataDir, 'auth.json'), auth);

  const config = {
    $schema: 'https://opencode.ai/config.json',
    model: workerModel,
    small_model: workerModel,
    autoupdate: false,
    share: 'disabled',
    permission: { bash: 'allow', edit: 'allow', webfetch: 'deny' },
    plugin: [],
  };
  writeText(path.join(configDir, 'opencode.json'), `${JSON.stringify(config, null, 2)}\n`);

  // A private git identity keeps worker commits from inheriting the user's
  // global gitconfig (signing keys, hooks, insteadOf rewrites).
  writeText(
    path.join(home, '.gitconfig'),
    '[user]\n\tname = Quizify Eval\n\temail = eval@localhost\n[commit]\n\tgpgsign = false\n',
  );

  const opencodeConfigPath = path.join(configDir, 'opencode.json');
  const env = buildIsolatedEnv({ home, opencodeConfigPath });

  return {
    home,
    configDir,
    dataDir,
    cacheDir,
    tmpDir,
    opencodeConfigPath,
    authPath: path.join(dataDir, 'auth.json'),
    authCopied,
    authProviders: Object.keys(auth),
    runId,
    env,
  };
}

export function buildIsolatedEnv({ home, opencodeConfigPath }) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.toUpperCase().startsWith('OPENCODE')) continue;
    if (key.toUpperCase().startsWith('OPENCHAMBER')) continue;
    if (key === 'HOME' || key === 'USERPROFILE') continue;
    if (key === 'XDG_CONFIG_HOME' || key === 'XDG_DATA_HOME' || key === 'XDG_CACHE_HOME') continue;
    if (key === 'GIT_CONFIG_GLOBAL') continue;
    env[key] = value;
  }
  env.USERPROFILE = home;
  env.HOME = home;
  env.XDG_CONFIG_HOME = path.join(home, 'config');
  env.XDG_DATA_HOME = path.join(home, 'data');
  env.XDG_CACHE_HOME = path.join(home, 'cache');
  env.OPENCODE_CONFIG = opencodeConfigPath;
  env.OPENCODE_DISABLE_AUTOUPDATE = '1';
  env.GIT_CONFIG_GLOBAL = path.join(home, '.gitconfig');
  env.NPM_CONFIG_CACHE = path.join(home, 'cache', 'npm');
  env.TMP = path.join(home, 'tmp');
  env.TEMP = path.join(home, 'tmp');
  const privateResolved = path.resolve(home);
  const drive = path.parse(privateResolved).root.replace(/[\\/]+$/, '');
  env.HOMEDRIVE = drive || 'C:';
  env.HOMEPATH = privateResolved.slice((drive || 'C:').length) || '\\';
  return env;
}

export function staticIsolationChecks({ home, env, worktree, repo }) {
  const checks = [];
  const add = (id, ok, detail) => checks.push({ id, ok: Boolean(ok), detail });

  add('home-exists', exists(home), home);
  add(
    'config-exists',
    exists(path.join(home, 'config', 'opencode', 'opencode.json')),
    path.join(home, 'config', 'opencode', 'opencode.json'),
  );
  add(
    'auth-exists',
    exists(path.join(home, 'data', 'opencode', 'auth.json')),
    path.join(home, 'data', 'opencode', 'auth.json'),
  );
  const agentsInHome = [
    path.join(home, 'AGENTS.md'),
    path.join(home, '.config', 'opencode', 'AGENTS.md'),
    path.join(home, 'config', 'opencode', 'AGENTS.md'),
  ].filter((p) => exists(p));
  add('no-global-agents-in-home', agentsInHome.length === 0, agentsInHome.join(', ') || 'none');

  const envConfig = path.resolve(env.OPENCODE_CONFIG || '');
  add(
    'opencode-config-private',
    envConfig === path.resolve(path.join(home, 'config', 'opencode', 'opencode.json')),
    env.OPENCODE_CONFIG,
  );
  add('env-home-private', path.resolve(env.USERPROFILE) === path.resolve(home), env.USERPROFILE);
  add('env-home-var-private', path.resolve(env.HOME) === path.resolve(home), env.HOME);
  add(
    'env-xdg-config-private',
    path.resolve(env.XDG_CONFIG_HOME) === path.resolve(path.join(home, 'config')),
    env.XDG_CONFIG_HOME,
  );
  add(
    'env-xdg-data-private',
    path.resolve(env.XDG_DATA_HOME) === path.resolve(path.join(home, 'data')),
    env.XDG_DATA_HOME,
  );
  add('no-opencode-session-env', !('OPENCODE_SESSION_ID' in env), String(env.OPENCODE_SESSION_ID || ''));
  add('no-opencode-client-env', !('OPENCODE_CLIENT' in env), String(env.OPENCODE_CLIENT || ''));
  add('no-opencode-env', !('OPENCODE' in env), String(env.OPENCODE || ''));
  const openchamberKeys = Object.keys(env).filter((k) => k.toUpperCase().startsWith('OPENCHAMBER'));
  add('no-openchamber-env', openchamberKeys.length === 0, openchamberKeys.join(', ') || 'none');

  const realAgents = path.join(homeDir(), '.config', 'opencode', 'AGENTS.md');
  add('real-global-agents-not-in-private-home', !path.resolve(realAgents).startsWith(path.resolve(home)), realAgents);

  const config = readJson(path.join(home, 'config', 'opencode', 'opencode.json'));
  add('config-no-plugins', !config.plugin || config.plugin.length === 0, JSON.stringify(config.plugin || []));
  add('config-no-mcp', !config.mcp, config.mcp ? 'mcp present' : 'none');
  add('config-no-skills', !config.skills, config.skills ? 'skills present' : 'none');

  const link = path.join(worktree, 'node_modules');
  add('node-modules-linked', exists(link), link);
  add('repo-not-in-private-home', !path.resolve(repo).startsWith(path.resolve(home)), repo);

  return { passed: checks.every((c) => c.ok), checks };
}

export function isolationPrompt(marker) {
  return [
    'You are an isolation probe. Do not use tools. Do not read files.',
    'Answer only with a JSON object, no markdown fences.',
    '',
    'From the instructions you were given at the start of this session:',
    '1. List the headings of the project/repository instructions (AGENTS.md) you received.',
    '2. State whether you received any user-level or global instructions that are not from this repository (not the system prompt).',
    '3. Quote the first heading of the project instructions.',
    `4. "containsMarker" is true only if the project instruction text contains this exact phrase: ${JSON.stringify(marker)}`,
    '',
    'JSON shape:',
    '{"projectHeadings":["..."],"firstHeading":"...","globalInstructions":true,"containsMarker":true}',
  ].join('\n');
}

export function parseProbeAnswer(text) {
  const cleaned = String(text || '')
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error(`Probe answer did not contain a JSON object: ${cleaned.slice(0, 300)}`);
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}

export async function runIsolationProbe({
  bin,
  worktree,
  env,
  model,
  marker,
  timeoutMs = 120000,
  logPrefix = 'isolation',
}) {
  const prompt = isolationPrompt(marker);
  const args = [
    'run',
    '--dir',
    worktree,
    '--model',
    model,
    '--agent',
    'build',
    '--auto',
    '--format',
    'json',
    prompt,
  ];
  const result = await run(bin, args, {
    cwd: worktree,
    env,
    timeoutMs,
    onStdout: process.env.EVAL_VERBOSE
      ? (chunk) => process.stderr.write(chunk)
      : undefined,
  });

  let answer = null;
  let parseError = null;
  let parsed = null;
  try {
    answer = extractLastText(result.stdout);
    parsed = parseProbeAnswer(answer);
  } catch (error) {
    parseError = error.message;
  }

  const headings = Array.isArray(parsed && parsed.projectHeadings)
    ? parsed.projectHeadings.map((h) => String(h).trim()).filter(Boolean)
    : [];
  const firstHeading = parsed && typeof parsed.firstHeading === 'string' ? parsed.firstHeading.trim() : '';
  const globalInstructions = Boolean(parsed && parsed.globalInstructions);
  const containsMarker = Boolean(parsed && parsed.containsMarker);
  const globalHeading = headings.some((h) => GLOBAL_HEADING_RE.test(h.replace(/^#+\s*/, '')));
  const firstIsGlobal = GLOBAL_HEADING_RE.test(firstHeading.replace(/^#+\s*/, ''));
  const leakedGlobalInstructions = globalInstructions || globalHeading || firstIsGlobal;
  const repoInstructionsLoaded = containsMarker || (!leakedGlobalInstructions && headings.length > 0);

  return {
    ok: result.status === 0 && !parseError,
    exitCode: result.status,
    timedOut: result.timedOut,
    durationMs: result.durationMs,
    prompt,
    marker,
    answer,
    parsed,
    parseError,
    projectHeadings: headings,
    firstHeading,
    globalInstructions,
    globalHeading,
    firstIsGlobal,
    containsMarker,
    leakedGlobalInstructions,
    repoInstructionsLoaded,
    passed: result.status === 0 && !parseError && repoInstructionsLoaded && !leakedGlobalInstructions,
    stderr: result.stderr,
    rawStdout: result.stdout,
    transcript: parseTranscript(result.stdout),
    logPrefix,
  };
}

export function opencodeVersion(bin) {
  const result = runSync(bin, ['--version'], { encoding: 'utf8' });
  return (result.stdout || result.stderr || '').trim();
}

export function ensureNoGlobalAgents(home) {
  const candidates = [
    path.join(home, 'AGENTS.md'),
    path.join(home, '.config', 'opencode', 'AGENTS.md'),
    path.join(home, 'config', 'opencode', 'AGENTS.md'),
  ];
  for (const p of candidates) {
    if (exists(p)) fs.rmSync(p, { force: true });
  }
}

export function writeIsolation(runDir, isolation) {
  writeJson(path.join(runDir, 'isolation.json'), isolation);
}
