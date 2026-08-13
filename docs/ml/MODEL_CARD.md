# Winnow toxicity model card

Model version: `1.0.1-hash32k-20260812`

Artifact SHA-256: `7b9092332d30ae7a048b0e8f9cb919779d41c1167f0375ea65ead390a557bd4e`

Artifact size: 263,662 bytes

Last evaluated: 2026-08-12

## Summary and intended use

Winnow is a small English-language, on-device, multi-label text classifier for optional live-chat filtering. It is six independent calibrated logistic heads over signed hashed word unigrams/bigrams and character 3–5 grams. Coefficients are quantized to signed int8 and bundled inside the extension. It performs real learned inference without a third-party runtime, model download, classification API, or telemetry.

This release is useful for conservative, high-confidence filtering of targeted harassment and threats. It is not a broadly reliable moderation system, crisis detector, demographic inference tool, or substitute for human judgment. Messages remain visible until scoring finishes, and failures or unsupported language allow the message through to Winnow's deterministic filters.

## Capability gates

“Production-enabled” means on by default inside the separately opt-in ML master switch. It does not mean comprehensive recall.

| Category | Release status | Default | Evidence gate | Observed result and decision |
| --- | --- | --- | --- | --- |
| Targeted harassment | production-enabled, conservative | on | validation precision ≥0.82 and natural-source FPR ≤0.02; source shift disclosed | post-quantization validation precision 0.820/FPR 0.004; final Civil FPR 0.005 and pooled precision 0.796. Recall is only 0.160 pooled, so the model misses most harassment. |
| Threat | production-enabled, high confidence | on | validation precision ≥0.85 and FPR ≤0.005 | validation precision 0.870; final precision 0.941/FPR 0.000. Recall is only 0.072. |
| Identity-based hate | experimental | off | stable precision/recall on a source-held-out identity source plus identity-mention hard negatives | final precision 0.390 and recall 0.004 at the frozen high threshold. Selection-stress hard negatives are good, but capability is too weak for default use. |
| Sexual harassment | experimental/insufficient evidence | off | at least 30 held-out positives and acceptable coercion stress recall | only 4 validation and 9 final positives; final recall 0. No reliability claim is allowed. |
| Self-harm encouragement | experimental/broad-source mismatch | off | narrow encouragement labels, ≥0.90 precision, and zero help-seeking/support false positives | source labels cover broader self-harm risk; final precision 0.650. Selection-stress help-seeking/support cases were allowed, but this biased evidence does not justify default blocking. |
| General toxicity | experimental/source-sensitive | off | precision ≥0.82 and stable FPR across natural and independent sources | Civil FPR 0.005, but evaluation-only HateXplain FPR 0.234 and pooled precision 0.679. Source shift is too large for default use. |

Identity hate, sexual harassment, self-harm, and general toxicity controls are labeled experimental in settings. Enabling them is an explicit user choice. Raw scores are not displayed as certainty.

## Training data

- Civil Comments CC0, pinned revision `f2970eb3a55777454c94069077cc8d9b5866312d`: toxicity, insult, threat, identity-attack labels.
- NVIDIA Aegis 2.0 CC-BY-4.0, pinned revision `d86bb8bedff51d25ac834ab7838f1cc61acb7a2c`: human prompt safety and risk-category labels. Generated responses and LLM-jury response labels are not training targets.
- DICES-350 CC-BY-4.0, pinned revision `b5596d9edd585361967991a591abc7b11fb1f7a3`: grouped expert/rater safety examples where narrow taxonomy mapping is justified.
- 140 hand-designed, template-generated policy examples and hard negatives, versioned in code. They are disjoint from the 60-case challenge set and weighted during training to teach narrow product boundaries and obfuscation.
- HateXplain is evaluation-only and never contributes to redistributed weights.

Raw data is not committed. The processed split contained 153,845 train, 24,858 validation, and 45,177 final/source-held-out examples. Exact and banded MinHash near duplicates were removed through one cross-source/split index. Final counts, hashes, mappings, and warnings are in `ml/reports/data-qa.json` and `DATA_CARD.md`.

## Training, calibration, and selection

The fixed seed is 20260812. Training selects every positive plus deterministic stable-ID negatives up to 75,000 examples, creates a 32,768-column sparse matrix, and fits six independent average SGD log-loss heads with masked source labels and per-category positive weights. Synthetic policy examples have a documented weight of 12.0. No foundation model was trained.

Two candidates were run. The 16k baseline used word 1–2 and character 3–4 grams. The selected 32k model added character 5-grams. Selection occurred before final held-out evaluation because 32k improved validation macro F1 (0.288 vs 0.281), threat recall, and the model-selection challenge F1 (0.615 vs 0.579), while staying under the 1 MiB artifact budget. Because this challenge fixture influenced candidate choice, it is selection-biased stress evidence—not an independent or final evaluation. A compact transformer was deferred: the local environment had no pretrained checkpoint/runtime, and a large WASM/ONNX dependency with uneven cross-browser behavior did not earn its privacy, size, or reliability cost.

