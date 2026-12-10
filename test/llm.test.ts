import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { buildChatMessages, parseOpenAIChatResponse, resolveProvider, LLMAPIError } from '@/ai/llm';

interface MuseRequestBody {
  model?: string;
  input?: unknown;
}

describe('buildChatMessages', () => {
  it('keeps the system instruction separate and omits it when absent', () => {
    expect(buildChatMessages('user prompt', 'system rules')).toEqual([
      { role: 'system', content: 'system rules' },
      { role: 'user', content: 'user prompt' },
    ]);
    expect(buildChatMessages('only user')).toEqual([{ role: 'user', content: 'only user' }]);
  });
});

describe('parseOpenAIChatResponse', () => {
  it('throws for API error bodies and missing content', () => {
    expect(() =>
      parseOpenAIChatResponse({ error: { message: 'insufficient quota' } })
    ).toThrowError(LLMAPIError);
    expect(() =>
      parseOpenAIChatResponse({ error: { message: 'insufficient quota' } })
    ).toThrowError(/insufficient quota/);
    expect(() =>
      parseOpenAIChatResponse({ choices: [{ message: {}, finish_reason: 'stop' }] })
    ).toThrow(/no content/);
    expect(() => parseOpenAIChatResponse({})).toThrow(/no content/);
  });

  it('throws on non-stop finish reasons', () => {
    expect(() =>
      parseOpenAIChatResponse({ choices: [{ message: {}, finish_reason: 'length' }] })
    ).toThrow(/finish reason: length/i);
  });
});

