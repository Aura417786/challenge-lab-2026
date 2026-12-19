"""16 kHz, two 10 ms log-mel views per CTC emission.

Vocabulary order is inherited from the Apache-licensed Wav2Vec2 Base 960h
teacher. Exclude the three special symbols that are never part of a caption.
"""

from __future__ import annotations

import io
import re
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import soundfile as sf

STAGES = [0, *range(4, 32)]
ALPHABET = "_|ETAONIHSRDLUMWCFGYPBVK'XJQZ"
BLANK = 0
RATE = 16_000
BANDS = 64
WINDOW = 400
HOP = 320
FFT = 512
HERE = Path(__file__).resolve().parent
TAPER = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(WINDOW) / WINDOW)


@dataclass
class Frame:
    key: str
    speaker: str
    label: str
    data: bytes


def frames(n):
    if n < WINDOW:
        raise ValueError("need at least 25 ms")
    return 1 + (n - WINDOW) // HOP


def transcript(s):
    return re.sub("[^A-Z']+", " ", s.replace("’", "'").upper()).strip()


def symbols(s):
    if not s or not re.fullmatch(r"[A-Z']+(?: [A-Z']+)*", s):
        raise ValueError("use uppercase English letters and single spaces")
    return [ALPHABET.index(k) for k in s.replace(" ", "|")]


def wordcount(s):
    return len(transcript(s).split())


def decode(ids):
    out = []
    prev = None
    for k in ids:
        if k != BLANK and prev != k:
            out.append(ALPHABET[k])
        prev = k
    return " ".join("".join(out).replace("|", " ").split())


def check_audio(row):
    parts = row.key.split("-")
    if (
        len(parts) != 3
        or not all(k.isnumeric() for k in parts)
        or parts[0] != row.speaker
        or not 0 < len(row.data) < 10_000_000
    ):
        raise ValueError("record identity")
    with sf.SoundFile(io.BytesIO(row.data)) as f:
        if (
            f.samplerate != RATE
            or f.channels != 1
            or f.format != "FLAC"
            or not WINDOW <= len(f) <= RATE * 60
        ):
            raise ValueError("expected single-channel, 16 kHz FLAC")
        samples = f.read(dtype="float32")
    if not np.isfinite(samples).all():
        raise ValueError("invalid samples")
    return samples


def standard(x):
    x = np.asarray(x)
    if x.ndim != 1 or x.size < WINDOW or not np.isfinite(x).all():
        raise ValueError("invalid waveform")
    y = x.astype(np.float64) - x.mean(dtype=np.float64)
    return y / np.sqrt(np.mean(y * y) + 1.0e-7)


def mel():
    # Natural log spacing is the Mel scale up to a constant.
    points = 700.0 * np.expm1(
        np.linspace(np.log1p(40 / 700.0), np.log1p(7750 / 700.0), BANDS + 2)
    )
    grid = np.arange(FFT // 2 + 1)[:, None] * (RATE / FFT)
    left = (grid - points[:-2]) / (points[1:-1] - points[:-2])
    right = (points[2:] - grid) / (points[2:] - points[1:-1])
    t = np.maximum(0, np.minimum(left, right))
    return t / t.sum(axis=0)


MEL = mel()


def analyze(audio):
    y = standard(audio)
    n = frames(len(y))
    padded = np.pad(y, (80, 80))
    blocks = np.lib.stride_tricks.sliding_window_view(padded, WINDOW)[::160][: 2 * n]
    spectrum = np.fft.rfft(blocks * TAPER, n=FFT, axis=1)
    power = spectrum.real**2 + spectrum.imag**2
    logs = np.log(np.maximum(1.0e-6, power @ MEL))
    scoped = (logs - 0.82 * logs.mean(0, keepdims=True) - 0.3) * 0.39
    return np.clip(scoped, -6.0, 6.0).reshape(n, 2 * BANDS).astype("f4")