Validation-only Platt scaling calibrates each head. Threshold search starts at 0.5, satisfies configured precision and false-positive-rate targets when possible, then maximizes recall. Sexual-harassment evidence is withheld for small sample size. The model/checkpoint and candidate choice were frozen before the final test was read once. Release review found that harassment's original `0.633476801` threshold met the gate on unquantized validation scores but produced only 0.815972 precision on the actual quantized runtime. Version 1.0.1 therefore reselected only that threshold from the same validation partition's post-int8 runtime probabilities: `0.640720507`, precision 0.820423, recall 0.285890, FPR 0.004411. Weights, calibration, checkpoint, and candidate choice did not change; held-out labels were not used to select the correction, and final metrics were then mechanically refreshed. `post-selection-threshold-diagnostic.json` shows identity/threat validation tradeoffs but did not change their thresholds.

## Final held-out results

The pooled set mixes different source definitions; source-specific reports must accompany pooled numbers. Confidence intervals and confusion counts are in `final-heldout.json`.

| Category | N / positives | Precision | Recall | F1 | PR-AUC | ROC-AUC | FPR |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Harassment | 45,028 / 13,867 | 0.796 | 0.160 | 0.266 | 0.621 | 0.784 | 0.0183 |
| Threat | 25,021 / 222 | 0.941 | 0.072 | 0.134 | 0.386 | 0.950 | 0.0000 |
| Identity hate | 45,059 / 7,554 | 0.390 | 0.004 | 0.008 | 0.368 | 0.793 | 0.0013 |
| Sexual harassment | 698 / 9 | 0.000 | 0.000 | 0.000 | 0.032 | 0.704 | 0.0000 |
| Self-harm risk signal | 720 / 31 | 0.650 | 0.419 | 0.510 | 0.543 | 0.921 | 0.0102 |
| General toxicity | 45,177 / 14,914 | 0.679 | 0.272 | 0.389 | 0.631 | 0.816 | 0.0634 |

Micro precision/recall/F1 are 0.735/0.127/0.217. Macro precision/recall/F1 are 0.576/0.155/0.218. This precision-oriented model misses many positives.

The 60-case model-selection challenge set produced precision 0.750, recall 0.522, F1 0.615, and 4/37 hard-negative false positives. It influenced selection between the 16k and 32k candidates, so these figures are selection-biased stress diagnostics and must not be treated as independent or final evidence. All counterspeech, dialect-sensitive, support-seeking, and direct-support cases were allowed. Misses remain in obfuscated harassment, wished violence, identity claims, sexual coercion, and implicit self-harm encouragement.

## Fairness and inclusion

Winnow does not infer user demographics. DICES contains rater demographic fields, used only to quantify available rater-pool coverage. The final DICES slice has 24 category-mapped items—too few for credible demographic model error rates—so those rates are explicitly withheld. Identity-mention, self-description, counterspeech, reclaimed-language, AAE/dialect-sensitive, and support-seeking hard negatives are in the challenge set. Passing a small synthetic set does not prove equitable real-world behavior.

## Runtime measurements

On the development Apple Silicon host, bundled browser-target JavaScript executed in Node 22 initialized in 42.6 ms and scored one warm message at median 0.050 ms / p95 0.140 ms over 1,000 iterations. The Python proxy measured 0.268 ms median / 0.424 ms p95. The verified 1.0.1 extension build places the model only in the 284,121-byte shared background bundle; the per-frame content bundle is 37,546 bytes and a build assertion rejects duplicated weights there. The lazily decoded coefficient array is 196,608 bytes and exists once per live extension background context. These are local timing and bundle/structure measurements, not mobile, browser-heap, or production-browser claims. Cross-browser packaging and the Issue 6 browser harness provide integration coverage.

## Privacy, safety, and limitations

Runtime chat text, classifications, settings, and Show actions remain local. The model is packaged in the shared extension background context. The privacy verifier rejects network APIs, remote URLs, model hubs, and telemetry tokens in runtime JavaScript. Release builds contain no source maps, and package/integrity verifiers scan every Chromium, Firefox, and Safari resource so the model marker appears only in the shared background bundle. Winnow stores no correction corpus and does not silently learn from feedback.

English is the only supported language. Clearly non-Latin and insufficient-signal text abstains/fails open. Code-switching, sarcasm, quotes, relationship-dependent banter, emerging slang, and platform shifts can fail. Hash collisions and linear features limit semantic understanding. The model sees one extracted message, not complete conversation context. Reveals, edits, removals, settings changes, and container replacement cancel or discard stale decisions.

## Reproduction and versioning

Follow `ml/README.md`. Pinned source files, dependencies, seeds, experiment configuration, processed hashes, checkpoint hashes, reports, model integrity metadata, and Python↔TypeScript golden probabilities are checked in. A new artifact, preprocessing change, taxonomy change, data revision, or threshold change requires a new model version, regenerated reports, and a settings/cache migration review.
