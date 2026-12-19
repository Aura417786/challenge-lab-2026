"""Small bidirectional CTC reader used only to challenge caption text.

Two halves per frame share one time step. Quantization is symmetric, with
one scale per output channel. The web format has a fixed parameter order.
Do not deserialize executable objects.
"""

from __future__ import annotations

import json
import struct
from dataclasses import asdict, dataclass

import numpy as np
import torch
from safetensors import safe_open
from safetensors.torch import save_file
from torch import nn
from torch.nn import functional as F
from torch.nn.utils.rnn import pack_padded_sequence, pad_packed_sequence

from alphabet import ALPHABET, symbols
from speech_assets import hashsum

MAGIC = b"SCLETT01"
V = len(ALPHABET)
D = 128


@dataclass(frozen=True)
class Settings:
    width: int = 160
    depth: int = 3
    dropout: float = 0.19

    def __post_init__(self):
        if (
            type(self.width) is not int
            or not 16 <= self.width <= 256
            or self.width % 16
            or type(self.depth) is not int
            or not 1 <= self.depth <= 5
            or not 0 <= self.dropout < 0.6
        ):
            raise ValueError("reader size")


def edge(t):
    # Center frame flanked by its immediate neighbors. Zero for missing audio.
    x = F.pad(t, (0, 0, 1, 1))
    return torch.cat((x[:, :-2], x[:, 1:-1], x[:, 2:]), dim=2)


class LetterNet(nn.Module):
    def __init__(self, cfg: Settings):
        super().__init__()
        k = cfg.width
        self.cfg = cfg
        self.proj = nn.Linear(3 * D, 2 * k)
        self.inputnorm = nn.LayerNorm(2 * k)
        self.in_drop = nn.Dropout(cfg.dropout * 0.48)
        # The fused multi-layer GRU with nonzero internal dropout caused a
        # reproducible process-exit failure on our Windows CUDA test host.
        # Apply the same type of dropout explicitly between single layers.
        self.listen = nn.ModuleList(
            nn.GRU(
                2 * k,
                k,
                num_layers=1,
                batch_first=True,
                bidirectional=True,
                dropout=0.0,
            )
            for _ in range(cfg.depth)
        )
        self.between = nn.Dropout(cfg.dropout)
        self.final = nn.LayerNorm(2 * k)
        self.out_drop = nn.Dropout(cfg.dropout * 0.36)
        self.labels = nn.Linear(2 * k, V)

    def forward(self, x, lengths):
        if (
            x.ndim != 3
            or x.shape[-1] != D
            or lengths.shape != (x.shape[0],)
            or lengths.device.type != "cpu"
            or not (1 <= int(lengths.min()) <= int(lengths.max()) <= x.shape[1])
        ):
            raise ValueError("batch size or padding")
        # All values outside the true sequence must already be zero.
        z = self.in_drop(F.relu(self.inputnorm(self.proj(edge(x)))))
        packed = pack_padded_sequence(
            z, lengths, batch_first=True, enforce_sorted=False
        )
        out = packed
        for i, block in enumerate(self.listen):
            if i:
                out = torch.nn.utils.rnn.PackedSequence(
                    self.between(out.data),
                    out.batch_sizes,
                    out.sorted_indices,
                    out.unsorted_indices,
                )
            out, _ = block(out)
        result, _ = pad_packed_sequence(out, batch_first=True, total_length=x.shape[1])
        return self.labels(self.out_drop(self.final(result))).float()


def targets(texts):
    labels = [symbols(t) for t in texts]
    return torch.tensor(
        [k for row in labels for k in row], dtype=torch.long
    ), torch.tensor(list(map(len, labels)), dtype=torch.long)


def objective(output, teacher, lengths, truth, *, mix=0.34, temp=1.72):
    if (
        not 0.0 <= mix <= 1.0
        or temp <= 0
        or output.shape != teacher.shape
        or output.shape[-1] != V
    ):
        raise ValueError("bad settings")
    logits = output.float()
    visible = torch.arange(output.shape[1], device=output.device)[None, :] < lengths[
        :, None
    ].to(output.device)
    y = teacher.float()
    prob = torch.softmax(y / temp, dim=-1)
    w = (0.46 + 1.6 * (1.0 - prob[:, :, 0])) * visible
    d = F.kl_div(F.log_softmax(logits / temp, dim=-1), prob, reduction="none").sum(-1)
    divergence = (d * w).sum() / w.sum().clamp(min=0.1)
    ids, width = truth
    loss = F.ctc_loss(
        logits.log_softmax(-1).transpose(0, 1),
        ids.to(logits.device),
        lengths,
        width,
        blank=0,
        reduction="mean",
        zero_infinity=True,
    )
    return (1 - mix) * (temp * temp) * divergence + mix * loss


