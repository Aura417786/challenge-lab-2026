"""One intentional fault at a time, instrumented with sentry-sdk 3.1."""

import json
import os
import urllib.request
import uuid
from contextlib import contextmanager
from dataclasses import asdict
from threading import Lock

import sentry_sdk as sentry
import sentry_sdk.ai
from sentry_sdk.transport import Transport

from ledger import Hold, KeyConflict, UnknownOutcome


class Recorder(Transport):
    """Keep only the SDK's serialized span records, never user data or headers."""

    def __init__(self, upstream=None):
        super().__init__()
        self.spans = []
        self.lock = Lock()
        self.upstream = upstream

    def capture_envelope(self, envelope):
        with self.lock:
            for item in envelope.items:
                if item.type == "span":
                    self.spans.extend(json.loads(item.get_bytes())["items"])
        if self.upstream:
            self.upstream.capture_envelope(envelope)

    def read(self):
        sentry.flush(timeout=10)
        with self.lock:
            return list(self.spans)

    def flush(self, timeout, callback=None):
        if self.upstream:
            self.upstream.flush(timeout, callback)

    def kill(self):
        if self.upstream:
            self.upstream.kill()


def observe(cloud=False):
    options = {
        "traces_sample_rate": 1.0,
        "default_integrations": False,
        "auto_enabling_integrations": False,
        "server_name": "local-press",
        "environment": "lab",
        "release": "oncepress@1.0",
        "data_collection": {"gen_ai": {"inputs": False, "outputs": False}},
    }
    recorder = Recorder()
    if cloud:
        dsn = os.environ.get("SENTRY_DSN")
        if not dsn or not dsn.startswith("https://"):
            raise ValueError("Set a dedicated HTTPS SENTRY_DSN for --cloud")
        sentry.init(dsn=dsn, **options)
        client = sentry.get_client()
        if client.transport is None:
            raise ValueError("Sentry transport unavailable")
        recorder.upstream = client.transport
        client.transport = recorder
    else:
        sentry.init(dsn="", transport=recorder, **options)
    return recorder


def ask_local(request):
    schema = {
        "type": "object",
        "properties": {
            "ink": {"type": "string", "enum": ["coral", "indigo"]},
            "copies": {"type": "integer", "minimum": 1, "maximum": 200},
        },
        "required": ["ink", "copies"],
        "additionalProperties": False,
    }
    options = {
        "model": "qwen35",
        "temperature": 0,
        "max_tokens": 70,
        "seed": 71,
        "messages": [
            {
                "role": "system",
                "content": "Read a confirmed print reservation. Extract the ink and total number of prints. Return only JSON with ink and copies.",
            },
            {"role": "user", "content": request},
        ],
        "response_format": {
            "type": "json_schema",
            "json_schema": {"name": "print_request", "strict": True, "schema": schema},
        },
    }
    post = urllib.request.Request(
        "http://127.0.0.1:9931/v1/chat/completions",
        data=json.dumps(options).encode("utf8"),
        headers={"Content-Type": "application/json"},
    )
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(post, timeout=90) as response:
        return json.load(response)


def capture_plan(request):
    answer = ask_local(request)
    hold = Hold(**json.loads(answer["choices"][0]["message"]["content"]))
    usage = answer["usage"]
    input_n, output_n = usage["prompt_tokens"], usage["completion_tokens"]
    if any(type(n) is not int or n <= 0 for n in (input_n, output_n)):
        raise ValueError("Invalid token accounting")
    return hold, input_n, output_n, answer["model"]


@contextmanager
def scope(operation, name, **extras):
    attrs = {
        "sentry.op": "gen_ai." + operation,
        "gen_ai.operation.name": operation,
        "gen_ai.pipeline.name": "oncepress",
        "gen_ai.agent.name": "press",
        **extras,
    }
    with sentry.start_span(name=operation + " " + name, attributes=attrs) as span:
        try:
            yield span
        except Exception as exc:
            span.status = "error"
            span.set_attribute("error.type", type(exc).__name__)
            raise


