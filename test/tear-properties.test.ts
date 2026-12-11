// Tear property tests (@anomaly/tear/pbt): invariants over generated inputs.
// State is tracked only where the app exposes no read for it.
//
// The bugs these properties found were fixed; the shrunk minimal inputs stay
// as plain .example(...) regression pins and the generators cover the full
// domain. See docs/tear-findings.md for the per-bug fixes and replay tokens.
import { expect } from 'vitest';
import { gen, property } from '@anomaly/tear/pbt';
import { propTest } from '@anomaly/tear/pbt/vitest';
import {
  splitTextIntoChunks,
  dedupeQuestionOptions,
  validateQuestions,
  stringSimilarity,
  createGenerationTasks,
} from '@/ai/flows/generate-quiz';
import { extractJSON } from '@/ai/llm';
import { recomputeAttemptScore, saveAttemptForClient, type SaveAttemptInput } from '@/lib/save-attempt';
import {
  checkRateLimit,
  rateLimitDeps,
  resolveClientIp,
  SHARED_IP_BUCKET,
  verifyTurnstile,
  type SiteverifyFetch,
} from '@/lib/rate-limit';
import { buildAnkiTxt, buildQuizCsv } from '@/lib/quiz-export';
import { readBoundedText, isBlockedAddress } from '@/lib/web-reader';
import { normalizeQuizTitle } from '@/lib/quiz-title';
import { sanitizeText } from '@/lib/sanitize';
import {
  readBotCheck,
  readSignedDeviceId,
  signBotCheck,
  signDeviceId,
} from '@/lib/device-cookie';
import { isIP } from 'node:net';
import type { MatchingQuestion, Quiz, StandardQuestion } from '@/types/quiz';

const words = (max: number) =>
  gen.stringOf(gen.constantFrom('a', 'b', 'c', 'd'), { minLength: 1, maxLength: max });

// Chunking may trim or insert whitespace at boundaries; compare the
// non-whitespace characters so only lost or invented content fails.
const squash = (s: string) => s.replace(/\s+/g, '');

propTest(
  'splitTextIntoChunks preserves every word and respects maxLength',
  property(
    gen.array(gen.record({ word: words(6), end: gen.constantFrom<string>('.', '!', '?', '') }), {
      minLength: 1,
      maxLength: 4,
    }),
    gen.int({ min: 5, max: 30 }),
    (parts, maxLength) => {
      const text = parts.map(p => p.word + p.end).join(' ');
      const chunks = splitTextIntoChunks(text, maxLength);
      expect(squash(chunks.join(' '))).toBe(squash(text));
      for (const chunk of chunks) {
        expect(chunk.length).toBeLessThanOrEqual(maxLength);
        expect(chunk.trim().length).toBeGreaterThan(0);
      }
    },
  ).example([[{ word: 'a', end: '.' }, { word: 'a', end: '' }], 5]),
);

const NON_LATIN_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['光合作用', '呼吸作用'],
  ['蒸腾作用', '光合作用'],
  ['蛙泳', '蝶泳'],
  ['فسفر', 'نتروجين'],
  ['фотосинтез', 'дыхание'],
];

const LATIN_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['cat', 'dog'],
  ['alpha', 'beta'],
  ['résumé', 'naïve'],
  ['piñata', 'máquina'],
];

function expectDistinctOptionsKept([a, b]: readonly [string, string]): void {
  if (a === undefined || b === undefined) throw new Error('option pair is incomplete');
  expect(stringSimilarity(a, b)).toBeLessThan(0.85);
  const q: StandardQuestion = {
    type: 'standard',
    question: 'Q?',
    options: [a, b, 'gamma', 'delta'],
    correctAnswerIndex: 0,
  };
  expect(dedupeQuestionOptions([q]).length).toBe(1);
}

propTest(
  'distinct Latin options are not near-duplicates',
  property(gen.constantFrom(...LATIN_PAIRS), (pair) => {
    expectDistinctOptionsKept(pair);
  }),
);

