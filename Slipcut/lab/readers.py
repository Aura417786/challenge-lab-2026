"""Build a controlled benchmark from 40 public LibriSpeech readers, without packaging voices."""

from pathlib import Path
import sys, io, tarfile, hashlib, json
import numpy as np
import soundfile as sf
from mix import SR, HERE, bed, rms

src = Path(sys.argv[1])
with src.open("rb") as stream:
    assert (
        hashlib.file_digest(stream, "md5").hexdigest()
        == "42e2234ba48799c1f50f24a7926300a1"
    )
repeat = "--repeat" in sys.argv
collection_id = "repeat" if repeat else "readers"
excluded = (
    {
        s
        for item in json.loads((HERE / "readers.json").read_text("utf8"))
        for s in item["utterances"]
    }
    if repeat
    else set()
)
clips = {}
with tarfile.open(src, "r|gz") as tar:
    for item in tar:
        if not item.isfile() or not item.name.endswith(".flac"):
            continue
        if item.name.split("/")[-1] in excluded:
            continue
        sid = item.name.split("/")[2]
        if len(clips.setdefault(sid, [])) >= (15 if repeat else 10):
            continue
        payload = tar.extractfile(item).read()
        signal, sr = sf.read(io.BytesIO(payload))
        assert sr == SR
        # Trim only near-silent edges using the clean source before constructing a mix.
        active = np.flatnonzero(abs(signal) > np.max(abs(signal)) * 0.016)
        if not len(active):
            continue
        a = signal[max(0, active[0] - 320) : active[-1] + 480]
        if not 1.3 <= len(a) / SR <= (15.5 if repeat else 8.5):
            continue
        clips[sid].append((item.name.split("/")[-1], a))
if repeat:
    # Redistribute surplus utterances only when the same reader cannot fill a reel.
    # Selected from the archive in deterministic order, before any alignment run.
    spare = [row for sid, values in sorted(clips.items()) for row in values[10:]]
    for sid, values in sorted(clips.items()):
        clips[sid] = values[:10]
        while len(clips[sid]) < 10:
            clips[sid].append(spare.pop(0))
    names = [c[0] for group in clips.values() for c in group]
    assert len(names) == len(set(names)) == 400 and not set(names).intersection(excluded)
HERE.mkdir(exist_ok=True)
rng = np.random.default_rng(6542 if repeat else 1677)
recipes = []
for j, (speaker, collection) in enumerate(sorted(clips.items())):
    print("Reader", j + 1, len(collection), "segments", flush=True)
    if len(collection) < 6:
        raise ValueError("Too few segments")
    truth = []
    reel = []
    current = 0
    for k, (code, clip) in enumerate(collection):
        delay = (
            2350
            if not k
            else int(rng.integers(320, 1240) if repeat else rng.integers(410, 1780))
        )
        # Leave room to exercise both directions of the clock jump.
        if k == 5:
            delay = 2540
        start = current + delay * 16
        current = start + len(clip)
        reel.extend([np.zeros(delay * 16), 0.65 * clip / np.max(abs(clip))])
        truth.append(
            {
                "text": "Card " + str(k + 1),
                "start": int(round(start / 16)),
                "end": int(round(current / 16)),
            }
        )
    reel.append(np.zeros((9 if repeat else 4) * SR))
    voice = np.concatenate(reel)
    snr = ([12, 0, 19, 7] if repeat else [0, 24, 16, 9])[j % 4]
    noise = bed(len(voice), rng, ([2, 0, 1, 5][j % 4] if repeat else 6))
    if snr:
        voice += noise * rms(voice) / rms(noise) * 10 ** (-snr / 20)
    voice *= 0.9 / np.max(abs(voice))
    name = f"repeat-{j:02}.f32" if repeat else f"reader-{j:02}.f32"
    voice.astype("<f4").tofile(HERE / name)
    cut = int(rng.integers(530, 1630))
    offset = int(rng.integers(360, 1710))
    shift = int(rng.integers(320, 700))
    drift = float(rng.uniform(0.015, 0.043))
    recipes.append(
        {
            "file": name,
            "utterances": [c[0] for c in collection],
            "truth": truth,
            "snr": snr if snr else "clean",
            "offset": offset if (j // 2) % 2 else -offset,
            "cut": cut if (j // 4) % 2 else -cut,
            "shift": shift,
            "drift": drift if (j // 3) % 2 else -drift,
        }
    )
assert len(recipes) == 40
(HERE / (collection_id + ".json")).write_text(json.dumps(recipes), "utf8")
