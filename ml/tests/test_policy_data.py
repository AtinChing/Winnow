import json
import unittest
from pathlib import Path

from winnow_ml.policy_data import iter_policy_examples
from winnow_ml.text import exact_fingerprint


class PolicyDataTest(unittest.TestCase):
    def test_policy_data_has_category_coverage_without_challenge_leakage(self) -> None:
        examples = list(iter_policy_examples())
        challenge = Path(__file__).resolve().parents[1] / "fixtures/challenge.jsonl"
        challenge_hashes = {exact_fingerprint(json.loads(line)["text"]) for line in challenge.read_text().splitlines() if line}
        self.assertGreaterEqual(len(examples), 200)
        self.assertFalse({exact_fingerprint(example.text) for example in examples} & challenge_hashes)
        for index in range(6):
            self.assertTrue(any(example.labels[index] >= .5 for example in examples))
        self.assertGreaterEqual(sum(not any(example.labels) for example in examples), 20)


if __name__ == "__main__":
    unittest.main()