def save_model(net, dst):
    weights = {
        k: v.detach().cpu().float().contiguous() for k, v in net.state_dict().items()
    }
    if not all(torch.isfinite(v).all().item() for v in weights.values()):
        raise ValueError("bad fit")
    dst.parent.mkdir(parents=True, exist_ok=True)
    temp = dst.with_suffix(".writing")
    save_file(
        weights, temp, metadata=dict(cfg=json.dumps(asdict(net.cfg)), symbols=ALPHABET)
    )
    temp.replace(dst)
    return hashsum(dst)


def open_model(path, digest):
    if hashsum(path) != digest:
        raise ValueError("different checkpoint")
    with safe_open(str(path), framework="pt", device="cpu") as data:
        spec = data.metadata()
        if spec.get("symbols") != ALPHABET:
            raise ValueError("unknown labels")
        net = LetterNet(Settings(**json.loads(spec["cfg"])))
        if set(data.keys()) != set(net.state_dict()):
            raise ValueError("keys")
        state = {}
        for k, s in net.state_dict().items():
            value = data.get_tensor(k)
            if (
                value.shape != s.shape
                or value.dtype != torch.float32
                or not torch.isfinite(value).all()
            ):
                raise ValueError("bad tensor")
            state[k] = value
    net.load_state_dict(state)
    return net.eval()


def fields(cfg):
    # Names/dimensions are implicit and shared with the tiny JS decoder.
    yield "proj.weight"
    yield "proj.bias"
    yield "inputnorm.weight"
    yield "inputnorm.bias"
    for i in range(cfg.depth):
        for suffix in ("", "_reverse"):
            for key in ("weight_ih", "weight_hh", "bias_ih", "bias_hh"):
                yield f"listen.{i}.{key}_l0{suffix}"
    yield "final.weight"
    yield "final.bias"
    yield "labels.weight"
    yield "labels.bias"


def build_pack(net):
    cfg = net.cfg
    state = net.state_dict()
    if set(fields(cfg)) != set(state):
        raise ValueError("parameters not represented")
    buf = bytearray(MAGIC + struct.pack("<HHHH", cfg.width, cfg.depth, D, V))
    for name in fields(cfg):
        x = state[name].detach().cpu().float().numpy()
        if not np.isfinite(x).all():
            raise ValueError("bad weights")
        if x.ndim == 1:
            buf.extend(x.astype("<f4").tobytes())
        elif x.ndim == 2:
            scale = np.maximum(np.max(np.abs(x), axis=1), 1.0e-7) / 127.0
            codes = np.round(x / scale[:, None]).clip(-127, 127).astype("i1")
            buf.extend(scale.astype("<f4").tobytes())
            buf.extend(codes.tobytes())
        else:
            raise ValueError("unknown vector")
    return bytes(buf)


def decode_pack(blob):
    if len(blob) < 16 or not blob.startswith(MAGIC):
        raise ValueError("bad weight header")
    k, d, n, out = struct.unpack_from("<HHHH", blob, 8)
    if n != D or out != V:
        raise ValueError("not a letter model")
    cfg = Settings(width=k, depth=d)
    p = 16

    def read(count, dtype="<f4"):
        nonlocal p
        arr = np.frombuffer(blob, dtype=dtype, offset=p, count=count)
        p += arr.nbytes
        return arr

    net = LetterNet(cfg)
    state = net.state_dict()
    for key in fields(cfg):
        size = state[key].shape
        if len(size) == 1:
            x = read(size[0]).copy()
        else:
            scale = read(size[0])
            if np.any(scale <= 0):
                raise ValueError("scale")
            x = (
                read(int(np.prod(size)), "i1").reshape(*size).astype("f4")
                * scale[:, None]
            )
        if not np.isfinite(x).all():
            raise ValueError("invalid tensor")
        state[key] = torch.from_numpy(x)
    if p != len(blob):
        raise ValueError("unread bytes")
    net.load_state_dict(state)
    return net.eval()
