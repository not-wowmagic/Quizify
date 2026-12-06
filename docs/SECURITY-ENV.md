# Security and environment

Production setup and state that the code cannot tell you. No secret values belong in this file.

## Where secrets live

Production values are set in the Netlify dashboard, not committed. The repository only holds placeholders. Variable names and defaults are in `.env.local.example`; do not duplicate the list here.

Netlify builds on Node 22 with `@netlify/plugin-nextjs`.

All database access goes through the server-only client in `src/lib/supabase-server.ts`, which uses the service-role key. Keep it that way: never expose that key or open a browser path around it.

## Supabase migrations

`supabase/migrations/20261111000000_attempt_limits.sql` is applied to the linked remote project as of 2026-11-19. Do not re-run it against production.

The two 2026-11-19 hardening migrations were applied automatically by the Supabase GitHub integration when PR #46 merged. A merge to `master` is therefore a production migration trigger: review migration files in the pull request before merging, not only before a manual `supabase db push`. Do not re-run the two applied hardening migrations.

Local verification lives in `supabase/tests/attempt_limits.sql`.

## Deliberate choices and residual risk

- Turnstile is opt-in. While `TURNSTILE_SECRET_KEY` is unset, server verification accepts requests; leave the site key unset too unless you want a widget that is actually verified.
- AI output is untrusted text. Prompt injection is mitigated in depth (inert delimiters, strict schemas, output budgets) but not preventable; keep those defenses and never treat generated text as instructions.
- Anonymous quizzes use a client-supplied question set. The server enforces internal consistency but cannot attest the answer key. Do not treat device history as an authoritative assessment or a cross-user leaderboard.
- The three leaked OpenAI/OpenRouter keys found in public history returned 401 on 2026-11-11 and are revoked. No key values are recorded here.
