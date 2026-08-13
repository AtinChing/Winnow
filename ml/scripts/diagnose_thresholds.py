#!/usr/bin/env python3
"""Post-selection validation-only diagnostic; never reads held-out data."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "ml"))

from winnow_ml.data import iter_processed, sha256_file
from winnow_ml.metrics import threshold_metrics
from winnow_ml.model import examples_to_matrix, load_checkpoint, quantized_state
from winnow_ml.schema import CATEGORIES


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--experiment", default="hash-32k-char5")
    parser.add_argument("--cache", type=Path, default=REPO_ROOT / ".ml-cache")
    args = parser.parse_args()
    validation_path = args.cache / "processed/validation.jsonl"
    examples = list(iter_processed(validation_path))
    state, _ = load_checkpoint(args.cache / f"experiments/{args.experiment}/model.npz")
    state = quantized_state(state)
    probabilities = state.probabilities(examples_to_matrix(examples, state.feature_config))
    report = {
        "schemaVersion":1,
        "purpose":"Post-selection diagnostic only; validation labels only; no threshold/model/default changed.",
        "experiment":args.experiment,
        "validationSha256":sha256_file(validation_path),
        "categories":{},
    }
    for category in ("identity_hate", "threat"):
        index = CATEGORIES.index(category)
        selected = [row for row, example in enumerate(examples) if example.mask[index]]
        target = __import__("numpy").asarray([examples[row].labels[index] for row in selected])
        scores = probabilities[selected, index]
        thresholds = sorted(set([.5,.6,.7,.8,.85,.9,.95,.975,.99,float(state.thresholds[index])]))
        report["categories"][category] = [
            {"threshold":threshold, **threshold_metrics(target,scores,threshold)} for threshold in thresholds
        ]
    path = REPO_ROOT / "ml/reports/post-selection-threshold-diagnostic.json"
    path.write_text(json.dumps(report,indent=2,sort_keys=True)+"\n")
    print(path)


if __name__ == "__main__":
    main()
