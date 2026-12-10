import { describe, expect, it } from 'vitest';
import { resolveClientIp, SHARED_IP_BUCKET, type HeaderReader } from '@/lib/rate-limit';

function headersOf(values: Record<string, string>): HeaderReader {
  const store = new Map(
    Object.entries(values).map(([name, value]) => [name.toLowerCase(), value]),
  );
  return { get: name => store.get(name.toLowerCase()) ?? null };
}

describe('resolveClientIp', () => {
  it('prefers x-nf-client-connection-ip over anything else', () => {
    expect(
      resolveClientIp(
        headersOf({
          'x-nf-client-connection-ip': '203.0.113.5',
          'x-real-ip': '198.51.100.2',
          'x-forwarded-for': '192.0.2.10',
        }),
      ),
    ).toBe('203.0.113.5');
  });

  it('ignores forged X-Forwarded-For values and uses the shared bucket', () => {
    expect(resolveClientIp(headersOf({ 'x-forwarded-for': '203.0.113.9' }))).toBe(SHARED_IP_BUCKET);
    expect(resolveClientIp(headersOf({ 'x-forwarded-for': '198.51.100.9' }))).toBe(SHARED_IP_BUCKET);
    expect(resolveClientIp(headersOf({}))).toBe(SHARED_IP_BUCKET);
  });

  it('uses x-real-ip only as the documented non-Netlify fallback', () => {
    expect(resolveClientIp(headersOf({ 'x-real-ip': '203.0.113.7' }))).toBe('203.0.113.7');
  });

  it('rejects a malformed Netlify header without using XFF', () => {
    expect(
      resolveClientIp(
        headersOf({
          'x-nf-client-connection-ip': 'not-an-ip',
          'x-forwarded-for': '203.0.113.9',
        }),
      ),
    ).toBe(SHARED_IP_BUCKET);
  });
});
