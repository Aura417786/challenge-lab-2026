"""Fix the decision task and exact files before accessing test-clean.
This is a local change detector, not third-party registration.
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

from challenge import HERE, TEST_COUNT
from speech_assets import ARCHIVES, hashsum
from tradeoff import SEED, B

FILES = """alphabet.py speech_assets.py downloads.json reeldata.py mentor.py student.py
train_letters.py dot.wat dot.mjs phonetics.mjs reader.mjs compare.mjs review.mjs
challenge.py reels.mjs tradeoff.py seal.py counts.py
evidence.mjs spot.mjs spot_data.py spot_cases.mjs spot_variants.py spot_fit.py""".split()
LOCK = HERE / "word-freeze.json"


def fingerprint(file):
    if file.is_symlink() or not file.is_file():
        raise ValueError("Not a regular file")
    return hashsum(file)


def ensure(path, digest):
    if fingerprint(path) != digest:
        raise ValueError("Changed file " + path.name)


def design():
    return dict(
        name="test-clean",
        official_md5=ARCHIVES["test-clean"],
        per_reader=TEST_COUNT,
        selection="First eligible items per speaker by SHA-256 order. At least five words, 2.25 to 14 seconds. No train or dev speaker may recur.",
        positive="swap",
        negative="original",
        observation="line in its original time span",
        intervention="Within the same speaker, sort lines by letter count and pair neighbors. Exchange text in every pair, with no change to audio or boundaries.",
        operating_point="A useful review screen should flag >=80% of swapped lines and <=5% of unchanged lines on this constructed task. Report both even on failure.",
        secondary=[
            "reciprocal pointers, among all interventions and among proposed pairs",
            "one swapped pair in an otherwise correct batch",
            "false reciprocal proposals when all six corresponding audio lines are absent, clean and under hiss",
            "durations under four seconds and letter-count differences of at most two",
            "same boundaries with the second half copied from the other line",
            "a suffix exchange with independent word boundaries in each line from a hash of its ID, clean and noisy. No complete swap is correct in this condition. Include chance repetitions of words.",
            "replace one central word with a similarly sized word",
            "check at most one pointer per line, suppressed on flagged and unassessed lines. Measure exact index recall and precision for center and uniformly hashed positions, clean and 12 dB hiss. Separately report unnecessary prompts on unchanged lines.",
            "replacement from the partner text, distinct word with minimal absolute length difference, ties in reading order. Hash version zero never used for fitting.",
            "add 12 dB white-noise SNR to both intact and exchanged references",
        ],
        comparison="Absolute log-deviation from the median letters per second. Same fit readers with a clean upper-tail cutoff on calibration readers.",
        keep_abstentions=True,
        cluster_bootstrap=B,
        seed=SEED,
        interval="Two-sided 95% percentile bootstrap over readers, same resamples for all line rates",
        caveat="English read speech. No conclusion about every accent, word, language, edit, background sound, or the accuracy of a whole transcript.",
    )


def validate():
    record = json.loads(LOCK.read_bytes())
    if record["design"] != design() or sorted(record["source"]) != sorted(FILES):
        raise ValueError("Changed design")
    for k, d in record["source"].items():
        ensure(HERE / k, d)
    return record


def verify(weights, policy):
    data = validate()
    ensure(weights, data["weights"])
    ensure(policy, data["policy"])


def match(policy, reference):
    data = validate()
    ensure(policy, data["policy"])
    ensure(reference, data["reference"])


def freeze(weights, policy, reference, learning):
    src = {k: fingerprint(HERE / k) for k in FILES}
    digest = fingerprint(weights)
    r = json.loads(reference.read_bytes())
    if (
        r["model"] != digest
        or r["rule"] != fingerprint(policy)
        or not r["engine"]
        or not r.get("pointer")
        or not json.loads(policy.read_bytes()).get("pointer")
        or any(src[k] != v for k, v in r["engine"].items())
    ):
        raise ValueError("Policy used different inference code or model")
    t = json.loads(learning.read_bytes())
    best = min(t["epochs"], key=lambda p: (p["cer"], p["wer"], p["epoch"]))
    if not (
        best["epoch"] == t["selected"]
        and best["pack"] == digest
        and len(t["epochs"]) == t["config"]["epochs"]
        and not t["config"]["quick"]
        and all(src[k + ".py"] == v for k, v in t["code"].items())
    ):
        raise ValueError("Training provenance")
    data = dict(
        locked_utc=datetime.now(timezone.utc).isoformat(),
        design=design(),
        source=src,
        weights=digest,
        policy=fingerprint(policy),
        reference=fingerprint(reference),
        training=fingerprint(learning),
    )
    with LOCK.open("x", encoding="utf8", newline="\n") as f:
        f.write(json.dumps(data, indent=2, sort_keys=True) + "\n")
    verify(weights, policy)
    match(policy, reference)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("mode", choices=("freeze", "verify"))
    p.add_argument("--weights", type=Path, default=HERE / "letters.slp")
    p.add_argument("--policy", type=Path, default=HERE / "policy.json")
    p.add_argument("--reference", type=Path, default=HERE / "reference.json")
    p.add_argument("--learning", type=Path, default=HERE / "learn.json")
    a = p.parse_args()
    if a.mode == "freeze":
        freeze(a.weights, a.policy, a.reference, a.learning)
    else:
        verify(a.weights, a.policy)
        match(a.policy, a.reference)
        ensure(a.learning, validate()["training"])
    print("Verified", fingerprint(LOCK))