propTest(
  'distinct non-Latin options are not near-duplicates',
  property(gen.constantFrom(...NON_LATIN_PAIRS), (pair) => {
    expectDistinctOptionsKept(pair);
  }),
);

propTest(
  'dedupeQuestionOptions drops normalized-identical options',
  property(words(4), (w) => {
    const q: StandardQuestion = {
      type: 'standard',
      question: 'Q?',
      options: [w, w.toUpperCase(), `${w}-x`, `${w}-y`],
      correctAnswerIndex: 0,
    };
    expect(dedupeQuestionOptions([q]).length).toBe(0);
  }),
);

propTest(
  'validateQuestions preserves the order of kept questions',
  property(
    gen.array(
      gen.record({ matching: gen.bool(), n: gen.int({ min: 0, max: 9 }) }),
      { minLength: 1, maxLength: 5 },
    ),
    (specs) => {
      const input = specs.map((s): StandardQuestion | MatchingQuestion =>
        s.matching
          ? {
              type: 'matching',
              question: `M${s.n}`,
              pairs: [
                { premise: `p${s.n}a`, response: 'ra' },
                { premise: `p${s.n}b`, response: 'rb' },
              ],
            }
          : {
              type: 'standard',
              question: `S${s.n}`,
              options: [`alpha${s.n}`, `beta${s.n}`, `gamma${s.n}`, `delta${s.n}`],
              correctAnswerIndex: 0,
            },
      );
      const out = validateQuestions(input, 'property test');
      expect(out.map(q => q.question)).toEqual(input.map(q => q.question));
    },
  ).example([[{ matching: true, n: 0 }, { matching: false, n: 0 }]]),
);

const exportText = gen.stringOf(gen.constantFrom('a', 'b', ' ', '\t', '\n'), {
  minLength: 1,
  maxLength: 10,
});

propTest(
  'buildAnkiTxt emits exactly one tab-separated note per line',
  property(gen.array(exportText, { minLength: 1, maxLength: 3 }), (texts) => {
    const quiz: Quiz = {
      questions: texts.map((t, i): StandardQuestion => ({
        type: 'standard',
        question: t,
        options: [t, 'beta', 'gamma'],
        correctAnswerIndex: 0,
        topic: `T${i}`,
      })),
    };
    const lines = buildAnkiTxt(quiz).split('\n');
    expect(lines.length).toBe(quiz.questions.length);
    for (const line of lines) expect(line.split('\t').length).toBe(2);
  }),
);

propTest(
  'buildQuizCsv never emits a formula-leading cell (even after spaces or tabs)',
  property(
    gen.constantFrom('', ' ', '\t', '  ', '\r'),
    gen.constantFrom('=', '+', '@', '-'),
    gen.constantFrom('SUM(A1)', 'cmd', 'x'),
    (prefix, lead, rest) => {
      const quiz: Quiz = {
        questions: [{
          type: 'standard',
          question: `${prefix}${lead}${rest}`,
          options: ['alpha', 'beta'],
          correctAnswerIndex: 0,
          topic: `${prefix}${lead}${rest}`,
        }],
      };
      const csv = buildQuizCsv(quiz);
      expect(/(^|,|\n)[ \t]*[=+@-]/.test(csv)).toBe(false);
    },
  ).example([' ', '=', 'SUM(A1)']),
);

// extractJSON returns the first complete JSON value, so a prefix that already
// holds one is not "prose" for this property: the property would be asserting
// the wrong value. Keep such prefixes out of the generated domain only.
const holdsCompleteJson = (text: string): boolean => {
  for (let start = 0; start < text.length; start++) {
    const open = text[start];
    const close = open === '{' ? '}' : open === '[' ? ']' : null;
    if (close === null) continue;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (inString) continue;
      if (ch === open) depth++;
      else if (ch === close && --depth === 0) return true;
    }
  }
  return false;
};

