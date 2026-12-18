"""Reproducible mixtures and an original radio mystery for demonstrations."""

import json
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import resample_poly, lfilter

SR = 16000
N = 320
HERE = Path(".scratch")
SPLITS = json.loads(Path("lab/lines.json").read_text("utf8"))


def read(split, i):
    clip, sr = sf.read(HERE / "voices" / f"{split}{i}.wav")
    assert sr == 24000
    return resample_poly(clip, 2, 3)


def rms(v):
    return np.sqrt(np.mean(v * v) + 1e-14)


def bed(n, rng, mode):
    white = rng.normal(size=n)
    air = lfilter([1], [1, -0.94], white)
    t = np.arange(n) / SR
    hum = np.sin(2 * np.pi * rng.choice([50, 60, 110, 144]) * t)
    p = rng.uniform(0, 6.2)
    music = np.zeros(n)
    for f in rng.choice(
        [65.406, 82.407, 98, 103.826, 110, 130.813, 174.614, 220], 3, replace=False
    ):
        s = (
            np.sin(2 * np.pi * f * t + p)
            + 0.45 * np.cos(2 * np.pi * 2 * f * t)
            + 0.16 * np.cos(6 * np.pi * f * t + 1.2)
        )
        env = 0.5 + 0.5 * np.sin(2 * np.pi * rng.uniform(0.09, 0.35) * t + p)
        music += env * s
    pulse = white * np.exp(-13 * np.mod(t, rng.uniform(0.43, 1.0)))
    if mode == 0:
        return white
    if mode == 1:
        return 0.45 * air + hum + 0.17 * white
    if mode == 2:
        return 0.25 * air + music + 0.14 * pulse
    if mode == 3:
        return music + 0.07 * air + 0.15 * hum
    if mode == 4:
        return air * pulse + 0.35 * white
    if mode == 5:
        return 0.4 * hum + white * 0.14 + music + 0.4 * pulse
    if mode == 6:
        return (
            air * 0.1
            + white * 0.12
            + music * 0.76
            + np.sin(2 * np.pi * (120 * t + 0.18 * t * t))
        )
    return np.zeros(n)


def make(split, seed, order, mode=1, snr=18):
    rng = np.random.default_rng(seed)
    voices = []
    labels = []
    truth = []
    total = 0
    demo = split == "demo"
    for j, i in enumerate(order):
        ms = (
            [1480, 700, 1100, 780, 1560, 680, 1780, 890, 2250, 1050, 820, 1060][j]
            if demo
            else rng.choice([260, 320, 510, 660, 780, 830, 910, 1040, 1300, 1700, 2350])
        )
        a = read(split, i)
        if not demo:
            a = a * rng.uniform(0.35, 1.0)
        pad = int(SR * ms / 1000)
        start = total + pad
        stop = start + len(a)
        truth.append(
            {
                "start": int(round(1000 * start / SR)),
                "end": int(round(1000 * stop / SR)),
                "text": SPLITS[split][i],
            }
        )
        voices.extend([np.zeros(pad), a])
        total = stop
    voices.append(np.zeros(int(2.7 * SR)))
    speech = np.concatenate(voices)
    speech = np.pad(speech, (0, (-len(speech)) % N))
    level = np.sqrt(np.mean(speech.reshape(-1, N) ** 2, axis=1))
    # Supervise the clean recording's audible frames, bridging tiny closures.
    y = level > 0.052 * np.quantile(level, 0.95)
    y = np.convolve(y.astype(np.int32), [1, 1, 1], mode="same") > 0
    background = bed(len(speech), rng, mode)
    if not demo and seed % 2:
        lag = int(0.06 * SR)
        speech[lag:] += 0.06 * speech[:-lag]
    mixed = speech + background * rms(speech) / (rms(background) * 10 ** (snr / 20))
    mixed *= 0.91 / max(0.001, np.max(abs(mixed)))
    return mixed.astype("<f4"), y.astype(np.uint8), truth


def save_demo():
    base = Path("assets")
    base.mkdir(exist_ok=True)
    x, _, truth = make("demo", 948, list(range(12)), 2, 21)
    sf.write(base / "second-tape.wav", x, SR, subtype="PCM_16")
    (Path("lab") / "demo-reference.json").write_text(
        json.dumps(truth, indent=2), "utf8"
    )

    def stamp(ms):
        return f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02},{ms % 1000:03}"

    for mode in ["cut", "drift", "late", "aligned"]:

        def offset(j, v):
            if mode == "cut":
                return 860 if j < 6 else 2180
            if mode == "drift":
                return round(280 + 0.046 * v)
            if mode == "late":
                return 1240
            return 0

        out = ""
        for j, row in enumerate(truth):
            st, ed = row["start"], row["end"]
            out += f"{j + 1}\n{stamp(st + offset(j, st))} --> {stamp(ed + offset(j, ed))}\n{row['text']}\n\n"
        (base / (mode + ".srt")).write_text(out, encoding="utf8")
    print("Demo seconds", len(x) / SR, flush=True)


def all_sets():
    rng = np.random.default_rng(322)
    for split, count in [("train", 32), ("test", 12)]:
        files = []
        for j in range(count):
            order = [int(x) for x in rng.choice(len(SPLITS[split]), 10, replace=False)]
            mode = j % 6 if split == "train" else [6, 1, 3, 2][j % 4]
            snr = (
                int(rng.choice([8, 12, 17, 22, 27, 35, 55, 120]))
                if split == "train"
                else [8, 17, 26][j // 4]
            )
            seed = (600 if split == "train" else 900) + j
            wave, y, truth = make(split, seed, order, mode, snr)
            name = HERE / f"{split}-{j:02}.f32"
            wave.tofile(name)
            y.tofile(str(name) + ".y")
            files.append(
                {
                    "file": name.name,
                    "mode": mode,
                    "snr": snr,
                    "seed": seed,
                    "order": order,
                    "truth": truth,
                }
            )
        (HERE / (split + ".json")).write_text(json.dumps(files, indent=2), "utf8")


if __name__ == "__main__":
    save_demo()
    all_sets()
