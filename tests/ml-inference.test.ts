import { describe, expect, it } from 'vitest';
import { classifyLocally } from '../src/ml/inference';
import { modelArtifact } from '../src/ml/artifact';
import golden from '../src/ml/generated/golden-predictions.json';
import { toxicityCategories } from '../src/ml/types';

describe('bundled learned model', () => {
  it('ships a real versioned artifact with non-zero independent heads', () => {
    expect(modelArtifact.modelVersion).toBe('1.0.1-hash32k-20260812');
    expect(modelArtifact.features.dimension).toBe(32768);
    expect(new Set(modelArtifact.quantization.scales).size).toBeGreaterThan(1);
    expect(modelArtifact.quantization.weightsBase64.length).toBeGreaterThan(200_000);
  });

  it('produces deterministic category scores and abstains on unsupported text', () => {
    const abusive = classifyLocally('you are a worthless embarrassment');
    const threat = classifyLocally('I will hurt you after the broadcast');
    const ordinary = classifyLocally('nice play, good luck next round');
    expect(abusive.disposition).toBe('scored');
    expect(abusive.scores.harassment).toBeGreaterThan(ordinary.scores.harassment);
    expect(threat.scores.threat).toBeGreaterThan(ordinary.scores.threat);
    expect(classifyLocally('你好世界你好世界').disposition).toBe('unsupported-language');
  });

  it('matches Python quantized inference golden scores', () => {
    for (const expected of golden) {
      const actual = classifyLocally(expected.text);
      expect(expected.modelVersion).toBe(modelArtifact.modelVersion);
      for (const category of toxicityCategories) {
        expect(actual.scores[category]).toBeCloseTo(expected.scores[category], 6);
      }
    }
  });
});
