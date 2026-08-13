import { duplicateFilter } from '../filters/duplicate';
import { emotesCapsFilter } from '../filters/emotes-caps';
import { floodFilter } from '../filters/flood';
import { linksFilter } from '../filters/links';
import { mlFilterResult } from '../filters/ml';
import { BrowserToxicityClassifier } from '../ml/classifier';
import type { ToxicityClassifier } from '../ml/types';
import type { Filter, MessageContext, PipelineState } from '../filters/types';
import { wordlistFilter } from '../filters/wordlist';
import type { Settings } from '../shared/settings';

const filters: Filter[] = [
  floodFilter,
  duplicateFilter,
  linksFilter,
  emotesCapsFilter,
  wordlistFilter
];

export class Pipeline {
  private state: PipelineState = { authors: new Map(), messages: [], now: 0 };
  constructor(private readonly classifier: ToxicityClassifier = new BrowserToxicityClassifier()) {}

  /** Optional `now` keeps filter window tests deterministic; production callers omit it. */
  check(ctx: MessageContext, settings: Settings, now = Date.now()) {
    this.state.now = now;
    for (const filter of filters) {
      if (!filter.enabled(settings)) continue;
      const result = filter.check(ctx, this.state, settings);
      if (result.blocked) return result;
    }
    return { blocked: false };
  }

  async checkML(ctx: MessageContext, settings: Settings, signal?: AbortSignal) {
    if (!settings.filters.ml) return { blocked: false };
    const result = await this.classifier.classify(ctx.text, signal);
    return mlFilterResult(result, settings);
  }

  mlStatus() {
    return this.classifier.status();
  }

  shutdown(): void {
    this.classifier.shutdown();
  }
}
