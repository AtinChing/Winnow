import { describe, expect, it } from 'vitest';
import { effectiveMLThreshold, mlFilterResult } from '../src/filters/ml';
import { modelRuntime } from '../src/ml/model-runtime';
import type { ClassificationResult } from '../src/ml/types';
import { defaultSettings } from '../src/shared/settings';

const scored = (overrides: Partial<ClassificationResult['scores']>): ClassificationResult => ({
  disposition: 'scored', modelVersion: 'test', normalizedText: 'example',
  scores: { harassment:0, threat:0, identity_hate:0, sexual_harassment:0, self_harm:0, toxicity:0, ...overrides }
});

describe('ML filter decisions', () => {
  it('preserves calibrated thresholds across every sensitivity and category', () => {
    const offsets = { low: .06, medium: 0, high: -.05 } as const;
    for (const sensitivity of Object.keys(offsets) as Array<keyof typeof offsets>) {
      const settings = { ...defaultSettings, sensitivity };
      for (const category of Object.keys(modelRuntime.thresholds) as Array<keyof typeof modelRuntime.thresholds>) {
        const expected = Math.min(.999, Math.max(.5, modelRuntime.thresholds[category] + offsets[sensitivity]));
        expect(effectiveMLThreshold(category, settings)).toBe(expected);
      }
    }
    expect(effectiveMLThreshold('identity_hate', { ...defaultSettings, sensitivity:'medium' }))
      .toBe(modelRuntime.thresholds.identity_hate);
    expect(effectiveMLThreshold('identity_hate', { ...defaultSettings, sensitivity:'low' })).toBe(.999);
  });

  it('uses an explicitly enabled experimental category at its preserved threshold', () => {
    const settings = {
      ...defaultSettings,
      filters: { ...defaultSettings.filters, ml:true },
      mlCategories: { ...defaultSettings.mlCategories, identity_hate:true },
    };
    const threshold = effectiveMLThreshold('identity_hate', settings);
    expect(mlFilterResult(scored({ identity_hate:threshold }), settings))
      .toEqual({ blocked:true, reason:'identity-based abuse' });
    expect(mlFilterResult(scored({ identity_hate:threshold - Number.EPSILON }), settings).blocked).toBe(false);
  });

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
