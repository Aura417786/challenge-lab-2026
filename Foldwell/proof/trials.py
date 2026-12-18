"""Independent PyMuPDF readback for Foldwell's six one-sheet printer checks."""

import json
import re
import sys
from pathlib import Path

import pymupdf

MM = 25.4 / 72
# Use hand-calculated interior dimensions. No application code is imported.
CASES = {
    "100": ("A4", 210, 297, 50, (65, 90, 33), "AB"),
    "100-corrected": ("A4", 210, 297, 47.5, (65, 90, 33), "AB"),
    "a5": ("A5", 148, 210, 50, (65, 90, 33), "AB"),
    "width": ("A5", 148, 210, 50, (65, 142, 33), "A"),
    "length": ("A5", 148, 210, 50, (142, 60, 36), "B"),
    "oversize": ("A3", 297, 420, 50, (402, 502, 401), ""),
}
INK = (8, 16, 17)
BLUE = (8, 34, 72)
GREEN = (4, 40, 34)


def read_page(folder, key, case):
    name, pw, ph, raw, inside, ids = case
    path = folder / ("trial-" + key + ".pdf")
    with pymupdf.open(path) as doc:
        assert len(doc) == 1 and not doc.metadata["author"], path
        page = doc[0]
        assert (
            max(abs(page.rect.width * MM - pw), abs(page.rect.height * MM - ph)) < 0.01
        )
        text = " ".join(page.get_text().split())
        assert f"TEST FOLD / {name}" in text
        assert "Tray " + " x ".join(map(str, inside)) + " mm" in text
        assert f"x {50 / raw:.4f}" in text
        assert text.count("Omitted") == 2 - len(ids)
        if not ids:
            assert "Gauge only" in text
        for word in page.get_text("words"):
            x, y, m, n = (v * MM for v in word[:4])
            assert min(x, y, pw - m, ph - n) > 7.8, (path, word)
        lines = []
        for record in page.get_drawings():
            assert record["type"] == "s" and len(record["items"]) == 1
            op, a, b = record["items"][0]
            assert op == "l"
            xy = tuple(v * MM for v in (*a, *b))
            for x, y in (xy[:2], xy[2:]):
                assert min(x, y, pw - x, ph - y) > 8.99
            color = tuple(round(100 * q) for q in record["color"])
            dash = re.sub(r"\s", "", record["dashes"])
            assert dash == ("[42]0" if color == BLUE else "[]0"), dash
            lines.append((xy, color))
    errors = []

    def expect(x0, y0, x1, y1, c=INK):
        wanted = (x0, y0, x1, y1)
        diff, i = min(
            (max(abs(b - a) for a, b in zip(actual, wanted, strict=True)), i)
            for i, (actual, hue) in enumerate(lines)
            if hue == c
        )
        assert diff < 0.01, (key, wanted, lines[i], diff)
        errors.append(diff)
        lines.pop(i)

    def box(x, y, w, h):
        expect(x, y, x + w, y)
        expect(x + w, y, x + w, y + h)
        expect(x + w, y + h, x, y + h)
        expect(x, y + h, x, y)

    box(62, 37, 50, 50)
    for j in range(0, 51, 5):
        tick = 1 if j % 10 else 2
        expect(62 + j, 37, 62 + j, 37 + tick)
        expect(62, 37 + j, 62 + tick, 37 + j)
    scale = 50 / raw
    x, y = (62, 110) if name == "A5" else (134, 37)
    arm = 50 * scale
    expect(x, y, x + arm, y, GREEN)
    expect(x, y, x, y + arm, GREEN)
    for t in [0, arm]:
        expect(x + t, y - 1.25, x + t, y + 1.25, GREEN)
        expect(x - 1.25, y + t, x + 1.25, y + t, GREEN)
    for mark, mid, span in zip("AB", (18, 42), inside[:2], strict=True):
        if mark not in ids:
            continue
        left = mid - 7 * scale
        h = inside[2]
        box(left, 33, scale * 14, scale * (2 * h + span))
        for fold in (h, h + span):
            y = 33 + scale * fold
            expect(left, y, left + 14 * scale, y, BLUE)
    assert all(
        color != BLUE and not (color == INK and pos[0] < 54) for pos, color in lines
    )
    return {
        "name": path.name,
        "pages": 1,
        "strips": ids,
        "segments": len(errors),
        "largest_coordinate_error_mm": round(max(errors), 7),
    }


def main():
    if not __debug__:
        raise SystemExit("Assertions are required. Run without -O.")
    rows = [read_page(Path(sys.argv[1]), k, c) for k, c in CASES.items()]
    print(json.dumps(rows, indent=2))


if __name__ == "__main__":
    main()
