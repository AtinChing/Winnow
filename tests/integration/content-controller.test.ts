import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatAdapter } from '../../src/adapters/types';
import { ContentController } from '../../src/content/controller';
import { DomActions } from '../../src/content/dom-actions';
import { Pipeline } from '../../src/content/pipeline';
import { defaultSettings, type Settings } from '../../src/shared/settings';
import type { ClassificationResult, ClassifierStatus, ToxicityClassifier } from '../../src/ml/types';

const selector = '[data-message]';
const adapter: ChatAdapter = {
  findContainer: () => document.querySelector('[data-chat]'),
  isMessageNode: (node): node is Element => node instanceof Element && node.matches(selector),
  messageNodesWithin: (root) => {
    if (!(root instanceof Element)) return [];
    return [...(root.matches(selector) ? [root] : []), ...Array.from(root.querySelectorAll(selector))];
  },
  extract: (node) => ({
    node,
    text: node.querySelector('[data-text]')?.textContent?.trim() ?? node.textContent?.trim() ?? '',
    author: node.getAttribute('data-author') ?? undefined
  })
};

function settings(overrides: Partial<Settings> = {}): Settings {
  return {
    ...defaultSettings,
    ...overrides,
    enabledOrigins: { 'https://chat.example': true, ...overrides.enabledOrigins },
    filters: {
      flood: false, duplicate: false, links: false, emotesCaps: false,
      wordlist: true, ml: false, ...overrides.filters
    }
  };
}

function message(text: string, author?: string): HTMLElement {
  const node = document.createElement('div');
  node.dataset.message = '1';
  if (author) node.dataset.author = author;
  const textNode = document.createElement('span');
  textNode.dataset.text = '1';
  textNode.textContent = text;
  node.append(textNode);
  return node;
}

class DeferredClassifier implements ToxicityClassifier {
  readonly classify = vi.fn((_text: string, _signal?: AbortSignal) => new Promise<ClassificationResult>((resolve) => {
    this.resolvers.push(resolve);
  }));
  readonly shutdown = vi.fn();
  readonly resolvers: Array<(result: ClassificationResult) => void> = [];
  ready = async () => undefined;
  status = (): ClassifierStatus => 'ready';
}

const scored = (harassment: number): ClassificationResult => ({
  disposition:'scored', modelVersion:'test', normalizedText:'message',
  scores:{ harassment, threat:0, identity_hate:0, sexual_harassment:0, self_harm:0, toxicity:0 }
});

function setup(initial = settings(), classifierFactory?: () => ToxicityClassifier) {
  let current = initial;
  const sendMessage = vi.fn(async () => undefined);
  const pipelines: Pipeline[] = [];
  const controller = new ContentController({
    origin: 'https://chat.example',
    hostname: 'chat.example',
    getSettings: vi.fn(async () => current),
    getAdapter: vi.fn(() => adapter),
    createActions: () => new DomActions(),
    createPipeline: () => {
      const pipeline = classifierFactory ? new Pipeline(classifierFactory()) : new Pipeline();
      pipelines.push(pipeline);
      return pipeline;
    },
    createObserver: (callback) => new MutationObserver(callback),
    sendMessage,
    setTimer: (callback, delay) => setTimeout(callback, delay),
    clearTimer: (timer) => clearTimeout(timer),
    queueMicrotask
  });
  return { controller, sendMessage, pipelines, setSettings: (next: Settings) => { current = next; } };
}

async function settle(): Promise<void> {
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await Promise.resolve();
}

