# Third-party training and evaluation data notices

Winnow does not redistribute source rows. The checked-in learned coefficients were derived from the sources marked for training in `ml/config/datasets.json`.

## Civil Comments

Civil Comments was created from comments published through the Civil Comments platform and extended with crowd toxicity annotations by Jigsaw. TensorFlow Datasets and the official Hugging Face card state that the dataset and underlying comment text are released under CC0 1.0. No attribution is required; Winnow documents provenance for reproducibility.

## DICES

Copyright Google LLC. DICES is licensed under Creative Commons Attribution 4.0 International. Winnow uses a modified, aggregated subset of response text and safety labels. Original authors: Lora Aroyo, Alex S. Taylor, Mark Diaz, Christopher M. Homan, Alicia Parrish, Greg Serapio-Garcia, Vinodkumar Prabhakaran, and Ding Wang. Source: https://github.com/google-research-datasets/dices-dataset

No DICES source rows are redistributed. The resulting model is a transformed learned artifact. Changes include rater aggregation, removal of identifiers, taxonomy mapping, grouped splitting, feature hashing, and quantized logistic-regression training.

## NVIDIA Aegis AI Content Safety Dataset 2.0

Copyright NVIDIA Corporation. Aegis 2.0 is licensed under Creative Commons Attribution 4.0 International and curated by NVIDIA's NeMo Guardrails team. Source: https://huggingface.co/datasets/nvidia/Aegis-AI-Content-Safety-Dataset-2.0

Winnow uses modified prompt text, human overall prompt safety labels, and published violation categories. Generated response text and LLM-jury response labels are excluded as training targets. No source rows are redistributed. Changes include de-identification placeholders, narrow taxonomy mapping, deduplication, feature hashing, and quantized multi-label training.

## HateXplain

HateXplain is used only as an external evaluation source and does not contribute to redistributed weights. The official repository is MIT-licensed and requests citation of Mathew et al., “HateXplain: A Benchmark Dataset for Explainable Hate Speech Detection,” AAAI 2021. Source: https://github.com/hate-alert/HateXplain

## Winnow challenge set

The small hand-authored challenge set is part of Winnow and follows the repository's project license. It contains synthetic text only and is excluded from training.
