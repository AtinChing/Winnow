import { beforeEach, describe, expect, it } from 'vitest';
import { handleRuntimeRequest, resetRuntimeForTest } from '../src/ml/runtime-service';
import { runtimeRequest } from '../src/ml/protocol';
import { modelRuntime } from '../src/ml/model-runtime';

describe('shared background ML service', () => {
  beforeEach(() => resetRuntimeForTest());

  it('warms one learned model and reports status through a versioned protocol', () => {
    expect(handleRuntimeRequest(runtimeRequest({ type: 'status' }))).toMatchObject({ type:'status', status:'idle' });
    expect(handleRuntimeRequest(runtimeRequest({ type: 'init' }))).toEqual(expect.objectContaining({
      type:'ready', modelVersion:modelRuntime.modelVersion
    }));
    expect(handleRuntimeRequest(runtimeRequest({ type: 'status' }))).toMatchObject({ type:'status', status:'ready' });
  });

  it('returns real learned scores without a page or network boundary', () => {
    const response = handleRuntimeRequest(runtimeRequest({ type:'classify', id:7, text:'you are a worthless embarrassment' }));
    expect(response).toMatchObject({ type:'result', id:7 });
    if (response.type === 'result') {
      expect(response.result.disposition).toBe('scored');
      expect(response.result.scores.harassment).toBeGreaterThan(0.5);
    }
  });
});
