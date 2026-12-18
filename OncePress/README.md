# OncePress

[Open the demo](https://oncepress-trace-lab.huafeihua560.chatgpt.site/) · [Download original source](https://oncepress-trace-lab.huafeihua560.chatgpt.site/source.zip)

[![Find the print job that ran twice](../previews/OncePress.png)](https://oncepress-trace-lab.huafeihua560.chatgpt.site/)

A paired fault-injection study of a tiny print-room agent. If a receipt is lost, a second successful tool call can make the ledger *less* correct. The viewer keeps the Sentry span tree, model usage and final SQLite total side by side.

## Open the viewer

Node 24. The checked-in, synthetic `replay.json` needs no account, model server or cloud connection.

```sh
npm ci --ignore-scripts
npm test
npm run build
npm start
```

Open http://127.0.0.1:4314. Choose the lost-receipt case, inspect the timeout and the subsequent reservation key, then switch to the lost-request and healthy controls. Every plotted point links to its ordered pair. A single chart uses a shared linear time axis. The two runs were executed one at a time. Replay aligns their starts and slows time eightfold.

## Reproduce the measurement

Use Python 3.13 in a fresh virtual environment. The tests are offline and use stubbed model responses with real SDK instrumentation.

```sh
python -m pip install -r requirements.txt
python -m unittest discover -v
```

The captured run used sentry-sdk 3.1.0 and a local llama.cpp HTTP server, model alias `qwen35`, Qwen3.5-4B Q4_K_M, structured decoding, temperature 0, seed 71. Obtain the open model separately. The recorded GGUF SHA256 was `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4`. Example invocation from the folder containing the binary and weights:

```sh
llama-server --host 127.0.0.1 --port 9931 -m model.gguf -a qwen35 -c 32768 -np 1 --jinja --reasoning off --no-webui
```

With the server ready, run:

```sh
python experiment.py --out my-run.json
```

This makes one uncounted warm-up call and 72 independent trials. In a disposable copy, substitute the new file for `replay.json` and rebuild to explore it. Keep the standard 12 pairs per condition to match the viewer copy and regression suite. Each trial gets a separate temporary database. The retry happens at most once and the same pre-approved synthetic request is used in both policies. The tool itself performs the write, even though the model only extracts the arguments.

### Optional cloud replication

The distribution contains **local SDK evidence only**. The transport reads the actual serialized span batch. It sends nothing to Sentry by default. For a separate authorized run, set a dedicated test project's HTTPS `SENTRY_DSN` using a secure environment, run `python experiment.py --cloud --out cloud-run.json`, and clear the variable. The transport also forwards envelopes to the SDK's native transport. Only use these synthetic fixtures. The SDK may attach runtime and machine metadata. Keep raw events private, verify ingestion in Sentry and strip workspace details from any screenshot. A local file does not prove delivery.

In the `lab` environment filter on release `oncepress@1.0`. Locate the new root trace IDs in the output file. Inspect `lab.pair`, `lab.policy`, `lab.fault`, `lab.requested`, `lab.ledger_total` and child `lab.intent`. An uncertain call has `error.type=UnknownOutcome`. Each run gets a unique conversation. A second chat within the same conversation belongs to a retry. No message body is required to reproduce the result.

## Experiment and scope

- Six distinct prompts, each twice. Fault order rotates. Within each pair the first policy alternates across repetitions. Distinct trace, conversation and ledger per trial.
- Compare the deliberate defect (fresh intent on retry) with a bundled repair (reuse the extracted plan, reconcile by stable intent, enforce uniqueness and reject conflicting payloads). This study does not identify the separate causal effect of each component. A plain same-key repeat would also avoid a second debit here.
- The timeout is injected immediately before the write or immediately after a durable commit. There is no simulated network wait. The service owns both the quota and the receipt. A physical printer would require its own delivery guarantees.
- The benchmark checks actual extraction against the approved quantity and ink, and independently compares total debits with the intended quantity. A root span may succeed even when a child timed out. Check the denominator before extrapolating.
- Runtime usage comes from the model response. Reported API charge is zero for self-hosted inference. Energy, hardware and hosting expenses are unmeasured. Timing is machine-specific. The study cannot estimate production incident rates.
- The public projection contains selected fields only. No headers, prompts from real customers, private credentials, system paths or raw HTTP envelopes. The browser verifies pair completeness, trace parents, monotone timing, token counts and ledger flags before rendering. These are consistency checks, not cryptographic provenance.

## Project map

| File | Responsibility |
| --- | --- |
| ledger.py | Atomic debit and receipt binding, lookup and payload conflicts |
| press.py | Local tool-using agent, Sentry spans, transport and projection |
| experiment.py | Rotating fault schedule, counterbalancing, scoring and capture |
| src/study.mjs | Independent replay validation and descriptive statistics |
| src/main.mjs | Span inspector, replay, comparisons and linked plot |
| test/, test_*.py | Browser model tests, SDK contract and concurrent writes |

MIT. The agent, scripts and viewer were built with AI assistance. The model weights are separate. See [Qwen](https://huggingface.co/Qwen/Qwen3.5-4B), [llama.cpp](https://github.com/ggml-org/llama.cpp), [Sentry manual tracing](https://docs.sentry.io/platforms/python/agent-tracing/manual-instrumentation/), [Sentry Python SDK](https://github.com/getsentry/sentry-python), and THIRD_PARTY.txt for bundled browser dependencies.
