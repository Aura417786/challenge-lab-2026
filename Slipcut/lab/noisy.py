"""Build noisy training mixtures using only the first 400 calibration clips."""

from mix import HERE, SR, bed, rms
from pathlib import Path
import hashlib, tarfile, io, json, sys
import numpy as np, soundfile as sf

src = Path(sys.argv[1])
with src.open("rb") as handle:
    assert (
        hashlib.file_digest(handle, "md5").hexdigest()
        == "42e2234ba48799c1f50f24a7926300a1"
    )
data = json.loads((HERE / "readers.json").read_text("utf8"))
ids = {i for reel in data for i in reel["utterances"]}
assert len(ids) == 400
clips = {}
with tarfile.open(src, "r|gz") as tar:
    for member in tar:
        name = member.name.split("/")[-1]
        if name not in ids:
            continue
        signal, sr = sf.read(io.BytesIO(tar.extractfile(member).read()))
        assert sr == SR
        active = np.flatnonzero(abs(signal) > np.max(abs(signal)) * 0.016)
        a = signal[max(0, active[0] - 320) : active[-1] + 480]
        clips[name] = a / np.max(abs(a))
assert len(clips) == len(ids)
rng = np.random.default_rng(27707)
cases = []
for i in range(64):
    names = rng.choice(sorted(ids), 7, replace=False)
    sounds = []
    for name in names:
        sounds.extend(
            [
                np.zeros(int(rng.integers(320, 2200)) * 16),
                clips[name] * rng.uniform(0.4, 0.9),
            ]
        )
    waveform = np.concatenate(sounds + [np.zeros(2 * SR)])
    waveform = np.pad(waveform, (0, (-len(waveform)) % 320))
    energies = np.sqrt(np.mean(waveform.reshape(-1, 320) ** 2, axis=1))
    audible = energies > 0.047 * np.quantile(energies, 0.95)
    y = np.convolve(audible.astype("uint8"), np.ones(5, "uint8"), mode="same") > 0
    # Include low SNRs and nonstationary backgrounds, with disjoint combinations.
    snr = [2, 5, 7, 10, 15, 22, 32, 6][(i // 8) % 8]
    mode = [0, 1, 2, 3, 4, 5, 5, 6][i % 8]
    noise = bed(len(waveform), rng, mode)
    mixed = waveform + noise * rms(waveform) / rms(noise) * 10 ** (-snr / 20)
    mixed *= 0.9 / max(0.001, np.max(abs(mixed)))
    path = HERE / f"second-pass-{i:02}.f32"
    mixed.astype("<f4").tofile(path)
    y.astype("uint8").tofile(str(path) + ".y")
    cases.append({"file": path.name, "snr": snr, "mode": mode})
(HERE / "noisy.json").write_text(json.dumps(cases, indent=2), "utf8")
print(len(cases), "training mixtures", flush=True)