class Agent:
    """The fixture supplies explicit user approval. The model never mints intents."""

    def __init__(self, db, model=capture_plan):
        self.db = db
        self.model = model

    def plan(self, request):
        with scope(
            "chat",
            "qwen35",
            **{"gen_ai.provider.name": "llama.cpp", "gen_ai.request.model": "qwen35"},
        ) as span:
            hold, nin, nout, name = self.model(request)
            for field, value in {
                "gen_ai.response.model": name,
                "gen_ai.usage.input_tokens": nin,
                "gen_ai.usage.output_tokens": nout,
                "gen_ai.cost.total_tokens": 0.0,
            }.items():
                span.set_attribute(field, value)
            return hold

    def tool(self, name, key, hold, fault="none"):
        # This lab only handles the fixed synthetic title-free print queue.
        fields = {
            "gen_ai.tool.name": name,
            "gen_ai.tool.call.id": uuid.uuid4().hex,
            "gen_ai.tool.call.arguments": json.dumps(
                {"intent": key, **(asdict(hold) if name == "reserve" else {})}
            ),
            "lab.intent": key,
        }
        with scope("execute_tool", name, **fields) as span:
            if name == "lookup":
                receipt = self.db.lookup(key)
            elif fault == "before":
                raise UnknownOutcome("receipt timed out")
            else:
                receipt = self.db.reserve(hold, key, lose_reply=fault == "after")
            span.set_attribute(
                "gen_ai.tool.call.result", json.dumps({"found": bool(receipt)})
            )
            return receipt

    def run(self, request, key, policy, fault, pair):
        if policy not in ("replan", "reconcile") or fault not in (
            "none",
            "before",
            "after",
        ):
            raise ValueError("Unknown experiment configuration")
        with sentry.new_scope():
            sentry.new_trace()
            sentry_sdk.ai.set_conversation_id("press-" + uuid.uuid4().hex[:16])
            fields = {"lab.policy": policy, "lab.fault": fault, "lab.pair": pair}
            with scope("invoke_agent", "press", **fields) as root:
                hold = self.plan(request)
                try:
                    response = self.tool("reserve", key, hold, fault)
                except UnknownOutcome:
                    if policy == "replan":
                        # Deliberately broken baseline. A fresh call ID becomes
                        # a fresh debit key, even for an identical payload.
                        response = self.tool(
                            "reserve", key + "-retry", self.plan(request)
                        )
                    else:
                        response = self.tool("lookup", key, hold)
                        if response is None:
                            response = self.tool("reserve", key, hold)
                        if (response["ink"], response["copies"]) != (
                            hold.ink,
                            hold.copies,
                        ):
                            raise KeyConflict("A different action owns this intent")
                root.set_attribute("lab.requested", hold.copies)
                root.set_attribute("lab.ledger_total", self.db.total())
                return response


def project(spans):
    """Allow-list for a public report. All timing and token fields come from the SDK."""
    out = []
    for span in spans:
        a = {k: v["value"] for k, v in span["attributes"].items()}
        kind = a.get("gen_ai.operation.name")
        if kind not in ("invoke_agent", "chat", "execute_tool"):
            continue
        label = (
            a.get("gen_ai.tool.name")
            or a.get("gen_ai.response.model")
            or a["gen_ai.agent.name"]
        )
        out.append(
            {
                "name": label,
                "kind": kind,
                "trace": span["trace_id"],
                "span": span["span_id"],
                "parent": span.get("parent_span_id"),
                "conversation": a.get("gen_ai.conversation.id"),
                "start": span["start_timestamp"],
                "end": span["end_timestamp"],
                "input": a.get("gen_ai.usage.input_tokens", 0),
                "output": a.get("gen_ai.usage.output_tokens", 0),
                "failed": bool(a.get("error.type")),
                "error": a.get("error.type"),
                "key": a.get("lab.intent"),
            }
        )
    return sorted(out, key=lambda r: r["start"])
