import type { ChatAdapter } from './types';
import { extractText, isMessageElement, messageNodesMatching } from './types';

const MESSAGE_SELECTOR = '[data-a-target="chat-line-message"]';

export const twitchAdapter: ChatAdapter = {
  // The chat scrollable area and message element expose stable data attributes.
  findContainer: () => document.querySelector('[data-a-target="chat-scroller"]'),
  isMessageNode: (node): node is Element => isMessageElement(node, MESSAGE_SELECTOR),
  messageNodesWithin: (root) => messageNodesMatching(root, MESSAGE_SELECTOR),
  extract: (node) => ({ ...extractText(node), author: node.querySelector('[data-a-target="chat-message-username"]')?.textContent?.trim() })
};
