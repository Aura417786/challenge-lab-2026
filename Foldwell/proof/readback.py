"""Run after node proof/fixtures.mjs or use a directory of browser exports.

An independent reader recovers physical dimensions, trims each page from
printed crop ticks and checks the aggregate cut and score path lengths.
It never imports the JavaScript geometry.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
from pathlib import Path

import pymupdf as pdf

MM = 25.4 / 72
PHOTO = [("tray", 86, 122, 29), ("sleeve", 88.2, 122, 30.7)]
GIFT = [("tray", 177, 220, 55), ("tray", 179.2, 222.2, 34.1)]
STACK = [("tray", 65, 90, 33), ("sleeve", 67.2, 90, 34.7)]
CASES = {
    "stack-a4": (STACK, 210, 297, 1, False, 2),
    "stack-on-A5": (STACK, 148, 210, 1, True, 4),
    "stack-a4-corrected": (STACK, 210, 297, 50 / 47.5, False, 2),
    "normal": (PHOTO, 210, 297, 1, False, 2),
    "corrected": (PHOTO, 210, 297, 50 / 47.5, False, 2),
    "trace-five": (PHOTO, 148, 210, 1, True, 5),
    "gift-master": (GIFT, 210, 297, 50 / 47.5, True, 8),
}


def required(condition, msg):
    if not condition:
        raise ValueError(msg)


def theoretical(shapes):
    cut = score = 0.0
    for kind, w, h, d in shapes:
        if kind == "tray":
            u, k = min(0.19 * d, 2), min(0.65 * d, 0.39 * w)
            tab = d - 2 * u + 2 * math.hypot(u, k)
            cut += 2 * h + 2 * w + 4 * d + 4 * tab
            score += 2 * (w + 2 * d) + 2 * h
        else:
            cut += 4 * (w + d) + 2 * h - 4 + 2 * math.hypot(10, 2)
            score += 4 * h
    return cut, score


def color(item, a, b, c):
    return (
        item.get("color")
        and max(abs(x - y) for x, y in zip(item["color"], [a, b, c], strict=True))
        < 0.0001
    )


def restrict(a, b, r):
    # Partition by intersections with each border and integrate subsegments
    # whose midpoint lies inside. Independent of the JavaScript line clip.
    u, v = b[0] - a[0], b[1] - a[1]
    ratios = [0.0, 1.0]
    if u:
        ratios.extend([(r[0] - a[0]) / u, (r[2] - a[0]) / u])
    if v:
        ratios.extend([(r[1] - a[1]) / v, (r[3] - a[1]) / v])
    steps = sorted({x for x in ratios if 0 <= x <= 1})
    total = 0.0
    for start, end in zip(steps[:-1], steps[1:], strict=True):
        t = (start + end) / 2
        x, y = a[0] + u * t, a[1] + v * t
        if r[0] <= x <= r[2] and r[1] <= y <= r[3]:
            total += (end - start) * math.hypot(u, v)
    return total


def xy(pair):
    return tuple(float(t) * MM for t in pair)


def check(folder, case):
    path = folder / (case + ".pdf")
    shapes, width, height, scale, split, count = CASES[case]
    ink = [0.0, 0.0]
    rulers = []
    ids = []
    with pdf.open(path) as doc:
        required(len(doc) == count, case + " page count " + str(len(doc)))
        for page in doc:
            required(
                max(
                    abs(page.rect.width * MM - width),
                    abs(page.rect.height * MM - height),
                )
                < 0.005,
                "page bounds",
            )
            paths = page.get_drawings()
            lines = [
                (d, xy(seg[1]), xy(seg[2]))
                for d in paths
                for seg in d["items"]
                if seg[0] == "l"
            ]
            if split:
                trim = [(a, b) for d, a, b in lines if color(d, 0.01, 0.4, 0.36)]
                required(len(trim) == 8, "expected green crop marks")
                xs = [a[0] for a, b in trim if abs(a[0] - b[0]) < 0.001]
                ys = [a[1] for a, b in trim if abs(a[1] - b[1]) < 0.001]
                required(len(xs) == len(ys) == 4, "crop orientation")
                r = [min(xs), min(ys), max(xs), max(ys)]
                required(
                    r[0] > 15.98
                    and r[1] > 22.98
                    and r[2] < width - 15.98
                    and r[3] < height - 22.98,
                    "crop clearance",
                )
                mark = re.search(
                    r"\b(?:BASE|SLEEVE|LID)\s+(\d[A-Z]\d+)\b", page.get_text()
                )
                required(
                    mark and mark[1] not in ids, "missing or duplicate tile identifier"
                )
                ids.append(mark[1])
            else:
                r = [0.0, 0.0, width, height]
            bars = []
            for d, a, b in lines:
                if min(a[1], b[1]) > height - 15:
                    if math.dist(a, b) > 40:
                        bars.append(math.dist(a, b) / scale)
                    continue
                if color(d, 0.01, 0.4, 0.36):
                    continue
                required(
                    8.98 <= min(a[0], b[0]) <= max(a[0], b[0]) <= width - 8.98,
                    "side margin",
                )
                required(
                    17.98 <= min(a[1], b[1]) <= max(a[1], b[1]) <= height - 17.98,
                    "head or foot margin",
                )
                dashed = d["dashes"].strip().startswith("[ 3 2 ]")
                ink[int(dashed)] += restrict(a, b, r) / scale
            required(
                len(bars) == 1 and abs(bars[0] - 50) < 0.005,
                "missing or mis-scaled gauge",
            )
            rulers.extend(bars)
    exact = theoretical(shapes)
    shift = max(abs(x - y) for x, y in zip(ink, exact, strict=True))
    required(shift < 0.01, f"{case}: wrong line lengths {ink} vs {exact}")
    return dict(
        name=case,
        pages=count,
        ids=ids,
        cut_mm=round(ink[0], 4),
        score_mm=round(ink[1], 4),
        largest_path_error_mm=round(shift, 6),
        largest_ruler_error_mm=round(max(abs(k - 50) for k in rulers), 6),
        sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--cases", nargs="+", choices=sorted(CASES), default=list(CASES))
    args = p.parse_args()
    print(
        json.dumps(
            dict(
                reader="PyMuPDF " + pdf.VersionBind,
                documents=[check(args.folder, key) for key in args.cases],
                units="Millimetres after undoing the configured uniform correction. Digital readback only. PDF bytes may vary with creation date.",
            ),
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
