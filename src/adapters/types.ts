import type { MessageContext } from '../filters/types';

export interface ChatAdapter {
  findContainer(): Element | null;
  isMessageNode(node: Node): node is Element;
  messageNodesWithin(root: Node): Element[];
  extract(node: Element): MessageContext;
}

/** Find known message elements without walking every descendant in JavaScript. */
export function messageNodesMatching(root: Node, selector: string): Element[] {
  if (!(root instanceof Element)) return [];
  const matches = root.matches(selector) ? [root] : [];
  return [...matches, ...Array.from(root.querySelectorAll(selector))];
}

export const extractText = (node: Element): MessageContext => ({ text: node.textContent?.trim() ?? '', node });
