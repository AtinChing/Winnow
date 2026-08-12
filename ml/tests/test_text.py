import unittest

from winnow_ml.text import NearDuplicateIndex, fnv1a32, hashed_features, leakage_normalize, model_normalize


class TextTest(unittest.TestCase):
    def test_normalization_redacts_urls_users_and_invisible_characters(self) -> None:
        self.assertEqual(model_normalize("Hi\u200b @person HTTPS://EXAMPLE.COM/a"), "hi <user> <url>")

    def test_leakage_normalization_folds_spacing_accents_and_repeats(self) -> None:
        self.assertEqual(leakage_normalize("Héyyy!!!"), "heyy")

    def test_near_duplicate_index_detects_small_edits(self) -> None:
        index = NearDuplicateIndex()
        index.add("this is the same repeated message for everyone", "train")
        split, kind = index.find("this is the same repeated message for everybody")
        self.assertEqual((split, kind), ("train", "near"))

    def test_hash_is_stable_and_features_are_normalized(self) -> None:
        self.assertEqual(fnv1a32("w1:hello"), 726439779)
        indices, values = hashed_features("hello hello", 1024)
        self.assertEqual(indices, sorted(indices))
        self.assertAlmostEqual(sum(value * value for value in values), 1.0)


if __name__ == "__main__":
    unittest.main()
