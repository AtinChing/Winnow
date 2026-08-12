import { getAdapter } from '../adapters';
import type { ChatAdapter } from '../adapters/types';
import { DomActions } from './dom-actions';
import { Pipeline } from './pipeline';
import { getSettings, type Settings } from '../shared/settings';

declare global {
  interface Window {
    __winnowInitialized?: boolean;
  }
}

// Idempotent under registerContentScripts + executeScript double-injection.
if (!window.__winnowInitialized) {
  window.__winnowInitialized = true;

  let settings: Settings;
  let adapter: ChatAdapter;
  let observer: MutationObserver | undefined;
  let attachedContainer: Element | undefined;
  let findTimer: ReturnType<typeof setTimeout> | undefined;
  let runId = 0;
  let pending = new Set<Element>();
  let processScheduled = false;
  let actions: DomActions | undefined;
  let pipeline = new Pipeline();

  async function enabled(): Promise<boolean> {
    settings = await getSettings();
    return settings.enabledOrigins[location.origin] === true;
  }

  function process(): void {
    processScheduled = false;
    if (!actions) return;
    const nodes = [...pending];
    pending.clear();
    let filteredCount = 0;
    for (const node of nodes) {
      if (!node.isConnected || !attachedContainer?.contains(node)) {
        actions.reveal(node);
        continue;
      }
      const wasBlocked = actions.isBlocked(node);
      actions.reset(node);
      const ctx = adapter.extract(node);
      if (!ctx.text) continue;
      const result = pipeline.check(ctx, settings);
      if (result.blocked) {
        actions.block(node, result.reason ?? 'filtered');
        if (!wasBlocked) filteredCount++;
      }
    }
    if (filteredCount) {
      chrome.runtime.sendMessage({ type: 'filtered', count: filteredCount }).catch(() => undefined);
    }
  }

  function scheduleProcess(): void {
    if (processScheduled) return;
    processScheduled = true;
    queueMicrotask(process);
  }

  function queueMessagesWithin(node: Node): void {
    for (const message of adapter.messageNodesWithin(node)) pending.add(message);
    if (pending.size) scheduleProcess();
  }

  function queueContainingMessage(node: Node): void {
    let element = node instanceof Element ? node : node.parentElement;
    while (element && element !== attachedContainer) {
      const isMessage: boolean = adapter.isMessageNode(element);
      if (isMessage) {
        pending.add(element);
        scheduleProcess();
        return;
      }
      element = element.parentElement;
    }
  }

  function attach(container: Element): void {
    if (container === attachedContainer && observer) return;
    observer?.disconnect();
    actions?.cleanupOutside(container);
    attachedContainer = container;
    observer = new MutationObserver((records) => {
      records.forEach((record) => {
        if (record.type === 'childList') {
          record.addedNodes.forEach(queueMessagesWithin);
        }
        queueContainingMessage(record.target);
      });
      actions?.cleanupOutside(container);
    });
    observer.observe(container, { childList: true, subtree: true, characterData: true });
    queueMessagesWithin(container);
  }

  function stopFiltering(): void {
    runId++;
    if (findTimer !== undefined) {
      clearTimeout(findTimer);
      findTimer = undefined;
    }
    observer?.disconnect();
    observer = undefined;
    attachedContainer = undefined;
    pending.clear();
    processScheduled = false;
  }

  async function start(): Promise<void> {
    stopFiltering();
    const activeRun = runId;

    if (!(await enabled())) {
      if (activeRun !== runId) return;
      actions?.destroy();
      actions = undefined;
      return;
    }

    if (activeRun !== runId) return;

    actions ??= new DomActions();
    adapter = getAdapter(location.hostname);
    pipeline = new Pipeline();

    const find = (): void => {
      if (activeRun !== runId) return;
      const container = adapter.findContainer();
      if (container) attach(container);
      else if (attachedContainer && !attachedContainer.isConnected) {
        actions?.cleanupOutside(attachedContainer);
        observer?.disconnect();
        observer = undefined;
        attachedContainer = undefined;
      }
      findTimer = setTimeout(find, 1000);
    };
    find();
  }

  chrome.runtime.onMessage.addListener((message: { type?: string }) => {
    if (message.type === 'settings-changed') {
      void start();
    }
  });

  void start();
}
