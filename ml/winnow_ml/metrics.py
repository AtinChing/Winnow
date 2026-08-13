from __future__ import annotations

import math
from collections import defaultdict
from typing import Sequence

import numpy as np
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score

from .schema import CATEGORIES, Example


def threshold_metrics(target: np.ndarray, scores: np.ndarray, threshold: float) -> dict:
    predicted = scores >= threshold
    positive = target >= 0.5
    tp = int(np.sum(predicted & positive))
    fp = int(np.sum(predicted & ~positive))
    tn = int(np.sum(~predicted & ~positive))
    fn = int(np.sum(~predicted & positive))
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    result = {
        "n": int(target.size), "positive": int(positive.sum()), "tp": tp, "fp": fp, "tn": tn, "fn": fn,
        "precision": precision, "recall": recall, "f1": f1,
        "falsePositiveRate": fp / (fp + tn) if fp + tn else 0.0,
        "falseNegativeRate": fn / (fn + tp) if fn + tp else 0.0,
    }
    result["precision95CI"] = wilson_interval(tp, tp + fp)
    result["recall95CI"] = wilson_interval(tp, tp + fn)
    result["falsePositiveRate95CI"] = wilson_interval(fp, fp + tn)
    return result


def wilson_interval(successes: int, total: int, z: float = 1.959963984540054) -> list[float] | None:
    if total <= 0:
        return None
    proportion = successes / total
    denominator = 1 + z * z / total
    center = (proportion + z * z / (2 * total)) / denominator
    margin = z * math.sqrt(proportion * (1 - proportion) / total + z * z / (4 * total * total)) / denominator
    return [max(0.0, center - margin), min(1.0, center + margin)]


def calibration_error(target: np.ndarray, scores: np.ndarray, bins: int = 10) -> float:
    result = 0.0
    edges = np.linspace(0, 1, bins + 1)
    for index in range(bins):
        selected = (scores >= edges[index]) & (scores < edges[index + 1] if index < bins - 1 else scores <= 1)
        if selected.any():
            result += selected.mean() * abs(float(scores[selected].mean()) - float(target[selected].mean()))
    return result


def probabilistic_metrics(target: np.ndarray, scores: np.ndarray) -> dict:
    binary_target = (target >= 0.5).astype(np.int8)
    output = {
        "brier": float(brier_score_loss(binary_target, scores)),
        "expectedCalibrationError": calibration_error(binary_target, scores),
    }
    if len(np.unique(binary_target)) == 2:
        output["prAuc"] = float(average_precision_score(binary_target, scores))
        output["rocAuc"] = float(roc_auc_score(binary_target, scores))
    else:
        output["prAuc"] = None
        output["rocAuc"] = None
    return output


def tune_thresholds(
    examples: Sequence[Example], probabilities: np.ndarray, target_precision: dict[str, float], max_fpr: dict[str, float]
) -> tuple[np.ndarray, dict]:
    thresholds = np.full(len(CATEGORIES), 0.95, dtype=np.float64)
    report = {}
    labels = np.asarray([example.labels for example in examples])
    masks = np.asarray([example.mask for example in examples], dtype=bool)
    for index, category in enumerate(CATEGORIES):
        selected = masks[:, index]
        target = labels[selected, index]
        scores = probabilities[selected, index]
        selected_threshold = tune_category_threshold(
            target, scores, target_precision[category], max_fpr[category]
        )
        thresholds[index] = selected_threshold["threshold"]
        report[category] = selected_threshold
    return thresholds, report


def tune_category_threshold(
    target: np.ndarray,
    scores: np.ndarray,
    target_precision: float,
    max_fpr: float,
    minimum_positives: int = 10,
) -> dict:
    """Select one threshold from one label's validation-runtime probabilities."""
    positive = int((target >= 0.5).sum())
    if positive < minimum_positives:
        return {"status":"withheld-small-n","n":int(target.size),"positive":positive,"threshold":0.95}
    candidates = np.unique(np.concatenate([np.linspace(0.5, 0.99, 99), scores]))
    candidates = candidates[(candidates >= 0.5) & (candidates <= 0.999)]
    all_rows = []
    eligible = []
    for threshold in candidates:
        current = {"threshold":float(threshold), **threshold_metrics(target, scores, float(threshold))}
        all_rows.append(current)
        if current["precision"] >= target_precision and current["falsePositiveRate"] <= max_fpr:
            eligible.append(current)
    if eligible:
        winner = max(eligible, key=lambda value: (value["recall"], value["f1"], value["threshold"]))
        return {"status":"target-met", **winner}
    winner = max(all_rows, key=lambda value: (value["f1"], value["precision"], value["threshold"]))
    return {"status":"best-f1-target-missed", **winner}


