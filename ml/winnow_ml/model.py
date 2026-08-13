from __future__ import annotations

import base64
import json
import math
import platform
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Sequence

import numpy as np
import sklearn
from scipy.sparse import csr_matrix
from sklearn.linear_model import LogisticRegression, SGDClassifier

from .data import iter_processed, sha256_file
from .schema import CATEGORIES, Example
from .text import hashed_features, model_normalize


@dataclass(frozen=True)
class FeatureConfig:
    dimension: int
    word_ngrams: tuple[int, ...]
    char_ngrams: tuple[int, ...]


@dataclass
class ModelState:
    feature_config: FeatureConfig
    weights: np.ndarray
    intercepts: np.ndarray
    calibration_scale: np.ndarray
    calibration_bias: np.ndarray
    thresholds: np.ndarray

    def scores(self, matrix: csr_matrix) -> np.ndarray:
        return np.asarray(matrix @ self.weights.T + self.intercepts, dtype=np.float64)

    def probabilities(self, matrix: csr_matrix) -> np.ndarray:
        logits = self.scores(matrix) * self.calibration_scale + self.calibration_bias
        return 1.0 / (1.0 + np.exp(-np.clip(logits, -30, 30)))


def examples_to_matrix(examples: Sequence[Example], config: FeatureConfig) -> csr_matrix:
    indices: list[int] = []
    data: list[float] = []
    indptr = [0]
    for example in examples:
        row_indices, row_values = hashed_features(
            example.text, config.dimension, config.word_ngrams, config.char_ngrams
        )
        indices.extend(row_indices)
        data.extend(row_values)
        indptr.append(len(indices))
    return csr_matrix(
        (
            np.asarray(data, dtype=np.float32),
            np.asarray(indices, dtype=np.int32),
            np.asarray(indptr, dtype=np.int64),
        ),
        shape=(len(examples), config.dimension),
        dtype=np.float32,
    )


def label_arrays(examples: Sequence[Example]) -> tuple[np.ndarray, np.ndarray]:
    labels = np.asarray([example.labels for example in examples], dtype=np.float32)
    masks = np.asarray([example.mask for example in examples], dtype=bool)
    return labels, masks


def train_model(
    examples: Sequence[Example],
    config: FeatureConfig,
    seed: int,
    epochs: int,
    batch_size: int,
    alpha: float,
) -> tuple[ModelState, dict]:
    labels, masks = label_arrays(examples)
    source_weights = np.asarray(
        [12.0 if example.source == "winnow-policy-synthetic" else 1.0 for example in examples],
        dtype=np.float64,
    )
    known = masks.sum(axis=0)
    positives = ((labels >= 0.5) & masks).sum(axis=0)
    positive_weights = np.clip((known - positives) / np.maximum(positives, 1), 1.0, 20.0)
    classifiers = [
        SGDClassifier(
            loss="log_loss",
            penalty="l2",
            alpha=alpha,
            learning_rate="optimal",
            average=True,
            max_iter=epochs,
            tol=None,
            shuffle=True,
            random_state=seed + index,
            fit_intercept=True,
        )
        for index in range(len(CATEGORIES))
    ]
    started = time.perf_counter()
    matrix_started = time.perf_counter()
    matrix = examples_to_matrix(examples, config)
    matrix_seconds = time.perf_counter() - matrix_started
    for category_index, classifier in enumerate(classifiers):
        selected = np.flatnonzero(masks[:, category_index])
        target = (labels[selected, category_index] >= 0.5).astype(np.int8)
        weights = np.where(target == 1, positive_weights[category_index], 1.0) * source_weights[selected]
        classifier.fit(matrix[selected], target, sample_weight=weights)
    weights = np.vstack([classifier.coef_[0] for classifier in classifiers]).astype(np.float32)
    intercepts = np.asarray([classifier.intercept_[0] for classifier in classifiers], dtype=np.float32)
    state = ModelState(
        feature_config=config,
        weights=weights,
        intercepts=intercepts,
        calibration_scale=np.ones(len(CATEGORIES), dtype=np.float64),
        calibration_bias=np.zeros(len(CATEGORIES), dtype=np.float64),
        thresholds=np.full(len(CATEGORIES), 0.9, dtype=np.float64),
    )
    report = {
        "elapsedSeconds": round(time.perf_counter() - started, 3),
        "featureMatrixSeconds": round(matrix_seconds, 3),
        "featureMatrixNonzero": int(matrix.nnz),
        "requestedBatchSize": batch_size,
        "known": dict(zip(CATEGORIES, map(int, known))),
        "positives": dict(zip(CATEGORIES, map(int, positives))),
        "positiveWeights": dict(zip(CATEGORIES, map(float, positive_weights))),
        "policySyntheticWeight": 12.0,
        "environment": {
            "python": sys.version.split()[0],
            "numpy": np.__version__,
            "scikitLearn": sklearn.__version__,
            "platform": platform.platform(),
        },
    }
    return state, report


