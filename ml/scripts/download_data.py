#!/usr/bin/env python3
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "ml"))


def digest(path: Path) -> str:
    result = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            result.update(chunk)
    return result.hexdigest()


def download(url: str, target: Path) -> None:
    partial = target.with_suffix(target.suffix + ".partial")
    offset = partial.stat().st_size if partial.exists() else 0
    request = urllib.request.Request(url, headers={"User-Agent": "Winnow-ML-data-prep/1"})
    if offset:
        request.add_header("Range", f"bytes={offset}-")
    with urllib.request.urlopen(request) as response:
        resumed = offset and response.status == 206
        mode = "ab" if resumed else "wb"
        with partial.open(mode) as output:
            while chunk := response.read(1024 * 1024):
                output.write(chunk)
    os.replace(partial, target)


def main() -> None:
    parser = argparse.ArgumentParser(description="Explicitly download pinned Winnow ML sources")
    parser.add_argument("--cache", type=Path, default=REPO_ROOT / ".ml-cache")
    parser.add_argument("--source", action="append", help="download only the named source (repeatable)")
    args = parser.parse_args()
    source_dir = args.cache / "sources"
    source_dir.mkdir(parents=True, exist_ok=True)
    manifest = json.loads((REPO_ROOT / "ml/config/datasets.json").read_text())
    selected = set(args.source or ())
    for source in manifest["sources"]:
        if selected and source["id"] not in selected:
            continue
        for expected in source["files"]:
            target = source_dir / expected["name"]
            if target.exists() and target.stat().st_size == expected["bytes"] and digest(target) == expected["sha256"]:
                print(f"verified {target.name}")
                continue
            print(f"downloading {source['id']}:{target.name}")
            download(expected["url"], target)
            actual = {"bytes": target.stat().st_size, "sha256": digest(target)}
            if actual != {"bytes": expected["bytes"], "sha256": expected["sha256"]}:
                target.unlink(missing_ok=True)
                raise SystemExit(f"integrity failure for {target.name}: {actual}")
    print(f"sources ready in {source_dir}")


if __name__ == "__main__":
    main()