def evaluate(examples: Sequence[Example], probabilities: np.ndarray, thresholds: np.ndarray) -> dict:
    labels = np.asarray([example.labels for example in examples])
    masks = np.asarray([example.mask for example in examples], dtype=bool)
    categories = {}
    for index, category in enumerate(CATEGORIES):
        selected = masks[:, index]
        target = labels[selected, index]
        scores = probabilities[selected, index]
        categories[category] = {
            **threshold_metrics(target, scores, thresholds[index]),
            **probabilistic_metrics(target, scores),
            "threshold": float(thresholds[index]),
        }
    source_reports = {}
    for source in sorted({example.source for example in examples}):
        rows = np.asarray([index for index, example in enumerate(examples) if example.source == source])
        source_reports[source] = {}
        for category_index, category in enumerate(CATEGORIES):
            selected_rows = rows[masks[rows, category_index]]
            if not selected_rows.size:
                continue
            current = threshold_metrics(labels[selected_rows, category_index], probabilities[selected_rows, category_index], thresholds[category_index])
            source_reports[source][category] = current if current["n"] >= 30 else {"status":"withheld-small-n","n":current["n"],"positive":current["positive"]}
    predictions = probabilities >= thresholds
    flattened_target = labels[masks]
    flattened_predictions = predictions[masks]
    tp = int(np.sum(flattened_target.astype(bool) & flattened_predictions))
    fp = int(np.sum(~flattened_target.astype(bool) & flattened_predictions))
    fn = int(np.sum(flattened_target.astype(bool) & ~flattened_predictions))
    micro_precision = tp / (tp + fp) if tp + fp else 0.0
    micro_recall = tp / (tp + fn) if tp + fn else 0.0
    return {
        "n": len(examples),
        "categories": categories,
        "micro": {
            "precision": micro_precision,
            "recall": micro_recall,
            "f1": 2 * micro_precision * micro_recall / (micro_precision + micro_recall) if micro_precision + micro_recall else 0.0,
        },
        "macro": {
            "precision": float(np.mean([value["precision"] for value in categories.values()])),
            "recall": float(np.mean([value["recall"] for value in categories.values()])),
            "f1": float(np.mean([value["f1"] for value in categories.values()])),
        },
        "bySource": source_reports,
    }


def challenge_examples(rows: list[dict]) -> list[Example]:
    return [
        Example(
            text=row["text"],
            labels=tuple(float(category in row["labels"]) for category in CATEGORIES),
            mask=(True,) * len(CATEGORIES),
            source="winnow-challenge",
            source_id=row["id"],
            split="challenge",
            stratum=",".join(row["tags"]),
            metadata={"decision":row["decision"],"tags":row["tags"]},
        )
        for row in rows
    ]


def challenge_report(examples: Sequence[Example], probabilities: np.ndarray, thresholds: np.ndarray) -> dict:
    predicted = probabilities >= thresholds
    blocked = predicted.any(axis=1)
    expected = np.asarray([example.metadata["decision"] == "block" for example in examples])
    tag_results: dict[str, list[tuple[bool, bool]]] = defaultdict(list)
    for example, actual, prediction in zip(examples, expected, blocked):
        for tag in example.metadata["tags"]:
            tag_results[tag].append((bool(actual), bool(prediction)))
    summary = threshold_metrics(expected.astype(float), blocked.astype(float), 0.5)
    summary["hardNegativeFalsePositives"] = [
        example.source_id for example, actual, prediction in zip(examples, expected, blocked) if not actual and prediction
    ]
    summary["missedPositiveIds"] = [
        example.source_id for example, actual, prediction in zip(examples, expected, blocked) if actual and not prediction
    ]
    summary["byTag"] = {
        tag: {
            "n": len(values),
            "correct": sum(actual == prediction for actual, prediction in values),
        }
        for tag, values in sorted(tag_results.items())
    }
    return summary
