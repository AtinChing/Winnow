const LOCAL_SESSION_KEY = 'winnowSessionFilteredCount';

function hasSessionStorage(): boolean {
  return typeof chrome.storage?.session?.get === 'function';
}

/** Session filtered count with a localStorage-area fallback for Safari builds that lack storage.session. */
export async function getFilteredSessionCount(): Promise<number> {
  if (hasSessionStorage()) {
    const stored = await chrome.storage.session.get({ filteredCount: 0 });
    return Math.max(0, Number(stored.filteredCount) || 0);
  }
  const stored = await chrome.storage.local.get({ [LOCAL_SESSION_KEY]: 0 });
  return Math.max(0, Number(stored[LOCAL_SESSION_KEY]) || 0);
}

export async function adjustFilteredSessionCount(delta: number): Promise<number> {
  const next = Math.max(0, (await getFilteredSessionCount()) + delta);
  if (hasSessionStorage()) {
    await chrome.storage.session.set({ filteredCount: next });
  } else {
    await chrome.storage.local.set({ [LOCAL_SESSION_KEY]: next });
  }
  return next;
}

/** Call on browser/extension start when using the local fallback so counts still feel session-scoped. */
export async function resetFilteredSessionCount(): Promise<void> {
  if (hasSessionStorage()) {
    await chrome.storage.session.set({ filteredCount: 0 });
    return;
  }
  await chrome.storage.local.set({ [LOCAL_SESSION_KEY]: 0 });
}
