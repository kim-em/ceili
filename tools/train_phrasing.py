"""Train the optional timing estimate. Run in a local corpus directory.

data.npz contains y (rhythm labels) and z (measure().features) in row
order. notes/<row>.json holds transcribe(...).notes from the first minute
at 8 kHz. Pass the training row count to exclude a trailing holdout set.
Only the resulting coefficients in phrasing.json ship with the site.
"""
import json
from pathlib import Path
import subprocess
import sys

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler


def fit(x, y):
    scaler = StandardScaler().fit(x)
    model = LogisticRegression(C=0.1, class_weight="balanced", max_iter=600)
    model.fit(scaler.transform(x), y)
    weights = model.coef_ / scaler.scale_
    return dict(weights=weights.round(10).tolist(),
                bias=(model.intercept_ - weights @ scaler.mean_).round(10).tolist(),
                labels=model.classes_.tolist())


if __name__ == "__main__":
    data = np.load("data.npz")
    n = int(sys.argv[1])
    assert 0 < n <= len(data["y"])
    module = Path(__file__).resolve().parents[1] / "docs" / "phrasing.mjs"
    script = """
      import {phrasing, articulation} from MODULE;
      import fs from 'node:fs';
      const beats = JSON.parse(fs.readFileSync(0));
      console.log(JSON.stringify(beats.map((beat, i) => {
        const notes = JSON.parse(fs.readFileSync('notes/'+i+'.json'));
        return phrasing(notes, beat).concat(articulation(notes));
      })));
    """.replace("MODULE", json.dumps(module.as_uri()))
    rows = subprocess.check_output(["node", "--input-type=module", "-e", script],
                                   input=json.dumps((data["z"][:n, 0]/100).tolist()).encode())
    params = fit(np.array(json.loads(rows)), data["y"][:n])
    Path("phrasing.json").write_text(json.dumps(params, separators=(",", ":")))
