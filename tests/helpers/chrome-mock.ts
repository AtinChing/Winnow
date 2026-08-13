import { vi } from 'vitest';

export class MockEvent<Listener extends (...args: never[]) => unknown> {
  readonly listeners = new Set<Listener>();

  addListener = vi.fn((listener: Listener) => {
    this.listeners.add(listener);
  });

  removeListener = vi.fn((listener: Listener) => {
    this.listeners.delete(listener);
  });

  emit(...args: Parameters<Listener>): Array<ReturnType<Listener>> {
    return [...this.listeners].map((listener) => listener(...args)) as Array<ReturnType<Listener>>;
  }
}

type StorageValues = Record<string, unknown>;

export class MockStorageArea {
  readonly get = vi.fn(async (keys?: string | string[] | StorageValues | null): Promise<StorageValues> => {
    const failure = this.getFailures.shift();
    if (failure) throw failure;
    if (keys == null) return structuredClone(this.values);
    if (typeof keys === 'string') return { [keys]: structuredClone(this.values[keys]) };
    if (Array.isArray(keys)) {
      return Object.fromEntries(keys.map((key) => [key, structuredClone(this.values[key]) ]));
    }
    return Object.fromEntries(
      Object.entries(keys).map(([key, fallback]) => [
        key,
        structuredClone(this.values[key] === undefined ? fallback : this.values[key])
      ])
    );
  });

  readonly set = vi.fn(async (items: StorageValues): Promise<void> => {
    const failure = this.setFailures.shift();
    if (failure) throw failure;
    Object.assign(this.values, structuredClone(items));
  });

  private readonly getFailures: Error[] = [];
  private readonly setFailures: Error[] = [];

  constructor(readonly values: StorageValues = {}) {}

  failNextGet(error = new Error('storage get failed')): void {
    this.getFailures.push(error);
  }

  failNextSet(error = new Error('storage set failed')): void {
    this.setFailures.push(error);
  }
}

export interface MessageDispatch {
  keptAlive: boolean;
  response: unknown;
}

/** Dispatch a runtime message and enforce Chrome's asynchronous response lifetime contract. */
export async function dispatchRuntimeMessage(
  event: MockEvent<(
    message: unknown,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response?: unknown) => void
  ) => boolean | void>,
  message: unknown
): Promise<MessageDispatch> {
  let response: unknown;
  let open = true;
  const sendResponse = (value?: unknown): void => {
    if (open) response = value;
  };
  const results = event.emit(message, {}, sendResponse);
  const keptAlive = results.some((result) => result === true);
  if (!keptAlive) open = false;
  await Promise.resolve();
  await Promise.resolve();
  return { keptAlive, response };
}
