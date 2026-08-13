#!/usr/bin/env python3
"""Apply a validation-only runtime threshold correction without changing weights."""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "ml"))

from winnow_ml.data import iter_processed, sha256_file
from winnow_ml.metrics import challenge_examples, challenge_report, evaluate, tune_category_threshold
from winnow_ml.model import artifact_payload, examples_to_matrix, load_checkpoint, predict_texts, quantized_state
from winnow_ml.schema import CATEGORIES


def write_json(path: Path, value: object, *, compact: bool = False) -> None:
    encoded = json.dumps(
        value,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":") if compact else None,
        indent=None if compact else 2,
    ) + "\n"
    path.write_text(encoded)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--experiment", required=True)
    parser.add_argument("--category", required=True, choices=CATEGORIES)
    parser.add_argument("--previous-version", required=True)
    parser.add_argument("--version", required=True)
    parser.add_argument("--cache", type=Path, default=REPO_ROOT / ".ml-cache")
    parser.add_argument("--confirm-threshold-only-heldout-reevaluation", action="store_true")
    args = parser.parse_args()
    if not args.confirm_threshold_only_heldout_reevaluation:
        raise SystemExit("refusing to re-evaluate final labels without explicit threshold-only confirmation")

    ledger_path = REPO_ROOT / "ml/config/experiments.json"
    ledger = json.loads(ledger_path.read_text())
    experiment = next(item for item in ledger["experiments"] if item["id"] == args.experiment)
    checkpoint = args.cache / f"experiments/{args.experiment}/model.npz"
    if sha256_file(checkpoint) != experiment["result"]["checkpointSha256"]:
        raise SystemExit("checkpoint does not match the frozen experiment ledger")

    old_artifact_path = REPO_ROOT / "src/ml/generated/model-artifact.json"
    old_artifact = json.loads(old_artifact_path.read_text())
    if old_artifact["modelVersion"] != args.previous_version:
        raise SystemExit("previous model version does not match the shipped artifact")

    state, metadata = load_checkpoint(checkpoint)
    runtime_state = quantized_state(state)
    category_index = CATEGORIES.index(args.category)
    previous_threshold = float(old_artifact["thresholds"][args.category])
    if float(state.thresholds[category_index]) != previous_threshold:
        raise SystemExit("checkpoint threshold does not match the shipped artifact")

    validation_path = args.cache / "processed/validation.jsonl"
    validation_report_path = REPO_ROOT / experiment["result"]["validationReport"]
    validation_report = json.loads(validation_report_path.read_text())
    if sha256_file(validation_path) != validation_report["data"]["validationSha256"]:
        raise SystemExit("validation data does not match the frozen report")
    validation = list(iter_processed(validation_path))
    validation_probabilities = runtime_state.probabilities(examples_to_matrix(validation, state.feature_config))
    labels = np.asarray([example.labels for example in validation])
    masks = np.asarray([example.mask for example in validation], dtype=bool)
    selected = masks[:, category_index]
    tuning = tune_category_threshold(
        labels[selected, category_index],
        validation_probabilities[selected, category_index],
        ledger["acceptance"]["targetPrecision"][args.category],
        ledger["acceptance"]["maxNaturalFalsePositiveRate"][args.category],
    )
    if tuning["status"] != "target-met" or tuning["threshold"] == previous_threshold:
        raise SystemExit("validation-only threshold correction did not produce a new accepted threshold")

    state.thresholds[category_index] = tuning["threshold"]
    runtime_state.thresholds[category_index] = tuning["threshold"]
    challenge_rows = [
        json.loads(line)
        for line in (REPO_ROOT / "ml/fixtures/challenge.jsonl").read_text().splitlines()
        if line
    ]
    challenge = challenge_examples(challenge_rows)
    challenge_probabilities = runtime_state.probabilities(examples_to_matrix(challenge, state.feature_config))

    previous_tuning = validation_report["thresholdTuning"][args.category]
    validation_report["thresholdTuning"][args.category] = tuning
    validation_report["thresholdTuningRuntime"] = {
        args.category: "post-int8-quantization validation probabilities only",
        "otherCategories": "unchanged from the frozen candidate; no release gate correction requested",
    }
    validation_report["thresholdOnlyRetune"] = {
        "category": args.category,
        "candidateChoiceChanged": False,
        "modelWeightsChanged": False,
        "previousModelVersion": args.previous_version,
        "newModelVersion": args.version,
        "previousThreshold": previous_threshold,
        "newThreshold": tuning["threshold"],
        "previousPreQuantizationTuning": previous_tuning,
        "selectionData": "validation post-int8-quantization probabilities only",
        "finalHeldoutUsedForThreshold": False,
    }
    validation_report["validation"] = evaluate(validation, validation_probabilities, runtime_state.thresholds)
    validation_report["challenge"] = challenge_report(challenge, challenge_probabilities, runtime_state.thresholds)
    write_json(validation_report_path, validation_report)

    final_report_path = REPO_ROOT / "ml/reports/final-heldout.json"
    final_report = json.loads(final_report_path.read_text())
    test_path = args.cache / "processed/test.jsonl"
    if sha256_file(test_path) != final_report["testData"]["sha256"]:
        raise SystemExit("final data does not match the already-read held-out report")
    test = list(iter_processed(test_path))
    test_probabilities = runtime_state.probabilities(examples_to_matrix(test, state.feature_config))
    final_report["modelVersion"] = args.version
    final_report["heldout"] = evaluate(test, test_probabilities, runtime_state.thresholds)
    final_report["challenge"] = challenge_report(challenge, challenge_probabilities, runtime_state.thresholds)
    final_report["thresholdOnlyReevaluation"] = {
        "category": args.category,
        "candidateChoiceChanged": False,
        "modelWeightsChanged": False,
        "checkpointSha256": sha256_file(checkpoint),
        "previousModelVersion": args.previous_version,
        "newModelVersion": args.version,
        "previousThreshold": previous_threshold,
        "newThreshold": tuning["threshold"],
        "thresholdFrozenFrom": "validation post-int8-quantization probabilities only",
        "finalHeldoutUsedForThreshold": False,
        "purpose": "mechanical metric refresh after correcting the production runtime threshold",
    }
    write_json(final_report_path, final_report)

    training = dict(old_artifact["training"])
    training["thresholdRetune"] = {
        "category": args.category,
        "previousThreshold": previous_threshold,
        "validationRuntimeThreshold": tuning["threshold"],
        "finalHeldoutUsed": False,
    }
    artifact = artifact_payload(state, args.version, training)
    if artifact["quantization"] != old_artifact["quantization"]:
        raise SystemExit("threshold-only release unexpectedly changed quantized weights")
    if artifact["intercepts"] != old_artifact["intercepts"] or artifact["calibration"] != old_artifact["calibration"]:
        raise SystemExit("threshold-only release unexpectedly changed model parameters")
    encoded = (json.dumps(artifact, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n").encode()
    old_artifact_path.write_bytes(encoded)
    integrity = {
        "modelVersion": args.version,
        "bytes": len(encoded),
        "sha256": hashlib.sha256(encoded).hexdigest(),
    }
    write_json(REPO_ROOT / "src/ml/generated/model-integrity.json", integrity, compact=True)
    write_json(
        REPO_ROOT / "src/ml/generated/model-runtime.json",
        {
            "schemaVersion": artifact["schemaVersion"],
            "modelVersion": artifact["modelVersion"],
            "maxCharacters": artifact["maxCharacters"],
            "thresholds": artifact["thresholds"],
        },
        compact=True,
    )

    golden_path = REPO_ROOT / "src/ml/generated/golden-predictions.json"
    old_golden = json.loads(golden_path.read_text())
    texts = [row["text"] for row in old_golden]
    scores = predict_texts(runtime_state, texts)
    golden = [
        {
            "modelVersion": args.version,
            "text": text,
            "scores": dict(zip(CATEGORIES, probabilities.tolist())),
        }
        for text, probabilities in zip(texts, scores)
    ]
    write_json(golden_path, golden, compact=True)

    experiment["releaseThresholdCorrection"] = {
        "category": args.category,
        "previousModelVersion": args.previous_version,
        "newModelVersion": args.version,
        "previousThreshold": previous_threshold,
        "newThreshold": tuning["threshold"],
        "validationPrecision": tuning["precision"],
        "validationRecall": tuning["recall"],
        "validationFalsePositiveRate": tuning["falsePositiveRate"],
        "probabilitySource": "post-int8-quantization validation runtime",
        "finalHeldoutUsedForThreshold": False,
        "modelWeightsChanged": False,
    }
    experiment["result"]["validationMacroF1"] = validation_report["validation"]["macro"]["f1"]
    experiment["result"]["challengeF1"] = validation_report["challenge"]["f1"]
    write_json(ledger_path, ledger)
    print(json.dumps({"integrity": integrity, "tuning": tuning}, indent=2))


if __name__ == "__main__":
    main()
