export interface FilteredCountMessage {
  type: 'filtered';
  count: number;
}

const MAX_FILTERED_BATCH = 100_000;

export function isFilteredCountMessage(message: unknown): message is FilteredCountMessage {
  if (!message || typeof message !== 'object') return false;
  const candidate = message as { type?: unknown; count?: unknown };
  return (
    candidate.type === 'filtered' &&
    typeof candidate.count === 'number' &&
    Number.isSafeInteger(candidate.count) &&
    candidate.count > 0 &&
    candidate.count <= MAX_FILTERED_BATCH
  );
}

export function filteredCountLabel(count: number, period: 'this session' | 'all time'): string {
  return `${count} ${count === 1 ? 'message' : 'messages'} filtered ${period}`;
}

export function normalizedFilteredCount(value: unknown): number {
  const count = Number(value);
  return Number.isSafeInteger(count) && count >= 0 ? count : 0;
}

/**
 * Serialize the storage read-modify-write so simultaneous messages from frames
 * cannot overwrite one another's cumulative increments.
 */
export class FilteredCountRecorder {
  private pending: Promise<void> = Promise.resolve();

  constructor(
    private readonly area: Pick<chrome.storage.StorageArea, 'get' | 'set'>,
    private readonly incrementSession: (count: number) => Promise<number>
  ) {}

  record(count: number): Promise<void> {
    if (!Number.isSafeInteger(count) || count <= 0 || count > MAX_FILTERED_BATCH) {
      return Promise.reject(new TypeError('Filtered count must be a positive safe integer'));
    }

    const operation = this.pending.then(async () => {
      const current = await this.area.get({ lifetimeFilteredCount: 0 });
      await this.area.set({
        lifetimeFilteredCount: normalizedFilteredCount(current.lifetimeFilteredCount) + count
      });
      await this.incrementSession(count);
    });

    // A failed write rejects its caller but must not permanently poison the queue.
    this.pending = operation.catch(() => undefined);
    return operation;
  }
}
