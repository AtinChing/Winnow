import { modelRuntime } from '../ml/model-runtime';
import { toxicityCategories, type ClassificationResult, type ToxicityCategory } from '../ml/types';
import type { FilterResult } from './types';
import type { Settings } from '../shared/settings';

const precedence: ToxicityCategory[] = [
  'threat', 'self_harm', 'identity_hate', 'sexual_harassment', 'harassment', 'toxicity'
];

const reasons: Record<ToxicityCategory, string> = {
  harassment: 'targeted harassment',
  threat: 'threatening language',
  identity_hate: 'identity-based abuse',
  sexual_harassment: 'sexual harassment',
  self_harm: 'self-harm encouragement',
  toxicity: 'toxic language'
};

const sensitivityOffset: Record<Settings['sensitivity'], number> = { low: 0.06, medium: 0, high: -0.05 };
const MAX_CONFIGURABLE_THRESHOLD = 0.999;

export function effectiveMLThreshold(category: ToxicityCategory, settings: Settings): number {
  const explicit = settings.mlThresholds[category];
  if (explicit !== undefined) return explicit;
  return Math.min(
    MAX_CONFIGURABLE_THRESHOLD,
    Math.max(0.5, modelRuntime.thresholds[category] + sensitivityOffset[settings.sensitivity])
  );
}

export function mlFilterResult(result: ClassificationResult, settings: Settings): FilterResult {
  if (!settings.filters.ml || result.disposition !== 'scored') return { blocked: false };
  for (const category of precedence) {
    if (!settings.mlCategories[category]) continue;
    if (result.scores[category] >= effectiveMLThreshold(category, settings)) {
      return { blocked: true, reason: reasons[category] };
    }
  }
  return { blocked: false };
}
