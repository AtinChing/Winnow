import { describe, expect, it } from 'vitest';
import { mlFilterResult } from '../src/filters/ml';
import type { ClassificationResult } from '../src/ml/types';
import { defaultSettings } from '../src/shared/settings';

const scored = (overrides: Partial<ClassificationResult['scores']>): ClassificationResult => ({
  disposition: 'scored', modelVersion: 'test', normalizedText: 'example',
  scores: { harassment:0, threat:0, identity_hate:0, sexual_harassment:0, self_harm:0, toxicity:0, ...overrides }
});

describe('ML filter decisions', () => {
  it('uses severity precedence and category-specific reasons', () => {
    const settings = { ...defaultSettings, filters: { ...defaultSettings.filters, ml: true }, mlThresholds: { threat: .8, harassment: .8 } };
    expect(mlFilterResult(scored({ threat:.9, harassment:.99 }), settings)).toEqual({ blocked:true, reason:'threatening language' });
  });

  it('keeps limited-support sexual harassment off by default', () => {
    const settings = { ...defaultSettings, filters: { ...defaultSettings.filters, ml: true }, mlThresholds: { sexual_harassment:.5 } };
    expect(mlFilterResult(scored({ sexual_harassment:.99 }), settings).blocked).toBe(false);
  });

  it('fails open for non-scored dispositions', () => {
    const settings = { ...defaultSettings, filters: { ...defaultSettings.filters, ml: true } };
    expect(mlFilterResult({ ...scored({ toxicity:1 }), disposition:'unsupported-language' }, settings).blocked).toBe(false);
  });
});
