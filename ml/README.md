# Winnow ML development

The extension ships a learned model but never ships training data or Python. Raw public data is downloaded only by an explicit developer command and remains ignored outside version control.

The reproducible workflow will be:

1. `python3.12 -m venv .venv && .venv/bin/pip install -r ml/requirements-lock.txt`
2. `.venv/bin/python ml/scripts/download_data.py --cache /path/to/cache`
3. `.venv/bin/python ml/scripts/prepare_data.py --cache /path/to/cache`
4. run both `.venv/bin/python ml/scripts/train.py --experiment … --cache /path/to/cache` validation trials;
5. compare validation and explicitly selection-biased challenge reports and record the frozen winner in `ml/config/experiments.json`;
6. run `.venv/bin/python ml/scripts/finalize_model.py --experiment hash-32k-char5 --version … --cache /path/to/cache --confirm-final-heldout` exactly once on a fresh branch to write the final report and browser artifact;
7. if release review requires a threshold correction, run `retune_release_threshold.py` against post-quantization validation probabilities; the script records that weights/candidate selection are unchanged and only mechanically refreshes final metrics after validation freeze;
8. run Python and bundled-JavaScript benchmarks, then `npm run verify:ml`.

Commands do not run during `npm install` or extension builds. See [the RFC](../docs/ml/RFC.md), [annotation guidelines](../docs/ml/ANNOTATION_GUIDELINES.md), [data card](../docs/ml/DATA_CARD.md), and [model card](../docs/ml/MODEL_CARD.md) for governance, metrics, and limitations.
