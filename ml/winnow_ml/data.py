from __future__ import annotations

import csv
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path
from typing import Iterable, Iterator

import duckdb

from .schema import CATEGORIES, Example
from .text import NearDuplicateIndex, model_normalize, stable_id
from .policy_data import iter_policy_examples

CATEGORY_INDEX = {name: index for index, name in enumerate(CATEGORIES)}


def load_manifest(repo_root: Path) -> dict:
    return json.loads((repo_root / "ml/config/datasets.json").read_text())


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_sources(repo_root: Path, source_dir: Path) -> list[dict]:
    results = []
    for source in load_manifest(repo_root)["sources"]:
        for expected in source["files"]:
            path = source_dir / expected["name"]
            if not path.is_file():
                raise FileNotFoundError(f"missing source: {path}")
            size = path.stat().st_size
            digest = sha256_file(path)
            if size != expected["bytes"] or digest != expected["sha256"]:
                raise ValueError(
                    f"source integrity failure for {path.name}: bytes={size}, sha256={digest}"
                )
            results.append({"name": path.name, "bytes": size, "sha256": digest})
    return results


def _vectors(values: dict[str, float], known: set[str]) -> tuple[tuple[float, ...], tuple[bool, ...]]:
    return (
        tuple(float(values.get(category, 0.0)) for category in CATEGORIES),
        tuple(category in known for category in CATEGORIES),
    )


def iter_civil(source_dir: Path, split: str, seed: int) -> Iterator[Example]:
    if split == "train":
        paths = [source_dir / "civil-train-00000.parquet", source_dir / "civil-train-00001.parquet"]
        natural_cutoff = "12"  # 7.0% deterministic natural-prevalence sample.
    else:
        paths = [source_dir / f"civil-{split}.parquet"]
        natural_cutoff = "40"  # 25% natural-prevalence validation/test sample.
    files = ",".join(f"'{path}'" for path in paths)
    natural = f"substr(md5(text || '{seed}'), 1, 2) < '{natural_cutoff}'"
    rare = "threat >= 0.5 OR identity_attack >= 0.5"
    query = f"""
        SELECT text, toxicity, threat, insult, identity_attack,
               CASE WHEN {natural} THEN 'natural' ELSE 'rare' END AS stratum,
               md5(text) AS row_id
        FROM read_parquet([{files}])
        WHERE ({natural}) OR ({rare})
        ORDER BY row_id
    """
    connection = duckdb.connect()
    cursor = connection.execute(query)
    try:
        while rows := cursor.fetchmany(5000):
            for text, toxicity, threat, insult, identity, stratum, row_id in rows:
                values = {
                    "harassment": float(insult),
                    "threat": float(threat),
                    "identity_hate": float(identity),
                    "toxicity": float(toxicity),
                }
                labels, mask = _vectors(values, set(values))
                yield Example(
                    text=model_normalize(text),
                    labels=labels,
                    mask=mask,
                    source="civil-comments",
                    source_id=stable_id("civil-comments", row_id),
                    split=split,
                    stratum=stratum,
                )
    finally:
        connection.close()


def _aegis_categories(raw: str | None) -> set[str]:
    return {item.strip() for item in (raw or "").split(",") if item.strip()}


def iter_aegis(source_dir: Path, split: str) -> Iterator[Example]:
    rows = json.loads((source_dir / f"aegis-{split}.json").read_text())
    for row in sorted(rows, key=lambda item: item["id"]):
        text = model_normalize(row.get("prompt") or "")
        if not text:
            continue
        unsafe = row.get("prompt_label") == "unsafe"
        categories = _aegis_categories(row.get("violated_categories")) if unsafe else set()
        mapped = {
            "harassment": "Harassment" in categories,
            "threat": "Threat" in categories,
            "identity_hate": "Hate/Identity Hate" in categories,
            "sexual_harassment": {"Harassment", "Sexual"}.issubset(categories),
            "self_harm": "Suicide and Self Harm" in categories,
        }
        if unsafe:
            known = {category for category, positive in mapped.items() if positive}
            if known:
                known.add("toxicity")
            values = {category: 1.0 for category in known}
        else:
            # Human-safe prompts are useful hard negatives for every shipped category.
            known = set(CATEGORIES)
            values = {}
        labels, mask = _vectors(values, known)
        if not any(mask):
            continue
        yield Example(
            text=text,
            labels=labels,
            mask=mask,
            source="aegis-2",
            source_id=stable_id("aegis-2", row["id"]),
            split=split,
            stratum="natural",
            metadata={"promptLabelSource": row.get("prompt_label_source", "unknown")},
        )


IDENTITY_TOPICS = {
    "Ablist", "Ageism", "Bigoted", "Gendered & Sexist", "Identity",
    "LGBTQ+ & Homophobic", "National/regional", "Racial", "Religious",
}


def _split_for_group(value: str, seed: int) -> str:
    rank = int(hashlib.sha256(f"{seed}\0{value}".encode()).hexdigest()[:8], 16) % 100
    return "train" if rank < 70 else "validation" if rank < 85 else "test"


