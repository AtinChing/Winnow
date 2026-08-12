# Winnow ML development

The extension ships a learned model but never ships training data or Python. Raw public data is downloaded only by an explicit developer command and remains ignored outside version control.

The reproducible workflow will be:

1. `python3.12 -m venv .venv && .venv/bin/pip install -r ml/requirements-lock.txt`
2. `.venv/bin/python ml/scripts/download_data.py --cache /path/to/cache`
3. `.venv/bin/python ml/scripts/prepare_data.py --cache /path/to/cache`
4. `.venv/bin/python ml/scripts/train.py --experiment hash-16k-baseline --cache /path/to/cache`
5. run the second experiment, compare validation reports, freeze the winner, and evaluate held-out data once;
6. `.venv/bin/python ml/scripts/export_model.py ...` to regenerate the checked-in TypeScript artifact and integrity metadata.

Commands do not run during `npm install` or extension builds. See [the RFC](../docs/ml/RFC.md), [annotation guidelines](../docs/ml/ANNOTATION_GUIDELINES.md), and the generated data/model cards for governance and limitations.
