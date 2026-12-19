"""Build training features and developer-only speech checks.

Keep reassembled audio and text in the private experiment directory. Select
complete speakers in either half of dev-clean with a fixed name-independent
hash. The independent test-clean archive has a separate evaluation command.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import tarfile
import time
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from threadpoolctl import threadpool_limits

from alphabet import RATE, Frame, analyze, check_audio, frames, symbols, transcript
from speech_assets import LOCK, ROOT, get, hashsum, verify

OUT = Path("../words7")
BLOCK = 112
KEY = re.compile(r"[0-9]{1,6}-[0-9]{1,8}-[0-9]{1,7}")


@dataclass
class Sample:
    key: str
    text: str
    audio: np.ndarray
    x: np.ndarray
    usage: str

    @property
    def reader(self):
        return self.key.split("-")[0]


def draw(k):
    return hashlib.sha256(("slipcut/v1/" + k).encode()).hexdigest()


def stage(reader, source):
    if not str(reader).isnumeric():
        raise ValueError("Bad reader identifier")
    if source == "test-clean":
        return "test"
    if source == "dev-clean":
        return (
            "tune"
            if int(draw("validation/" + str(reader))[:6], 16) % 2 == 0
            else "measure"
        )
    if source == "training":
        return "training"
    raise ValueError("data source")


def orders(entries, tag, count):
    buckets = {}
    pool = set()
    for key, raw in entries:
        if key in pool or not KEY.fullmatch(key):
            raise ValueError("duplicate or invalid utterance")
        pool.add(key)
        speaker = key.split("-")[0]
        stage(speaker, tag)
        if len(transcript(raw).split()) < 5:
            continue
        buckets.setdefault(speaker, []).append(key)
    return [
        k
        for speaker in sorted(buckets, key=draw)
        for k in sorted(buckets[speaker], key=draw)[:count]
    ]


def pick_transcript(key, line):
    name, raw = line.strip().split(maxsplit=1)
    if name != key:
        raise ValueError("changed transcript")
    return transcript(raw)


def fit_length(n, text, *, training=False):
    if (
        not text
        or n < RATE * (1.5 if training else 2.25)
        or n > RATE * (18 if training else 14)
    ):
        return False
    if not training and len(text.split()) < 5:
        return False
    seq = symbols(text)
    extra = sum(a == b for a, b in zip(seq[:-1], seq[1:], strict=True))
    return len(seq) > 4 and len(seq) + extra + 4 < frames(n)


def make_record(key, label, x, usage):
    full = transcript(label)
    if (
        not KEY.fullmatch(key)
        or not full
        or usage not in ("training", "tune", "measure", "test")
    ):
        raise ValueError("sample")
    symbols(full)
    return Sample(key, full, x, analyze(x).astype("f2"), usage)


def pack_groups(lengths, budget, limit):
    lengths = np.asarray(lengths)
    if (
        lengths.ndim != 1
        or not len(lengths)
        or limit < 1
        or lengths.min() < 1
        or lengths.max() > budget
    ):
        raise ValueError("batch budget")
    pool = []
    tmp = []
    for index in lengths.argsort(kind="stable"):
        if tmp and (len(tmp) >= limit or (len(tmp) + 1) * lengths[index] > budget):
            pool.append(tmp)
            tmp = []
        tmp.append(int(index))
    return pool + ([tmp] if tmp else [])


def group_frames(file, samples):
    if not samples or len({s.key for s in samples}) != len(samples):
        raise ValueError("nonunique block")
    if file.exists():
        raise FileExistsError(file)
    file.parent.mkdir(exist_ok=True, parents=True)
    with file.with_suffix(".part").open("wb") as f:
        np.savez(
            f,
            audio=np.concatenate([s.audio for s in samples]),
            x=np.concatenate([s.x for s in samples]),
            size=np.array([len(s.audio) for s in samples], np.int32),
            key=np.array([s.key for s in samples], str),
            text=np.array([s.text for s in samples], str),
            usage=np.array([s.usage for s in samples], str),
        )
    file.with_suffix(".part").replace(file)


def load_block(path):
    with np.load(path, allow_pickle=False) as f:
        audio = f["audio"]
        x = f["x"]
        sizes = f["size"]
        rows = []
        a = b = 0
        for key, t, y, n in zip(f["key"], f["text"], f["usage"], sizes, strict=True):
            n = int(n)
            count = frames(n)
            rows.append(
                Sample(str(key), str(t), audio[a : a + n], x[b : b + count], str(y))
            )
            a += n
            b += count
    if len(audio) != a or x.shape != (b, 128) or not np.isfinite(x).all():
        raise ValueError("invalid block dimensions")
    return rows


def read_clean(root, tag="dev-clean", count=16, *, test=False):
    if not (tag == "dev-clean" or (test and tag == "test-clean")):
        raise ValueError("only the frozen evaluator may read the independent test")
    get(root, tag, False)
    src = root / (tag + ".tar.gz")
    labels = {}
    stored = {}
    with tarfile.open(src, "r|gz") as archive:
        for entry in archive:
            if not entry.isreg() or entry.size > 5_000_000:
                continue
            leaf = entry.name.rsplit("/", 1)[-1]
            if leaf.endswith(".trans.txt"):
                for item in (
                    archive.extractfile(entry).read().decode("utf8").splitlines()
                ):
                    if not item.strip():
                        continue
                    key = item.split()[0]
                    if key in labels:
                        raise ValueError("repeated key")
                    labels[key] = pick_transcript(key, item)
            if leaf.endswith(".flac"):
                key = leaf[:-5]
                if not KEY.fullmatch(key) or key in stored:
                    raise ValueError("unexpected recording")
                stored[key] = archive.extractfile(entry).read()
    if set(labels) != set(stored):
        raise ValueError("unpaired recordings")
    speakers = {}
    # Take the first eligible recordings per reader, in hash order.
    for k in orders(labels.items(), tag, len(labels)):
        speaker = k.split("-")[0]
        if speakers.get(speaker, 0) >= count:
            continue
        task = stage(speaker, tag)
        audio = check_audio(Frame(k, speaker, labels[k], stored[k]))
        if not fit_length(len(audio), labels[k]):
            continue
        speakers[speaker] = speakers.get(speaker, 0) + 1
        yield make_record(k, labels[k], audio, task)
    if not speakers or min(speakers.values()) < count:
        raise ValueError("insufficient validation examples")


def read_training(file):
    import pyarrow.parquet as pq

    part = pq.ParquetFile(file)
    for buf in part.iter_batches(batch_size=40):
        for row in buf.to_pylist():
            key = str(row["id"])
            speaker = str(row.get("speaker_id", key.split("-")[0]))
            label = transcript(row["text"])
            data = row["audio"]
            raw = data["bytes"] if isinstance(data, dict) else data
            audio = check_audio(Frame(key, speaker, label, raw))
            if not fit_length(len(audio), label, training=True):
                continue
            yield make_record(key, label, audio, "training")


def document(path, record):
    tmp = path.with_suffix(".partial")
    tmp.write_text(
        json.dumps(record, indent=1, sort_keys=True, allow_nan=False) + "\n",
        encoding="utf8",
    )
    tmp.replace(path)


def save(root, tag, stream, inputs):
    dst = root / tag
    dst.mkdir(parents=True, exist_ok=True)
    spec = dict(
        inputs=inputs,
        features=hashsum(Path(__file__).with_name("alphabet.py")),
        select=hashsum(Path(__file__)),
        block=BLOCK,
    )
    info = dst / "manifest.json"
    if info.exists():
        prev = json.loads(info.read_bytes())
        if prev["version"] != spec:
            raise ValueError("reader changed")
        for p, h in prev["pieces"].items():
            if hashsum(dst / p) != h:
                raise ValueError("incomplete output")
        print(tag, "verified", prev["size"], flush=True)
        return
    if list(dst.glob("*.npz")):
        raise FileExistsError("partial dataset, choose an empty destination")
    now = time.perf_counter()
    pieces = {}
    cases = []

    def persist():
        k = f"block-{len(pieces):03}.npz"
        group_frames(dst / k, cases)
        pieces[k] = hashsum(dst / k)
        cases.clear()
        if len(pieces) % 5 == 0:
            print(tag, len(pieces), round(time.perf_counter() - now, 1), flush=True)

    readers = {}
    keys = set()
    duration = 0
    for item in stream:
        if item.key in keys:
            raise ValueError("duplicate")
        keys.add(item.key)
        if item.usage == "test":
            raise ValueError("independent test")
        readers[item.reader] = item.usage
        duration += len(item.audio)
        cases.append(item)
        if len(cases) == BLOCK:
            persist()
    if cases:
        persist()
    record = dict(
        version=spec,
        readers=readers,
        size=len(keys),
        samples=duration,
        seconds=round(duration / RATE, 3),
        pieces=pieces,
        order=draw("|".join(sorted(keys))),
    )
    document(info, record)
    print(
        tag,
        len(keys),
        len(readers),
        round(duration / RATE, 1),
        round(time.perf_counter() - now, 1),
        flush=True,
    )


def main(root, dest, mode):
    if mode == "development":
        save(
            dest,
            "validation",
            read_clean(root),
            {"dev": hashsum(root / "dev-clean.tar.gz")},
        )
    else:
        files = LOCK["readers"]["files"]
        for f, sig in files.items():
            path = root / "echo" / "readers" / Path(f).name
            if mode not in ("training", path.stem):
                continue
            verify(path, sig)
            save(dest, path.stem, read_training(path), {f: sig["sha256"]})


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "mode",
        choices=[
            "development",
            "training",
            *[Path(f).stem for f in LOCK["readers"]["files"]],
        ],
    )
    p.add_argument("--root", type=Path, default=ROOT)
    p.add_argument("--out", type=Path, default=OUT)
    a = p.parse_args()
    with threadpool_limits(1):
        main(a.root, a.out, a.mode)
