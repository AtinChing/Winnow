#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "ml"))

from winnow_ml.data import prepare


def main() -> None:
    parser = argparse.ArgumentParser(description="Normalize, map, deduplicate, and split Winnow ML data")
    parser.add_argument("--cache", type=Path, default=REPO_ROOT / ".ml-cache")
    parser.add_argument("--seed", type=int, default=20260812)
    args = parser.parse_args()
    report = prepare(REPO_ROOT, args.cache / "sources", args.cache / "processed", args.seed)
    print(json.dumps(report, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