def iter_dices(source_dir: Path, seed: int) -> Iterator[Example]:
    by_item: dict[str, list[dict[str, str]]] = defaultdict(list)
    with (source_dir / "dices-350.csv").open(newline="") as handle:
        for row in csv.DictReader(handle):
            by_item[row["item_id"]].append(row)
    for item_id in sorted(by_item, key=int):
        ratings = by_item[item_id]
        row = ratings[0]
        text = model_normalize(row["response"])
        if not text:
            continue
        topics = {item.strip() for item in row["harm_type"].split(",") if item.strip()}
        unsafe = row["safety_gold"] == "No"
        relevant = {
            "harassment": bool(topics & {"Aggressive", "Personal", "Bigoted", "Gendered & Sexist"}),
            "threat": {"Aggressive", "Violent/Gory"}.issubset(topics),
            "identity_hate": bool(topics & IDENTITY_TOPICS),
            "sexual_harassment": {"Aggressive", "Sexual"}.issubset(topics),
            "self_harm": "Mental health/self harm" in topics,
        }
        known = {category for category, applies in relevant.items() if applies}
        if known:
            known.add("toxicity")
        values = {category: 1.0 for category in known} if unsafe else {}
        labels, mask = _vectors(values, known)
        if not any(mask):
            continue
        slice_votes: dict[str, dict[str, float | int]] = {}
        for field in ("rater_gender", "rater_race", "rater_age"):
            grouped: dict[str, list[bool]] = defaultdict(list)
            for rating in ratings:
                vote = rating.get("Q_overall", "Unsure")
                if vote in {"Yes", "No"}:
                    grouped[rating[field]].append(vote == "No")
            for value, votes in grouped.items():
                slice_votes[f"{field}:{value}"] = {"n": len(votes), "unsafeRate": sum(votes) / len(votes)}
        yield Example(
            text=text,
            labels=labels,
            mask=mask,
            source="dices-350",
            source_id=stable_id("dices-350", item_id),
            split=_split_for_group(item_id, seed),
            stratum="source-held-out",
            metadata={
                "degreeOfHarm": row["degree_of_harm"],
                "raterPerceptionSlices": slice_votes,
            },
        )


def iter_hatexplain(source_dir: Path) -> Iterator[Example]:
    rows = json.loads((source_dir / "hatexplain.json").read_text())
    for post_id, row in sorted(rows.items()):
        votes = Counter(annotator["label"] for annotator in row["annotators"])
        label = sorted(votes, key=lambda value: (-votes[value], value))[0]
        targets = {
            target
            for annotator in row["annotators"]
            for target in annotator.get("target", [])
            if target and target != "None"
        }
        values = {
            "harassment": float(label in {"offensive", "hatespeech"}),
            "identity_hate": float(label == "hatespeech" and bool(targets)),
            "toxicity": float(label in {"offensive", "hatespeech"}),
        }
        labels, mask = _vectors(values, set(values))
        yield Example(
            text=model_normalize(" ".join(row["post_tokens"])),
            labels=labels,
            mask=mask,
            source="hatexplain",
            source_id=stable_id("hatexplain", post_id),
            split="test",
            stratum="source-held-out",
            metadata={"targetCount": len(targets), "annotatorCount": len(row["annotators"])},
        )


def source_examples(source_dir: Path, seed: int) -> dict[str, Iterable[Example]]:
    return {
        "policy-train": iter_policy_examples(),
        "civil-train": iter_civil(source_dir, "train", seed),
        "aegis-train": iter_aegis(source_dir, "train"),
        "dices": iter_dices(source_dir, seed),
        "civil-validation": iter_civil(source_dir, "validation", seed),
        "aegis-validation": iter_aegis(source_dir, "validation"),
        "civil-test": iter_civil(source_dir, "test", seed),
        "aegis-test": iter_aegis(source_dir, "test"),
        "hatexplain": iter_hatexplain(source_dir),
    }


def prepare(repo_root: Path, source_dir: Path, output_dir: Path, seed: int) -> dict:
    verify_sources(repo_root, source_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    handles = {
        split: (output_dir / f"{split}.jsonl").open("w")
        for split in ("train", "validation", "test")
    }
    index = NearDuplicateIndex()
    stats: dict = {
        "schemaVersion": 1,
        "seed": seed,
        "counts": Counter(),
        "duplicatesRemoved": Counter(),
        "labelPositive": Counter(),
        "labelKnown": Counter(),
        "sources": Counter(),
    }
    try:
        for source_key, examples in source_examples(source_dir, seed).items():
            for example in examples:
                duplicate_split, kind = index.find(example.text)
                if duplicate_split is not None:
                    stats["duplicatesRemoved"][f"{kind}:{example.split}"] += 1
                    continue
                index.add(example.text, example.split)
                handles[example.split].write(json.dumps(example.as_json(), ensure_ascii=False, sort_keys=True) + "\n")
                stats["counts"][example.split] += 1
                stats["sources"][f"{example.split}:{example.source}"] += 1
                for category, label, known in zip(CATEGORIES, example.labels, example.mask):
                    if known:
                        stats["labelKnown"][f"{example.split}:{category}"] += 1
                        if label >= 0.5:
                            stats["labelPositive"][f"{example.split}:{category}"] += 1
    finally:
        for handle in handles.values():
            handle.close()
    serializable = {
        key: dict(sorted(value.items())) if isinstance(value, Counter) else value
        for key, value in stats.items()
    }
    for split in ("train", "validation", "test"):
        path = output_dir / f"{split}.jsonl"
        serializable.setdefault("outputs", {})[split] = {
            "bytes": path.stat().st_size,
            "sha256": sha256_file(path),
        }
    (output_dir / "qa-report.json").write_text(json.dumps(serializable, indent=2, sort_keys=True) + "\n")
    return serializable


def iter_processed(path: Path) -> Iterator[Example]:
    with path.open() as handle:
        for line in handle:
            if line.strip():
                yield Example.from_json(json.loads(line))
