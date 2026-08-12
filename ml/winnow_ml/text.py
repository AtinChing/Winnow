from __future__ import annotations

import hashlib
import math
import re
import unicodedata
from collections import Counter

URL_RE = re.compile(r"(?:https?://|www\.)\S+", re.IGNORECASE)
USER_RE = re.compile(r"(?<!\w)@[\w.-]+", re.UNICODE)
SPACE_RE = re.compile(r"\s+")
TOKEN_RE = re.compile(r"<url>|<user>|[\w]+(?:['’][\w]+)?|[^\w\s]", re.UNICODE)
LEAKAGE_RE = re.compile(r"[^a-z0-9<>]+")


def model_normalize(text: str, max_characters: int = 1000) -> str:
    value = unicodedata.normalize("NFKC", text[:max_characters])
    value = "".join(char for char in value if unicodedata.category(char) != "Cf")
    value = URL_RE.sub(" <url> ", value)
    value = USER_RE.sub(" <user> ", value)
    return SPACE_RE.sub(" ", value).strip().lower()


def tokens(text: str) -> list[str]:
    return TOKEN_RE.findall(model_normalize(text))


def leakage_normalize(text: str) -> str:
    value = unicodedata.normalize("NFKD", model_normalize(text))
    value = "".join(char for char in value if not unicodedata.combining(char))
    value = value.encode("ascii", "ignore").decode("ascii")
    value = re.sub(r"(.)\1{2,}", r"\1\1", value)
    return LEAKAGE_RE.sub("", value)


def stable_id(namespace: str, raw_id: str) -> str:
    return hashlib.sha256(f"{namespace}\0{raw_id}".encode()).hexdigest()[:20]


def exact_fingerprint(text: str) -> str:
    return hashlib.sha256(leakage_normalize(text).encode()).hexdigest()


def _shingles(text: str) -> set[str]:
    values = tokens(text)
    if len(values) < 3:
        return {" ".join(values)} if values else {leakage_normalize(text)}
    return {" ".join(values[index : index + 3]) for index in range(len(values) - 2)}


def simhash64(text: str) -> int:
    vector = [0] * 64
    for shingle in _shingles(text):
        digest = hashlib.blake2b(shingle.encode(), digest_size=8, person=b"winnowml").digest()
        bits = int.from_bytes(digest, "little")
        for index in range(64):
            vector[index] += 1 if bits & (1 << index) else -1
    result = 0
    for index, value in enumerate(vector):
        if value >= 0:
            result |= 1 << index
    return result


def hamming_distance(left: int, right: int) -> int:
    return (left ^ right).bit_count()


class NearDuplicateIndex:
    """Exact + banded MinHash index over token trigrams used to prevent leakage."""

    def __init__(self, minimum_matching_hashes: int = 4) -> None:
        self.minimum_matching_hashes = minimum_matching_hashes
        self.exact: dict[str, str] = {}
        self.bands: dict[tuple[int, int, int], list[tuple[tuple[int, ...], str]]] = {}

    @staticmethod
    def signature(text: str) -> tuple[int, ...]:
        shingles = _shingles(text)
        base_hashes = [
            int.from_bytes(
                hashlib.blake2b(shingle.encode(), digest_size=8, person=b"winnowml").digest(),
                "little",
            )
            for shingle in shingles
        ]
        multipliers = (
            0x9E3779B185EBCA87,
            0xC2B2AE3D27D4EB4F,
            0x165667B19E3779F9,
            0x85EBCA77C2B2AE63,
            0x27D4EB2F165667C5,
            0x94D049BB133111EB,
            0xBF58476D1CE4E5B9,
            0xD6E8FEB86659FD93,
        )
        return tuple(
            min(((value * multiplier + seed * 0x9E3779B9) & 0xFFFFFFFFFFFFFFFF) for value in base_hashes)
            for seed, multiplier in enumerate(multipliers)
        )

    def find(self, text: str) -> tuple[str | None, str]:
        exact = exact_fingerprint(text)
        if exact in self.exact:
            return self.exact[exact], "exact"
        signature = self.signature(text)
        candidates: dict[tuple[tuple[int, ...], str], None] = {}
        for band in range(4):
            key = (band, signature[band * 2], signature[band * 2 + 1])
            for candidate in self.bands.get(key, ()):
                candidates[candidate] = None
        for candidate, split in candidates:
            if sum(left == right for left, right in zip(signature, candidate)) >= self.minimum_matching_hashes:
                return split, "near"
        return None, "unique"

    def add(self, text: str, split: str) -> None:
        exact = exact_fingerprint(text)
        signature = self.signature(text)
        self.exact[exact] = split
        for band in range(4):
            key = (band, signature[band * 2], signature[band * 2 + 1])
            self.bands.setdefault(key, []).append((signature, split))


def feature_terms(text: str, word_ngrams: tuple[int, ...], char_ngrams: tuple[int, ...]) -> Counter[str]:
    normalized = model_normalize(text)
    words = TOKEN_RE.findall(normalized)
    counts: Counter[str] = Counter()
    for width in word_ngrams:
        for index in range(len(words) - width + 1):
            counts[f"w{width}:" + "\x1f".join(words[index : index + width])] += 1
    char_text = "^" + normalized + "$"
    for width in char_ngrams:
        for index in range(len(char_text) - width + 1):
            counts[f"c{width}:" + char_text[index : index + width]] += 1
    return counts


def fnv1a32(value: str) -> int:
    result = 0x811C9DC5
    for byte in value.encode("utf-8"):
        result ^= byte
        result = (result * 0x01000193) & 0xFFFFFFFF
    return result


def hashed_features(
    text: str,
    dimension: int,
    word_ngrams: tuple[int, ...] = (1, 2),
    char_ngrams: tuple[int, ...] = (3, 4, 5),
) -> tuple[list[int], list[float]]:
    if dimension <= 0 or dimension & (dimension - 1):
        raise ValueError("feature dimension must be a positive power of two")
    accumulated: dict[int, float] = {}
    for term, count in feature_terms(text, word_ngrams, char_ngrams).items():
        hashed = fnv1a32(term)
        index = hashed & (dimension - 1)
        sign = -1.0 if hashed & 0x80000000 else 1.0
        accumulated[index] = accumulated.get(index, 0.0) + sign * (1.0 + math.log(count))
    norm = math.sqrt(sum(value * value for value in accumulated.values())) or 1.0
    indices = sorted(accumulated)
    return indices, [accumulated[index] / norm for index in indices]
