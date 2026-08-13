import metadata from './generated/model-runtime.json';
import { toxicityCategories, type ToxicityCategory } from './types';

export interface ModelRuntimeMetadata {
  schemaVersion: 1;
  modelVersion: string;
  maxCharacters: number;
  thresholds: Record<ToxicityCategory, number>;
}

function validate(value: unknown): ModelRuntimeMetadata {
  if (!value || typeof value !== 'object') throw new Error('ML runtime metadata is not an object');
  const runtime = value as Partial<ModelRuntimeMetadata>;
  if (runtime.schemaVersion !== 1 || typeof runtime.modelVersion !== 'string') {
    throw new Error('Unsupported ML runtime metadata schema');
  }
  if (!Number.isInteger(runtime.maxCharacters) || runtime.maxCharacters! < 1 || runtime.maxCharacters! > 10_000) {
    throw new Error('Invalid ML maximum text length');
  }
  if (!runtime.thresholds || toxicityCategories.some((category) =>
    typeof runtime.thresholds?.[category] !== 'number' ||
    runtime.thresholds[category] < 0 || runtime.thresholds[category] > 1
  )) {
    throw new Error('Invalid ML threshold metadata');
  }
  return runtime as ModelRuntimeMetadata;
}

export const modelRuntime = validate(metadata);