propTest(
  'extractJSON recovers an object embedded in prose',
  property(
    gen
      .stringOf(gen.constantFrom('x', ' ', '{', '}', '"', '\\', '[', ']'), { maxLength: 6 })
      .filter(prefix => !holdsCompleteJson(prefix)),
    gen.stringOf(gen.constantFrom('a', '{', '}', '"', '\\', '[', ']', ' '), { maxLength: 8 }),
    gen.int({ min: 0, max: 9 }),
    (prefix, text, n) => {
      const obj = { text, n };
      expect(extractJSON(`${prefix}${JSON.stringify(obj)} tail`)).toEqual(obj);
    },
  ).example(['{', '', 0]),
);

type Question = SaveAttemptInput['questions'][number];
type Answer = SaveAttemptInput['answers'][number];

propTest(
  'recomputeAttemptScore counts scored answers and credits the selected correct option',
  property(
    gen.array(gen.int({ min: 0, max: 3 }), { minLength: 3, maxLength: 3 }).map(
      (correctIdxs): Question[] =>
        correctIdxs.map((correctAnswerIndex, i): Question => ({
          type: 'standard',
          question: `Q${i}`,
          options: ['a', 'b', 'c', 'd'],
          correctAnswerIndex,
        })),
    ),
    gen.uniqueArray(
      gen.record({
        index: gen.int({ min: 0, max: 2 }),
        selectedIndex: gen.int({ min: 0, max: 3 }),
      }),
      { maxLength: 3 },
    ),
    (questions, given) => {
      const answers: Answer[] = given.map(a => ({
        index: a.index,
        type: 'standard' as const,
        correct: false,
        selectedIndex: a.selectedIndex,
      }));
      const { score, answers: scored } = recomputeAttemptScore(questions, answers);
      expect(score).toBe(scored.filter(a => a.correct).length);
      expect(score).toBeLessThanOrEqual(questions.length);
      for (const entry of scored) {
        const first = answers.find(a => a.index === entry.index);
        const q = questions[entry.index];
        if (first && q?.type === 'standard') {
          expect(entry.correct).toBe(first.selectedIndex === q.correctAnswerIndex);
        }
      }
    },
  ),
);

propTest(
  'recomputeAttemptScore credits a matching answer only when every pair maps to itself',
  property(
    gen.tuple(gen.int({ min: 0, max: 2 }), gen.int({ min: 0, max: 2 })),
    ([i, j]) => {
      const question: MatchingQuestion = {
        type: 'matching',
        question: 'Match',
        pairs: [
          { premise: 'a', response: 'ra' },
          { premise: 'b', response: 'rb' },
          { premise: 'c', response: 'rc' },
        ],
      };
      const matches = [0, 1, 2];
      const tmp = matches[i] ?? 0;
      matches[i] = matches[j] ?? 0;
      matches[j] = tmp;
      const { answers } = recomputeAttemptScore(
        [question],
        [{ index: 0, type: 'matching' as const, matches }],
      );
      const isIdentity = matches.every((m, idx) => m === idx);
      expect(answers[0]?.correct).toBe(isIdentity);
    },
  ),
);

propTest(
  'checkRateLimit reports retryAfterSec 0 when the limiter allows (Upstash path)',
  property(gen.int({ min: 1, max: 3600 }), async (offsetSec) => {
    const original = rateLimitDeps.createLimiter;
    rateLimitDeps.createLimiter = () => ({
      limit: async () => ({ success: true, reset: Date.now() + offsetSec * 1000 }),
    });
    try {
      const result = await checkRateLimit('quiz:property', 5, 3_600_000);
      expect(result.allowed).toBe(true);
      expect(result.retryAfterSec).toBe(0);
    } finally {
      rateLimitDeps.createLimiter = original;
    }
  }),
);

propTest(
  'checkRateLimit reports a positive retryAfterSec when the limiter denies',
  property(gen.int({ min: 1, max: 3600 }), async (offsetSec) => {
    const original = rateLimitDeps.createLimiter;
    rateLimitDeps.createLimiter = () => ({
      limit: async () => ({ success: false, reset: Date.now() + offsetSec * 1000 }),
    });
    try {
      const result = await checkRateLimit('quiz:property', 5, 3_600_000);
      expect(result.allowed).toBe(false);
      expect(result.retryAfterSec).toBeGreaterThan(0);
      expect(result.retryAfterSec).toBeLessThanOrEqual(offsetSec + 1);
    } finally {
      rateLimitDeps.createLimiter = original;
    }
  }),
);