describe('ContentController DOM lifecycle', () => {
  beforeEach(() => document.body.replaceChildren());
  afterEach(() => vi.useRealTimers());

  it('filters initial and batched additions once without observer self-feedback', async () => {
    const chat = document.createElement('section');
    chat.dataset.chat = '1';
    chat.append(message('kys'));
    document.body.append(chat);
    const test = setup();
    await test.controller.start();
    await settle();
    expect(document.querySelectorAll('[data-winnow-placeholder]')).toHaveLength(1);
    expect(test.sendMessage).toHaveBeenCalledWith({ type: 'filtered', count: 1 });

    chat.append(message('hello'), message('k y s'));
    await settle();
    expect(document.querySelectorAll('[data-winnow-placeholder]')).toHaveLength(2);
    expect(test.sendMessage).toHaveBeenLastCalledWith({ type: 'filtered', count: 1 });
    await settle();
    expect(test.sendMessage).toHaveBeenCalledTimes(2);
    test.controller.destroy();
  });

  it('re-evaluates character edits and does not recount an already hidden message', async () => {
    const chat = document.createElement('section');
    chat.dataset.chat = '1';
    const item = message('kys');
    chat.append(item);
    document.body.append(chat);
    const test = setup();
    await test.controller.start();
    await settle();
    expect(test.sendMessage).toHaveBeenCalledTimes(1);

    item.querySelector('[data-text]')!.firstChild!.textContent = 'k y s';
    await settle();
    expect(test.sendMessage).toHaveBeenCalledTimes(1);
    expect(item.style.display).toBe('none');

    item.querySelector('[data-text]')!.firstChild!.textContent = 'ordinary chat';
    await settle();
    expect(item.style.display).toBe('');
    expect(document.querySelector('[data-winnow-placeholder]')).toBeNull();
    test.controller.destroy();
  });

  it('cleans removed, moved, and host-removed placeholder entries', async () => {
    const chat = document.createElement('section');
    chat.dataset.chat = '1';
    const removed = message('kys');
    const moved = message('kys');
    const orphaned = message('kys');
    chat.append(removed, moved, orphaned);
    const outside = document.createElement('aside');
    document.body.append(chat, outside);
    const test = setup();
    await test.controller.start();
    await settle();
    expect(document.querySelectorAll('[data-winnow-placeholder]')).toHaveLength(3);

    removed.remove();
    outside.append(moved);
    orphaned.nextElementSibling?.remove();
    await settle();
    expect(document.querySelectorAll('[data-winnow-placeholder]')).toHaveLength(0);
    expect(removed.style.display).toBe('');
    expect(moved.style.display).toBe('');
    expect(orphaned.style.display).toBe('');
    test.controller.destroy();
  });

  it('finds a late container and retains pipeline history across replacement', async () => {
    vi.useFakeTimers();
    const duplicateSettings = settings({ filters: { ...settings().filters, wordlist: false, duplicate: true } });
    const test = setup(duplicateSettings);
    await test.controller.start();
    const first = document.createElement('section');
    first.dataset.chat = '1';
    first.append(message('same message'), message('same message'), message('same message'));
    document.body.append(first);
    await vi.advanceTimersByTimeAsync(1000);
    await vi.runAllTicks();
    expect(first.querySelector('[data-winnow-placeholder]')).toBeNull();

    const replacement = document.createElement('section');
    replacement.dataset.chat = '1';
    replacement.append(message('same message'));
    first.replaceWith(replacement);
    await vi.advanceTimersByTimeAsync(1000);
    await vi.runAllTicks();
    expect(replacement.querySelector('[data-winnow-placeholder]')).not.toBeNull();
    expect(test.pipelines).toHaveLength(2); // initial constructor plus one enabled run
    test.controller.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('resets pipeline on settings refresh and removes all UI when disabled', async () => {
    const chat = document.createElement('section');
    chat.dataset.chat = '1';
    chat.append(message('kys'));
    document.body.append(chat);
    const test = setup();
    await test.controller.start();
    await settle();
    const pipelineCount = test.pipelines.length;
    test.setSettings(settings({ enabledOrigins: { 'https://chat.example': false } }));
    await test.controller.settingsChanged();
    await settle();
    expect(test.pipelines).toHaveLength(pipelineCount);
    expect(document.querySelector('[data-winnow-placeholder]')).toBeNull();
    expect(document.querySelector('[title="Show all filtered messages"]')).toBeNull();
    expect(chat.firstElementChild?.getAttribute('style')).toBeNull();
  });

  it('discards pending microtasks after destroy and handles settings failure safely', async () => {
    const callbacks: Array<() => void> = [];
    const chat = document.createElement('section');
    chat.dataset.chat = '1';
    chat.append(message('kys'));
    document.body.append(chat);
    const createActions = vi.fn(() => new DomActions());
    const controller = new ContentController({
      origin: 'https://chat.example', hostname: 'chat.example',
      getSettings: vi.fn(async () => settings()), getAdapter: () => adapter,
      createActions, createPipeline: () => new Pipeline(),
      createObserver: (callback) => new MutationObserver(callback),
      sendMessage: vi.fn(async () => undefined),
      setTimer: (callback, delay) => setTimeout(callback, delay),
      clearTimer: (timer) => clearTimeout(timer),
      queueMicrotask: (callback) => callbacks.push(callback)
    });
    await controller.start();
    controller.destroy();
    callbacks.forEach((callback) => callback());
    expect(document.querySelector('[data-winnow-placeholder]')).toBeNull();

    const failure = new ContentController({
      origin: 'https://chat.example', hostname: 'chat.example',
      getSettings: vi.fn(async () => { throw new Error('storage'); }), getAdapter: () => adapter,
      createActions, createPipeline: () => new Pipeline(),
      createObserver: (callback) => new MutationObserver(callback),
      sendMessage: vi.fn(async () => undefined),
      setTimer: (callback, delay) => setTimeout(callback, delay),
      clearTimer: (timer) => clearTimeout(timer), queueMicrotask
    });
    await expect(failure.start()).rejects.toThrow('storage');
    expect(document.querySelector('[title="Show all filtered messages"]')).toBeNull();
  });

  it('keeps messages visible until ML resolves and then applies a category reason once', async () => {
    const chat = document.createElement('section');
    chat.dataset.chat = '1';
    const item = message('you are a worthless embarrassment');
    chat.append(item);
    document.body.append(chat);
    const classifiers: DeferredClassifier[] = [];
    const test = setup(settings({
      filters:{ ...settings().filters, wordlist:false, ml:true },
      mlThresholds:{ harassment:.8 }
    }), () => {
      const classifier = new DeferredClassifier();
      classifiers.push(classifier);
      return classifier;
    });
    await test.controller.start();
    await settle();
    const active = classifiers.at(-1)!;
    expect(active.classify).toHaveBeenCalledOnce();
    expect(item.style.display).toBe('');
    active.resolvers[0](scored(.99));
    await settle();
    expect(item.style.display).toBe('none');
    expect(document.querySelector('[data-winnow-placeholder]')?.textContent).toContain('targeted harassment');
    expect(test.sendMessage).toHaveBeenCalledWith({ type:'filtered', count:1 });
    test.controller.destroy();
  });

  it('aborts and discards an ML result after settings disable the run', async () => {
    const chat = document.createElement('section');
    chat.dataset.chat = '1';
    const item = message('you are a worthless embarrassment');
    chat.append(item);
    document.body.append(chat);
    const classifiers: DeferredClassifier[] = [];
    const test = setup(settings({
      filters:{ ...settings().filters, wordlist:false, ml:true },
      mlThresholds:{ harassment:.8 }
    }), () => {
      const classifier = new DeferredClassifier();
      classifiers.push(classifier);
      return classifier;
    });
    await test.controller.start();
    await settle();
    const active = classifiers.at(-1)!;
    test.setSettings(settings({ enabledOrigins:{ 'https://chat.example':false } }));
    await test.controller.settingsChanged();
    active.resolvers[0](scored(.99));
    await settle();
    expect(active.shutdown).toHaveBeenCalledOnce();
    expect(item.style.display).toBe('');
    expect(test.sendMessage).not.toHaveBeenCalled();
  });
});
