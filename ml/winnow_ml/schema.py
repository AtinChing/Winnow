from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any

CATEGORIES = (
    "harassment",
    "threat",
    "identity_hate",
    "sexual_harassment",
    "self_harm",
    "toxicity",
)


@dataclass(frozen=True)
class Example:
    text: str
    labels: tuple[float, ...]
    mask: tuple[bool, ...]
    source: str
    source_id: str
    split: str
    stratum: str = "natural"
    metadata: dict[str, Any] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if len(self.labels) != len(CATEGORIES) or len(self.mask) != len(CATEGORIES):
            raise ValueError("label and mask vectors must match CATEGORIES")
        if not self.text.strip():
            raise ValueError("example text must not be empty")
        if self.split not in {"train", "validation", "test", "challenge"}:
            raise ValueError(f"unsupported split: {self.split}")
        if any(not 0.0 <= value <= 1.0 for value in self.labels):
            raise ValueError("labels must be probabilities in [0, 1]")

    def as_json(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_json(cls, value: dict[str, Any]) -> "Example":
        return cls(
            text=value["text"],
            labels=tuple(float(item) for item in value["labels"]),
            mask=tuple(bool(item) for item in value["mask"]),
            source=value["source"],
            source_id=value["source_id"],
            split=value["split"],
            stratum=value.get("stratum", "natural"),
            metadata=value.get("metadata", {}),
        )
