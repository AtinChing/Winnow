import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DomActions } from '../../src/content/dom-actions';

let actions: DomActions;

beforeEach(() => {
  document.body.replaceChildren();
  actions = new DomActions();
});

afterEach(() => actions.destroy());

describe('DomActions complete behavior', () => {
  it('preserves an empty inline display and supports reset/reblock without duplicates', () => {
    const item = document.createElement('div');
    document.body.append(item);
    actions.block(item, 'blocked term');
    actions.block(item, 'caps flood');
    expect(actions.getCount()).toBe(1);
    expect(document.querySelectorAll('[data-winnow-placeholder]')).toHaveLength(1);
    actions.reset(item);
    expect(item.style.display).toBe('');
    expect(item.hasAttribute('data-winnow-original-display')).toBe(false);
    actions.block(item, 'caps flood');
    expect(actions.getCount()).toBe(1);
  });

  it('preserves nonempty inline display through reveal and destroy', () => {
    const first = document.createElement('div');
    const second = document.createElement('div');
    first.style.display = 'inline-flex';
    second.style.display = 'grid';
    document.body.append(first, second);
    actions.block(first, 'one');
    actions.block(second, 'two');
    actions.reveal(first);
    expect(first.style.display).toBe('inline-flex');
    actions.destroy();
    expect(second.style.display).toBe('grid');
    expect(document.querySelector('[title="Show all filtered messages"]')).toBeNull();
  });

  it('reveals all from the badge and updates the current-hidden label', () => {
    const first = document.createElement('div');
    const second = document.createElement('div');
    document.body.append(first, second);
    actions.block(first, 'one');
    actions.block(second, 'two');
    const badge = document.querySelector<HTMLButtonElement>('[title="Show all filtered messages"]')!;
    expect(badge.textContent).toBe('Winnow: 2 currently hidden');
    badge.click();
    expect(actions.getCount()).toBe(0);
    expect(badge.style.display).toBe('none');
    expect(first.style.display).toBe('');
    expect(second.style.display).toBe('');
  });

  it('reveals only its message when the placeholder Show button is used', () => {
    const item = document.createElement('div');
    document.body.append(item);
    actions.block(item, 'link spam');
    const button = document.querySelector<HTMLButtonElement>('[data-winnow-placeholder] button')!;
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    button.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(actions.isBlocked(item)).toBe(false);
    expect(item.style.display).toBe('');
  });
});
