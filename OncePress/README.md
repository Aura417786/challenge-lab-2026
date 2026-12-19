# OncePress

[Open the demo](https://oncepress-trace-lab.huafeihua560.chatgpt.site/) · [Download original source](https://oncepress-trace-lab.huafeihua560.chatgpt.site/source.zip)

[![Did a failed write spend my print credits?](../previews/OncePress.png)](https://oncepress-trace-lab.huafeihua560.chatgpt.site/#lock)

A print agent can confirm a single order and spend the quota twice. It can also report failure on an order that already went through. OncePress pairs each Sentry SDK trace with the state of an independent SQLite print ledger.

## Start with one order

[Compare the retries](https://oncepress-trace-lab.huafeihua560.chatgpt.site/#lock) · [Open the receipt desk](https://oncepress-trace-lab.huafeihua560.chatgpt.site/watch.html) · [See the double debit](https://oncepress-trace-lab.huafeihua560.chatgpt.site/#experiment)

1. Start with **Lost receipt** and a **Busy writer**. Both ledgers spent the intended 12 credits. One policy gets a receipt. The other sees an error.
2. Switch to **Lost request**. Both ledgers are empty. A lookup can succeed without finding a receipt.
3. Return to **Lost receipt**, turn off the busy writer and try **Save the plan**. The agent can spend half the tokens and still charge twice. Try **Keep the key** to see the difference.
4. Select any operation to inspect the SDK IDs, exact error, timing, and the final ledger. The table below the traces includes the other two single-change comparisons.

All linked examples are recorded local runs with fictional print orders. The web app requires no account. The public deployment never runs a model or receives capture files through the app.

## Build the viewer

Use Node 24. The SDK capture files are committed with the source.

~~~sh
npm ci --ignore-scripts
npm test
npm run build
npm start
~~~

Open http://127.0.0.1:4314/ and http://127.0.0.1:4314/watch.html. The first comparison aligns the two roots at time zero for playback. The plots use the same linear time scale and slow motion runs at one eighth speed. The trials executed sequentially. The follow-up compares counts. Its CPU configuration and workload differed from the original capture. Do not pool these timings.

## Reproduce a pair

Use Python 3.13, SQLite with STRICT tables and a fresh virtual environment. The tests stub the model response while running real database operations and Sentry SDK instrumentation.

~~~sh
python -m pip install -r requirements.txt
python -m unittest discover -v
~~~

Obtain a local llama.cpp server and the [Qwen3.5-4B Q4_K_M GGUF](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/blob/e87f176479d0855a907a41277aca2f8ee7a09523/Qwen3.5-4B-Q4_K_M.gguf) separately. Captures used model alias `qwen35`, JSON schema decoding, temperature 0, seed 71, Sentry SDK 3.1.0 and GGUF SHA-256 `00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4`. Name the file `model.gguf` or substitute its path. The follow-up used this CPU configuration. The ZIP builder fixes ZIP member timestamps to 2000-01-01 for repeatable packaging. Actual UTC run times live in the JSON records.

~~~sh
llama-server --host 127.0.0.1 --port 9931 -m model.gguf -a qwen35 -c 2048 -np 1 -t 3 -tb 3 --device none -ngl 0 --jinja --reasoning off --no-webui
~~~

In a second terminal, with the server running and the web build complete, run one of these commands.

~~~sh
python live.py --out pair.json
python live.py --condition before-busy --out my-control.json
python show.py --pair key --condition after
python show.py --pair tour --out tour.json
~~~

- `live.py` prints a private loopback link. Open it within two minutes. Opening the monitor initiates exactly one preselected pair. The browser reads a stream of events. The terminal controls the experiment. Keep the link private and close the process with Ctrl+C when finished.
- `show.py` provides a terminal-only alternative. Add `--json-lines` for a structured stream. To examine a saved file from either command, use **Open local JSON** on the receipt desk. The file is checked in the browser. This check tests consistency, not provenance.
- Choose `--order 1` through `--order 10`. The pairs are `plan` (A/B), `stable` (C/D), `key` (B/D), `ask` (A/C), `read` (D/E), and `bundle` (A/E). Conditions are `after`, `before`, `none`, `after-busy` and `before-busy`. `show.py --pair tour` uses all five policies after commit and D/E in the other four conditions. Each command creates fresh ledgers and trace IDs. Choose new paths for outputs.
- `demo.json` is a separate local tour of order 01 with 13 traces, 15 model calls and 54 SDK spans. It is excluded from both study totals.

## Two measurements

~~~sh
python experiment.py --out my-run.json
python isolation.py --out my-study.json
~~~

Each command warms the model once outside the experiment and stores a projected JSON report. To view another measurement, replace the corresponding sample in a disposable checkout, keep all fixtures and rerun the tests and build. The publisher accepts local examples only.

### Discovery · 72 runs

`replay.json` covers six prompts twice, two policies and three timing conditions. Fault order rotates and the pair order alternates. The original capture used a 32,768-token context limit. There was no synthetic network wait. With the reply lost after commit, both policies returned twelve successes. The deliberate defect spent 208 excess credits. The repair spent zero excess credits and cut token use from 1,564 to 782. This first comparison changed three decisions at once.

### Controlled follow-up · 250 runs

`isolation.json` covers ten distinct orders worth 191 credits, five policies and five conditions. Each policy appears twice in each position within each condition. Each ordered pair of distinct policies appears twice as neighbors. Every trial has a new database and a new conversation. A separate connection reads the ledger after the recovery window closes.

| Policy | Plan after timeout | Retry key | First recovery step | Tokens | Excess credits | Receipts linked | Receipts when busy |
|---|---|---|---|---:|---:|---:|---:|
| A · Replan | Extract again | New | Write | 1,304 | 191 | 0/10 | 0/10 |
| B · Cache | Reuse | New | Write | 652 | 191 | 0/10 | 0/10 |
| C · Replan on same key | Extract again | Original | Write | 1,304 | 0 | 10/10 | 0/10 |
| D · Repeat | Reuse | Original | Write | 652 | 0 | 10/10 | 0/10 |
| E · Reconcile | Reuse | Original | Read | 652 | 0 | 10/10 | 10/10 |

Token, excess-credit and linked-receipt counts use **after commit with a free writer**. The final column counts returned receipts **after commit with a busy writer**. All 330 measured plans matched the fixtures. There are 1,050 projected spans. In the lost-request control with a busy writer every policy returned zero receipts and all ledgers were empty.

- A/B and C/D isolate the cost of one more generation. A/C and B/D isolate keeping the approval key. D/E show the extra value of reading before writing.
- A returned response, a single correct debit and a receipt linked to the original approval are different checks. In a lost request with a free writer, A and B can pay once but leave the caller looking under the wrong key.
- The [busy window](https://www.sqlite.org/lang_transaction.html) uses a second SQLite connection holding `BEGIN IMMEDIATE` during recovery. In DELETE journal mode, the reserved writer leaves reads possible. Busy retries fail immediately. A service with different lock or timeout semantics may behave differently.
- The quota and receipt are committed together. A uniqueness constraint prevents a second debit for the same approval. Reuse with a changed payload fails. A deliberate second purchase gets a fresh approval. The model extracts ink and count. It never chooses approval identity.
- The original tool can time out either before it reaches the ledger or after a successful commit. A charge does not move money and no job reaches a physical printer. Real hardware would require its own status and delivery guarantees.
- Runtime usage comes from the model response. The local model incurred zero per-token API charges. Electricity and hardware costs were not measured. These controlled observations cannot estimate production failure rates.

## Optional hosted Sentry replication

The distribution contains **local SDK evidence only**. The default transport reads the SDK's serialized span batches and sends nothing to Sentry. Use only synthetic fixtures and a dedicated authorized test project. Set its HTTPS `SENTRY_DSN` in a secure environment. Never place it in source files, downloads or screenshots.

~~~sh
python show.py --pair tour --cloud --out cloud-tour.json
~~~

Clear the environment variable after the run. This path also forwards the SDK envelopes to its native transport. It may include runtime metadata. A completed local run cannot confirm ingestion. Check the trace IDs in Sentry and keep unredacted material private. The full experiments support `--cloud` separately if needed.

Use environment `lab` and release `oncepress@1.0`. Match each root ID to the saved file. Compare `lab.pair`, `lab.policy` and `lab.fault`. A successful root carries `lab.requested` and `lab.ledger_total`. For an aborted root, read the independently measured ledger in the JSON. Inspect child `lab.intent`, `error.type` and token usage. A second chat in one conversation is a retry. Cross-policy runs use different conversations.

| File | Responsibility |
|---|---|
| ledger.py | Atomic debit and receipt binding, lookup and payload conflicts |
| press.py | Local agent, Sentry spans, transport and projection |
| experiment.py, isolation.py | Paired trials, policy ablations, lock controls, scoring |
| show.py, live.py | Fresh CLI pairs and a read-only loopback monitor |
| src/study.mjs, src/recovery.mjs, src/live-audit.mjs | Independent trace, policy and outcome checks |
| src/main.mjs, src/trial-view.mjs, src/watch.mjs | Replay, controlled comparisons and receipt desk |
| test/, test_*.py | Ledger contention, SDK transport, corrupt captures and playback contracts |

MIT. The agent, scripts and viewer were built with AI assistance. The model weights are separate. See [Qwen](https://huggingface.co/Qwen/Qwen3.5-4B), [llama.cpp](https://github.com/ggml-org/llama.cpp), [Sentry manual tracing](https://docs.sentry.io/platforms/python/agent-tracing/manual-instrumentation/), [Sentry Python SDK](https://github.com/getsentry/sentry-python), and THIRD_PARTY.txt for bundled browser dependencies.
