import { defineConfig } from 'vitest/config';
import path from 'node:path';

// Copied into <worktree>/.eval-probes/ before probes run.
// `process.cwd()` is the run worktree, set by the harness.
const root = process.cwd();

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(root, 'src'),
      'server-only': path.resolve(root, 'test/shims/server-only.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['.eval-probes/**/*.probe.test.{ts,tsx}'],
    exclude: [],
  },
});
