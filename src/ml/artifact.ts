import artifact from './generated/model-artifact.json';
import { toxicityCategories, type ToxicityCategory } from './types';

export interface ModelArtifact {
  schemaVersion: 1;
  modelVersion: string;
  categories: ToxicityCategory[];
  language: 'en';
  maxCharacters: number;
  features: {
    dimension: number;
    wordNgrams: number[];
    charNgrams: number[];
    hash: 'fnv1a32-signed-v1';
    normalization: 'winnow-nfkc-v1';
  };
  quantization: {
    format: 'symmetric-int8-per-category';
    scales: number[];
    weightsBase64: string;
  };
  intercepts: number[];
  calibration: { scales: number[]; biases: number[] };
  thresholds: Record<ToxicityCategory, number>;
}

function validate(value: unknown): ModelArtifact {
  if (!value || typeof value !== 'object') throw new Error('ML artifact is not an object');
  const model = value as Partial<ModelArtifact>;
  if (model.schemaVersion !== 1 || typeof model.modelVersion !== 'string') {
    throw new Error('Unsupported ML artifact schema');
  }
  if (JSON.stringify(model.categories) !== JSON.stringify(toxicityCategories)) {
    throw new Error('ML artifact category order mismatch');
  }
  const dimension = model.features?.dimension;
  if (!dimension || (dimension & (dimension - 1)) !== 0 || dimension > 65_536) {
    throw new Error('Invalid ML feature dimension');
  }
  const count = toxicityCategories.length;
  if (
    model.quantization?.scales.length !== count ||
    model.intercepts?.length !== count ||
    model.calibration?.scales.length !== count ||
    model.calibration?.biases.length !== count
  ) {
    throw new Error('Invalid ML coefficient shape');
  }
  return model as ModelArtifact;
}

export const modelArtifact = validate(artifact);
