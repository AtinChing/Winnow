import { describe, expect, it } from 'vitest';
import { defaultSettings } from '../../src/shared/settings';
import { modelRuntime } from '../../src/ml/model-runtime';
import { mlFilterResult } from '../../src/filters/ml';
import type { ClassificationResult } from '../../src/ml/types';

describe('shipped model contract', () => {
  it('ships a versioned calibrated local model while retaining opt-in defaults', () => {
    expect(modelRuntime.modelVersion).not.toBe('pending-training');
    expect(modelRuntime.maxCharacters).toBe(1000);
    expect(defaultSettings.filters.ml).toBe(false);
    expect(defaultSettings.mlCategories).toMatchObject({
      harassment: true,
      threat: true,
      identity_hate: false,
      sexual_harassment: false,
      self_harm: false,
      toxicity: false
    });
  });

  it('fails open when ML is disabled or did not produce a score', () => {
    const result: ClassificationResult = {
      disposition: 'timeout',
      modelVersion: modelRuntime.modelVersion,
      normalizedText: 'text',
      scores: { harassment:1, threat:1, identity_hate:1, sexual_harassment:1, self_harm:1, toxicity:1 }
    };
    expect(mlFilterResult(result, defaultSettings)).toEqual({ blocked:false });
    expect(mlFilterResult(result, {
      ...defaultSettings,
      filters: { ...defaultSettings.filters, ml:true }
    })).toEqual({ blocked:false });
  });
});
