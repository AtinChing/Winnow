import type { ChatAdapter } from '../adapters/types';
import type { Settings } from '../shared/settings';
import type { DomActions } from './dom-actions';
import type { Pipeline } from './pipeline';
import { isCurrentMLDecision } from './ml-decisions';
import type { ClassifierStatus } from '../ml/types';

type Timer = ReturnType<typeof setTimeout>;

export interface ContentControllerDependencies {
  origin: string;
  hostname: string;
  getSettings(): Promise<Settings>;
  getAdapter(hostname: string): ChatAdapter;
  createActions(): DomActions;
  createPipeline(): Pipeline;
  createObserver(callback: MutationCallback): MutationObserver;
  createAbortController?(): AbortController;
  sendMessage(message: unknown): Promise<unknown>;
  setTimer(callback: () => void, delay: number): Timer;
  clearTimer(timer: Timer): void;
  queueMicrotask(callback: () => void): void;
  pollIntervalMs?: number;
}

/** Owns the filtering lifecycle for one document/frame. */
export class ContentController {
  private settings: Settings | undefined;
  private adapter: ChatAdapter | undefined;
  private observer: MutationObserver | undefined;
  private attachedContainer: Element | undefined;
  private findTimer: Timer | undefined;
  private runId = 0;
  private pending = new Set<Element>();
  private processScheduled = false;
  private actions: DomActions | undefined;
  private pipeline: Pipeline;
  private readonly pendingML = new Map<Element, AbortController>();

  constructor(private readonly deps: ContentControllerDependencies) {
    this.pipeline = deps.createPipeline();
  }

  async start(): Promise<void> {
    this.stopObserving();
    const activeRun = this.runId;

    let settings: Settings;
    try {
      settings = await this.deps.getSettings();
    } catch (error) {
      if (activeRun === this.runId) this.removeActions();
      throw error;
    }
    if (activeRun !== this.runId) return;

    if (settings.enabledOrigins[this.deps.origin] !== true) {
      this.removeActions();
      return;
    }

    this.settings = settings;
    this.actions ??= this.deps.createActions();
    this.adapter = this.deps.getAdapter(this.deps.hostname);
    // A settings refresh starts new flood/duplicate windows. Container replacement does not.
    this.pipeline = this.deps.createPipeline();

    const find = (): void => {
      if (activeRun !== this.runId || !this.adapter) return;
      const container = this.adapter.findContainer();
      if (container) {
        this.attach(container);
      } else if (this.attachedContainer && !this.attachedContainer.isConnected) {
        this.actions?.cleanupOutside(this.attachedContainer);
        this.observer?.disconnect();
        this.observer = undefined;
        this.attachedContainer = undefined;
      }
      this.findTimer = this.deps.setTimer(find, this.deps.pollIntervalMs ?? 1000);
    };
    find();
  }

  async settingsChanged(): Promise<void> {
    await this.start();
  }

  destroy(): void {
    this.stopObserving();
    this.removeActions();
  }

  mlStatus(): ClassifierStatus {
    return this.pipeline.mlStatus();
  }

  private process(activeRun: number): void {
    if (activeRun !== this.runId) return;
    this.processScheduled = false;
    if (!this.actions || !this.adapter || !this.settings) return;

    const nodes = [...this.pending];
    this.pending.clear();
    let filteredCount = 0;
    for (const node of nodes) {
      this.pendingML.get(node)?.abort();
      this.pendingML.delete(node);
      if (!node.isConnected || !this.attachedContainer?.contains(node)) {
        this.actions.reveal(node);
        continue;
      }

      const wasBlocked = this.actions.isBlocked(node);
      this.actions.reset(node);
      const revision = this.actions.revision(node);
      const context = this.adapter.extract(node);
      if (!context.text) continue;
      const result = this.pipeline.check(context, this.settings);
      if (result.blocked) {
        this.actions.block(node, result.reason ?? 'filtered');
        if (!wasBlocked) filteredCount++;
        continue;
      }

      if (this.settings.filters.ml) {
        const controller = this.deps.createAbortController?.() ?? new AbortController();
        const snapshotRun = this.runId;
        const snapshotText = context.text;
        const snapshotAdapter = this.adapter;
        this.pendingML.set(node, controller);
        void this.pipeline.checkML(context, this.settings, controller.signal).then((mlResult) => {
          if (this.pendingML.get(node) !== controller) return;
          this.pendingML.delete(node);
          if (
            controller.signal.aborted ||
            !this.actions ||
            !snapshotAdapter ||
            !isCurrentMLDecision(
              { runId: snapshotRun, node, text: snapshotText, revision },
              {
                runId: this.runId,
                enabled: this.settings?.filters.ml === true,
                container: this.attachedContainer,
                revision: (current) => this.actions!.revision(current),
                text: (current) => snapshotAdapter.extract(current).text
              }
            )
          ) return;
          if (mlResult.blocked && !this.actions.isBlocked(node)) {
            this.actions.block(node, mlResult.reason ?? 'toxic language');
            if (!wasBlocked) {
              void this.deps.sendMessage({ type: 'filtered', count: 1 }).catch(() => undefined);
            }
          }
        }).catch(() => undefined);
      }
    }

    if (filteredCount) {
      void this.deps.sendMessage({ type: 'filtered', count: filteredCount }).catch(() => undefined);
    }
  }

  private scheduleProcess(): void {
    if (this.processScheduled) return;
    this.processScheduled = true;
    const activeRun = this.runId;
    this.deps.queueMicrotask(() => this.process(activeRun));
  }

  private queueMessagesWithin = (node: Node): void => {
    if (!this.adapter) return;
    for (const message of this.adapter.messageNodesWithin(node)) this.pending.add(message);
    if (this.pending.size) this.scheduleProcess();
  };

  private queueContainingMessage = (node: Node): void => {
    if (!this.adapter) return;
    let element: Element | null = node instanceof Element
      ? node
      : (node as Node).parentElement;
    while (element && element !== this.attachedContainer) {
      const parent = element.parentElement;
      if (this.adapter.isMessageNode(element)) {
        this.pending.add(element);
        this.scheduleProcess();
        return;
      }
      element = parent;
    }
  };

  private attach(container: Element): void {
    if (container === this.attachedContainer && this.observer) return;
    this.observer?.disconnect();
    this.actions?.cleanupOutside(container);
    this.attachedContainer = container;
    this.observer = this.deps.createObserver((records) => {
      for (const record of records) {
        if (record.type === 'childList') record.addedNodes.forEach(this.queueMessagesWithin);
        this.queueContainingMessage(record.target);
      }
      this.actions?.cleanupOutside(container);
    });
    this.observer.observe(container, { childList: true, subtree: true, characterData: true });
    this.queueMessagesWithin(container);
  }

  private stopObserving(): void {
    this.runId++;
    if (this.findTimer !== undefined) {
      this.deps.clearTimer(this.findTimer);
      this.findTimer = undefined;
    }
    this.observer?.disconnect();
    this.observer = undefined;
    this.attachedContainer = undefined;
    this.pending.clear();
    for (const controller of this.pendingML.values()) controller.abort();
    this.pendingML.clear();
    this.pipeline.shutdown();
    this.processScheduled = false;
  }

  private removeActions(): void {
    this.actions?.destroy();
    this.actions = undefined;
    this.settings = undefined;
    this.adapter = undefined;
  }
}
