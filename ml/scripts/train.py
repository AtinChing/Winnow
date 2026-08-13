#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "ml"))

from winnow_ml.data import iter_processed, sha256_file
from winnow_ml.metrics import challenge_examples, challenge_report, evaluate, tune_thresholds
from winnow_ml.model import FeatureConfig, calibrate, examples_to_matrix, quantized_state, save_checkpoint, train_model


def main() -> None:
    parser = argparse.ArgumentParser(description="Run a validation-only Winnow sparse-model experiment")
    parser.add_argument("--experiment", required=True)
    parser.add_argument("--cache", type=Path, default=REPO_ROOT / ".ml-cache")
    args = parser.parse_args()
    ledger_path = REPO_ROOT / "ml/config/experiments.json"
    ledger = json.loads(ledger_path.read_text())
    experiment = next((item for item in ledger["experiments"] if item["id"] == args.experiment), None)
    if not experiment or "features" not in experiment:
        raise SystemExit(f"unknown runnable experiment: {args.experiment}")
    features = experiment["features"]
    config = FeatureConfig(features["dimension"], tuple(features["wordNgrams"]), tuple(features["charNgrams"]))
    train = list(iter_processed(args.cache / "processed/train.jsonl"))
    maximum = int(experiment.get("maxTrainingExamples", len(train)))
    if len(train) > maximum:
        positives = [example for example in train if any(label >= .5 and known for label, known in zip(example.labels, example.mask))]
        positive_ids = {(example.source, example.source_id) for example in positives}
        negative = [example for example in train if (example.source, example.source_id) not in positive_ids]
        negative.sort(key=lambda example: example.source_id)
        train = positives + negative[:max(0, maximum - len(positives))]
        train.sort(key=lambda example: example.source_id)
    validation = list(iter_processed(args.cache / "processed/validation.jsonl"))
    state, training = train_model(
        train, config, experiment["seed"], experiment["optimizer"]["epochs"],
        experiment["optimizer"]["batchSize"], experiment["optimizer"]["l2"],
    )
    calibration = calibrate(state, validation)
    quantized = quantized_state(state)
    probabilities = quantized.probabilities(examples_to_matrix(validation, config))
    state.thresholds, tuning = tune_thresholds(
        validation, probabilities, ledger["acceptance"]["targetPrecision"], ledger["acceptance"]["maxNaturalFalsePositiveRate"]
    )
    quantized.thresholds = state.thresholds.copy()
    quantized_probabilities = quantized.probabilities(examples_to_matrix(validation, config))
    validation_report = evaluate(validation, quantized_probabilities, state.thresholds)
    challenge_rows = [json.loads(line) for line in (REPO_ROOT / "ml/fixtures/challenge.jsonl").read_text().splitlines() if line]
    challenge = challenge_examples(challenge_rows)
    challenge_probabilities = quantized.probabilities(examples_to_matrix(challenge, config))
    report = {
        "schemaVersion":1,"experiment":args.experiment,"seed":experiment["seed"],"features":features,
        "training":{**training,"selectedExamples":len(train),"selection":"all positives plus stable-id ordered negatives"},"calibration":calibration,
        "thresholdTuningRuntime":"post-int8-quantization validation probabilities only","thresholdTuning":tuning,
        "validation":validation_report,
        "challengeUse":{"role":"model-selection-stress","selectionBiased":True,"independentEvidence":False},
        "challenge":challenge_report(challenge, challenge_probabilities, state.thresholds),
        "data": {
            "trainSha256":sha256_file(args.cache / "processed/train.jsonl"),
            "validationSha256":sha256_file(args.cache / "processed/validation.jsonl"),
            "testLabelsRead":False,
        },
    }
    output = args.cache / f"experiments/{args.experiment}"
    output.mkdir(parents=True, exist_ok=True)
    checkpoint = output / "model.npz"
    save_checkpoint(state, checkpoint, {"experiment":args.experiment,"features":features,"seed":experiment["seed"]})
    report["checkpoint"] = {"bytes":checkpoint.stat().st_size,"sha256":sha256_file(checkpoint)}
    report_path = REPO_ROOT / f"ml/reports/{args.experiment}.validation.json"
    report_path.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n")
    print(json.dumps({"report":str(report_path),"trainingSeconds":training["elapsedSeconds"],"validation":validation_report["macro"],"challenge":report["challenge"]},indent=2))


if __name__ == "__main__":
    main()