def calibrate(state: ModelState, examples: Sequence[Example]) -> dict:
    matrix = examples_to_matrix(examples, state.feature_config)
    raw = state.scores(matrix)
    labels, masks = label_arrays(examples)
    report = {}
    for index, category in enumerate(CATEGORIES):
        selected = masks[:, index]
        target = (labels[selected, index] >= 0.5).astype(np.int8)
        if target.sum() < 2 or (target == 0).sum() < 2:
            report[category] = {"status": "withheld-small-n", "n": int(selected.sum()), "positive": int(target.sum())}
            continue
        calibration = LogisticRegression(C=1e4, solver="lbfgs", random_state=0)
        calibration.fit(raw[selected, index].reshape(-1, 1), target)
        state.calibration_scale[index] = calibration.coef_[0, 0]
        state.calibration_bias[index] = calibration.intercept_[0]
        report[category] = {
            "status": "calibrated",
            "n": int(selected.sum()),
            "positive": int(target.sum()),
            "scale": float(state.calibration_scale[index]),
            "bias": float(state.calibration_bias[index]),
        }
    return report


def quantize(state: ModelState) -> tuple[np.ndarray, np.ndarray]:
    scales = np.max(np.abs(state.weights), axis=1) / 127.0
    scales = np.where(scales == 0, 1.0, scales).astype(np.float32)
    values = np.clip(np.rint(state.weights / scales[:, None]), -127, 127).astype(np.int8)
    return values, scales


def quantized_state(state: ModelState) -> ModelState:
    values, scales = quantize(state)
    return ModelState(
        feature_config=state.feature_config,
        weights=(values.astype(np.float32) * scales[:, None]).astype(np.float32),
        intercepts=state.intercepts.copy(),
        calibration_scale=state.calibration_scale.copy(),
        calibration_bias=state.calibration_bias.copy(),
        thresholds=state.thresholds.copy(),
    )


def save_checkpoint(state: ModelState, path: Path, metadata: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        path,
        weights=state.weights,
        intercepts=state.intercepts,
        calibration_scale=state.calibration_scale,
        calibration_bias=state.calibration_bias,
        thresholds=state.thresholds,
        metadata=json.dumps(metadata, sort_keys=True),
    )


def load_checkpoint(path: Path) -> tuple[ModelState, dict]:
    values = np.load(path, allow_pickle=False)
    metadata = json.loads(str(values["metadata"]))
    features = metadata["features"]
    state = ModelState(
        feature_config=FeatureConfig(
            dimension=int(features["dimension"]),
            word_ngrams=tuple(features["wordNgrams"]),
            char_ngrams=tuple(features["charNgrams"]),
        ),
        weights=values["weights"].astype(np.float32),
        intercepts=values["intercepts"].astype(np.float32),
        calibration_scale=values["calibration_scale"].astype(np.float64),
        calibration_bias=values["calibration_bias"].astype(np.float64),
        thresholds=values["thresholds"].astype(np.float64),
    )
    return state, metadata


def artifact_payload(state: ModelState, version: str, training: dict) -> dict:
    values, scales = quantize(state)
    return {
        "schemaVersion": 1,
        "modelVersion": version,
        "categories": list(CATEGORIES),
        "language": "en",
        "maxCharacters": 1000,
        "features": {
            "dimension": state.feature_config.dimension,
            "wordNgrams": list(state.feature_config.word_ngrams),
            "charNgrams": list(state.feature_config.char_ngrams),
            "hash": "fnv1a32-signed-v1",
            "normalization": "winnow-nfkc-v1",
        },
        "quantization": {
            "format": "symmetric-int8-per-category",
            "scales": scales.tolist(),
            "weightsBase64": base64.b64encode(values.tobytes()).decode(),
        },
        "intercepts": state.intercepts.tolist(),
        "calibration": {
            "scales": state.calibration_scale.tolist(),
            "biases": state.calibration_bias.tolist(),
        },
        "thresholds": dict(zip(CATEGORIES, state.thresholds.tolist())),
        "training": training,
    }


def predict_texts(state: ModelState, texts: Sequence[str]) -> np.ndarray:
    examples = [
        Example(model_normalize(text), (0.0,) * len(CATEGORIES), (False,) * len(CATEGORIES), "runtime", str(index), "test")
        for index, text in enumerate(texts)
    ]
    return state.probabilities(examples_to_matrix(examples, state.feature_config))
