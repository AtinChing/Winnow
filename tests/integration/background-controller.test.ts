import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CONTENT_SCRIPT_ID, ServiceWorkerController } from '../../src/background/controller';
import { isFilteredCountMessage } from '../../src/shared/filtered-counts';
import { defaultSettings, type Settings } from '../../src/shared/settings';
import { dispatchRuntimeMessage, MockEvent, MockStorageArea } from '../helpers/chrome-mock';

type RuntimeMessageListener = (
  message: unknown,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void
) => boolean | void;

function setup(initial: Partial<Settings> = {}) {
  const settings: Settings = {
    ...defaultSettings,
    ...initial,
    filters: { ...defaultSettings.filters, ...initial.filters }
  };
  const area = new MockStorageArea(initial);
  const onInstalled = new MockEvent<() => void>();
  const onStartup = new MockEvent<() => void>();
  const onMessage = new MockEvent<RuntimeMessageListener>();
  const onChanged = new MockEvent<(
    changes: Record<string, chrome.storage.StorageChange>, area: string
  ) => void>();
  const resetSessionCount = vi.fn<() => Promise<void>>(async () => undefined);
  const recordFilteredCount = vi.fn<(count: number) => Promise<void>>(async () => undefined);
  const query = vi.fn<(queryInfo: chrome.tabs.QueryInfo) => Promise<Array<{ id?: number; url?: string }>>>(async (queryInfo) => {
    if (queryInfo.url) return [{ id: 7 }, { id: 0 }, { id: undefined }];
    return [{ id: 7 }, { id: 9 }, { id: undefined }];
  });
  const sendMessage = vi.fn(async () => undefined);
  const unregisterContentScripts = vi.fn(async () => undefined);
  const registerContentScripts = vi.fn(async () => undefined);
  const executeScript = vi.fn(async () => []);
  const getSettings = vi.fn(async () => settings);
  const localRuntime = vi.fn<(message: unknown) =>
    { handled:true; response:unknown } | { handled:false }
  >((_message) => ({ handled:false }));
  const controller = new ServiceWorkerController({
    settingsArea: area as never,
    defaultSettings,
    getSettings,
    resetSessionCount,
    recordFilteredCount,
    isFilteredCountMessage,
    localRuntime,
    runtime: { onInstalled, onStartup, onMessage } as never,
    storageOnChanged: onChanged as never,
    tabs: { query, sendMessage } as never,
    scripting: { unregisterContentScripts, registerContentScripts, executeScript } as never
  });
  controller.listen();
  return {
    controller, settings, area, onInstalled, onStartup, onMessage, onChanged,
    resetSessionCount, recordFilteredCount, query, sendMessage,
    unregisterContentScripts, registerContentScripts, executeScript, getSettings, localRuntime
  };
}