propTest(
  'readBoundedText reassembles UTF-8 split at arbitrary byte boundaries',
  property(
    gen.stringOf(gen.constantFrom('a', 'é', '光', ' '), { minLength: 1, maxLength: 12 }),
    gen.array(gen.int({ min: 1, max: 4 }), { maxLength: 8 }),
    async (text, sizes) => {
      const bytes = new TextEncoder().encode(text);
      const chunks: Uint8Array[] = [];
      let at = 0;
      for (const size of sizes) {
        if (at >= bytes.length) break;
        chunks.push(bytes.slice(at, at + size));
        at += size;
      }
      if (at < bytes.length) chunks.push(bytes.slice(at));
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(chunk);
          controller.close();
        },
      });
      await expect(readBoundedText(stream, bytes.length)).resolves.toBe(text);
    },
  ),
);

const ADDRESSES: ReadonlyArray<readonly [string, boolean]> = [
  ['8.8.8.8', false],
  ['1.1.1.1', false],
  ['93.184.216.34', false],
  ['2606:4700:4700::1111', false],
  ['127.0.0.1', true],
  ['10.0.0.1', true],
  ['192.168.1.1', true],
  ['172.16.0.1', true],
  ['172.31.255.255', true],
  ['100.64.0.1', true],
  ['169.254.1.1', true],
  ['224.0.0.1', true],
  ['0.0.0.0', true],
  ['192.0.2.1', true],
  ['198.51.100.1', true],
  ['203.0.113.1', true],
  ['::1', true],
  ['fe80::1', true],
  ['fd00::1', true],
  ['::ffff:127.0.0.1', true],
  ['::ffff:7f00:1', true],
  ['2001:db8::1', true],
  ['not-an-ip', true],
  ['', true],
  ['999.1.1.1', true],
  ['1.2.3.4.5', true],
];

propTest(
  'isBlockedAddress blocks non-global addresses and garbage, allows global ones',
  property(gen.int({ min: 0, max: ADDRESSES.length - 1 }), (i) => {
    const entry = ADDRESSES[i];
    if (!entry) throw new Error('address index out of range');
    const [address, blocked] = entry;
    expect(isBlockedAddress(address)).toBe(blocked);
  }),
);

propTest(
  'normalizeQuizTitle stays within 80 chars, trimmed, and idempotent',
  property(
    gen.stringOf(
      gen.constantFrom(
        'a',
        'B',
        ' ',
        '.',
        ',',
        '-',
        'quiz',
        'Study',
        'é',
        'aaaaaaaaaaaaaaa',
        '1/2/2026',
        'abcdefghij',
      ),
      { minLength: 12, maxLength: 40 },
    ),
    (raw) => {
      const out = normalizeQuizTitle(raw);
      expect(out.length).toBeLessThanOrEqual(80);
      expect(out).toBe(out.trim());
      expect(/[\s.,:;!?-]$/.test(out)).toBe(false);
      expect(normalizeQuizTitle(out)).toBe(out);
    },
  ).example([
    'aaaaaaaaaaaaaaa1/2/2026abcdefghijabcdefghij. aaaaaaabcdefghijabcdefghijabcdefghij',
  ]),
);

propTest(
  'createGenerationTasks distributes exactly the requested count over real chunks',
  property(
    gen.array(gen.record({ word: words(6), end: gen.constantFrom<string>('.', '!', '?', '') }), {
      minLength: 20,
      maxLength: 60,
    }),
    gen.int({ min: 1, max: 50 }),
    (parts, numQuestions) => {
      const text = parts.map(p => p.word + p.end).join(' ');
      const tasks = createGenerationTasks(text, numQuestions);
      expect(tasks.length).toBeGreaterThanOrEqual(1);
      expect(tasks.length).toBeLessThanOrEqual(numQuestions);
      expect(tasks.reduce((sum, t) => sum + t.count, 0)).toBe(numQuestions);
      for (const t of tasks) {
        expect(t.count).toBeGreaterThanOrEqual(1);
        expect(t.chunk.trim().length).toBeGreaterThan(0);
        expect(squash(text).includes(squash(t.chunk))).toBe(true);
      }
    },
  ),
);

