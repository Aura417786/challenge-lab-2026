"""Cross-engine check with no recorded voices, subtitles or private inputs."""

import argparse
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
import torch

from alphabet import ALPHABET, analyze
from student import LetterNet, Settings, build_pack, decode_pack


def run(blob, source, seconds):
    model = decode_pack(blob).eval()
    rng = np.random.default_rng(11770)
    t = np.arange(round(seconds * 16000)) / 16000.0
    audio = (
        0.8 * np.sin(2 * np.pi * (195 * t + 37 * t * t))
        + 0.22 * rng.normal(size=len(t))
    ).astype("f4")
    a = torch.from_numpy(analyze(audio))[None]
    with torch.inference_mode():
        target = model(a, torch.tensor([a.shape[1]]))[0].numpy()
    with tempfile.TemporaryDirectory() as d:
        tmp = Path(d)
        audio.tofile(tmp / "audio")
        (tmp / "w").write_bytes(blob)
        process = subprocess.run(
            ["node", "--input-type=module", "-", str(tmp)],
            cwd=source,
            check=True,
            capture_output=True,
            input="""
import {readFileSync as read,writeFileSync as write} from 'node:fs'
import {join} from 'node:path'
import {listen} from './reader.mjs'
const file=k=>join(process.argv[2],k);
const bytes=read(file('audio'))
const x=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4)
const w=read(file('w'))
const times={}
for(const mode of ['js','simd']){
 const model=listen(w,mode)
 model.score(x.slice(0,16000))
 const t=performance.now()
 const r=model.score(x)
 times[mode]=Math.round((performance.now()-t)*100)/100
 write(file(mode),new Uint8Array(r.buffer))
}
console.log(JSON.stringify(times))
""",
            text=True,
        )
        record = dict(
            weights=len(blob),
            seconds=seconds,
            frames=len(target),
            letters=len(ALPHABET),
        )
        for variant, duration in json.loads(process.stdout).items():
            x = np.fromfile(tmp / variant, dtype="<f4").reshape(target.shape)
            np.testing.assert_allclose(x, target, atol=0.00012, rtol=0.000024)
            record[variant] = dict(
                ms=duration,
                max_delta=float(abs(target - x).max()),
                mean_delta=float(abs(target - x).mean()),
                same_top=int((target.argmax(1) == x.argmax(1)).sum()),
            )
        return record


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--weights", type=Path)
    p.add_argument("--source", type=Path, default=Path(__file__).parent)
    p.add_argument("--seconds", type=float, default=5.0)
    a = p.parse_args()
    torch.manual_seed(1481)
    torch.set_num_threads(2)
    blob = (
        a.weights.read_bytes()
        if a.weights
        else build_pack(LetterNet(Settings()).eval())
    )
    print(json.dumps(run(blob, a.source, a.seconds)))
