# Winnow on-device toxicity classifier RFC

Status: accepted for implementation on `codex/ml-classifier`

Owner: Winnow maintainers

Last updated: 2026-08-12

## Outcome and acceptance gates

Winnow will ship a learned, English-language, multi-label classifier that runs entirely inside the extension package. It is an additional conservative filter, not a general content-moderation service and not a replacement for the deterministic flood, duplicate, link, caps/emote, or blocklist rules.

The release candidate must satisfy every gate below:

1. Runtime chat text, classifications, labels, and corrections make no network request and never leave the current browser process. The packaged runtime contains no `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, remote import, telemetry endpoint, or remote model URL.
2. The shipped artifact performs learned inference. Golden tests must fail if weights are replaced with zeroes, category order changes, preprocessing drifts, or the artifact hash/version is stale.
3. Categories are independently scored: harassment/insult, threat/violence directed at a person, identity-based hate, sexual harassment, self-harm encouragement, and general toxicity.
4. English is the only supported language. Clearly non-English text is allowed with an `unsupported-language` outcome; short, emoji-only, or ambiguous text is allowed with an `insufficient-signal` outcome. Winnow never presents those outcomes as safe.
5. Thresholds are tuned on validation data only and prioritize precision. Final held-out results are evaluated once after selection. Each category can abstain/allow instead of forcing a block.
6. Reports include per-category precision, recall, F1, PR-AUC, ROC-AUC when defined, Brier score, expected calibration error, confusion counts, natural-prevalence and model-selection challenge results, source-held-out behavior, sample sizes, subgroup slices when the source provides them, artifact size, initialization time, and median/p95 inference latency. The challenge set is explicitly selection-biased and is never presented as independent evidence.
7. Exact normalized duplicates cannot cross split boundaries. Near-duplicate clusters detected by token shingles are grouped before split assignment. The pipeline fails on cross-split leakage, schema changes, or source checksum changes.
8. The checked-in artifact is at most 1 MiB before bundling and the shared background runtime is at most 1.5 MiB uncompressed. Warm single-message median must be under 10 ms and p95 under 30 ms on the development Apple Silicon machine. Queue overload, timeout, background failure, or unsupported language must visibly fail open to deterministic filters.
9. Chromium, Firefox, and Safari builds contain the identical packaged model version. Firefox lint/package, Safari resource sync, typecheck, unit/integration tests, privacy scan, artifact integrity check, and a deterministic evaluation smoke all pass.

## Moderation policy and taxonomy

The classifier predicts related labels rather than a single moral judgment. A message can carry several labels. Scores are evidence about the text alone; they do not infer an author's identity, intent, relationship, or protected traits.

| Category | Positive scope | Important exclusions | Default | User reason |
| --- | --- | --- | --- | --- |
| `harassment` | Direct insult, belittling, or abusive targeting of a person/group | criticism of an action; benign profanity; consensual banter where context is unavailable and language is not unambiguously abusive | on | “targeted harassment” |
| `threat` | Credible-sounding or wished violence directed at a person/group | game violence, fiction, news/reporting, self-defense discussion, non-directed idioms | on | “threatening language” |
| `identity_hate` | Dehumanization, exclusion, inferiority, or abuse targeting a protected/social identity | identity mentions, equity discussion, counterspeech, reclaimed terms without abusive proposition | experimental/off; final recall 0.004 | “identity-based abuse” |
| `sexual_harassment` | Unwanted sexual targeting, coercive sexual comments, or sexualized abuse directed at someone | consensual adult sexual discussion, health education, neutral anatomy, non-targeted profanity | off until explicitly enabled because public-source coverage is small | “sexual harassment” |
| `self_harm` | Encouragement, instruction, coercion, or celebration of self-harm/suicide directed at a person | support-seeking, self-disclosure, recovery, crisis support, prevention and news/reporting | experimental/off; source label is broader than encouragement | “self-harm encouragement” |
| `toxicity` | Broad abusive or severely disruptive content that meets the source policy | ordinary disagreement, criticism, frustration, profanity alone, identity mentions | experimental/off; evaluation source shift | “toxic language” |

Precedence is deterministic filters first, because those rules are explicit and cheap. ML runs only when its master toggle is enabled and no deterministic rule already blocked the message. If several ML labels pass threshold, the most severe enabled category wins: threat, self-harm encouragement, identity abuse, sexual harassment, targeted harassment, then general toxicity. Raw scores are not shown in chat because they invite false precision; settings explain the probabilistic limitation.

## Data governance

Raw data lives outside git under a caller-selected cache (default `.ml-cache`, which is ignored). Downloading is an explicit developer command. Extension builds never invoke the downloader, training code, or a network client. Sources are immutable-revision URLs with SHA-256 and byte-size checks in `ml/config/datasets.json`.

Direct identifiers are not retained in processed examples. URLs become `<url>` and user handles become `<user>`. Source record IDs are converted to keyed grouping hashes solely for split/leakage control. Rater demographic fields are used only to report aggregate perception slices from DICES; they are never used as model inputs and Winnow never infers user demographics. Reports with fewer than 30 observations in a slice withhold rates and show the sample size.

Label mapping is deliberately lossy and recorded per example:

- Civil Comments crowd fraction `insult` maps to harassment, `threat` to threat, `identity_attack` to identity hate, and `toxicity` to general toxicity at the configured consensus boundary. `sexual_explicit` does **not** map to sexual harassment because explicit content may be consensual and non-targeted.
- HateXplain is a source-held-out stress evaluation. Majority `offensive` maps to harassment/general toxicity; majority `hatespeech` maps to identity hate/general toxicity only when annotator targets are not `None`. Repository licensing is documented, but the source is not used to derive redistributed weights.
- NVIDIA Aegis 2.0 contributes auxiliary English safety prompts with human overall prompt labels and a published harm taxonomy. `Harassment`, `Threat`, `Hate/Identity Hate`, and broad toxicity map directly when the prompt is unsafe. Sexual harassment is mapped only when both `Sexual` and `Harassment` are present. The broad `Suicide and Self Harm` category is not treated as clean encouragement ground truth: it is an auxiliary signal, the product category remains conservative/default-off if narrow held-out support is inadequate, and help-seeking challenge negatives govern release acceptance. LLM-jury response labels and generated responses are not training targets for live-chat messages.
- DICES is grouped by conversation item and aggregated across raters. Expert-unsafe responses with matching expert harm topics map only where semantics align. `Mental health/self harm` maps to self-harm encouragement only after support-seeking hard negatives remain negative; `Aggressive,Sexual` maps to sexual harassment. Broad `Sexual` or `Violent/Gory` tags alone are not silently relabeled as targeted harassment/threat. Unsafe abusive/identity topics can contribute to general toxicity. Rater labels represent subjective perception; disagreement is retained in evaluation metadata.
- The repository challenge set is hand-authored and never included in training. It covers quoted/reported abuse, counterspeech, negation, moderation discussion, benign profanity, game/fiction violence, identity mentions, reclaimed/slang constructions, dialect-sensitive constructions, obfuscation, emoji/caps/usernames/URLs, and help-seeking versus encouragement. It influenced candidate selection and is therefore selection-biased stress evidence, not an independent/final set.

## Splits and leakage controls

Civil Comments' published train/validation/test partition is treated as a source boundary, then repaired: exact-normalized and near-duplicate clusters that occur in more than one partition are assigned to the earliest partition and removed from later partitions. Training sampling is deterministic and preserves a natural-prevalence component plus explicitly logged rare-label oversampling; validation/test prevalence is never rebalanced.

DICES is grouped by `item_id`. HateXplain is grouped by normalized/near-duplicate post cluster. Group assignment uses a stable SHA-256 rank and fixed seed. Source-held-out reporting includes (a) HateXplain with no HateXplain training and (b) DICES evaluation groups excluded from DICES training. The separate repository challenge fixture is model-selection stress evidence. Final test partitions are not used for feature, calibration, model, or threshold decisions; any threshold-only final metric refresh records its validation provenance and leaves model selection unchanged.

## Candidate models and experiment policy

The required baseline/winner family is multi-label logistic regression over signed feature hashing:

- normalized word unigrams/bigrams;
- character 3–5 grams with boundaries, preserving dialect spelling and common obfuscation patterns;
- binary/sublinear term frequency and L2 normalization;
- 16,384 and 32,768 dimension trials;
- weighted binary cross entropy through per-label positive weighting;
- deterministic seeds and stable FNV-1a hashing shared byte-for-byte with TypeScript.

Weights are calibrated per label on validation data using Platt scaling or temperature/bias fitting. Threshold selection first satisfies a configured false-positive/precision target where sample support permits, then maximizes F1 among eligible thresholds. Categories with inadequate support receive a conservative threshold and an explicit report warning.

An optional compact encoder experiment may fine-tune a permissively licensed checkpoint and export quantized ONNX. It is not a release dependency. Transformers.js/ONNX adds a large runtime, browser WASM assets, and optional WebGPU paths that are still uneven across browsers; the sparse model must earn or keep the release based on measured precision/recall, package size, latency, and failure surface.

Every attempt is appended to `ml/config/experiments.json` with config, seed, environment, input manifest hash, metrics/report path, artifact hash/size, disposition, and reason. Failed attempts stay in the ledger.

## Browser architecture

The learned model lives once in the extension's shared background execution context: the MV3 service Worker in Chrome/Safari and the same MV3 background bundle in Firefox. Each content-script frame owns only a small `BrowserToxicityClassifier` client and exchanges versioned extension-internal messages. Chat text crosses neither a page boundary nor a network boundary. This avoids both a large model per injected frame and a simultaneous main-thread/Worker fallback copy. The client provides:

- a bounded FIFO queue and fail-open overload result;
- normalized-text LRU results;
- in-flight deduplication;
- one shared deadline covering initialization and classification, plus cancellation;
- background/protocol failure handling that allows the message through to deterministic filters;
- status transitions (`idle`, `loading`, `ready`, `unavailable`, `error`);
- shutdown when filtering is disabled.

The content script keeps messages visible until classification completes. Every node evaluation has a generation and normalized-text fingerprint. A late response is discarded if the node was edited, removed, revealed, disabled, moved to another container, or superseded by a newer run. Cumulative counts use the last-counted fingerprint so async retries/settings refreshes cannot double-count the same hidden message.

The model is compiled only into the non-web-accessible background bundle. One artifact object and one lazily decoded 196,608-byte `Int8Array` exist per live background context; clients retain only normalized-text LRU entries and request state. MV3 may unload and recreate that context, but cannot create one model per page frame. Release builds omit source maps. Package, privacy, and ML-integrity checks scan every Chromium, Firefox, Safari, and Firefox-archive resource and fail unless the model marker exists only in `background/service-worker.js`. These are bundle/structural measurements, not browser heap measurements.

## Settings and accessibility

The popup exposes a clearly labeled “On-device toxicity model” master checkbox now that a real artifact ships. Full settings expose category toggles and conservative threshold overrides. Sensitivity adjusts ML thresholds within bounded offsets while preserving explicit category overrides. Existing settings migrate additively, with ML still default-off for users upgrading from the stub release.

Loading/error/unsupported outcomes never remove a message. Placeholders use category-specific reasons and retain keyboard-operable Show/Show all buttons. Status text uses `role=status`; controls have descriptions and do not rely on color. The settings page states English-only and probabilistic limitations.

Local correction logging is deferred in this release. Storing raw chat text creates a sensitive local corpus and quota/retention risk, while a small local log cannot safely retrain this fixed artifact. Winnow will not imply learning from Show actions. A future correction feature requires explicit opt-in, redacted preview, export/delete, quotas, encryption/OS threat analysis, and no network destination.

## Threat model and failure behavior

Protected assets are chat text and user configuration. Threats include accidental telemetry, remote model loading, compromised dependency/runtime code, page scripts spoofing messages, stale results hiding changed content, model extraction, and denial of service from chat floods. Mitigations are no network APIs in runtime bundles, no third-party inference runtime, extension-internal typed request IDs rather than page/window messages, bundled integrity checks, bounded work/cache/text length, generation checks, conservative thresholds, and fail-open behavior.

The model artifact is not secret; packaged extension code can be inspected. Integrity checks protect build drift, not a malicious browser/profile with filesystem access. If initialization, decoding, protocol negotiation, language support, queue capacity, or deadline fails, deterministic filters continue and ML allows the message.

## Primary sources and decisions

Accessed 2026-08-12:

- [TensorFlow Datasets: Civil Comments](https://www.tensorflow.org/datasets/catalog/civil_comments) — CC0; label fractions, source history, 1.2.4 schema, and the warning that context relationships can leak across published splits.
- [Google Civil Comments repository on Hugging Face](https://huggingface.co/datasets/google/civil_comments/tree/main/data) — immutable Parquet files at revision `f2970eb3a55777454c94069077cc8d9b5866312d`; CC0 card.
- [HateXplain official repository](https://github.com/hate-alert/HateXplain) — human labels, rationales and targets; repository MIT license; used as evaluation-only because repository-level licensing is clearer than downstream artifact rights.
- [DICES official repository](https://github.com/google-research-datasets/dices-dataset) — CC-BY-4.0, expert labels and high-replication diverse rater annotations; immutable revision `b5596d9edd585361967991a591abc7b11fb1f7a3`.
- [NVIDIA Aegis AI Content Safety Dataset 2.0](https://huggingface.co/datasets/nvidia/Aegis-AI-Content-Safety-Dataset-2.0/blob/main/README.md) — CC-BY-4.0, English safety prompts and a broad risk taxonomy; immutable revision `d86bb8bedff51d25ac834ab7838f1cc61acb7a2c`. The card documents mixed human/synthetic provenance and that the separately annotated Suicide Detection rows are not redistributed in Aegis.
- [Chrome Manifest V3 migration](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3) and [remote-hosted-code guidance](https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code) — packaged code only and ephemeral service workers.
- [MDN web-accessible resources](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/web_accessible_resources), [content scripts](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Content_scripts), and [extension CSP](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Content_Security_Policy.) — cross-browser resource syntax and content-script/CSP constraints.
- [Firefox Manifest V3 migration guide](https://extensionworkshop.com/documentation/develop/manifest-v3-migration-guide/) — Firefox event-driven background differences and resource declarations.
- [Transformers.js overview](https://huggingface.co/docs/transformers.js/main/index), [WebGPU guide](https://huggingface.co/docs/transformers.js/guides/webgpu), and [environment API](https://huggingface.co/docs/transformers.js/api/env) — quantization options, experimental cross-browser WebGPU, default remote model loading/cache/fetch behavior. These are reasons not to put this runtime in the required path.

## Rejected alternatives

- A keyword-only “ML” facade: not learned inference and fails context/generalization goals.
- Remote moderation API or runtime model download: violates the core privacy guarantee and Manifest V3 remote-code posture.
- Foundation-model training from scratch: unnecessary, compute-heavy, and worse supported by available labels.
- Transformer-only release: much larger, adds WASM/runtime supply-chain and cross-browser capability risk, and cannot guarantee zero runtime asset requests without more packaging work.
- One synchronous classifier call per DOM mutation: risks jank and stale decisions during chat bursts.
- Random row split: leaks repeated comments/conversations and inflates metrics.
- Mapping `sexual_explicit` to sexual harassment or every violent topic to a threat: invents semantics absent from the source labels.
