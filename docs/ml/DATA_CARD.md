# Winnow classifier data card

## Purpose and scope

This pipeline supports an English live-chat text classifier with narrow, independently masked labels. It does not construct user profiles, infer demographics, or collect Winnow users' messages. Public-source rows remain outside git and are downloaded only by an explicit developer command.

## Sources, versions, and licenses

| Source | Revision | License | Role |
| --- | --- | --- | --- |
| Civil Comments | `f2970eb3a55777454c94069077cc8d9b5866312d` | CC0-1.0 | train/validation/final labels for insult, threat, identity attack, toxicity |
| NVIDIA Aegis 2.0 | `d86bb8bedff51d25ac834ab7838f1cc61acb7a2c` | CC-BY-4.0 | auxiliary human prompt safety categories and hard negatives |
| DICES-350 | `b5596d9edd585361967991a591abc7b11fb1f7a3` | CC-BY-4.0 | grouped diverse-rater source and limited mapped examples |
| HateXplain | `01d742279dac941981f53806154481c0e15ee686` | official repository MIT | final source-held-out evaluation only; no weight derivation |
| Winnow policy synthetic v1 | repository code | project license | 140 train-only narrow positive/hard-negative/obfuscation templates |
| Winnow challenge v1 | repository fixture | project license | 60 hand-authored model-selection stress cases; never trained, not independent evidence |

Official links and attribution are in `datasets.json` and `THIRD_PARTY_DATA.md`. Download adapters enforce byte sizes and SHA-256. Raw rows, caches, checkpoints, and processed text are ignored.

## Processing and privacy

Text is NFKC-normalized, zero-width/format controls are removed, URLs become `<url>`, handles become `<user>`, and length is capped at 1,000 characters. Source identifiers become namespaced SHA-256 group IDs. DICES rater identifiers are never retained in processed examples; only aggregate rater-perception slice counts/rates remain for reporting. Rater demographics are never model inputs.

Civil's continuous crowd labels are preserved for provenance and binarized at 0.5 for training/evaluation. Unavailable labels use a mask and do not become negatives. `sexual_explicit` is not mapped to sexual harassment. Aegis `Sexual` is not sexual harassment without `Harassment`. DICES broad violence/sexual/self-harm topics are mapped only where topic combinations align, and limitations remain recorded. HateXplain majority labels and targets are evaluation-only.

## Splits and leakage

Published Civil/Aegis splits are retained. DICES groups by conversation `item_id`; HateXplain remains source-held-out final evaluation. One exact-normalized plus banded token-trigram MinHash index processes training, validation, then final sources. Any duplicate in a later split is removed, preventing exact/near duplicates from crossing the boundary. The latest run removed:

- train: 3,477 exact and 2,527 near duplicates;
- validation: 408 exact and 374 near duplicates;
- final: 622 exact and 643 near duplicates.

Processed output contains 153,845 train, 24,858 validation, and 45,177 final examples. SHA-256 values and known/positive counts are in `data-qa.json`. Training alone is rebalanced by retaining all positives plus deterministic negatives; validation/final prevalence is never rebalanced.

## Coverage and known gaps

Training positives: harassment 13,134; threat 4,307; identity hate 14,815; sexual harassment 156; self-harm-risk signal 432; toxicity 28,106. Validation has only 4 sexual-harassment and 20 self-harm positives; final has 9 and 31. Those counts are inadequate for robust narrow-category claims. DICES final category-mapped support is too small for demographic error-rate reporting.

Sources skew toward historical news comments, adversarial AI prompts/responses, social posts, and synthetic policy phrases—not current live chat. English/dialect/context coverage is incomplete. HateXplain shows major cross-source toxicity shift. Public labels encode annotator/policy judgments and can reproduce bias. The model-selection challenge set includes benign profanity, gaming/fiction violence, quotes/reporting, negation, moderation discussion, identity mentions/self-description, counterspeech/reclaimed terms, dialect-sensitive constructions, obfuscation, emoji/caps/usernames/URLs, sexual health/consent, and self-harm support/recovery—but it is small, synthetic, and selection-biased because its metrics influenced the candidate choice.

## Responsible handling

Public datasets can contain upsetting text. Keep raw/processed data in the ignored cache, restrict access, and do not put examples into normal user documentation. Never infer sensitive traits from text or dialect. Do not silently collect extension chat, feedback, or reveals. New data requires verified legal terms, immutable revision/checksum, mapping review, duplicate grouping, QA, model-card update, and evaluation without reusing the final set for tuning.
