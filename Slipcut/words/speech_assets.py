"""Pin public upstream assets for the optional Slipcut word auditor.
No account, private audio or API keys. Nothing is uploaded.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import time
from pathlib import Path

import requests

LOCK = json.loads(Path(__file__).with_name("downloads.json").read_bytes())
ARCHIVES = {
    "dev-clean": "42e2234ba48799c1f50f24a7926300a1",
    "test-clean": "32fa31d27d2e1cad72775fee3f4849a9",
}
ROOT = Path("../artifacts")
MIRRORS = [
    "www.openslr.org",
    "openslr.trmal.net",
    "openslr.elda.org",
    "openslr.magicdatatech.com",
]
STEMS = {
    "readers": "datasets/openslr/librispeech_asr",
    "teacher": "facebook/wav2vec2-base-960h",
}


def hashsum(path, algorithm="sha256"):
    with path.open("rb") as f:
        return hashlib.file_digest(f, algorithm).hexdigest()


def verify(path, spec):
    if path.is_symlink() or not path.is_file():
        raise ValueError("missing file")
    if "md5" in spec:
        # For comparison with the integrity list supplied by the corpus host.
        ok = hashsum(path, "md5") == spec["md5"]
    elif path.stat().st_size != spec["size"]:
        ok = False
    elif spec.get("sha256"):
        ok = hashsum(path) == spec["sha256"]
    else:
        message = b"blob " + str(spec["size"]).encode() + b"\0" + path.read_bytes()
        ok = hashlib.sha1(message).hexdigest() == spec["blob"]
    if not ok:
        raise ValueError("integrity check failed for " + path.name)


def download(urls, path, spec, fetch):
    if path.exists() or not fetch:
        verify(path, spec)
        print("checked", path.name, flush=True)
        return
    path.parent.mkdir(exist_ok=True, parents=True)
    tmp = path.with_name(path.name + ".part")
    if tmp.is_symlink():
        raise ValueError("unsafe output")
    maximum = spec.get("size", 360 * 2**20)
    start = time.monotonic()
    for attempt in range(7):
        try:
            url = urls[attempt % len(urls)]
            k = tmp.stat().st_size if tmp.exists() else 0
            if k >= maximum:
                k = 0
            hdr = {"Accept-Encoding": "identity"}
            if k:
                hdr["Range"] = f"bytes={k}-"
            with requests.get(url, stream=True, timeout=(14, 95), headers=hdr) as r:
                r.raise_for_status()
                if not r.url.startswith("https://"):
                    raise ValueError("insecure redirect")
                if r.status_code == 206 and not r.headers.get(
                    "content-range", ""
                ).startswith(f"bytes {k}-"):
                    raise ValueError("bad range")
                if r.status_code != 206:
                    k = 0
                print(
                    "read", path.name, "attempt", attempt + 1, "offset", k, flush=True
                )
                with tmp.open("ab" if k else "wb") as f:
                    prev = k // (128 * 2**20)
                    for block in r.iter_content(2**20):
                        k += len(block)
                        if k > maximum:
                            raise ValueError("limit")
                        f.write(block)
                        if k // (128 * 2**20) > prev:
                            prev += 1
                            print(
                                "progress",
                                path.name,
                                k // 2**20,
                                round(time.monotonic() - start),
                                flush=True,
                            )
            verify(tmp, spec)
            if path.exists():
                raise FileExistsError(path)
            tmp.replace(path)
            print("verified", path.name, k, round(time.monotonic() - start), flush=True)
            return
        except (requests.RequestException, ValueError) as exc:
            print(
                "attempt failed",
                path.name,
                type(exc).__name__,
                getattr(getattr(exc, "response", None), "status_code", None),
                flush=True,
            )
            if isinstance(exc, ValueError) and tmp.is_file():
                tmp.unlink()
            time.sleep(min(18, 2 + attempt * 3))
    raise OSError("unable to fetch " + path.name)


def get(root, key, fetch):
    if key in ARCHIVES:
        archive = key + ".tar.gz"
        download(
            [f"https://{host}/resources/12/{archive}" for host in MIRRORS],
            root / archive,
            dict(md5=ARCHIVES[key]),
            fetch,
        )
        return
    entry = LOCK[key]
    if not re.fullmatch("[a-f0-9]{40}", entry["version"]) or not STEMS[key].endswith(
        entry["repo"]
    ):
        raise ValueError("revision")
    for name, spec in entry["files"].items():
        if not re.fullmatch(
            r"(config\.json|vocab\.json|preprocessor_config\.json|model\.safetensors|clean/train\.100/[0-9]{4}\.parquet)",
            name,
        ):
            raise ValueError("bad file")
        url = (
            "https://huggingface.co/"
            + STEMS[key]
            + "/resolve/"
            + entry["version"]
            + "/"
            + name
        )
        dest = root / "echo" / key / Path(name).name
        download([url, url + "?download=true"], dest, spec, fetch)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("parts", choices=[*STEMS, *ARCHIVES], nargs="+")
    p.add_argument("--root", type=Path, default=ROOT)
    p.add_argument("--fetch", action="store_true")
    args = p.parse_args()
    for key in args.parts:
        get(args.root, key, args.fetch)
