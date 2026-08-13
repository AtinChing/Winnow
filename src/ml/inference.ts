import { modelArtifact, type ModelArtifact } from './artifact';
import { hashedModelFeatures, languageDisposition, normalizeModelText } from './features';
import { emptyScores, toxicityCategories, type ClassificationResult, type ToxicityScores } from './types';

let decodedWeights: Int8Array | undefined;

function decodeBase64(value: string): Int8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return new Int8Array(bytes.buffer);
}

function weightsFor(artifact: ModelArtifact): Int8Array {
  decodedWeights ??= decodeBase64(artifact.quantization.weightsBase64);
  const expected = artifact.features.dimension * toxicityCategories.length;
  if (decodedWeights.length !== expected) throw new Error(`ML weight count ${decodedWeights.length} != ${expected}`);
  return decodedWeights;
}

const sigmoid = (value: number) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, value))));

export function classifyLocally(text: string, artifact = modelArtifact): ClassificationResult {
  const normalizedText = normalizeModelText(text, artifact.maxCharacters);
  const support = languageDisposition(normalizedText);
  if (support !== 'en') {
    return { disposition: support, modelVersion: artifact.modelVersion, normalizedText, scores: emptyScores() };
  }
  const features = hashedModelFeatures(normalizedText, artifact.features, artifact.maxCharacters);
  const weights = weightsFor(artifact);
  const scores = {} as ToxicityScores;
  toxicityCategories.forEach((category, categoryIndex) => {
    let logit = artifact.intercepts[categoryIndex];
    const offset = categoryIndex * artifact.features.dimension;
    for (const [featureIndex, value] of features) {
      logit += weights[offset + featureIndex] * artifact.quantization.scales[categoryIndex] * value;
    }
    const calibrated = logit * artifact.calibration.scales[categoryIndex] + artifact.calibration.biases[categoryIndex];
    scores[category] = sigmoid(calibrated);
  });
  return { disposition: 'scored', modelVersion: artifact.modelVersion, normalizedText, scores };
}
