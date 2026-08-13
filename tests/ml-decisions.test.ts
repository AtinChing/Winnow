// @vitest-environment happy-dom

import { beforeEach, describe, expect, it } from 'vitest';
import { isCurrentMLDecision, type MLDecisionSnapshot, type MLDecisionState } from '../src/content/ml-decisions';

describe('asynchronous ML decision guard', () => {
  let container: HTMLElement;
  let node: HTMLElement;
  let snapshot: MLDecisionSnapshot;
  let state: MLDecisionState;

  beforeEach(() => {
    document.body.replaceChildren();
    container = document.createElement('div');
    node = document.createElement('div');
    node.textContent = 'original';
    container.append(node);
    document.body.append(container);
    snapshot = { runId: 1, node, text: 'original', revision: 0 };
    state = { runId:1, enabled:true, container, revision: () => 0, text: (current) => current.textContent ?? '' };
  });

  it('accepts an unchanged visible message', () => {
    expect(isCurrentMLDecision(snapshot, state)).toBe(true);
  });

  it.each([
    ['edited', () => { node.textContent = 'edited'; }],
    ['removed', () => { node.remove(); }],
    ['disabled', () => { state.enabled = false; }],
    ['new run', () => { state.runId = 2; }],
    ['revealed/revised', () => { state.revision = () => 1; }],
    ['container replaced', () => { const replacement = document.createElement('div'); document.body.append(replacement); state.container = replacement; }]
  ])('rejects a stale decision after %s', (_name, mutate) => {
    mutate();
    expect(isCurrentMLDecision(snapshot, state)).toBe(false);
  });

  it('keeps frame-local container identities independent', () => {
    const otherContainer = document.createElement('div');
    const otherMessage = document.createElement('div');
    otherContainer.append(otherMessage);
    document.body.append(otherContainer);
    expect(isCurrentMLDecision(snapshot, { ...state, container: otherContainer })).toBe(false);
  });
});
