export const toxicityCategories = [
  'harassment',
  'threat',
  'identity_hate',
  'sexual_harassment',
  'self_harm',
  'toxicity'
] as const;

export type ToxicityCategory = (typeof toxicityCategories)[number];
export type ClassifierStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error' | 'closed';
export type ClassificationDisposition =
  | 'scored'
  | 'unsupported-language'
  | 'insufficient-signal'
  | 'overloaded'
  | 'timeout'
  | 'unavailable'
  | 'cancelled';

export interface ToxicityScores {
  harassment: number;
  threat: number;
  identity_hate: number;
  sexual_harassment: number;
  self_harm: number;
  toxicity: number;
}

export interface ClassificationResult {
  disposition: ClassificationDisposition;
  modelVersion: string;
  normalizedText: string;
  scores: ToxicityScores;
}

export interface ToxicityClassifier {
  ready(): Promise<void>;
  classify(text: string, signal?: AbortSignal): Promise<ClassificationResult>;
  status(): ClassifierStatus;
  shutdown(): void;
}

export const emptyScores = (): ToxicityScores => ({
  harassment: 0,
  threat: 0,
  identity_hate: 0,
  sexual_harassment: 0,
  self_harm: 0,
  toxicity: 0
});
