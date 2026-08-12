import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { genericAdapter } from '../../src/adapters/generic';
import { getAdapter } from '../../src/adapters';
import { kickAdapter } from '../../src/adapters/kick';
import { twitchAdapter } from '../../src/adapters/twitch';
import type { ChatAdapter } from '../../src/adapters/types';
import { youtubeLiveAdapter } from '../../src/adapters/youtube-live';

const load = (name: string): void => {
  document.body.innerHTML = readFileSync(resolve(process.cwd(), 'tests/fixtures', name), 'utf8');
};

beforeEach(() => document.body.replaceChildren());
afterEach(() => vi.useRealTimers());

function contract(
  adapter: ChatAdapter,
  fixture: string,
  expectedContainer: string,
  expectedMessages: number,
  firstAuthor?: string
): void {
  load(fixture);
  const container = adapter.findContainer();
  expect(container?.matches(expectedContainer)).toBe(true);
  const messages = adapter.messageNodesWithin(container!);
  expect(messages).toHaveLength(expectedMessages);
  expect(adapter.messageNodesWithin(messages[0])).toEqual([messages[0]]);
  expect(adapter.messageNodesWithin(document.createElement('aside'))).toEqual([]);
  expect(adapter.extract(messages[0]).text).toContain('hello');
  expect(adapter.extract(messages[0]).author).toBe(firstAuthor);
  const placeholder = messages[0].cloneNode(true) as Element;
  placeholder.setAttribute('data-winnow-placeholder', '1');
  expect(adapter.isMessageNode(placeholder)).toBe(false);
  expect(adapter.messageNodesWithin(placeholder)).toEqual([]);
}

describe('adapter synthetic fixture contracts', () => {
  it('contracts Twitch discovery and nested extraction', () => {
    contract(twitchAdapter, 'twitch.html', '[data-a-target="chat-scroller"]', 2, 'Ada');
  });

  it('contracts Kick discovery, optional author, and nested extraction', () => {
    contract(kickAdapter, 'kick.html', '[data-testid="chatroom-messages"]', 2, 'Kai');
    const messages = kickAdapter.messageNodesWithin(kickAdapter.findContainer()!);
    expect(kickAdapter.extract(messages[1]).author).toBeUndefined();
  });

  it('contracts YouTube ordinary, paid, empty-text, and optional author messages', () => {
    contract(youtubeLiveAdapter, 'youtube-live.html', '#items', 3, 'Lin');
    const messages = youtubeLiveAdapter.messageNodesWithin(youtubeLiveAdapter.findContainer()!);
    expect(messages[1].tagName).toBe('YT-LIVE-CHAT-PAID-MESSAGE-RENDERER');
    expect(youtubeLiveAdapter.extract(messages[1])).toMatchObject({ text: 'paid hello', author: 'Sam' });
    expect(youtubeLiveAdapter.extract(messages[2]).text).toBe('');
    expect(youtubeLiveAdapter.extract(messages[2]).author).toBeUndefined();
  });

  it('rediscovers a replaced known container', () => {
    load('twitch.html');
    const previous = twitchAdapter.findContainer()!;
    const replacement = previous.cloneNode(false) as Element;
    previous.replaceWith(replacement);
    expect(twitchAdapter.findContainer()).toBe(replacement);
  });

  it('selects adapters only for hostname suffix boundaries', () => {
    expect(getAdapter('www.twitch.tv')).toBe(twitchAdapter);
    expect(getAdapter('youtube.com')).toBe(youtubeLiveAdapter);
    expect(getAdapter('chat.kick.com')).toBe(kickAdapter);
    expect(getAdapter('eviltwitch.tv')).toBe(genericAdapter);
    expect(getAdapter('example.test')).toBe(genericAdapter);
  });

  it('detects a generic same-tag message stream and excludes placeholders', async () => {
    vi.useFakeTimers();
    expect(genericAdapter.findContainer()).toBeNull();
    const stream = document.createElement('section');
    document.body.append(stream);
    stream.append(document.createElement('article'), document.createElement('article'));
    await vi.runAllTicks();
    await vi.advanceTimersByTimeAsync(3000);
    expect(genericAdapter.findContainer()).toBe(stream);
    const placeholder = document.createElement('article');
    placeholder.dataset.winnowPlaceholder = '1';
    stream.append(placeholder);
    expect(genericAdapter.messageNodesWithin(stream)).toEqual([
      stream.children[0], stream.children[1]
    ]);
  });
});
