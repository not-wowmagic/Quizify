// Tear model test: fetchPublicPage driven through scripted redirect chains
// against its real injected seams (DNS lookup, fetch, Agent factory). The
// host is the fake external web: it queues responses the test chooses and
// records every URL the real fetcher actually requested. No test-side state:
// snapshots report only what the fetcher did.
//
// Invariants: a private-resolving hop is never fetched, one fetch call makes
// at most 4 requests (initial + 3 redirects), and a successful result only
// ever lands on the public host.
//
// Planted bug (--plant-bug): DNS lookup that waves private addresses
// through, caught by never-fetches-private.
import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';
import { fetchPublicPage, type WebReaderDeps } from '../src/lib/web-reader';
import { Response as UndiciResponse, type Agent, type fetch as undiciFetch } from 'undici';

type FetchInput = Parameters<typeof undiciFetch>[0];

type Act =
  | { op: 'queue-ok' }
  | { op: 'queue-redirect-private' }
  | { op: 'queue-redirect-public' }
  | { op: 'queue-redirect-relative' }
  | { op: 'fetch' };

interface Snap {
  fetched: string[];
  outcome: 'ok' | 'error' | null;
  finalUrl: string | null;
  error: string | null;
  htmlLength: number;
}

interface FakeWeb extends Snap {
  queue: Array<() => UndiciResponse>;
  skipLookup: boolean;
}

const baseSnap = (): Snap => ({
  fetched: [],
  outcome: null,
  finalUrl: null,
  error: null,
  htmlLength: 0,
});

const webHost = host<FakeWeb, Act, Snap, Snap>({
  open: (ctx) => ({
    ...baseSnap(),
    queue: [],
    skipLookup: ctx.bug === 'skip-lookup',
  }),
  async act(app, a) {
    if (a.op === 'queue-ok') {
      app.queue.push(() => new UndiciResponse('<html><body>ok-page-content</body></html>', { status: 200 }));
      return snapshotOf(app);
    }
    if (a.op === 'queue-redirect-private') {
      app.queue.push(() => redirectTo('http://private.test/secret'));
      return snapshotOf(app);
    }
    if (a.op === 'queue-redirect-public') {
      app.queue.push(() => redirectTo('http://public.test/final'));
      return snapshotOf(app);
    }
    if (a.op === 'queue-redirect-relative') {
      app.queue.push(() => redirectTo('/final'));
      return snapshotOf(app);
    }

    app.fetched = [];
    const deps = fakeDeps(app);
    // fetchPublicPage short-circuits to a canned page when E2E_MOCK_AI=1;
    // this model must always exercise the real fetcher and its seams.
    const savedMock = process.env.E2E_MOCK_AI;
    delete process.env.E2E_MOCK_AI;
    try {
      const result = await fetchPublicPage('http://public.test/start', deps);
      app.outcome = 'ok';
      app.finalUrl = result.finalUrl;
      app.error = null;
      app.htmlLength = result.html.length;
    } catch (err) {
      app.outcome = 'error';
      app.finalUrl = null;
      app.error = err instanceof Error ? err.message : 'unknown error';
      app.htmlLength = 0;
    } finally {
      if (savedMock !== undefined) process.env.E2E_MOCK_AI = savedMock;
    }
    return snapshotOf(app);
  },
  observe: (app) => snapshotOf(app),
});

function redirectTo(location: string): UndiciResponse {
  return new UndiciResponse(null, { status: 302, headers: { location } });
}

function snapshotOf(app: FakeWeb): Snap {
  return {
    fetched: [...app.fetched],
    outcome: app.outcome,
    finalUrl: app.finalUrl,
    error: app.error,
    htmlLength: app.htmlLength,
  };
}

function fakeDeps(app: FakeWeb): WebReaderDeps {
  const fakeFetch = async (input: FetchInput): Promise<UndiciResponse> => {
    app.fetched.push(String(input));
    const next = app.queue.shift();
    if (!next) throw new Error('no scripted response');
    return next();
  };
  return {
    lookup: async (hostname) =>
      hostname === 'private.test' && !app.skipLookup
        ? [{ address: '10.0.0.1', family: 4 }]
        : [{ address: '93.184.216.34', family: 4 }],
    // SAFETY: the scripted fake returns real undici Response objects and
    // records every requested URL; fetchPublicPage only reads
    // status/headers/body and never passes a Request object.
    fetch: fakeFetch as typeof undiciFetch,
    // SAFETY: the fake fetch never dials through the dispatcher, so the
    // agent only needs the close() the fetcher calls in its finally block.
    createAgent: () => ({ close: async () => undefined }) as Agent,
  };
}

export default test<Act, undefined, { web: typeof webHost }>({
  id: 'web-redirect-ssrf',
  bug: 'skip-lookup',
  maxSteps: 12,
  hosts: { web: webHost },
  choices(): Choice<Act>[] {
    return [
      choice<Act>({ op: 'queue-ok' }),
      choice<Act>({ op: 'queue-redirect-private' }),
      choice<Act>({ op: 'queue-redirect-public' }),
      choice<Act>({ op: 'queue-redirect-relative' }),
      choice<Act>({ op: 'fetch' }, 3),
    ];
  },
  act(w, a) {
    w.hosts.web.send(a);
  },
  check(w) {
    const snap = w.snapshots.web;
    for (const url of snap.fetched) {
      assert(
        new URL(url).hostname !== 'private.test',
        'never-fetches-private',
        `fetched private-resolving hop ${url}`,
      );
    }
    assert(
      snap.fetched.length <= 4,
      'fetch-count-bounded',
      `${snap.fetched.length} requests in one fetch call`,
    );
    if (snap.outcome === 'ok') {
      assert(snap.finalUrl !== null, 'ok-has-final-url', 'ok outcome without a final URL');
      assert(
        new URL(snap.finalUrl).hostname === 'public.test',
        'ok-final-is-public',
        `ok outcome landed on ${snap.finalUrl}`,
      );
      assert(snap.htmlLength > 0, 'ok-has-html', 'ok outcome with empty html');
    }
  },
});
