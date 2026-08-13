#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import statistics
import sys
import time
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "ml"))

from winnow_ml.model import load_checkpoint, predict_texts, quantized_state


def percentile(values: list[float], fraction: float) -> float:
    return sorted(values)[min(len(values) - 1, round((len(values) - 1) * fraction))]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--experiment", required=True)
    parser.add_argument("--cache", type=Path, default=REPO_ROOT / ".ml-cache")
    args = parser.parse_args()
    started = time.perf_counter()
    state, _ = load_checkpoint(args.cache / f"experiments/{args.experiment}/model.npz")
    state = quantized_state(state)
    initialization_ms = (time.perf_counter() - started) * 1000
    texts = [
        "ordinary chat message about the game",
        "please stop insulting other viewers",
        "the quick brown fox jumps over the lazy dog",
        "this is a somewhat longer live chat message with a username and several repeated words",
    ]
    for _ in range(20):
        predict_texts(state, texts)
    durations = []
    for index in range(300):
        started = time.perf_counter()
        predict_texts(state, [texts[index % len(texts)]])
        durations.append((time.perf_counter() - started) * 1000)
    report = {
        "schemaVersion":1,"experiment":args.experiment,"proxy":"Python 3.12 Apple Silicon; browser benchmark reported separately",
        "initializationMs":initialization_ms,"warmSingleMessageMedianMs":statistics.median(durations),
        "warmSingleMessageP95Ms":percentile(durations,.95),"warmSingleMessageP99Ms":percentile(durations,.99),
        "iterations":len(durations),
    }
    (REPO_ROOT / "ml/reports/benchmark-python.json").write_text(json.dumps(report,indent=2,sort_keys=True)+"\n")
    print(json.dumps(report,indent=2))


if __name__ == "__main__":
    main()
