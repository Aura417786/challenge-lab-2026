"""Fit a word-listening pointer without a language model or token identity.

Use 16 development readers to fit and 8 different readers to set a threshold
on the *maximum* score per unchanged line. The training variants exclude both
designated probes. An unchanged word in a distorted line is still a negative.
"""

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np
from sklearn.ensemble import GradientBoostingClassifier
from threadpoolctl import threadpool_limits

from challenge import HERE
from reeldata import document
from speech_assets import hashsum
from spot_data import signature
from tradeoff import cutoff


def rows(home, weights):
    record = json.loads((home / "series.json").read_bytes())
    if any(record[key] != v for key, v in signature(weights).items()):
        raise ValueError("Change in feature code or weights")
    if len(record["blocks"]) != 24 or len(set(record["names"])) != 41:
        raise ValueError("Need the full grid")
    blocks = []
    for g, wanted in enumerate(record["blocks"]):
        p = home / f"block{g}.npz"
        if hashsum(p) != wanted:
            raise ValueError("Changed development block")
        with np.load(p, allow_pickle=False) as data:
            x = data["features"]
            cases = data["examples"]
            starts = data["begin"]
        if (
            x.shape[1] != len(record["names"])
            or not np.isfinite(x).all()
            or starts[0] != 0
            or starts[-1] != len(x)
            or len(starts) != 321
            or np.any(np.diff(starts) < 0)
        ):
            raise ValueError("Invalid token lengths")
        expected = {(i, k, c) for i in range(16) for k in range(2) for c in range(10)}
        if len(cases) != 320 or {tuple(v[:3]) for v in cases} != expected:
            raise ValueError("Invalid intervention grid")
        block = []
        for (_, k, c, gold), lo, hi in zip(cases, starts[:-1], starts[1:], strict=True):
            if (gold == -1) != (c == 0) or (
                c and (gold < 0 or (lo < hi and gold >= hi - lo))
            ):
                raise ValueError("Invalid token target")
            block.append((k, c, gold, x[lo:hi]))
        blocks.append(block)
    return record["names"], blocks


def fit(groups):
    x = []
    y = []
    weights = []
    for group in groups:
        for noisy, c, gold, tokens in group:
            if c in (1, 2) or not len(tokens):
                continue
            x.append(tokens)
            target = np.arange(len(tokens)) == gold
            y.append(target.astype(int))
            # Repeated evidence from the same original line has limited weight.
            weights.append(
                (0.75 if noisy else 1.0) * np.where(target, 7.0, 2.5 if c == 0 else 1.0)
            )
    model = GradientBoostingClassifier(
        n_estimators=64,
        max_depth=3,
        min_samples_leaf=10,
        learning_rate=0.108,
        random_state=8813,
        init="zero",
    )
    return model.fit(
        np.vstack(x), np.concatenate(y), sample_weight=np.concatenate(weights)
    )


def exporter(model, names):
    trees = []
    for (t,) in model.estimators_:
        tree = t.tree_
        nodes = []
        for i in range(tree.node_count):
            if tree.children_left[i] == -1:
                nodes.append(
                    [-1, -1, -1, float(tree.value[i, 0, 0] * model.learning_rate)]
                )
            else:
                nodes.append(
                    [
                        int(tree.children_left[i]),
                        int(tree.children_right[i]),
                        int(tree.feature[i]),
                        float(tree.threshold[i]),
                    ]
                )
        trees.append(nodes)
    return dict(names=names, revision=1, offset=0, trees=trees, threshold=0)


def predictions(model, groups):
    rows = [
        (k, c, gold, x) for group in groups for k, c, gold, x in group if c in (0, 1, 2)
    ]
    scores = model.decision_function(np.vstack([x for *_, x in rows]))
    offset = 0
    table = []
    for k, c, gold, x in rows:
        vals = scores[offset : offset + len(x)]
        offset += len(x)
        i = int(np.argmax(vals)) if len(vals) else -1
        table.append([k, c, gold, i, vals[i] if len(vals) else -1e6])
    return np.asarray(table)


def threshold(rows):
    edges = []
    for k, alpha in enumerate((0.04, 0.07)):
        take = (rows[:, 0] == k) & (rows[:, 1] == 0)
        edges.append(cutoff(rows[take, -1], alpha))
    return max(edges)


def performance(rows, edge):
    result = {}
    for k in range(2):
        for c, name in enumerate(("same", "center", "random")):
            sub = rows[(rows[:, 0] == k) & (rows[:, 1] == c)]
            target = (sub[:, 2] == sub[:, 3]) & (sub[:, 3] >= 0)
            propose = sub[:, -1] >= edge
            result[("wet-" if k else "") + name] = dict(
                n=len(sub),
                pin=int(propose.sum()),
                located=int((target & propose).sum()),
                best_unthresholded=int(target.sum()),
            )
    return result


def parity(model, rule, tokens):
    code = """import {validSpot, scoreToken} from './spot.mjs';
import {readFileSync} from 'node:fs';
const {rule, rows}=JSON.parse(readFileSync(0)); validSpot(rule);
process.stdout.write(JSON.stringify(rows.map(x=>scoreToken(x,rule))));
"""
    js = subprocess.run(
        ["node", "--input-type=module", "-e", code],
        cwd=HERE,
        input=json.dumps({"rule": rule, "rows": tokens.tolist()}).encode("utf8"),
        stdout=subprocess.PIPE,
        check=True,
        timeout=120,
    )
    actual = np.asarray(json.loads(js.stdout))
    expect = model.decision_function(tokens)
    np.testing.assert_allclose(actual, expect, atol=1e-11, rtol=0)
    return dict(
        tokens=len(tokens), max_difference=float(np.max(np.abs(actual - expect)))
    )


def export(home, weights, path):
    if path.exists():
        raise FileExistsError(path)
    names, blocks = rows(home, weights)
    model = fit(blocks[:16])
    cal = predictions(model, blocks[16:])
    rule = exporter(model, names)
    rule["threshold"] = threshold(cal)
    items = np.vstack([x for b in blocks[16:] for _, c, _, x in b if c in (0, 1, 2)])
    record = dict(
        model=hashsum(weights),
        series=hashsum(home / "series.json"),
        partition="16 readers fit, 8 calibration",
        training="unchanged and 7 substitutions per line, both clean and noisy",
        policy=rule,
        calibration=performance(cal, rule["threshold"]),
        parity=parity(model, rule, items),
    )
    print(record["parity"], "threshold", rule["threshold"])
    for k, v in record["calibration"].items():
        print(k, v)
    document(path, record)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--blocks", type=Path, required=True)
    p.add_argument("--weights", type=Path, required=True)
    p.add_argument("--out", type=Path, required=True)
    a = p.parse_args()
    with threadpool_limits(1):
        export(a.blocks, a.weights, a.out)
