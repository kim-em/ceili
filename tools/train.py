"""From the repository root run uv run tools/train.py "/path/to/Matt Cunningham"."""
# /// script
# dependencies = ["scikit-learn>=1.10"]
# ///
import csv
import json
from pathlib import Path
import re
import subprocess
import sys

from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report
from sklearn.model_selection import GroupKFold, cross_val_predict
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import FunctionTransformer, StandardScaler


def key(album, title):
    return album, re.sub(r"\W", "", title.lower())


def emphasize(features):
    # Preserve the influence of pulse length and compound subdivision
    # alongside 48 correlated samples of the autocorrelation curve.
    features[:, [0, -1]] *= 3
    return features


def train(directory):
    with open("app/src/main/assets/tracks.csv") as source:
        index = {key(r["album"], r["title"]): r for r in csv.DictReader(source)}
    paths, labels, volumes = [], [], []
    aliases = {"Honrpipes": "Hornpipe", "Single Reel": "Reel", "Single/Double Jigs": "Jig"}
    for path in sorted(directory.rglob("*.webm")) + sorted(directory.rglob("*.m4a")):
        title = re.sub(r"^\d+ - ", "", path.stem)
        row = index[key(path.parent.name, title)]
        kind = row["tune_type"]
        label = aliases.get(kind, kind.removesuffix("s"))
        if label in {"Reel", "Jig", "Polka", "Hornpipe", "Slide"}:
            paths.append(str(path))
            labels.append(label)
            volumes.append(row["vol"])

    result = subprocess.run(
        ["node", "tools/features.mjs"], input="\n".join(paths), text=True,
        stdout=subprocess.PIPE, check=True,
    )
    features = [json.loads(line) for line in result.stdout.splitlines()]
    pipeline = make_pipeline(
        StandardScaler(), FunctionTransformer(emphasize),
        LogisticRegression(alpha=50, class_weight="balanced", max_iter=1000),
    )
    predictions = cross_val_predict(
        pipeline, features, labels, groups=volumes, cv=GroupKFold(7)
    )
    print(classification_report(labels, predictions, digits=4))
    scale, _, model = pipeline.fit(features, labels)
    weights = emphasize(model.coef_ / scale.scale_)
    output = dict(labels=list(model.classes_), weights=weights.tolist(),
                  bias=(model.intercept_ - weights @ scale.mean_).tolist())
    Path("docs/model.json").write_text(json.dumps(output, separators=(",", ":")))


if __name__ == "__main__":
    train(Path(sys.argv[1]))
