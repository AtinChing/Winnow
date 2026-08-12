import unittest

import numpy as np

from winnow_ml.metrics import calibration_error, threshold_metrics


class MetricsTest(unittest.TestCase):
    def test_threshold_metrics_report_confusion_counts(self) -> None:
        result = threshold_metrics(np.array([1, 1, 0, 0]), np.array([.9, .4, .8, .1]), .5)
        self.assertEqual((result["tp"], result["fp"], result["tn"], result["fn"]), (1, 1, 1, 1))
        self.assertEqual(result["f1"], .5)

    def test_calibration_error_is_zero_for_matching_bins(self) -> None:
        self.assertAlmostEqual(calibration_error(np.array([0., 1.]), np.array([0., 1.]), 2), 0.)


if __name__ == "__main__":
    unittest.main()
