from mix import HERE
from train import export
from sklearn.ensemble import GradientBoostingClassifier
import numpy as np
import json
from pathlib import Path
from subprocess import run

run(["node", "lab/noisy.mjs"], check=True)
x, y = [], []
for rec in json.loads((HERE / "noisy.json").read_text("utf8")):
    p = HERE / rec["file"]
    v = np.fromfile(str(p) + ".y", dtype=np.uint8)
    m = np.fromfile(str(p) + ".n2", dtype="<f4").reshape(len(v), -1)
    x.append(m)
    y.append(v)
x = np.vstack(x)
y = np.concatenate(y)
print("Recovery training", x.shape, y.mean(), flush=True)
clf = GradientBoostingClassifier(
    n_estimators=72,
    min_samples_leaf=52,
    max_depth=4,
    learning_rate=0.097,
    subsample=0.7,
    random_state=703,
)
clf.fit(x, y)
tree = export(clf)
tree.update(name="Reed-72", frames=len(y))
Path("src/rescue.json").write_text(json.dumps(tree, separators=(",", ":")), "utf8")
print("Wrote", len(tree["trees"]), "trees", flush=True)
