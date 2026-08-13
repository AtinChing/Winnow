import { describe, expect, it } from 'vitest';
import { fnv1a32, hashedModelFeatures, languageDisposition, normalizeModelText } from '../src/ml/features';

describe('ML features', () => {
  it('matches the Python normalization and UTF-8 FNV contract', () => {
    expect(normalizeModelText('Hi\u0600\u200b @person HTTPS://EXAMPLE.COM/a')).toBe('hi <user> <url>');
    expect(normalizeModelText('😀a', 1)).toBe('😀');
    expect(fnv1a32('w1:hello')).toBe(726439779);
  });

  it('produces deterministic L2-normalized sparse features', () => {
    const features = hashedModelFeatures('hello hello', {
      dimension: 1024,
      wordNgrams: [1, 2],
      charNgrams: [3, 4],
      hash: 'fnv1a32-signed-v1',
      normalization: 'winnow-nfkc-v1'
    });
    const squared = [...features.values()].reduce((sum, value) => sum + value * value, 0);
    expect(squared).toBeCloseTo(1, 10);
  });

  it('abstains on unsupported scripts and insufficient signal', () => {
    expect(languageDisposition('hello there')).toBe('en');
    expect(languageDisposition('你好世界你好世界')).toBe('unsupported-language');
    expect(languageDisposition('😂!!')).toBe('insufficient-signal');
  });
});