propTest(
  'readBoundedText enforces the byte cap exactly',
  property(
    gen.stringOf(gen.constantFrom('a', 'é'), { minLength: 1, maxLength: 10 }),
    gen.array(gen.int({ min: 1, max: 4 }), { maxLength: 6 }),
    gen.int({ min: 0, max: 24 }),
    async (text, sizes, cap) => {
      const bytes = new TextEncoder().encode(text);
      const chunks: Uint8Array[] = [];
      let at = 0;
      for (const size of sizes) {
        if (at >= bytes.length) break;
        chunks.push(bytes.slice(at, at + size));
        at += size;
      }
      if (at < bytes.length) chunks.push(bytes.slice(at));
      const makeStream = () =>
        new ReadableStream<Uint8Array>({
          start(controller) {
            for (const chunk of chunks) controller.enqueue(chunk);
            controller.close();
          },
        });
      if (bytes.length <= cap) {
        await expect(readBoundedText(makeStream(), cap)).resolves.toBe(text);
      } else {
        await expect(readBoundedText(makeStream(), cap)).rejects.toThrow('too large');
      }
    },
  ),
);

const COOKIE_DEVICE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

propTest(
  'signed device ids and bot proofs reject any single-character tamper',
  property(
    gen.int({ min: 0, max: 80 }),
    gen.constantFrom('x', 'A', '0', '.', '-'),
    (pos, ch) => {
      const flip = (s: string) => s.slice(0, pos) + (s[pos] === ch ? 'y' : ch) + s.slice(pos + 1);

      const signed = signDeviceId(COOKIE_DEVICE, 'test-secret');
      expect(readSignedDeviceId(signed, 'test-secret')).toBe(COOKIE_DEVICE);
      expect(readSignedDeviceId(flip(signed), 'test-secret')).toBeNull();

      const expiresAt = 2_000_000_000_000;
      const proof = signBotCheck(expiresAt, 'test-secret');
      expect(readBotCheck(proof, expiresAt - 1, 'test-secret')).toBe(true);
      expect(readBotCheck(proof, expiresAt, 'test-secret')).toBe(false);
      expect(readBotCheck(flip(proof), expiresAt - 1, 'test-secret')).toBe(false);
    },
  ),
);

propTest(
  'sanitizeText strips ASCII controls except tab/LF/CR and is idempotent',
  property(
    gen.stringOf(gen.constantFrom('a', '\t', '\n', '\r', '\x00', '\x1b', '\x7f', 'é'), {
      maxLength: 20,
    }),
    (raw) => {
      const out = sanitizeText(raw);
      for (const ch of out) {
        const code = ch.charCodeAt(0);
        expect((code <= 31 && code !== 9 && code !== 10 && code !== 13) || code === 127).toBe(
          false,
        );
      }
      expect(sanitizeText(out)).toBe(out);
    },
  ),
);

const IP_HEADER_VALUES = [
  null,
  '8.8.8.8',
  '[8.8.8.8]',
  '::1',
  '[2606:4700:4700::1111]',
  '999.1.1.1',
  'not-an-ip',
  '',
  ' 1.1.1.1 ',
] as const;

propTest(
  'resolveClientIp prefers a valid Netlify IP, then x-real-ip, then the shared bucket',
  property(
    gen.constantFrom(...IP_HEADER_VALUES),
    gen.constantFrom(...IP_HEADER_VALUES),
    (nf, real) => {
      const unbracket = (v: string | null): string | null => {
        if (v === null) return null;
        const trimmed = v.trim();
        return trimmed.startsWith('[') && trimmed.endsWith(']')
          ? trimmed.slice(1, -1)
          : trimmed;
      };
      const nfValid = unbracket(nf);
      const realValid = unbracket(real);
      const expected =
        nfValid !== null && isIP(nfValid) !== 0
          ? nfValid
          : realValid !== null && isIP(realValid) !== 0
            ? realValid
            : SHARED_IP_BUCKET;
      const headers = {
        get: (name: string) => (name === 'x-nf-client-connection-ip' ? nf : real),
      };
      expect(resolveClientIp(headers)).toBe(expected);
    },
  ),
);

