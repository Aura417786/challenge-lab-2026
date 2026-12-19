"""Compare both implementations on deterministic nonverbal tones and noise."""

import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np

from alphabet import ALPHABET, analyze

SOURCE = Path(__file__).resolve().parent


def test(source=SOURCE):
    js = r"""
import {readFileSync as read,writeFileSync as write} from 'node:fs'
import {mels,alphabet} from './phonetics.mjs'
const entries=JSON.parse(read(process.argv[2],'utf8'))
for(const p of entries){
 const b=read(p);
 const x=mels(new Float32Array(b.buffer,b.byteOffset,b.length/4))
 write(p+'.output',new Uint8Array(x.buffer))
}
console.log(alphabet)
"""
    rng = np.random.default_rng(22601)
    records = []
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        rows = []
        for i, n in enumerate([400, 719, 720, 3307, 16000, 21201, 55288, 128002]):
            t = np.arange(n) / 16000.0
            raw = [
                np.zeros(n),
                np.cos(2 * np.pi * 395 * t),
                rng.standard_normal(n) * 0.2,
                np.sin(2 * np.pi * (178.0 * t + 71.0 * t**2))
                * (rng.random(n) > 0.25)
                * 0.34,
            ]
            for j, s in enumerate(raw):
                audio = s.astype("<f4")
                p = folder / f"{i}-{j}.f32"
                audio.tofile(p)
                rows.append((str(p), analyze(audio).ravel()))
        batch = folder / "jobs.json"
        batch.write_text(json.dumps([k for k, _ in rows]))
        result = subprocess.run(
            ["node", "--input-type=module", "-", str(batch)],
            input=js,
            cwd=source,
            text=True,
            check=True,
            capture_output=True,
        )
        if result.stdout.strip() != ALPHABET:
            raise ValueError("vocabulary")
        for name, x in rows:
            y = np.fromfile(name + ".output", dtype="<f4")
            np.testing.assert_allclose(x, y, rtol=1e-6, atol=8.0e-7)
            records.append(dict(values=len(x), max_delta=float(np.max(np.abs(x - y)))))
    return dict(
        samples=len(records),
        values=sum(r["values"] for r in records),
        max_abs=max(r["max_delta"] for r in records),
    )


if __name__ == "__main__":
    print(test())
