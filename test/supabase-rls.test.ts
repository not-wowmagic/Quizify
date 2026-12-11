import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..');
const MIGRATIONS = path.join(ROOT, 'supabase', 'migrations');
const SRC = path.join(ROOT, 'src');

const RLS_TABLES = ['quizzes', 'quiz_attempts'];

interface TableSecurity {
  rlsEnabled: boolean;
  policies: Set<string>;
}

function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith('.sql'))
    .sort();
}

function securityState(): Map<string, TableSecurity> {
  const state = new Map<string, TableSecurity>();
  for (const table of RLS_TABLES) {
    state.set(table, { rlsEnabled: false, policies: new Set() });
  }

  const ensure = (table: string): TableSecurity => {
    const existing = state.get(table);
    if (existing !== undefined) return existing;
    const created: TableSecurity = { rlsEnabled: false, policies: new Set() };
    state.set(table, created);
    return created;
  };

  for (const name of migrationFiles()) {
    const sql = readFileSync(path.join(MIGRATIONS, name), 'utf8');
    const stripped = sql.replace(/--[^\n]*/g, '');

    for (const match of stripped.matchAll(
      /alter\s+table\s+(?:if\s+exists\s+)?public\.([a-z_]+)\s+(enable|disable)\s+row\s+level\s+security/giu,
    )) {
      ensure(match[1]).rlsEnabled = match[2].toLowerCase() === 'enable';
    }

    for (const match of stripped.matchAll(
      /create\s+policy\s+(?:"([^"]+)"|([a-z_][a-z0-9_]*))\s+on\s+public\.([a-z_]+)/giu,
    )) {
      ensure(match[3]).policies.add(match[1] ?? match[2]);
    }

    for (const match of stripped.matchAll(
      /drop\s+policy\s+(?:if\s+exists\s+)?(?:"([^"]+)"|([a-z_][a-z0-9_]*))\s+on\s+public\.([a-z_]+)/giu,
    )) {
      ensure(match[3]).policies.delete(match[1] ?? match[2]);
    }
  }

  return state;
}

function walkSource(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkSource(full));
      continue;
    }
    if (/\.(?:ts|tsx)$/u.test(entry.name)) files.push(full);
  }
  return files;
}

function relative(file: string): string {
  return path.relative(ROOT, file).replaceAll('\\', '/');
}

describe('Supabase security contract', () => {
  it('leaves row level security enabled with no policies on quizzes and quiz_attempts', () => {
    const state = securityState();
    for (const table of RLS_TABLES) {
      const security = state.get(table);
      expect(security, `missing state for public.${table}`).toBeDefined();
      expect(security?.rlsEnabled, `RLS disabled on public.${table}`).toBe(true);
      expect([...(security?.policies ?? [])], `policies on public.${table}`).toEqual([]);
    }
  });

  it('only creates Supabase clients in server-only modules', () => {
    const clientFiles = walkSource(SRC).filter((file) =>
      readFileSync(file, 'utf8').includes('createClient('),
    );
    expect(clientFiles.map(relative)).toEqual(['src/lib/supabase-server.ts']);
    for (const file of clientFiles) {
      expect(readFileSync(file, 'utf8')).toMatch(/^import ['"]server-only['"];?$/mu);
    }
  });

  it('never references an anon key in application code', () => {
    const offenders = walkSource(SRC).filter((file) =>
      /SUPABASE_ANON_KEY|NEXT_PUBLIC_SUPABASE/u.test(readFileSync(file, 'utf8')),
    );
    expect(offenders.map(relative)).toEqual([]);
  });
});
