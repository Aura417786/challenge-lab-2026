"""Render the locally supplied OpenIntro sample. None of these files is distributed."""

import hashlib
import json
import re
import sys
import unicodedata
from pathlib import Path

import pymupdf as fitz

expected = "dcde85fa5f9b1e721ba275af8ddbcad717604b6bca8f0c2e03b6838064dbbebb"
p = Path(sys.argv[1])
if hashlib.sha256(p.read_bytes()).hexdigest() != expected:
    raise RuntimeError("Check the version of Chapter 1. Expected " + expected)
folder = Path("scratch/field")
folder.mkdir(parents=True, exist_ok=True)
pairs = []
with fitz.open(p) as doc:
    assert len(doc) == 85
    prev = None
    for index, page in enumerate(doc):
        scale = 1440 / max(page.rect.width, page.rect.height)
        pix = page.get_pixmap(
            matrix=fitz.Matrix(scale, scale), colorspace=fitz.csRGB, alpha=False
        )
        pix.save(folder / (str(index + 1) + ".png"))
        value = re.sub(
            r"\s+", " ", unicodedata.normalize("NFC", page.get_text())
        ).strip()
        if index:
            pairs.append({"left": index, "right": index + 1, "textDiff": value != prev})
        prev = value
data = {
    "source": expected,
    "renderer": "PyMuPDF " + fitz.__version__,
    "adjacent": pairs,
}
(folder / "metadata.json").write_text(json.dumps(data), "utf8")
print("Rendered", len(pairs) + 1, "pages")