describe('resolveProvider', () => {
  const original = process.env.AI_PROVIDER;

  afterEach(() => {
    if (original === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = original;
  });

  it('defaults to opencode, normalizes known providers, and rejects invalid ones', () => {
    delete process.env.AI_PROVIDER;
    expect(resolveProvider()).toBe('opencode');
    process.env.AI_PROVIDER = 'gemini';
    expect(resolveProvider()).toBe('gemini');
    process.env.AI_PROVIDER = 'OPEncode';
    expect(resolveProvider()).toBe('opencode');
    process.env.AI_PROVIDER = 'anthropic';
    expect(() => resolveProvider()).toThrow(/invalid value/);
  });
});

describe('callLLM env key errors (no network)', () => {
  beforeEach(() => {
    vi.stubEnv('OPENCODE_API_KEY', '');
    vi.stubEnv('GEMINI_API_KEY', '');
    vi.stubEnv('AI_PROVIDER', 'opencode');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('reports a missing OPENCODE_API_KEY with the env var name (for client error mapping)', async () => {
    const { callLLM } = await import('@/ai/llm');
    await expect(callLLM('hello')).rejects.toThrow(/OPENCODE_API_KEY/);
  });
});

describe('callLLM provider defaults', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('uses DeepSeek V4.1 Flash with chat completions when no model is configured', async () => {
    let requestedModel = '';
    let requestedThinking = '';
    let requestUrl = '';
    vi.stubGlobal('fetch', async (url: string, init: { body?: BodyInit }) => {
      requestUrl = url;
      // SAFETY: this test supplies the JSON request body and only reads its model field.
      const requestBody = JSON.parse(String(init.body)) as { model?: string; thinking?: { type?: string } };
      requestedModel = requestBody.model ?? '';
      requestedThinking = requestBody.thinking?.type ?? '';
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubEnv('OPENCODE_API_KEY', 'test-key');
    vi.stubEnv('AI_PROVIDER', 'opencode');
    vi.stubEnv('OPENCODE_MODEL', '');

    const { callLLM } = await import('@/ai/llm');
    await expect(callLLM('hello')).resolves.toBe('{"ok":true}');
    expect(requestedModel).toBe('deepseek-v4.1-flash');
    expect(requestedThinking).toBe('disabled');
    expect(requestUrl).toBe('https://opencode.ai/zen/go/v1/chat/completions');
  });

  it('uses MiMo V2.6 Flash for image reading when no vision model is configured', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      choices: [{ message: { content: 'Image text' }, finish_reason: 'stop' }],
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('OPENCODE_API_KEY', 'test-key');
    vi.stubEnv('OPENCODE_VISION_MODEL', '');

    const { callLLMVision } = await import('@/ai/llm');
    await expect(callLLMVision('Read this image', 'data:image/png;base64,AAAA')).resolves.toBe('Image text');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://opencode.ai/zen/go/v1/chat/completions',
      expect.objectContaining({
        headers: expect.objectContaining({
          'User-Agent': 'Quizify/0.1.0',
          'x-opencode-session': expect.any(String),
        }),
        body: JSON.stringify({
        model: 'mimo-v2.6-flash',
        messages: [{ role: 'user', content: [
          { type: 'text', text: 'Read this image' },
          { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
        ] }],
      }) }),
    );
  });

  it('uses the Responses API for Muse Spark', async () => {
    let requestUrl = '';
    let requestBody: MuseRequestBody = {};
    vi.stubGlobal('fetch', async (url: string, init: { body?: BodyInit }) => {
      requestUrl = url;
      // SAFETY: this test supplies the JSON request body and only reads its request fields.
      requestBody = JSON.parse(String(init.body)) as typeof requestBody;
      return new Response(JSON.stringify({ output_text: '{"questions":[]}' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubEnv('OPENCODE_API_KEY', 'test-key');
    vi.stubEnv('AI_PROVIDER', 'opencode');
    vi.stubEnv('OPENCODE_MODEL', 'muse-spark-1.2-contributor');

    const { callLLM } = await import('@/ai/llm');
    await expect(callLLM('hello')).resolves.toBe('{"questions":[]}');
    expect(requestUrl).toContain('/responses');
    expect(requestBody.model).toBe('muse-spark-1.2-contributor');
    expect(requestBody.input).toBeDefined();
  });
});

describe('callLLM deadline handling (stubbed fetch)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it('keeps the deadline active while reading a slow response body', async () => {
    vi.useFakeTimers();
    vi.stubEnv('OPENCODE_API_KEY', 'test-key');
    vi.stubEnv('AI_PROVIDER', 'opencode');
    let signal: AbortSignal | null | undefined;
    let streamController: ReadableStreamDefaultController<Uint8Array> | undefined;
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      signal = init.signal;
      return new Response(new ReadableStream<Uint8Array>({
        start(controller) {
          streamController = controller;
          signal?.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError')));
        },
      }));
    });
    const { callLLM } = await import('@/ai/llm');
    let settled = false;
    const operation = callLLM('hello', { timeoutMs: 100, deadlineMs: Date.now() + 100 })
      .catch(() => undefined)
      .finally(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(2000);
    const snapshot = { aborted: signal?.aborted, settled };
    // Release a buggy implementation's pending body so the test itself never hangs.
    if (!signal?.aborted) {
      streamController?.enqueue(new TextEncoder().encode(JSON.stringify({ choices: [{ message: { content: 'OK' } }] })));
      streamController?.close();
    }
    await operation;
    expect(snapshot).toEqual({ aborted: true, settled: true });
  });

  it('fails fast without calling the API when the deadline has already passed', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('OPENCODE_API_KEY', 'test-key');
    vi.stubEnv('AI_PROVIDER', 'opencode');

    const { callLLM } = await import('@/ai/llm');
    await expect(callLLM('hi', { deadlineMs: Date.now() - 1000 })).rejects.toThrow(/deadline exceeded/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('clamps the per-attempt timeout to the remaining deadline and blocks the retry', async () => {
    vi.useFakeTimers();
    let abortSignal: AbortSignal | undefined;
    let fetchCalls = 0;

    vi.stubGlobal('fetch', (_url: string, init: { signal?: AbortSignal }) => {
      fetchCalls++;
      abortSignal = init.signal;
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () =>
          reject(new DOMException('The operation was aborted.', 'AbortError'))
        );
      });
    });
    vi.stubEnv('OPENCODE_API_KEY', 'test-key');
    vi.stubEnv('AI_PROVIDER', 'opencode');

    const { callLLM } = await import('@/ai/llm');
    // 60s nominal timeout, but only 5s remain until the deadline
    const promise = callLLM('hi', { timeoutMs: 60_000, deadlineMs: Date.now() + 5000 });
    // Attach the handler immediately so the rejection is never unhandled
    const assertion = expect(promise).rejects.toThrow(/deadline exceeded|timed out after/);
    // Advance past the abort (5s) and the retry delay so a second attempt could run
    await vi.advanceTimersByTimeAsync(60_000);

    expect(abortSignal?.aborted).toBe(true);
    expect(fetchCalls).toBe(1);
    await assertion;
  });
});
