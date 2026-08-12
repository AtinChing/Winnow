import type { ChatAdapter } from './types';
import { extractText, isMessageElement, messageNodesMatching } from './types';

const MESSAGE_SELECTOR = '[data-testid="chat-entry"]';

export const kickAdapter: ChatAdapter = {
  // Data attributes are favored here and this safely falls back to generic detection if absent.
  findContainer: () => document.querySelector('[data-testid="chatroom-messages"]'),
  isMessageNode: (node): node is Element => isMessageElement(node, MESSAGE_SELECTOR),
  messageNodesWithin: (root) => messageNodesMatching(root, MESSAGE_SELECTOR),
  extract: (node) => ({ ...extractText(node), author: node.querySelector('[data-testid="chat-entry-username"]')?.textContent?.trim() })
};
