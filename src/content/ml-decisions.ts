export interface MLDecisionSnapshot {
  runId: number;
  node: Element;
  text: string;
  revision: number;
}

export interface MLDecisionState {
  runId: number;
  enabled: boolean;
  container?: Element;
  revision(node: Element): number;
  text(node: Element): string;
}

/** Guard every asynchronous model result against current DOM/settings state. */
export function isCurrentMLDecision(snapshot: MLDecisionSnapshot, state: MLDecisionState): boolean {
  return (
    snapshot.runId === state.runId &&
    state.enabled &&
    snapshot.node.isConnected &&
    state.container?.contains(snapshot.node) === true &&
    state.revision(snapshot.node) === snapshot.revision &&
    state.text(snapshot.node) === snapshot.text
  );
}
