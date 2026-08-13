import unittest

import numpy as np

from winnow_ml.metrics import calibration_error, threshold_metrics, tune_category_threshold


class MetricsTest(unittest.TestCase):
    def test_threshold_metrics_report_confusion_counts(self) -> None:
        result = threshold_metrics(np.array([1, 1, 0, 0]), np.array([.9, .4, .8, .1]), .5)
        self.assertEqual((result["tp"], result["fp"], result["tn"], result["fn"]), (1, 1, 1, 1))
        self.assertEqual(result["f1"], .5)

    def test_calibration_error_is_zero_for_matching_bins(self) -> None:
        self.assertAlmostEqual(calibration_error(np.array([0., 1.]), np.array([0., 1.]), 2), 0.)

    def test_category_threshold_tuning_uses_supplied_runtime_probabilities(self) -> None:
        target = np.array([1, 1, 1, 0, 0, 0], dtype=float)
        scores = np.array([.9, .8, .7, .75, .1, .05], dtype=float)
        result = tune_category_threshold(target, scores, target_precision=.75, max_fpr=.5, minimum_positives=1)
        self.assertEqual(result["status"], "target-met")
        self.assertEqual(result["threshold"], .7)
        self.assertEqual(result["precision"], .75)
        self.assertEqual(result["recall"], 1.0)


if __name__ == "__main__":
    unittest.main()
