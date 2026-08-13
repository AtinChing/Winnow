import { classifyLocally } from './inference';
import { modelRuntime } from './model-runtime';
import { ML_PROTOCOL_SCOPE, ML_PROTOCOL_VERSION, type RuntimeRequest, type RuntimeResponse } from './protocol';
import type { ClassifierStatus } from './types';

let state: ClassifierStatus = 'idle';

const envelope = { scope: ML_PROTOCOL_SCOPE, version: ML_PROTOCOL_VERSION } as const;

/**
 * Runs in the single extension background context. Chrome/Safari execute this
 * inside the MV3 service worker; Firefox executes the same bundle as its MV3
 * background script. No page or network boundary is crossed.
 */
export function handleRuntimeRequest(message: RuntimeRequest): RuntimeResponse {
  if (message.type === 'status') {
    return { ...envelope, type: 'status', status: state, modelVersion: modelRuntime.modelVersion };
  }
  try {
    if (message.type === 'init') {
      state = 'loading';
      // Decode coefficients and exercise preprocessing once before reporting ready.
      classifyLocally('local model warmup');
      state = 'ready';
      return { ...envelope, type: 'ready', modelVersion: modelRuntime.modelVersion };
    }
    const result = classifyLocally(message.text);
    state = 'ready';
    return { ...envelope, type: 'result', id: message.id, result };
  } catch (error) {
    state = 'error';
    return {
      ...envelope,
      type: 'error',
      id: message.type === 'classify' ? message.id : undefined,
      message: error instanceof Error ? error.message : String(error)
    };
  }
}

export function resetRuntimeForTest(): void {
  state = 'idle';
}
