"""Render the authored training, evaluation and example utterances from local Kokoro weights."""

from pathlib import Path
import os, sys, json
import numpy as np
import soundfile as sf
import onnxruntime as ort
from kokoro_onnx import Kokoro

if os.name == "nt":
    from phonemizer.backend.espeak.api import EspeakAPI

    original_data = EspeakAPI._data_path_argument

    def local_path(data_path, version, tempdir=None):
        checked = original_data(data_path, version, tempdir)
        rel = os.path.relpath(checked.decode("utf8"), os.getcwd())
        return rel.encode("ascii") if rel.isascii() else checked

    EspeakAPI._data_path_argument = staticmethod(local_path)
store = Path(sys.argv[1])
opts = ort.SessionOptions()
opts.intra_op_num_threads = 3
opts.inter_op_num_threads = 1
opts.log_severity_level = 3
model = ort.InferenceSession(
    str(store / "kokoro-v1.0.fp16.onnx"),
    sess_options=opts,
    providers=["CPUExecutionProvider"],
)
reader = Kokoro.from_session(model, str(store / "voices-v1.0.bin"))
lines = json.loads(Path("lab/lines.json").read_text("utf8"))
voices = {
    "train": [
        "af_bella",
        "am_michael",
        "bf_alice",
        "am_echo",
        "af_kore",
        "bm_fable",
        "af_river",
        "am_eric",
    ],
    "test": ["af_sarah", "am_fenrir", "bf_isabella", "bm_george"],
    "demo": ["af_heart"],
}
out = Path(".scratch/voices")
out.mkdir(exist_ok=True, parents=True)
for split in ["demo", "test", "train"]:
    for j, line in enumerate(lines[split]):
        voice = voices[split][j % len(voices[split])]
        speed = 1.04 if split == "demo" else [0.9, 0.96, 1.04, 1.1, 1.2][j % 5]
        file = out / f"{split}{j}.wav"
        if file.exists():
            continue
        x, sr = reader.create(
            line,
            voice=voice,
            speed=speed,
            lang="en-gb" if voice.startswith("b") else "en-us",
        )
        active = np.flatnonzero(abs(x) > 0.003)
        if not len(active):
            raise ValueError("Silent utterance")
        x = x[max(0, active[0] - int(0.018 * sr)) : active[-1] + int(0.045 * sr)]
        x = x * 0.80 / max(0.01, np.max(abs(x)))
        sf.write(file, x, sr, subtype="PCM_16")
        print(split, j, voice, round(len(x) / sr, 2), flush=True)
