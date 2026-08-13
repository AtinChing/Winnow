import { getAdapter } from '../adapters';
import { getSettings } from '../shared/settings';
import { ContentController } from './controller';
import { DomActions } from './dom-actions';
import { Pipeline } from './pipeline';

declare global {
  interface Window {
    __winnowInitialized?: boolean;
  }
}

if (!window.__winnowInitialized) {
  window.__winnowInitialized = true;
  const controller = new ContentController({
    origin: location.origin,
    hostname: location.hostname,
    getSettings,
    getAdapter,
    createActions: () => new DomActions(),
    createPipeline: () => new Pipeline(),
    createObserver: (callback) => new MutationObserver(callback),
    createAbortController: () => new AbortController(),
    sendMessage: (message) => chrome.runtime.sendMessage(message),
    setTimer: (callback, delay) => setTimeout(callback, delay),
    clearTimer: (timer) => clearTimeout(timer),
    queueMicrotask: (callback) => queueMicrotask(callback)
  });

  chrome.runtime.onMessage.addListener((message: { type?: string }, _sender, sendResponse) => {
    if (message.type === 'settings-changed') {
      void controller.settingsChanged().catch(() => undefined);
    } else if (message.type === 'ml-status-query') {
      sendResponse({ status: controller.mlStatus() });
    }
  });
  void controller.start().catch(() => undefined);
}
