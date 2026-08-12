import { describe, expect, it } from 'vitest';
import { StubToxicityClassifier } from '../../src/ml/classifier';
import { mlFilter } from '../../src/filters/ml';
import { defaultSettings } from '../../src/shared/settings';

describe('pre-model classifier contract', () => {
  it('is explicitly nonblocking and resolves readiness without network work', async () => {
    const classifier = new StubToxicityClassifier();
    await expect(classifier.ready()).resolves.toBeUndefined();
    await expect(classifier.classify('any text')).resolves.toEqual({ toxic: false, score: 0 });
  });

  it('keeps the disabled-by-default filter nonblocking', () => {
    expect(mlFilter.enabled(defaultSettings)).toBe(false);
    expect(mlFilter.check(
      { text: 'text', node: {} as Element },
      { authors: new Map(), messages: [], now: 0 },
      { ...defaultSettings, filters: { ...defaultSettings.filters, ml: true } }
    )).toEqual({ blocked: false });
  });
});