propTest(
  'saveAttemptForClient rejects inconsistent payloads and accepts a valid one',
  property(
    gen.constantFrom('valid', 'total-mismatch', 'duplicate-index', 'index-oob', 'score-over-total'),
    async (mutation) => {
      const questions: Question[] = [
        { type: 'standard', question: 'Q0', options: ['a', 'b'], correctAnswerIndex: 0 },
        { type: 'standard', question: 'Q1', options: ['a', 'b'], correctAnswerIndex: 1 },
      ];
      const baseAnswers: Answer[] = [
        { index: 0, type: 'standard', selectedIndex: 0 },
        { index: 1, type: 'standard', selectedIndex: 1 },
      ];
      const input: SaveAttemptInput = {
        deviceId: '11111111-1111-4111-8111-111111111111',
        title: 'Attempt',
        score: 2,
        total: 2,
        questions,
        answers: baseAnswers,
        language: 'English',
        durationSec: 1,
      };
      if (mutation === 'total-mismatch') input.total = 1;
      if (mutation === 'duplicate-index') {
        input.answers = [
          { index: 0, type: 'standard', selectedIndex: 0 },
          { index: 0, type: 'standard', selectedIndex: 1 },
        ];
      }
      if (mutation === 'index-oob') {
        input.answers = [...baseAnswers, { index: 2, type: 'standard' as const, selectedIndex: 0 }];
      }
      if (mutation === 'score-over-total') input.score = 3;

      const savedMock = process.env.E2E_MOCK_AI;
      process.env.E2E_MOCK_AI = '1';
      try {
        const result = await saveAttemptForClient(input, SHARED_IP_BUCKET);
        if (mutation === 'valid') {
          expect('id' in result).toBe(true);
        } else {
          expect('error' in result).toBe(true);
        }
      } finally {
        if (savedMock === undefined) delete process.env.E2E_MOCK_AI;
        else process.env.E2E_MOCK_AI = savedMock;
      }
    },
  ),
);

propTest(
  'verifyTurnstile accepts only ok responses with success and matching hostname and action',
  property(
    gen.record({
      httpOk: gen.bool(),
      success: gen.bool(),
      hostname: gen.constantFrom('good.example', 'evil.example'),
      action: gen.constantFrom('createQuiz', 'other'),
    }),
    async (r) => {
      const saved = {
        secret: process.env.TURNSTILE_SECRET_KEY,
        host: process.env.TURNSTILE_EXPECTED_HOSTNAME,
        mock: process.env.E2E_MOCK_AI,
      };
      process.env.TURNSTILE_SECRET_KEY = 'secret';
      process.env.TURNSTILE_EXPECTED_HOSTNAME = 'good.example';
      delete process.env.E2E_MOCK_AI;
      const fakeFetch: SiteverifyFetch = async () =>
        new Response(
          JSON.stringify({ success: r.success, hostname: r.hostname, action: r.action }),
          { status: r.httpOk ? 200 : 500 },
        );
      try {
        const result = await verifyTurnstile('tok', 'createQuiz', fakeFetch);
        expect(result).toBe(r.httpOk && r.success && r.hostname === 'good.example' && r.action === 'createQuiz');
      } finally {
        if (saved.secret === undefined) delete process.env.TURNSTILE_SECRET_KEY;
        else process.env.TURNSTILE_SECRET_KEY = saved.secret;
        if (saved.host === undefined) delete process.env.TURNSTILE_EXPECTED_HOSTNAME;
        else process.env.TURNSTILE_EXPECTED_HOSTNAME = saved.host;
        if (saved.mock !== undefined) process.env.E2E_MOCK_AI = saved.mock;
      }
    },
  ),
);
