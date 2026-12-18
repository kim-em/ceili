"""Fit the optional MERT + rhythm classifier from local, aligned feature rows.

Run with Python 3.11 and scikit-learn 1.9.0. The private NPZ contains
audio (N x 768 pooled quantised block-five activations), rhythm (N x 51
measure().features in the same order), labels (N strings) and synthetic
(N booleans). Fit only on training rows for each validation fold.
"""
import json
import sys
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler


def fit(audio, rhythm, labels, synthetic):
    count = len(labels)
    if audio.shape != (count, 768) or rhythm.shape != (count, 51):
        raise ValueError("Expected 768 audio and 51 rhythm features per label")
    if synthetic.shape != (count,) or synthetic.dtype != bool:
        raise ValueError("Expected one synthetic flag per row")
    if set(labels) != {"Reel", "Jig", "Polka", "Slide", "Hornpipe"}:
        raise ValueError("Expected all five supported rhythms")

    raw = np.column_stack((audio, rhythm))
    weight = np.where(synthetic, 0.15, 1.0)
    scale = StandardScaler().fit(raw, sample_weight=weight)
    # Give tempo and compound subdivision additional weight as in train.py.
    multiplier = np.ones(raw.shape[1])
    multiplier[768:] = 1.5
    multiplier[[768, -1]] *= 3

    classes, index = np.unique(labels, return_inverse=True)
    totals = np.bincount(index, weights=weight)
    weight = weight * weight.sum() / len(classes) / totals[index]
    classifier = LogisticRegression(C=0.02, max_iter=600).fit(
        scale.transform(raw) * multiplier, labels, sample_weight=weight
    )
    weights = classifier.coef_ * multiplier / scale.scale_
    bias = classifier.intercept_ - weights @ scale.mean_
    return dict(weights=weights.round(10).tolist(), bias=bias.round(10).tolist(),
                labels=classes.tolist())


if __name__ == "__main__":
    with np.load(sys.argv[1], allow_pickle=False) as arrays:
        head = fit(**arrays)
    Path(sys.argv[2]).write_text(json.dumps(head, separators=(",", ":"), allow_nan=False))
