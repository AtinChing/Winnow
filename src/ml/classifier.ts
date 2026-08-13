import { normalizeModelText } from './features';
import { modelRuntime } from './model-runtime';
import { ML_PROTOCOL_SCOPE, ML_PROTOCOL_VERSION, runtimeRequest, type RuntimeRequest, type RuntimeResponse } from './protocol';
import { emptyScores, type ClassificationResult, type ClassifierStatus, type ToxicityClassifier } from './types';

interface PendingRequest {
  resolve(result: ClassificationResult): void;
  timer: ReturnType<typeof setTimeout>;
  fallbackText: string;
}

export interface ClassifierOptions {
  maxQueue?: number;
  cacheSize?: number;
  timeoutMs?: number;
  transport?: (request: RuntimeRequest) => Promise<RuntimeResponse>;
}

/**
 * Small per-frame client for the one background-context model service. The
 * learned artifact is deliberately absent from the content-script bundle.
 */
export class BrowserToxicityClassifier implements ToxicityClassifier {
  private state: ClassifierStatus = 'idle';
  private readyPromise?: Promise<void>;
  private nextId = 1;
  private readonly pending = new Map<number, PendingRequest>();
  private readonly inFlight = new Map<string, Promise<ClassificationResult>>();
  private readonly cache = new Map<string, ClassificationResult>();
  private readonly maxQueue: number;
  private readonly cacheSize: number;
  private readonly timeoutMs: number;
  private readonly transport: (request: RuntimeRequest) => Promise<RuntimeResponse>;

  constructor(options: ClassifierOptions = {}) {
    this.maxQueue = options.maxQueue ?? 64;
    this.cacheSize = options.cacheSize ?? 256;
    this.timeoutMs = options.timeoutMs ?? 1500;
    this.transport = options.transport ?? ((request) => chrome.runtime.sendMessage(request));
  }

  status(): ClassifierStatus {
    return this.state;
  }

  ready(): Promise<void> {
    if (this.state === 'ready') return Promise.resolve();
    if (this.state === 'closed') return Promise.reject(new Error('Classifier is closed'));
    if (this.readyPromise) return this.readyPromise;
    this.state = 'loading';
    this.readyPromise = this.transport(runtimeRequest({ type: 'init' })).then((response) => {
      if (this.state === 'closed') throw new Error('Classifier is closed');
      if (
        response.scope !== ML_PROTOCOL_SCOPE ||
        response.version !== ML_PROTOCOL_VERSION ||
        response.type !== 'ready' ||
        response.modelVersion !== modelRuntime.modelVersion
      ) {
        throw new Error('Local model service protocol mismatch');
      }
      this.state = 'ready';
    }).catch((error) => {
      if (this.state !== 'closed') {
        this.state = 'unavailable';
        this.readyPromise = undefined;
      }
      throw error;
    });
    return this.readyPromise;
  }

  async classify(text: string, signal?: AbortSignal): Promise<ClassificationResult> {
    if (signal?.aborted) return this.fallback('cancelled', text);
    const key = normalizeModelText(text, modelRuntime.maxCharacters);
    const cached = this.cache.get(key);
    if (cached) {
      this.cache.delete(key);
      this.cache.set(key, cached);
      return cached;
    }
    const active = this.inFlight.get(key);
    if (active) return this.withCancellation(active, signal, text);
    if (this.inFlight.size >= this.maxQueue) return this.fallback('overloaded', text);
    const promise = this.request(text, key);
    this.inFlight.set(key, promise);
    void promise.finally(() => this.inFlight.delete(key));
    return this.withCancellation(promise, signal, text);
  }

  shutdown(): void {
    if (this.state === 'closed') return;
    this.state = 'closed';
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.resolve(this.fallback('cancelled', pending.fallbackText));
      this.pending.delete(id);
    }
    this.inFlight.clear();
    this.cache.clear();
  }

  private async request(text: string, key: string): Promise<ClassificationResult> {
    try {
      await this.ready();
    } catch {
      return this.fallback(this.state === 'closed' ? 'cancelled' : 'unavailable', text);
    }
    if (this.state === 'closed') return this.fallback('cancelled', text);
    return new Promise<ClassificationResult>((resolve) => {
      const id = this.nextId++;
      const finish = (result: ClassificationResult) => {
        const active = this.pending.get(id);
        if (!active) return;
        this.pending.delete(id);
        clearTimeout(active.timer);
        if (result.disposition === 'scored') this.remember(key, result);
        resolve(result);
      };
      const pending: PendingRequest = {
        resolve: finish,
        fallbackText: text,
        timer: setTimeout(() => finish(this.fallback('timeout', text)), this.timeoutMs)
      };
      this.pending.set(id, pending);
      // Send only the already normalized/capped text to the extension service so
      // a hostile page cannot force an unbounded structured-clone allocation.
      void this.transport(runtimeRequest({ type: 'classify', id, text: key })).then((response) => {
        if (response.type === 'result' && response.id === id) finish(response.result);
        else finish(this.fallback('unavailable', text));
      }).catch(() => finish(this.fallback('unavailable', text)));
    });
  }

  private withCancellation(
    promise: Promise<ClassificationResult>,
    signal: AbortSignal | undefined,
    text: string
  ): Promise<ClassificationResult> {
    if (!signal) return promise;
    if (signal.aborted) return Promise.resolve(this.fallback('cancelled', text));
    return new Promise((resolve) => {
      let settled = false;
      const finish = (result: ClassificationResult) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', cancel);
        resolve(result);
      };
      const cancel = () => finish(this.fallback('cancelled', text));
      signal.addEventListener('abort', cancel, { once: true });
      void promise.then(finish);
    });
  }

  private remember(key: string, result: ClassificationResult): void {
    this.cache.set(key, result);
    while (this.cache.size > this.cacheSize) this.cache.delete(this.cache.keys().next().value!);
  }

  private fallback(disposition: ClassificationResult['disposition'], text: string): ClassificationResult {
    return {
      disposition,
      modelVersion: modelRuntime.modelVersion,
      normalizedText: normalizeModelText(text, modelRuntime.maxCharacters),
      scores: emptyScores()
    };
  }
}
