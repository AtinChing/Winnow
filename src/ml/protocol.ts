import type { ClassificationResult, ClassifierStatus } from './types';

export const ML_PROTOCOL_VERSION = 1 as const;
export const ML_PROTOCOL_SCOPE = 'winnow-local-ml' as const;

interface RuntimeEnvelope {
  scope: typeof ML_PROTOCOL_SCOPE;
  version: typeof ML_PROTOCOL_VERSION;
}

export type RuntimeRequest = RuntimeEnvelope & (
  | { type: 'init' }
  | { type: 'classify'; id: number; text: string }
  | { type: 'status' }
);

export type RuntimeRequestPayload =
  | { type: 'init' }
  | { type: 'classify'; id: number; text: string }
  | { type: 'status' };

export type RuntimeResponse = RuntimeEnvelope & (
  | { type: 'ready'; modelVersion: string }
  | { type: 'result'; id: number; result: ClassificationResult }
  | { type: 'status'; status: ClassifierStatus; modelVersion: string }
  | { type: 'error'; id?: number; message: string }
);

export function isRuntimeRequest(value: unknown): value is RuntimeRequest {
  if (!value || typeof value !== 'object') return false;
  const message = value as Partial<RuntimeRequest>;
  if (message.scope !== ML_PROTOCOL_SCOPE || message.version !== ML_PROTOCOL_VERSION) return false;
  if (message.type === 'init' || message.type === 'status') return true;
  return message.type === 'classify' && Number.isSafeInteger(message.id) && typeof message.text === 'string';
}

export function runtimeRequest(request: RuntimeRequestPayload): RuntimeRequest {
  return { ...request, scope: ML_PROTOCOL_SCOPE, version: ML_PROTOCOL_VERSION } as RuntimeRequest;
}
