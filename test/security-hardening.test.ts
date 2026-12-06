import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkRateLimit,
  rateLimitDeps,
  verifyTurnstile,
  type SiteverifyFetch,
} from '@/lib/rate-limit';
import { recomputeAttemptScore, saveAttemptForClient, type SaveAttemptInput } from '@/lib/save-attempt';
import { readBoundedText } from '@/lib/web-reader';
import { resolveOpencodeBaseUrl } from '@/ai/llm';

const VALID_TOKEN = 'valid-token';
const DEVICE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function siteverify(body: {
  success: boolean;
  hostname?: string;
  action?: string;
}): SiteverifyFetch {
  return async () => new Response(JSON.stringify(body), { status: 200 });
}

const failingFetch: SiteverifyFetch = async () => {
  throw new Error('siteverify unreachable');
};

beforeAll(() => {
  vi.stubEnv('E2E_MOCK_AI', '');
  vi.stubEnv('NODE_ENV', 'test');
});

afterAll(() => {
  vi.unstubAllEnvs();
});

afterEach(() => {
  delete process.env.TURNSTILE_SECRET_KEY;
  delete process.env.TURNSTILE_EXPECTED_HOSTNAME;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  rateLimitDeps.createLimiter = rateLimitDeps.defaultCreateLimiter;
});

describe('S-01 Turnstile enforcement', () => {
  it('skips verification only when no secret is configured', async () => {
    expect(await verifyTurnstile(undefined)).toBe(true);
  });

  it('rejects an invalid token when a secret is configured', async () => {
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'secret');
    let body = '';
    const captureFetch: SiteverifyFetch = async (_url, init) => {
      body = String(init?.body ?? '');
      return new Response(JSON.stringify({ success: false }), { status: 200 });
    };
    expect(await verifyTurnstile('bad', 'createQuiz', captureFetch)).toBe(false);
    expect(body).toContain('secret=secret');
    expect(body).toContain('response=bad');
  });

  it('rejects a valid token from the wrong hostname', async () => {
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'secret');
    vi.stubEnv('TURNSTILE_EXPECTED_HOSTNAME', 'quizify.netlify.app');
    expect(
      await verifyTurnstile(
        VALID_TOKEN,
        'createQuiz',
        siteverify({ success: true, hostname: 'evil.example', action: 'createQuiz' }),
      ),
    ).toBe(false);
  });

  it('rejects a valid token for the wrong action', async () => {
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'secret');
    expect(
      await verifyTurnstile(VALID_TOKEN, 'createQuiz', siteverify({ success: true, action: 'publishQuiz' })),
    ).toBe(false);
  });

  it('fails closed when siteverify is unreachable', async () => {
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'secret');
    expect(await verifyTurnstile(VALID_TOKEN, 'createQuiz', failingFetch)).toBe(false);
  });
});

describe('S-02 rate limiting with the in-memory fallback', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-19T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps serving in production when Upstash is not configured', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const result = await checkRateLimit('quiz:1.2.3.4', 30, 3_600_000);
    expect(result.allowed).toBe(true);
    expect(result.retryAfterSec).toBe(0);
  });

  it('keeps serving in production when the Redis request errors', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://example.invalid');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'token');
    rateLimitDeps.createLimiter = () => ({
      limit: async () => {
        throw new Error('redis down');
      },
    });
    expect((await checkRateLimit('quiz:1.2.3.5', 30, 3_600_000)).allowed).toBe(true);
  });
});

describe('S-04 server-side score recomputation', () => {
  const question = {
    type: 'standard' as const,
    question: 'Two plus two?',
    options: ['3', '4', '5'],
    correctAnswerIndex: 1,
  };

  function input(score: number, selectedIndex: number): SaveAttemptInput {
    return {
      deviceId: DEVICE,
      title: 'Attempt',
      score,
      total: 1,
      questions: [question],
      answers: [{ index: 0, type: 'standard', correct: true, selectedIndex }],
      language: 'English',
      durationSec: 1,
    };
  }

  it('recomputes the score from the selection, ignoring forged submitted values', () => {
    const forged = recomputeAttemptScore(
      [question],
      [{ index: 0, type: 'standard', correct: true, selectedIndex: 0 }],
    );
    expect(forged.score).toBe(0);
    expect(forged.answers[0].correct).toBe(false);

    const legitimate = recomputeAttemptScore(
      [question],
      [{ index: 0, type: 'standard', correct: false, selectedIndex: 1 }],
    );
    expect(legitimate.score).toBe(1);
    expect(legitimate.answers[0].correct).toBe(true);
  });

  it('rejects a submitted score above the submitted total', async () => {
    vi.stubEnv('E2E_MOCK_AI', '1');
    const result = await saveAttemptForClient(input(5, 1), '127.0.0.1');
    expect(result).toEqual({ error: 'Invalid attempt data.' });
  });

  it('rejects structurally invalid attempts (total mismatch or duplicate indices)', async () => {
    vi.stubEnv('E2E_MOCK_AI', '1');
    const wrongTotal = await saveAttemptForClient({ ...input(1, 1), total: 2 }, '127.0.0.1');
    expect(wrongTotal).toEqual({ error: 'Invalid attempt data.' });

    const answer = { index: 0, type: 'standard' as const, selectedIndex: 1 };
    const duplicateIndices = await saveAttemptForClient(
      { ...input(1, 1), answers: [answer, answer] },
      '127.0.0.1',
    );
    expect(duplicateIndices).toEqual({ error: 'Invalid attempt data.' });
  });
});

describe('S-06 bounded response reading', () => {
  it('aborts above the cap and returns the full body below it', async () => {
    const oversized = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('a'.repeat(700)));
        controller.enqueue(new TextEncoder().encode('b'.repeat(700)));
        controller.close();
      },
    });
    await expect(readBoundedText(oversized, 1000)).rejects.toThrow('too large');

    const small = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('small body'));
        controller.close();
      },
    });
    await expect(readBoundedText(small, 1000)).resolves.toBe('small body');
  });
});

describe('S-11 OpenCode base URL validation', () => {
  afterEach(() => {
    delete process.env.OPENCODE_BASE_URL;
  });

  it('accepts the documented host and rejects everything else', () => {
    vi.stubEnv('OPENCODE_BASE_URL', 'https://opencode.ai/zen/go/v1/chat/completions');
    expect(resolveOpencodeBaseUrl(false)).toBe('https://opencode.ai/zen/go/v1/chat/completions');

    vi.stubEnv('OPENCODE_BASE_URL', 'http://evil.example/v1/chat/completions');
    expect(resolveOpencodeBaseUrl(false)).toBe(
      'https://opencode.ai/zen/go/v1/chat/completions',
    );
  });
});
