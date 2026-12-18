"""Train a small tree ensemble on synthetic mixtures and export its whole decision path."""

from pathlib import Path
import json, subprocess
import numpy as np
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.metrics import precision_recall_fscore_support
from mix import HERE


def features(split):
    files = json.loads((HERE / (split + ".json")).read_text("utf8"))
    paths = [str(HERE / f["file"]) for f in files]
    subprocess.run(["node", "lab/features.mjs", *paths], check=True)
    x = []
    y = []
    for path in paths:
        label = np.fromfile(path + ".y", dtype=np.uint8)
        m = np.fromfile(path + ".matrix", dtype="<f4").reshape(len(label), -1)
        assert np.isfinite(m).all()
        x.append(m)
        y.append(label)
    return np.vstack(x), np.concatenate(y)


def export(clf):
    trees = []
    for learner in clf.estimators_.ravel():
        t = learner.tree_
        trees.append(
            [
                [
                    int(t.feature[i]),
                    round(float(t.threshold[i]), 9),
                    int(t.children_left[i]),
                    int(t.children_right[i]),
                    round(float(t.value[i, 0, 0] * clf.learning_rate), 9),
                ]
                for i in range(t.node_count)
            ]
        )
    init = clf.init_.class_prior_
    return {"name": "Reed-48", "bias": float(np.log(init[1] / init[0])), "trees": trees}


def evaluate(y, p):
    prec, rec, f1, _ = precision_recall_fscore_support(
        y, p, average="binary", zero_division=0
    )
    return dict(precision=float(prec), recall=float(rec), f1=float(f1))


if __name__ == "__main__":
    x, y = features("train")
    u, v = features("test")
    print("Train", x.shape, "Test", u.shape, flush=True)
    clf = GradientBoostingClassifier(
        n_estimators=48,
        min_samples_leaf=31,
        max_depth=3,
        learning_rate=0.132,
        subsample=0.84,
        random_state=741,
    )
    clf.fit(x, y)
    out = Path("src/model.json")
    out.write_text(json.dumps(export(clf), separators=(",", ":")), "utf8")
    # Tune simple scalar thresholds strictly on the training set.
    cutoff = max(range(-50, -9), key=lambda t: evaluate(y, x[:, 0] >= t)["f1"])
    rel = max(range(-32, 0), key=lambda t: evaluate(y, x[:, 23] >= t)["f1"])
    report = {
        "train_frames": len(y),
        "test_frames": len(v),
        "positive_frames": int(v.sum()),
        "fixed_db": {"threshold": cutoff, **evaluate(v, u[:, 0] >= cutoff)},
        "relative_db": {"threshold": rel, **evaluate(v, u[:, 23] >= rel)},
        "tree": evaluate(v, clf.predict(u)),
    }
    print(report, flush=True)
    Path("lab/frames.json").write_text(json.dumps(report, indent=2), "utf8")
    clf.predict_proba(u)[:, 1].astype("<f4").tofile(HERE / "test.proba")
