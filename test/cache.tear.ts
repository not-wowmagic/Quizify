// Tear model test: TtlCache drives sequences of sets against a 2-entry cache.
// No shadow state: the host reports what the real cache contained before and
// after each set (probed via get over the fixed key universe), and the test
// asserts only facts about those observations.
//
// Update invariant: re-setting a cached key in a full cache must refresh it
// without evicting a different key (assert:update-keeps-others).
// Planted bug (--plant-bug): an overfilling cache that never evicts, caught
// by the cache-size-within-capacity check.
import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';
import { TtlCache } from '../src/lib/rate-limit';

const KEYS = ['a', 'b', 'c'] as const;
type Key = (typeof KEYS)[number];

type Act = { op: 'set'; key: Key };
interface Reply {
  key: Key;
  existedBefore: boolean;
  presentBefore: Key[];
  presentAfter: Key[];
}
interface Snap {
  present: Key[];
}

class OverfillCache extends TtlCache<string> {
  private readonly extra = new TtlCache<string>(1000, 3_600_000);

  override set(key: string, value: string): void {
    this.extra.set(key, value);
  }

  override get(key: string): string | undefined {
    return this.extra.get(key);
  }
}

const presentKeys = (cache: TtlCache<string>): Key[] =>
  KEYS.filter(k => cache.get(k) === k);

const cacheHost = host<TtlCache<string>, Act, Reply, Snap>({
  open: (ctx) =>
    ctx.bug === 'overfill' ? new OverfillCache(2, 3_600_000) : new TtlCache<string>(2, 3_600_000),
  act: (cache, a) => {
    const presentBefore = presentKeys(cache);
    cache.set(a.key, a.key);
    return {
      key: a.key,
      existedBefore: presentBefore.includes(a.key),
      presentBefore,
      presentAfter: presentKeys(cache),
    };
  },
  observe: (cache) => ({ present: presentKeys(cache) }),
});

export default test<Act, undefined, { cache: typeof cacheHost }>({
  id: 'ttl-cache',
  bug: 'overfill',
  maxSteps: 10,
  concurrency: 2,
  hosts: { cache: cacheHost },
  choices(): Choice<Act>[] {
    return KEYS.map(key => choice<Act>({ op: 'set', key }));
  },
  act(w, a) {
    w.hosts.cache.send(a);
  },
  reply(_w, _sent, reply) {
    // SAFETY: the host's act returns Reply; tear hands it back here as unknown.
    const r = reply as Reply;
    // Re-setting a key that is already cached must not evict a different key.
    if (r.existedBefore) {
      for (const key of r.presentBefore) {
        assert(
          r.presentAfter.includes(key),
          'update-keeps-others',
          `re-setting ${r.key} evicted ${key}`,
        );
      }
    }
  },
  check(w) {
    assert(
      w.snapshots.cache.present.length <= 2,
      'cache-size-within-capacity',
      `${w.snapshots.cache.present.length} entries in a 2-entry cache`,
    );
  },
});
