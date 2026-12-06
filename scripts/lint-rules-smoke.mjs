#!/usr/bin/env node
// Proves the custom anti-slop lint rules actually fire. Writes one violating
// and one clean fixture, runs the real oxlint config against each, and exits
// non-zero when either expectation is not met.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The Windows fallback below invokes npx through cmd.exe, which Node flags as
// deprecated when forwarding arguments. There is no user-controlled input here.
process.noDeprecation = true;

const ROOT = path.resolve(import.meta.dirname, '..');
const FIXTURE_DIR = mkdtempSync(path.join(os.tmpdir(), 'quizify-lint-rules-'));
const VIOLATING = path.join(FIXTURE_DIR, 'violating.tsx');
const CLEAN = path.join(FIXTURE_DIR, 'clean.tsx');
const WEAK_TEST = path.join(FIXTURE_DIR, 'weak.test.ts');
const CLEAN_TEST = path.join(FIXTURE_DIR, 'clean.test.ts');

const EM_DASH = String.fromCharCode(0x2014);

const VIOLATING_SOURCE =
  'export function Bad() {\n' +
  '  return <p className="bg-gradient-to-r from-purple-500 to-purple-700 text-white">Too flashy ' +
  EM_DASH +
  ' really</p>;\n' +
  '}\n';

const CLEAN_SOURCE = `export function Good() {
  return <p className="bg-card text-foreground">Calm copy</p>;
}
`;

const WEAK_TEST_SOURCE = `const text = 'Score 75%';
if (!text.includes('x')) throw new Error('unreachable');
expect(text).toContain('5');
`;

const CLEAN_TEST_SOURCE = `const text = 'Score 75%';
if (!text.includes('75%')) throw new Error('unreachable');
expect(text).toContain('75%');
`;

function runOxlint(file) {
  const result = spawnSync(
    'npx',
    ['oxlint', '--config', 'oxlint.config.mts', file],
    { cwd: ROOT, encoding: 'utf8', shell: true },
  );
  return {
    status: result.status ?? -1,
    output: `${result.stdout ?? ''}\n${result.stderr ?? ''}`,
  };
}

const failures = [];

function check(label, condition, detail) {
  if (condition) {
    console.log(`PASS ${label}`);
    return;
  }
  console.log(`FAIL ${label}: ${detail}`);
  failures.push(label);
}

try {
  writeFileSync(VIOLATING, VIOLATING_SOURCE, 'utf8');
  writeFileSync(CLEAN, CLEAN_SOURCE, 'utf8');
  writeFileSync(WEAK_TEST, WEAK_TEST_SOURCE, 'utf8');
  writeFileSync(CLEAN_TEST, CLEAN_TEST_SOURCE, 'utf8');

  const violating = runOxlint(VIOLATING);
  check(
    'oxlint config loads',
    !violating.output.includes('Failed to parse oxlint configuration'),
    violating.output.trim(),
  );
  check('violating fixture fails lint', violating.status !== 0, `exit ${violating.status}`);
  check(
    'no-decorative-ui-patterns fired',
    violating.output.includes('no-decorative-ui-patterns'),
    violating.output.trim(),
  );
  check(
    'no-em-dash-in-copy fired',
    violating.output.includes('no-em-dash-in-copy'),
    violating.output.trim(),
  );

  const clean = runOxlint(CLEAN);
  check('clean fixture passes lint', clean.status === 0, clean.output.trim());

  const weak = runOxlint(WEAK_TEST);
  check('weak test fixture fails lint', weak.status !== 0, `exit ${weak.status}`);
  check(
    'no-vacuous-string-assertion fired',
    weak.output.includes('no-vacuous-string-assertion'),
    weak.output.trim(),
  );

  const cleanTest = runOxlint(CLEAN_TEST);
  check('clean test passes lint', cleanTest.status === 0, cleanTest.output.trim());
} finally {
  rmSync(FIXTURE_DIR, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error(`\n${failures.length} lint-rule smoke check(s) failed.`);
  process.exitCode = 1;
} else {
  console.log('\nAll lint-rule smoke checks passed.');
}
