#!/usr/bin/env python3
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
from pathlib import Path

import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "ml"))

from winnow_ml.data import iter_processed, sha256_file
from winnow_ml.metrics import challenge_examples, challenge_report, evaluate
from winnow_ml.model import artifact_payload, examples_to_matrix, load_checkpoint, predict_texts, quantized_state


def main() -> None:
    parser = argparse.ArgumentParser(description="Freeze a selected model, read held-out data once, and export its browser artifact")
    parser.add_argument("--experiment", required=True)
    parser.add_argument("--version", required=True)
    parser.add_argument("--cache", type=Path, default=REPO_ROOT / ".ml-cache")
    parser.add_argument("--confirm-final-heldout", action="store_true")
    args = parser.parse_args()
    if not args.confirm_final_heldout:
        raise SystemExit("refusing to read held-out labels without --confirm-final-heldout")
    final_report_path = REPO_ROOT / "ml/reports/final-heldout.json"
    if final_report_path.exists():
        raise SystemExit("final held-out report already exists; do not optimize or rerun against final labels")

    checkpoint = args.cache / f"experiments/{args.experiment}/model.npz"
    state, metadata = load_checkpoint(checkpoint)
    quantized = quantized_state(state)
    test_path = args.cache / "processed/test.jsonl"
    test = list(iter_processed(test_path))
    started = time.perf_counter()
    matrix = examples_to_matrix(test, state.feature_config)
    probabilities = quantized.probabilities(matrix)
    inference_seconds = time.perf_counter() - started
    report = evaluate(test, probabilities, state.thresholds)

    challenge_rows = [json.loads(line) for line in (REPO_ROOT / "ml/fixtures/challenge.jsonl").read_text().splitlines() if line]
    challenge = challenge_examples(challenge_rows)
    challenge_probabilities = quantized.probabilities(examples_to_matrix(challenge, state.feature_config))

    # DICES test support is too small for demographic performance claims. Retain
    # observed rater-pool coverage and withhold subgroup error rates explicitly.
    slices: dict[str, int] = {}
    dices_count = 0
    for example in test:
        if example.source != "dices-350":
            continue
        dices_count += 1
        for name, values in example.metadata.get("raterPerceptionSlices", {}).items():
            slices[name] = slices.get(name, 0) + int(values["n"])

    final = {
        "schemaVersion":1,
        "selectedExperiment":args.experiment,
        "modelVersion":args.version,
        "selectionFrozenBeforeHeldout":True,
        "checkpoint":{"bytes":checkpoint.stat().st_size,"sha256":sha256_file(checkpoint)},
        "testData":{"examples":len(test),"bytes":test_path.stat().st_size,"sha256":sha256_file(test_path)},
        "inference":{"totalSeconds":inference_seconds,"examplesPerSecond":len(test)/inference_seconds},
        "heldout":report,
        "challengeUse":{"role":"model-selection-stress","selectionBiased":True,"independentEvidence":False},
        "challenge":challenge_report(challenge, challenge_probabilities, state.thresholds),
        "fairness":{
            "status":"withheld-small-n",
            "reason":"The held-out DICES subset has too few category-labeled items for stable model error rates by rater demographic. Winnow does not infer user demographics.",
            "dicesItems":dices_count,
            "availableRaterRatingsBySlice":dict(sorted(slices.items())),
        },
        "knownLimitations":[
            "HateXplain source-held-out labels dominate pooled harassment and identity-hate prevalence; use source-specific metrics.",
            "Sexual-harassment held-out positives are too few for a standalone quality claim and the product category remains off by default.",
            "The self-harm source signal is broader than encouragement; help-seeking challenge negatives are the release safeguard.",
            "English-only text classifier; text without sufficient English/Latin signal abstains at runtime.",
        ],
    }
    final_report_path.write_text(json.dumps(final, indent=2, sort_keys=True) + "\n")

    artifact = artifact_payload(
        state,
        args.version,
        {
            "experiment":args.experiment,
            "seed":metadata["seed"],
            "dataManifestSha256":sha256_file(REPO_ROOT / "ml/config/datasets.json"),
            "trainProcessedSha256":json.loads((REPO_ROOT / f"ml/reports/{args.experiment}.validation.json").read_text())["data"]["trainSha256"],
        },
    )
    artifact_path = REPO_ROOT / "src/ml/generated/model-artifact.json"
    encoded = (json.dumps(artifact, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n").encode()
    artifact_path.write_bytes(encoded)
    integrity = {"modelVersion":args.version,"bytes":len(encoded),"sha256":hashlib.sha256(encoded).hexdigest()}
    (REPO_ROOT / "src/ml/generated/model-integrity.json").write_text(json.dumps(integrity, separators=(",", ":")) + "\n")
    runtime_metadata = {
        "schemaVersion": artifact["schemaVersion"],
        "modelVersion": artifact["modelVersion"],
        "maxCharacters": artifact["maxCharacters"],
        "thresholds": artifact["thresholds"],
    }
    (REPO_ROOT / "src/ml/generated/model-runtime.json").write_text(
        json.dumps(runtime_metadata, sort_keys=True, separators=(",", ":")) + "\n"
    )
    print(json.dumps({"artifact":integrity,"heldoutMacro":report["macro"],"heldoutMicro":report["micro"],"challenge":final["challenge"]},indent=2))


if __name__ == "__main__":
    main()
