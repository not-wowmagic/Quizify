import { describe, it, expect } from 'vitest';
import { fetchPublicPage } from '@/lib/web-reader';

describe('web-reader SSRF hardening', () => {
  it('rejects non-http(s), malformed, and credential-bearing URLs', async () => {
    await expect(fetchPublicPage('ftp://example.com/file')).rejects.toThrow(/Only http\(s\) URLs are supported/);
    await expect(fetchPublicPage('javascript:alert(1)')).rejects.toThrow(/Only http\(s\) URLs are supported/);
    await expect(fetchPublicPage('not a url')).rejects.toThrow(/Invalid URL/);
    await expect(fetchPublicPage('https://user:pass@example.com/')).rejects.toThrow(/embedded credentials/);
  });
});
