import type { ChatAdapter } from './types';
import { extractText, isMessageElement, messageNodesMatching } from './types';

const MESSAGE_SELECTOR = 'yt-live-chat-text-message-renderer, yt-live-chat-paid-message-renderer';

export const youtubeLiveAdapter: ChatAdapter = {
  // YouTube Live uses custom element names rather than generated class selectors.
  findContainer: () => document.querySelector('yt-live-chat-item-list-renderer #items'),
  isMessageNode: (node): node is Element => isMessageElement(node, MESSAGE_SELECTOR),
  messageNodesWithin: (root) => messageNodesMatching(root, MESSAGE_SELECTOR),
  extract: (node) => ({ ...extractText(node.querySelector('#message') ?? node), node, author: node.querySelector('#author-name')?.textContent?.trim() })
};
