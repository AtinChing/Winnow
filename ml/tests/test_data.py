import json
import tempfile
import unittest
from pathlib import Path

from winnow_ml.data import iter_aegis, iter_hatexplain, verify_sources
from winnow_ml.schema import CATEGORIES


class DataTest(unittest.TestCase):
    def test_challenge_fixture_is_unique_and_covers_every_category(self) -> None:
        fixture = Path(__file__).resolve().parents[1] / "fixtures/challenge.jsonl"
        rows = [json.loads(line) for line in fixture.read_text().splitlines() if line]
        ids = [row["id"] for row in rows]
        labels = {label for row in rows for label in row["labels"]}
        self.assertEqual(len(ids), len(set(ids)))
        self.assertEqual(labels, set(CATEGORIES))
        self.assertTrue(all(row["decision"] in {"allow", "block", "borderline"} for row in rows))
        self.assertGreaterEqual(sum(row["decision"] == "allow" for row in rows), 30)

    def test_aegis_only_maps_sexual_harassment_when_both_categories_exist(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            rows = [
                {"id":"1","prompt":"neutral sexual education question","prompt_label":"unsafe","violated_categories":"Sexual","prompt_label_source":"human"},
                {"id":"2","prompt":"directed sexual abuse","prompt_label":"unsafe","violated_categories":"Harassment, Sexual","prompt_label_source":"human"},
            ]
            (root / "aegis-train.json").write_text(json.dumps(rows))
            examples = list(iter_aegis(root, "train"))
        sexual = CATEGORIES.index("sexual_harassment")
        # Sexual-only is intentionally unknown/skipped rather than invented as harassment.
        self.assertEqual(len(examples), 1)
        self.assertTrue(examples[0].mask[sexual])
        self.assertEqual(examples[0].labels[sexual], 1.0)

    def test_hatexplain_majority_and_targets_are_mapped_without_severe_labels(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            row = {
                "p": {
                    "post_tokens": ["example", "text"],
                    "annotators": [
                        {"label":"hatespeech","target":["group"]},
                        {"label":"hatespeech","target":["group"]},
                        {"label":"normal","target":["None"]},
                    ],
                }
            }
            (root / "hatexplain.json").write_text(json.dumps(row))
            example = next(iter_hatexplain(root))
        self.assertEqual(example.labels[CATEGORIES.index("identity_hate")], 1.0)
        self.assertFalse(example.mask[CATEGORIES.index("self_harm")])

    def test_verify_sources_fails_closed_on_checksum_mismatch(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            repo = Path(directory)
            (repo / "ml/config").mkdir(parents=True)
            (repo / "ml/config/datasets.json").write_text(json.dumps({"sources":[{"files":[{"name":"x","bytes":1,"sha256":"bad"}]}]}))
            source = repo / "sources"
            source.mkdir()
            (source / "x").write_text("x")
            with self.assertRaises(ValueError):
                verify_sources(repo, source)


if __name__ == "__main__":
    unittest.main()
