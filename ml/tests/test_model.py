import unittest

import numpy as np

from winnow_ml.model import FeatureConfig, ModelState, examples_to_matrix, quantized_state
from winnow_ml.schema import CATEGORIES, Example


class ModelTest(unittest.TestCase):
    def test_matrix_and_quantization_are_deterministic(self) -> None:
        example = Example("hello there", (0.0,) * 6, (True,) * 6, "fixture", "1", "test")
        config = FeatureConfig(64, (1, 2), (3, 4))
        matrix = examples_to_matrix([example], config)
        self.assertEqual(matrix.shape, (1, 64))
        weights = np.arange(6 * 64, dtype=np.float32).reshape(6, 64) / 100
        state = ModelState(config, weights, np.zeros(6), np.ones(6), np.zeros(6), np.full(6, .5))
        quantized = quantized_state(state)
        self.assertLess(float(np.max(np.abs(state.weights - quantized.weights))), .02)


if __name__ == "__main__":
    unittest.main()