describe('ServiceWorkerController', () => {
  beforeEach(() => vi.clearAllMocks());

  it('installs defaults, resets session state, registers and injects enabled origins', async () => {
    const test = setup({ enabledOrigins: { 'https://chat.example': true } });
    delete test.area.values.enabledOrigins;
    test.getSettings.mockResolvedValue({
      ...test.settings,
      enabledOrigins: { 'https://chat.example': true }
    });

    test.onInstalled.emit();
    await test.controller.idle();

    expect(test.area.set).toHaveBeenCalledWith(defaultSettings);
    expect(test.resetSessionCount).toHaveBeenCalledOnce();
    expect(test.registerContentScripts).toHaveBeenCalledWith([
      expect.objectContaining({
        id: CONTENT_SCRIPT_ID,
        matches: ['https://chat.example/*'],
        allFrames: true,
        persistAcrossSessions: true
      })
    ]);
    expect(test.query).toHaveBeenCalledWith({ url: 'https://chat.example/*' });
    expect(test.executeScript).toHaveBeenCalledTimes(2);
    expect(test.executeScript).toHaveBeenCalledWith({
      target: { tabId: 0, allFrames: true }, files: ['content/content.js']
    });
  });

  it('does not overwrite existing install settings and resets before bootstrap', async () => {
    const order: string[] = [];
    const test = setup({ sensitivity: 'high' });
    test.resetSessionCount.mockImplementation(async () => { order.push('reset'); });
    test.getSettings.mockImplementation(async () => { order.push('settings'); return test.settings; });
    test.onInstalled.emit();
    await test.controller.idle();
    expect(test.area.set).not.toHaveBeenCalled();
    expect(order[0]).toBe('reset');
  });

  it('resets at startup and completes bootstrap', async () => {
    const test = setup();
    test.onStartup.emit();
    await test.controller.idle();
    expect(test.resetSessionCount).toHaveBeenCalledOnce();
    expect(test.unregisterContentScripts).toHaveBeenCalledWith({ ids: [CONTENT_SCRIPT_ID] });
    expect(test.registerContentScripts).not.toHaveBeenCalled();
  });

  it('falls back when persistent registration is unsupported', async () => {
    const test = setup({ enabledOrigins: { 'https://chat.example': true } });
    test.registerContentScripts.mockRejectedValueOnce(new Error('unknown property'));
    await test.controller.bootstrap();
    expect(test.registerContentScripts).toHaveBeenNthCalledWith(2, [
      expect.not.objectContaining({ persistAcrossSessions: true })
    ]);
  });

  it('omits malformed and disabled origins and tolerates registration absence', async () => {
    const test = setup({
      enabledOrigins: {
        'about:blank': true,
        'https://chat.example/path': true,
        'https://off.example': false
      }
    });
    test.unregisterContentScripts.mockRejectedValueOnce(new Error('not registered'));
    await expect(test.controller.bootstrap()).resolves.toBeUndefined();
    expect(test.registerContentScripts).not.toHaveBeenCalled();
    expect(test.executeScript).not.toHaveBeenCalled();
  });

  it('syncs, injects only newly enabled origins, and notifies existing listeners', async () => {
    const test = setup({ enabledOrigins: { 'https://new.example': true } });
    test.onChanged.emit({
      enabledOrigins: {
        oldValue: { 'https://old.example': true },
        newValue: { 'https://old.example': true, 'https://new.example': true }
      }
    }, 'sync');
    await test.controller.idle();
    expect(test.query).toHaveBeenCalledWith({ url: 'https://new.example/*' });
    expect(test.sendMessage).toHaveBeenCalledTimes(2);
    expect(test.sendMessage).toHaveBeenCalledWith(7, { type: 'settings-changed' });
  });

  it('ignores foreign storage areas and lifetime counter writes', async () => {
    const test = setup();
    test.onChanged.emit({ sensitivity: { newValue: 'high' } }, 'session');
    test.onChanged.emit({ lifetimeFilteredCount: { newValue: 10 } }, 'sync');
    await test.controller.idle();
    expect(test.sendMessage).not.toHaveBeenCalled();
    expect(test.unregisterContentScripts).not.toHaveBeenCalled();
  });

  it('notifies for every content setting key but tolerates rejected tabs', async () => {
    const test = setup();
    test.sendMessage.mockRejectedValue(new Error('no receiver'));
    test.onChanged.emit({ customBlocklist: { newValue: ['x'] } }, 'local');
    await test.controller.idle();
    expect(test.sendMessage).toHaveBeenCalledTimes(2);
  });

  it('keeps asynchronous count responses alive and reports success or recovery failure', async () => {
    const test = setup();
    let release!: () => void;
    test.recordFilteredCount.mockImplementationOnce(() => new Promise<void>((resolve) => { release = resolve; }));
    const pending = dispatchRuntimeMessage(test.onMessage, { type: 'filtered', count: 3 });
    release();
    expect(await pending).toEqual({ keptAlive: true, response: { ok: true } });

    test.recordFilteredCount.mockRejectedValueOnce(new Error('quota'));
    expect(await dispatchRuntimeMessage(test.onMessage, { type: 'filtered', count: 2 }))
      .toEqual({ keptAlive: true, response: { ok: false } });

    expect(await dispatchRuntimeMessage(test.onMessage, { type: 'filtered', count: 0 }))
      .toEqual({ keptAlive: false, response: undefined });
    expect(test.recordFilteredCount).toHaveBeenCalledTimes(2);
  });

  it('routes typed local model requests synchronously without count side effects', async () => {
    const test = setup();
    test.localRuntime.mockImplementation((message) => typeof message === 'object' && message !== null && 'scope' in message
      ? { handled:true, response:{ type:'status', status:'ready' } } as const
      : { handled:false } as const);
    expect(await dispatchRuntimeMessage(test.onMessage, { scope:'winnow-local-ml', type:'status' }))
      .toEqual({ keptAlive:false, response:{ type:'status', status:'ready' } });
    expect(test.recordFilteredCount).not.toHaveBeenCalled();
  });

  it('notifies content frames when ML category or threshold settings change', async () => {
    const test = setup();
    test.onChanged.emit({ mlCategories:{ newValue:{ harassment:false } } }, 'sync');
    test.onChanged.emit({ mlThresholds:{ newValue:{ threat:.95 } } }, 'sync');
    await test.controller.idle();
    expect(test.sendMessage).toHaveBeenCalledTimes(4);
  });

  it('tolerates tab query and injection failures while continuing other origins', async () => {
    const test = setup({
      enabledOrigins: { 'https://one.example': true, 'https://two.example': true }
    });
    test.query.mockRejectedValueOnce(new Error('tabs unavailable'));
    test.executeScript.mockRejectedValueOnce(new Error('restricted'));
    await expect(test.controller.bootstrap()).resolves.toBeUndefined();
    expect(test.query).toHaveBeenCalledTimes(2);
    expect(test.executeScript).toHaveBeenCalledTimes(2);
  });

  it('queries a valid host pattern but injects only the exact enabled port', async () => {
    const test = setup({ enabledOrigins: { 'http://localhost:3000': true } });
    test.query.mockResolvedValueOnce([
      { id: 1, url: 'http://localhost:3000/chat' },
      { id: 2, url: 'http://localhost:4000/chat' },
      { id: 3 }
    ]);
    await test.controller.bootstrap();
    expect(test.registerContentScripts).toHaveBeenCalledWith([
      expect.objectContaining({ matches: ['http://localhost/*'] })
    ]);
    expect(test.query).toHaveBeenCalledWith({ url: 'http://localhost/*' });
    expect(test.executeScript).toHaveBeenCalledTimes(2);
    expect(test.executeScript).not.toHaveBeenCalledWith(expect.objectContaining({
      target: expect.objectContaining({ tabId: 2 })
    }));
  });
});
