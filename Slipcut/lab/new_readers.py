"""Final external test. Use every speaker in the harder independent LibriSpeech collection."""

from pathlib import Path
import hashlib, io, tarfile, json, sys
import numpy as np, soundfile as sf
from mix import HERE, SR, rms, bed

src = Path(sys.argv[1])
with src.open("rb") as handle:
    assert (
        hashlib.file_digest(handle, "md5").hexdigest()
        == "c8d0bcc9cca99d4f8b62fcc847357931"
    )
seen = {
    name.split("-")[0]
    for s in ("readers", "repeat")
    for r in json.loads((HERE / (s + ".json")).read_text("utf8"))
    for name in r["utterances"]
}
clips = {}
with tarfile.open(src, "r|gz") as archive:
    for member in archive:
        if not member.isfile() or not member.name.endswith(".flac"):
            continue
        name = member.name.split("/")[-1]
        sid = name.split("-")[0]
        assert sid not in seen
        group = clips.setdefault(sid, [])
        if len(group) >= 10:
            continue
        x, sr = sf.read(io.BytesIO(archive.extractfile(member).read()))
        assert sr == SR
        active = np.flatnonzero(abs(x) > np.max(abs(x)) * 0.016)
        if not len(active):
            continue
        signal = x[max(0, active[0] - 320) : active[-1] + 480]
        if 1.3 <= len(signal) / SR <= 12.5:
            group.append((name, signal))
rng = np.random.default_rng(7914)
records = []
for j, (speaker, utterances) in enumerate(sorted(clips.items())):
    if len(utterances) < 8:
        raise ValueError("Insufficient segments for this speaker")
    segments = []
    truth = []
    t = 0
    split = len(utterances) // 2
    for k, (name, a) in enumerate(utterances):
        space = 2550 if k == 0 else 2340 if k == split else int(rng.integers(350, 1950))
        start = t + space * 16
        t = start + len(a)
        segments.extend(
            [np.zeros(space * 16), a * rng.uniform(0.48, 0.8) / np.max(abs(a))]
        )
        truth.append(
            dict(
                start=int(round(start / 16)),
                end=int(round(t / 16)),
                text="Sentence " + str(k + 1),
            )
        )
    segments.append(np.zeros(SR * 8))
    x = np.concatenate(segments)
    snr = [0, 22, 14, 8][j % 4]
    if snr:
        background = bed(len(x), rng, [4, 2, 6, 5][j % 4])
        x += background * rms(x) / rms(background) * 10 ** (-snr / 20)
    x = x * 0.91 / max(0.001, np.max(abs(x)))
    target = f"external-{j:02}.f32"
    x.astype("<f4").tofile(HERE / target)
    offset = int(rng.integers(300, 2140)) * (1 if (j // 2) % 2 else -1)
    shift = int(rng.integers(260, 750))
    cut = int(rng.integers(430, 1700)) * (1 if (j // 4) % 2 else -1)
    drift = float(rng.uniform(0.012, 0.048)) * (1 if (j // 3) % 2 else -1)
    records.append(
        {
            "file": target,
            "utterances": [name for name, _ in utterances],
            "snr": snr or "clean",
            "split": split,
            "offset": offset,
            "shift": shift,
            "cut": cut,
            "drift": drift,
            "truth": truth,
        }
    )
(HERE / "external.json").write_text(json.dumps(records), "utf8")
print(
    len(records),
    "disjoint speakers",
    sum(len(r["truth"]) for r in records),
    "clips",
    flush=True,
)
