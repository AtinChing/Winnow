import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserToxicityClassifier } from '../src/ml/classifier';
import { modelRuntime } from '../src/ml/model-runtime';
import { ML_PROTOCOL_SCOPE, ML_PROTOCOL_VERSION, type RuntimeRequest, type RuntimeResponse } from '../src/ml/protocol';

const envelope = { scope: ML_PROTOCOL_SCOPE, version: ML_PROTOCOL_VERSION } as const;

class FakeTransport {
  requests: RuntimeRequest[] = [];
  classifyResolvers: Array<(response: RuntimeResponse) => void> = [];

  send = async (message: RuntimeRequest): Promise<RuntimeResponse> => {
    this.requests.push(message);
    if (message.type === 'init') return { ...envelope, type: 'ready', modelVersion: modelRuntime.modelVersion };
    if (message.type === 'status') return { ...envelope, type: 'status', status: 'ready', modelVersion: modelRuntime.modelVersion };
    return new Promise((resolve) => this.classifyResolvers.push(resolve));
  };

  result(id: number): void {
    this.classifyResolvers.shift()?.({
      ...envelope,
      type: 'result',
      id,
      result: {
        disposition: 'scored',
        modelVersion: modelRuntime.modelVersion,
        normalizedText: 'hello there',
        scores: { harassment:.1, threat:.1, identity_hate:.1, sexual_harassment:.1, self_harm:.1, toxicity:.1 }
      }
    });
  }
}

afterEach(() => vi.useRealTimers());

