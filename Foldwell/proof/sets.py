"""Recover boxed cut paths, scores, labels and spacing from rendered set PDFs.

Run from the repository root with Python and PyMuPDF. This does not call
the JavaScript planner or accept a planner-generated geometry manifest.
"""

from __future__ import annotations

import argparse
import json
import math
import re
from collections import Counter
from pathlib import Path

import pymupdf as pdf
from readback import CASES, MM, check, required, xy

JOBS = {
    # width, height, number of sheets, scale, groups, stack, style, inside dimensions
    "three": (148, 210, 6, 1, 3, 100, "Sleeve", 65, 90, 11.88),
    "four": (148, 210, 6, 1, 4, 100, "Sleeve", 65, 90, 9),
    "plain": (148, 210, 6, 1, 4, 100, "Sleeve", 65, 90, 9),
    "calibrated": (148, 210, 8, 50 / 47.5, 5, 100, "Sleeve", 65, 90, 7.4),
    "photo": (210, 297, 3, 1, 4, 240, "Lid", 42, 52, 31),
    "tray": (297, 420, 1, 1, 12, 144, None, 17, 17, 7),
}


def box(points):
    xs, ys = zip(*points, strict=True)
    return min(xs), min(ys), max(xs), max(ys)


def contains(r, pad, r2):
    return all(
        i + pad <= j
        for i, j in zip(
            (r[0], r[1], -r[2], -r[3]), (r2[0], r2[1], -r2[2], -r2[3]), strict=True
        )
    )


def panes(pg, h):
    """Reassemble consecutive cut segments and pair each loop with four scores."""
    contours = []
    chain = []
    scores = []
    for path in pg.get_drawings():
        for seg in path["items"]:
            if seg[0] != "l":
                continue
            a, b = xy(seg[1]), xy(seg[2])
            if min(a[1], b[1]) > h - 15:
                continue
            if path["dashes"].strip().startswith("[ 3 2 ]"):
                scores.append((a, b))
                continue
            if chain:
                required(math.dist(chain[-1], a) < 0.003, "broken contour")
            else:
                chain.append(a)
            chain.append(b)
            if math.dist(chain[0], b) < 0.003:
                contours.append(chain)
                chain = []
    required(
        not chain and contours and len(scores) == 4 * len(contours),
        "cut loop or score count",
    )
    rects = []
    for outline in contours:
        r = box(outline)
        for l, t, d, b in rects:
            required(max(r[0] - d, l - r[2], r[1] - b, t - r[3]) >= 5.997, "clearance")
        rects.append(r)
        lines = [s for s in scores if contains(r, -0.002, box(s))]
        required(len(lines) == 4, "scores outside part")
        xs = sorted(a[0] for a, b in lines if abs(a[0] - b[0]) < 0.002)
        ys = sorted(a[1] for a, b in lines if abs(a[1] - b[1]) < 0.002)
        if len(outline) == 21:
            required(len(xs) == len(ys) == 2, "fold grid")
            area = xs[0], ys[0], xs[1], ys[1]
            kind = "tray"
        else:
            required(len(outline) == 7 and max(len(xs), len(ys)) == 4, "sleeve folds")
            area = r[0], r[1], xs[0] if xs else r[2], ys[0] if ys else r[3]
            kind = "sleeve"
        yield kind, r, area


def sizes(rect, scale):
    return sorted(round(x / scale, 2) for x in (rect[2] - rect[0], rect[3] - rect[1]))


def check_file(folder, name):
    w, h, pages, scale, k, n, style, x, y, z = JOBS[name]
    objects = {"Base": ("tray", x, y, z)}
    if style == "Sleeve":
        objects[style] = ("sleeve", x + 2.2, y, z + 1.7)
    if style == "Lid":
        objects[style] = ("tray", x + 2.2, y + 2.2, max(5, round(z * 0.62, 3)))
    CASES[name] = (list(objects.values()) * k, w, h, scale, False, pages)
    results = check(folder, name)
    results.pop("ids")
    expected = {}
    for i in range(k):
        start = i * (n // k) + min(i, n % k) + 1
        last = start + n // k + int(i < n % k) - 1
        key = chr(65 + i)
        expected[key] = f"{start}-{last}"
    labels = Counter()
    totals = Counter()
    pages_for = {}
    with pdf.open(folder / (name + ".pdf")) as doc:
        for number, page in enumerate(doc, 1):
            words = []
            for block in page.get_text("dict")["blocks"]:
                for line in block.get("lines", []):
                    for s in line["spans"]:
                        bounds = tuple(v * MM for v in s["bbox"])
                        if bounds[1] >= 17 and bounds[3] <= h - 17:
                            words.append((bounds, " ".join(s["text"].split())))
            seen = 0
            for kind, rect, area in panes(page, h):
                choices = []
                for part, (type_, a, b, d) in objects.items():
                    if kind != type_:
                        continue
                    panel = sorted([round(a, 2), round(b, 2)])
                    span = sorted(
                        round(t, 2)
                        for t in (
                            (2 * (a + d) + 10, b)
                            if kind == "sleeve"
                            else (a + 2 * d, b + 2 * d)
                        )
                    )
                    if panel == sizes(area, scale) and span == sizes(rect, scale):
                        choices.append(part)
                required(len(choices) == 1, "wrong panel or outer dimensions")
                part = choices[0]
                totals[part] += 1
                if name == "plain":
                    continue
                printed = [s for r, s in words if contains(area, 0.75, r)]
                required(len(printed) == 2, "range text not fully inside a panel")
                mark = re.fullmatch(r"([A-L]) (Base|Sleeve|Lid)", printed[0])
                required(mark and mark[2] == part, "wrong label")
                key = mark[1]
                required(printed[1] == expected[key], "wrong range")
                labels[key, part] += 1
                pages_for[key + " " + part] = number
                seen += 2
            required(seen == len(words), "stray labels")
    required(totals == Counter({p: k for p in objects}), "missing pieces")
    if name != "plain":
        required(
            labels == Counter({(key, p): 1 for key in expected for p in objects}),
            "letters without matching pieces",
        )
    results.update(parts=dict(totals), sheet_by_piece=pages_for)
    return results


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--write", type=Path)
    a = p.parse_args()
    data = [check_file(a.folder, k) for k in JOBS]
    if a.write:
        a.write.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    print(
        "Cases",
        len(data),
        "pages",
        sum(x["pages"] for x in data),
        "pieces",
        sum(sum(x["parts"].values()) for x in data),
    )
    print(
        "Largest path and ruler error in mm",
        max(x["largest_path_error_mm"] for x in data),
        max(x["largest_ruler_error_mm"] for x in data),
    )
