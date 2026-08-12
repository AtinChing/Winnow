import type { MessageContext } from '../filters/types';

export interface ChatAdapter {
  findContainer(): Element | null;
  isMessageNode(node: Node): node is Element;
  messageNodesWithin(root: Node): Element[];
  extract(node: Element): MessageContext;
}

export function isMessageElement(node: Node, selector: string): node is Element {
  return node instanceof Element &&
    !node.hasAttribute('data-winnow-placeholder') &&
    node.matches(selector);
}

/** Find known message elements without walking every descendant in JavaScript. */
export function messageNodesMatching(root: Node, selector: string): Element[] {
  if (!(root instanceof Element)) return [];
  const matches = isMessageElement(root, selector) ? [root] : [];
  return [
    ...matches,
    ...Array.from(root.querySelectorAll(selector)).filter(
      (node) => !node.hasAttribute('data-winnow-placeholder')
    )
  ];
}

export const extractText = (node: Element): MessageContext => ({ text: node.textContent?.trim() ?? '', node });
