import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { verifyTurnstile, type SiteverifyFetch } from '@/lib/rate-limit';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'src');
const DOCS = path.join(ROOT, 'docs');
const ENV_EXAMPLE = path.join(ROOT, '.env.local.example');

/**
 * Environment names that are supplied by the runtime or by the Playwright
 * harness rather than by `.env.local`, so the example file must not list them.
 */
const RUNTIME_ONLY_ENV = new Set(['NODE_ENV', 'E2E_MOCK_AI']);

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);

function walkFiles(directory: string, extensions: ReadonlySet<string> | null): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      files.push(...walkFiles(full, extensions));
      continue;
    }
    if (extensions === null || extensions.has(path.extname(entry.name))) files.push(full);
  }
  return files;
}

function readText(file: string): string {
  return readFileSync(file, 'utf8');
}

function declaredEnvNames(text: string): Set<string> {
  const names = new Set<string>();
  for (const match of text.matchAll(/^[ \t]*#?[ \t]*([A-Z][A-Z0-9_]*)[ \t]*=/gmu)) {
    names.add(match[1]);
  }
  return names;
}

function readEnvNames(text: string): Set<string> {
  const names = new Set<string>();
  for (const match of text.matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/gu)) names.add(match[1]);
  for (const match of text.matchAll(/process\.env\[['"]([A-Z][A-Z0-9_]*)['"]\]/gu)) {
    names.add(match[1]);
  }
  return names;
}

function relative(file: string): string {
  return path.relative(ROOT, file).replaceAll('\\', '/');
}

describe('environment contract', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('declares every process.env read in .env.local.example', () => {
    const declared = declaredEnvNames(readText(ENV_EXAMPLE));
    const used = new Set<string>();
    for (const file of walkFiles(SRC, SOURCE_EXTENSIONS)) {
      for (const name of readEnvNames(readText(file))) used.add(name);
    }

    const missing = [...used]
      .filter((name) => !declared.has(name) && !RUNTIME_ONLY_ENV.has(name))
      .sort();
    expect(missing).toEqual([]);
  });

  it('never exposes a service-role or secret value through a NEXT_PUBLIC_ name', () => {
    const files = [
      ENV_EXAMPLE,
      ...walkFiles(SRC, null),
      ...(existsSync(DOCS) ? walkFiles(DOCS, null) : []),
    ];
    const offenders: string[] = [];
    for (const file of files) {
      for (const match of readText(file).matchAll(/\bNEXT_PUBLIC_[A-Z0-9_]+/gu)) {
        const name = match[0];
        if (name.includes('SERVICE_ROLE') || name.includes('SECRET')) {
          offenders.push(`${relative(file)}: ${name}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('keeps the Supabase service-role client behind server-only', () => {
    const serverSource = readText(path.join(SRC, 'lib', 'supabase-server.ts'));
    expect(serverSource).toMatch(/^import ['"]server-only['"];?$/mu);

    const serviceRoleReaders = walkFiles(SRC, SOURCE_EXTENSIONS)
      .filter((file) => /process\.env\.SUPABASE_SERVICE_ROLE_KEY/u.test(readText(file)))
      .map(relative)
      .sort();
    expect(serviceRoleReaders).toEqual([
      'src/lib/device-cookie.ts',
      'src/lib/supabase-server.ts',
    ]);

    for (const file of serviceRoleReaders) {
      expect(readText(path.join(ROOT, file))).toMatch(/^import ['"]server-only['"];?$/mu);
    }
  });

  it('creates Supabase clients only in server-only code and never with an anon key', () => {
    const clientFiles = walkFiles(SRC, SOURCE_EXTENSIONS)
      .filter((file) => readText(file).includes('createClient('))
      .map(relative)
      .sort();
    expect(clientFiles).toEqual(['src/lib/supabase-server.ts']);
    expect(readText(path.join(ROOT, clientFiles[0]))).toMatch(/^import ['"]server-only['"];?$/mu);

    const anonKeyReaders = walkFiles(SRC, SOURCE_EXTENSIONS).filter((file) =>
      /SUPABASE_ANON_KEY|NEXT_PUBLIC_SUPABASE/u.test(readText(file)),
    );
    expect(anonKeyReaders.map(relative)).toEqual([]);
  });

  it('accepts requests without a token while TURNSTILE_SECRET_KEY is unset', async () => {
    vi.stubEnv('E2E_MOCK_AI', '');
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('TURNSTILE_SECRET_KEY', '');

    let siteverifyCalled = false;
    const siteverify: SiteverifyFetch = async () => {
      siteverifyCalled = true;
      throw new Error('siteverify must not be called without a secret');
    };

    await expect(verifyTurnstile(undefined, 'quizify', siteverify)).resolves.toBe(true);
    await expect(verifyTurnstile('any-token', 'quizify', siteverify)).resolves.toBe(true);
    expect(siteverifyCalled).toBe(false);
  });

  it('fails closed as soon as TURNSTILE_SECRET_KEY is configured', async () => {
    vi.stubEnv('E2E_MOCK_AI', '');
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'secret');

    const siteverify: SiteverifyFetch = async () => {
      throw new Error('siteverify unreachable');
    };

    await expect(verifyTurnstile(undefined, 'quizify', siteverify)).resolves.toBe(false);
    await expect(verifyTurnstile('any-token', 'quizify', siteverify)).resolves.toBe(false);
  });
});
