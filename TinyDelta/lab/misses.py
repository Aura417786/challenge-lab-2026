from model import HistGradientBoostingClassifier, data, dimension, gate, np, read


def inspect():
    rows = read("train", 1050)
    cut = len(rows) * 4 // 10 * 2
    A, Y = data(rows[:cut])
    B, Z = data(rows[cut:])
    h = HistGradientBoostingClassifier(
        learning_rate=0.075,
        max_iter=125,
        max_leaf_nodes=11,
        min_samples_leaf=19,
        l2_regularization=1.25,
        early_stopping=False,
        random_state=732,
    )
    h.fit(A, Y)
    risk = h.predict_proba(B)[:, 1]
    items = sorted(
        [i for i in range(len(Z)) if Z[i] and gate(B)[i]], key=lambda i: risk[i]
    )[:10]
    for i in items:
        r = rows[cut + i]

        def grab(k, r=r):
            return format(r["features"][k], ".3g")

        print(
            r["seed"],
            r["kind"],
            round(risk[i], 6),
            r["qA"],
            r["qB"],
            round(r["distance"], 1),
            *(
                f"{name}={grab(name)}"
                for name in [
                    "strictPeak",
                    "peak",
                    "cluster",
                    "decisive",
                    "correlation",
                    "sharpness",
                    "greatest",
                    "sharpRatio",
                    "localDominance",
                ]
            ),
        )
    idx = gate(B) & (Z == 0)
    for key in [
        "strictPeak",
        "peak",
        "cluster",
        "correlation",
        "sharpness",
        "greatest",
        "sharpRatio",
        "localDominance",
    ]:
        print(
            key, np.quantile(dimension(B, key)[idx], [0, 0.05, 0.5, 0.95, 1]).round(5)
        )


if __name__ == "__main__":
    inspect()
