# Testing

Three layers, each with one job.

- **Unit** (`npm test`): hermetic Vitest with no network, keys, or database. Tests stub global `fetch` and inject fakes through hooks in `src/lib/*`.
- **E2E** (`npm run test:e2e`): Playwright against the real UI. `playwright.config.ts` starts a production build with `E2E_MOCK_AI=1`, which swaps the LLM, Supabase, web fetch, rate limit, and Turnstile for in-memory stand-ins. It builds to its own `.next-e2e` directory, never the dev `.next`.
- **Live evals** (`npm run evals`): real model calls with real keys and network. They measure output quality and are excluded from `npm test`.

Run the CI order from `.github/workflows/ci.yml`. For E2E, the readiness probe rejects a stale server on the test port; stop that process instead of reusing it.