describe('BrowserToxicityClassifier', () => {
  it('deduplicates in-flight text and caches scored results', async () => {
    const transport = new FakeTransport();
    const classifier = new BrowserToxicityClassifier({ transport: transport.send });
    const first = classifier.classify('Hello there');
    const second = classifier.classify('Hello   there');
    await classifier.ready();
    await vi.waitFor(() => expect(transport.requests.filter((message) => message.type === 'classify')).toHaveLength(1));
    const request = transport.requests.find((message): message is Extract<RuntimeRequest, {type:'classify'}> => message.type === 'classify')!;
    transport.result(request.id);
    expect(await first).toEqual(await second);
    await classifier.classify('hello there');
    expect(transport.requests.filter((message) => message.type === 'classify')).toHaveLength(1);
    classifier.shutdown();
  });

  it('fails open when the bounded queue is full', async () => {
    const transport = new FakeTransport();
    const classifier = new BrowserToxicityClassifier({ maxQueue: 1, transport: transport.send });
    void classifier.classify('first message');
    await classifier.ready();
    await vi.waitFor(() => expect(transport.requests.some((message) => message.type === 'classify')).toBe(true));
    expect((await classifier.classify('second message')).disposition).toBe('overloaded');
    classifier.shutdown();
  });

  it('cancels an aborted request locally', async () => {
    const transport = new FakeTransport();
    const classifier = new BrowserToxicityClassifier({ transport: transport.send });
    const controller = new AbortController();
    const pending = classifier.classify('hello there', controller.signal);
    await classifier.ready();
    await vi.waitFor(() => expect(transport.requests.some((message) => message.type === 'classify')).toBe(true));
    controller.abort();
    expect((await pending).disposition).toBe('cancelled');
    classifier.shutdown();
  });

  it('does not cancel another subscriber to the same in-flight text', async () => {
    const transport = new FakeTransport();
    const classifier = new BrowserToxicityClassifier({ transport: transport.send });
    const controller = new AbortController();
    const cancelled = classifier.classify('same message', controller.signal);
    const retained = classifier.classify('same message');
    await classifier.ready();
    await vi.waitFor(() => expect(transport.requests.some((message) => message.type === 'classify')).toBe(true));
    controller.abort();
    expect((await cancelled).disposition).toBe('cancelled');
    const request = transport.requests.find((message): message is Extract<RuntimeRequest, {type:'classify'}> => message.type === 'classify')!;
    transport.result(request.id);
    expect((await retained).disposition).toBe('scored');
    classifier.shutdown();
  });

  it('times out a stalled background request', async () => {
    const transport = new FakeTransport();
    const classifier = new BrowserToxicityClassifier({ timeoutMs: 5, transport: transport.send });
    expect((await classifier.classify('hello there')).disposition).toBe('timeout');
    classifier.shutdown();
  });

  it('includes never-resolving initialization in the classification deadline', async () => {
    vi.useFakeTimers();
    const transport = vi.fn(() => new Promise<RuntimeResponse>(() => undefined));
    const classifier = new BrowserToxicityClassifier({ timeoutMs: 25, transport });
    const pending = classifier.classify('hello there');
    await vi.advanceTimersByTimeAsync(25);
    expect((await pending).disposition).toBe('timeout');
    expect(classifier.status()).toBe('unavailable');
    expect(transport).toHaveBeenCalledTimes(1);
    classifier.shutdown();
  });

  it('shares one bounded initialization across concurrent callers and can retry after timeout', async () => {
    vi.useFakeTimers();
    let initializationAttempts = 0;
    const transport = vi.fn(async (request: RuntimeRequest): Promise<RuntimeResponse> => {
      if (request.type === 'init') {
        initializationAttempts++;
        if (initializationAttempts === 1) return new Promise(() => undefined);
        return { ...envelope, type:'ready', modelVersion:modelRuntime.modelVersion };
      }
      if (request.type === 'status') {
        return { ...envelope, type:'status', status:'ready', modelVersion:modelRuntime.modelVersion };
      }
      return {
        ...envelope,
        type:'result',
        id:request.id,
        result:{
          disposition:'scored', modelVersion:modelRuntime.modelVersion, normalizedText:request.text,
          scores:{ harassment:0, threat:0, identity_hate:0, sexual_harassment:0, self_harm:0, toxicity:0 }
        }
      };
    });
    const classifier = new BrowserToxicityClassifier({ timeoutMs:25, transport });
    const pendingOne = classifier.classify('hello there');
    const pendingTwo = classifier.classify('different text');
    await vi.advanceTimersByTimeAsync(25);
    expect((await pendingOne).disposition).toBe('timeout');
    expect((await pendingTwo).disposition).toBe('timeout');
    expect(transport.mock.calls.filter(([request]) => request.type === 'init')).toHaveLength(1);
    expect((await classifier.classify('retry after timeout')).disposition).toBe('scored');
    expect(transport.mock.calls.filter(([request]) => request.type === 'init')).toHaveLength(2);
    classifier.shutdown();
  });

  it('fails open when the local background service is unavailable', async () => {
    const classifier = new BrowserToxicityClassifier({ transport: async () => { throw new Error('context unavailable'); } });
    expect((await classifier.classify('hello there')).disposition).toBe('unavailable');
    expect(classifier.status()).toBe('unavailable');
    classifier.shutdown();
  });

  it('cannot reopen after shutdown races a delayed initialization', async () => {
    let resolveInit!: (response: RuntimeResponse) => void;
    const transport = (request: RuntimeRequest): Promise<RuntimeResponse> => request.type === 'init'
      ? new Promise((resolve) => { resolveInit = resolve; })
      : Promise.reject(new Error('classification should not run'));
    const classifier = new BrowserToxicityClassifier({ transport });
    const pending = classifier.classify('hello there');
    await vi.waitFor(() => expect(classifier.status()).toBe('loading'));
    classifier.shutdown();
    resolveInit({ ...envelope, type:'ready', modelVersion:modelRuntime.modelVersion });
    expect((await pending).disposition).toBe('cancelled');
    expect(classifier.status()).toBe('closed');
  });

  it('cancels concurrent callers when shutdown occurs during initialization', async () => {
    let resolveInit!: (response: RuntimeResponse) => void;
    const transport = vi.fn((request: RuntimeRequest): Promise<RuntimeResponse> => request.type === 'init'
      ? new Promise((resolve) => { resolveInit = resolve; })
      : Promise.reject(new Error('classification should not run')));
    const classifier = new BrowserToxicityClassifier({ transport });
    const first = classifier.classify('hello there');
    const second = classifier.classify('different text');
    await vi.waitFor(() => expect(classifier.status()).toBe('loading'));
    classifier.shutdown();
    expect((await first).disposition).toBe('cancelled');
    expect((await second).disposition).toBe('cancelled');
    resolveInit({ ...envelope, type:'ready', modelVersion:modelRuntime.modelVersion });
    await Promise.resolve();
    expect(classifier.status()).toBe('closed');
    expect(transport.mock.calls.filter(([request]) => request.type === 'init')).toHaveLength(1);
  });
});
