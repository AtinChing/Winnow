// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DomActions } from '../src/content/dom-actions';

let actions: DomActions | undefined;

beforeEach(() => {
  document.body.replaceChildren();
});

afterEach(() => {
  actions?.destroy();
  actions = undefined;
});

describe('DomActions', () => {
  it('tracks currently hidden messages independently of cumulative statistics', () => {
    const container = document.createElement('div');
    const message = document.createElement('div');
    message.style.display = 'flex';
    container.append(message);
    document.body.append(container);
    actions = new DomActions();

    actions.block(message, 'link spam');

    expect(message.style.display).toBe('none');
    expect(actions.getCount()).toBe(1);
    expect(document.querySelector('[data-winnow-placeholder]')?.textContent).toContain('link spam');
    expect(document.querySelector<HTMLButtonElement>('[title="Show all filtered messages"]')?.textContent)
      .toBe('Winnow: 1 currently hidden');

    document.querySelector<HTMLButtonElement>('[data-winnow-placeholder] button')?.click();

    expect(message.style.display).toBe('flex');
    expect(actions.getCount()).toBe(0);
    expect(document.querySelector('[data-winnow-placeholder]')).toBeNull();
  });

  it('cleans up retained entries when the host removes a message', () => {
    const container = document.createElement('div');
    const message = document.createElement('div');
    container.append(message);
    document.body.append(container);
    actions = new DomActions();
    actions.block(message, 'blocked term');

    message.remove();
    expect(actions.cleanupOutside(container)).toBe(1);

    expect(actions.getCount()).toBe(0);
    expect(document.querySelector('[data-winnow-placeholder]')).toBeNull();
    expect(message.style.display).toBe('');
  });

  it('restores messages moved away from their placeholder', () => {
    const container = document.createElement('div');
    const destination = document.createElement('div');
    const message = document.createElement('div');
    container.append(message);
    document.body.append(container, destination);
    actions = new DomActions();
    actions.block(message, 'caps flood');

    destination.append(message);
    expect(actions.cleanupOutside(container)).toBe(1);

    expect(actions.getCount()).toBe(0);
    expect(message.style.display).toBe('');
  });
});
