// @vitest-environment happy-dom

import { beforeEach, describe, expect, it } from 'vitest';
import { genericAdapter } from '../src/adapters/generic';
import { kickAdapter } from '../src/adapters/kick';
import { twitchAdapter } from '../src/adapters/twitch';
import { youtubeLiveAdapter } from '../src/adapters/youtube-live';

beforeEach(() => {
  document.body.replaceChildren();
});

describe('adapter message discovery', () => {
  it('finds only Twitch messages within an added subtree', () => {
    const wrapper = document.createElement('div');
    wrapper.innerHTML = `
      <section><div data-a-target="chat-line-message">one</div></section>
      <div>not chat</div>
      <div data-a-target="chat-line-message">two</div>
    `;

    expect(twitchAdapter.messageNodesWithin(wrapper).map((node) => node.textContent)).toEqual(['one', 'two']);
  });

  it('includes a message when the added root is itself a known chat item', () => {
    const message = document.createElement('yt-live-chat-paid-message-renderer');
    expect(youtubeLiveAdapter.messageNodesWithin(message)).toEqual([message]);
  });

  it('does not scan unrelated descendants into Kick messages', () => {
    const wrapper = document.createElement('div');
    wrapper.innerHTML = '<div><span>ordinary content</span></div>';
    expect(kickAdapter.messageNodesWithin(wrapper)).toEqual([]);
  });

  it('never treats Winnow placeholders as generic chat messages', () => {
    const placeholder = document.createElement('div');
    placeholder.setAttribute('data-winnow-placeholder', '1');
    expect(genericAdapter.isMessageNode(placeholder)).toBe(false);
    expect(genericAdapter.messageNodesWithin(placeholder)).toEqual([]);
  });
});
