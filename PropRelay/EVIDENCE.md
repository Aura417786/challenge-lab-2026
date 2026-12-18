# What the tests establish

## Why two catalogs matter

A useful control can see both catalogs and can choose **either whole room** for each brief. The mixed planner may also select individual props from different rooms. Giving both algorithms the same stock avoids claiming an advantage from merely seeing more choices.

The built-in study enumerates 396 briefs. Four February 2027 start dates cover ordinary and unavailable stock, each lasting three days. The grid uses all three vehicles, three periods and eleven caps from $35 to $85 by $5. No locks or holds. Every brief runs at six second-stop estimates. The designed scenarios have equal weights. They cannot predict the distribution of theatre orders.

| Extra stop | Best single room, all 4 match | Mixed permitted, all 4 match | Better match count at any level | Actually split |
| ---: | ---: | ---: | ---: | ---: |
| $0 | 113 | 180 | 127 | 288 |
| $2 | 113 | 174 | 97 | 250 |
| $5 | 113 | 164 | 85 | 242 |
| $10 | 113 | 154 | 51 | 164 |
| $20 | 113 | 135 | 22 | 30 |
| $30 | 113 | 117 | 4 | 4 |

The house alone fills 270 briefs. The best single room and the mixed planner each fill 360. The observed benefit over the stronger control is higher period fidelity, with **zero additional feasible briefs**. At a $30 detour, most of the quality gain disappears. There is no claim of actual user savings, avoided waste or validated demand.

```sh
node lab/field.mjs --check
```

## Geometry and pricing

For a chosen quartet, the solver visits every permitted orientation. Each directed edge on an axis says where the next box may start relative to the previous one. Repeated relaxation from zero yields the componentwise minimum coordinates or rejects a positive cycle or an overrun. If those minimum positions still overlap, any valid solution must choose one of the four axis separations for that pair. Branching on that disjunction keeps every feasible completion, up to reflection symmetry on an unconstrained axis. Each branch removes that collision and there are only six pairs. The verifier independently checks IDs, rotation, dimensions, bounds and every pair of rectangles.

The kit search removes unavailable items first. It charges a second pickup only when two rooms are actually used. It checks all combinations, then ranks by the selected goal and deterministic tie-breakers in `costOrder`. Sums and coordinates are integers. A price slider can reuse all zero-overhead feasible candidates because nonnegative fees cannot repair a failed cap. The test suite compares the price curve against full searches at 31 costs for nine goal and lock profiles.

An independent bitmap enumerator tested 30,000 seeded small instances with two to four boxes and random rotation flags. All results agreed. 12,225 were feasible, 17,775 were infeasible and 2,074 infeasible cases still passed the total area bound. This tests only the stated rectangle model.

```sh
node --input-type=module -e "import {challenge} from './test/geometry.test.mjs'; console.log(challenge(30000,462331))"
```

## Language

A deterministic multinomial classifier uses normalized word, bigram and character 3–5-gram features. The 184 authored examples expand into 552 rows with 3,375 features. An uncertainty threshold falls back to the help intent. On 70 separately authored prompts the raw classifier matched 59 labels. The evaluation file includes all misses. For example, it overread a theatre-history question as a request for the other room. The application applies additional phrase guards and requires consent even if a model makes a mistake. The prompts influenced design, so this is a development diagnostic. Human task success and open-ended language quality remain unmeasured.

```sh
node lab/train.mjs --check
node lab/ask.mjs --check
```

## Runtime and persistence

Run `npm test` on Node 24. The 51 tests include malformed graphs, unsafe origins, budgets, incomplete streams, split credential echoes, inventory validation, invalid dates, stale approvals, refusal and the loss of an acknowledgement after commit.

The optional browser run uses a fresh test profile, only the two loopback origins and no real provider. From a local default build with both ports free, install Playwright in a throwaway checkout. Use `BROWSER_PATH` for an installed Chromium executable instead of the optional browser download.

```sh
npm install --no-save --package-lock=false playwright@1.62.1
npx playwright install chromium
node lab/replay.mjs
```

In the browser replay, declining the first partner request led to zero contacts. Approval resulted in two GET requests and four MCP messages, with no cookies, provider authorization, referrer, prompt or performance dates. Browser preflights are separate. Confirming a kit, checking a receipt, changing its price and releasing it exercised the actual local ledger. Four tabs opened the same kit for review, then confirmed concurrently. One hold won in each of three rounds. Releasing it propagated to every tab. The script writes sample downloads and screenshots under `dist/replay`.

For an optional, separate **real local** model experiment, start the default sites and run a streaming, tool-capable OpenAI-compatible local server with model alias `qwen35` at 127.0.0.1 port 9931. Run `node lab/model.mjs qwen35` in another terminal. This test uses in-memory holds, denies every write and sends no provider key. It exercises live tool choices with a local server independently of the official browser check.

## When passing the tool tests was not enough

A local run used Qwen3.5-4B Q4_K_M via llama.cpp, with no account key. The four requests exercised the same streaming adapter as the optional provider route, with a real planner and two loopback sites. The browser trial and this model trial are separate. The refusal decision was supplied by a test callback.

**Pilot.** Four tool paths passed. In the partner task, the model gave the correct $49 total, then offered two unsound alternatives. It quoted $41 for replacing the $18 lamp with an $8 lamp. That makes $39. It also proposed a second phone at $6 in place of the lamp, quoting $38. The four fees add up to $37 and there is no lamp. See [the historical replay](https://prop-relay-stage.huafeihua560.chatgpt.site/#audit) or choose Agent log → Replay a model error. Only six historical rows are needed. The replay cannot add anything to working stock.

**Change.** Treat the model as a router. Keep its streamed draft out of the chat, including incomplete chunks. The page renders the actual tool outcomes. Each quote carries a desk revision. Expired quotes are retired. A provider can display a short workflow acknowledgement separately, outside the conversation history and receipts. The tool policy still needs tests for wrong choices, incomplete requests and ambiguous language.

**Repeat.** [The four recorded checks](lab/loopback.json) also require the displayed response to match the checked totals, fees, IDs and refusal. The shareable file records the test script digest at run time, before formatting. The same four questions now passed both tool and display assertions in a single run. This is a regression test on seen prompts, with no claim about provider quality or general accuracy.

| Question | Result a visitor can check |
| --- | --- |
| Current price | $77, four matching roles |
| Try $50 before the partner | Declined by solver, floor $53 |
| Ask Lantern Loft under the cap | $49, fees $12 + $18 + $7 + $12 |
| Hold with consent denied | No receipt and zero holds |

## Conformance

The unmodified [Stage 1 checker at 295c757](https://github.com/cognizant-ai-labs/agentic-web/tree/295c757a81b70408c2fc8dce4f69ebde1fa45461/conformance) reported PASS on the local build, including a repeat after the change to checked responses using the scripted model. It drove the page and observed six inference requests. The local HTTP warning is expected. The release adds the explicit second-stop cost and serves MCP at /stock-service. Recheck the exact deployment before relying on its status.

From the official checker checkout, with this project's default build running locally, use the following command.

```sh
node conformance/check_site.mjs http://127.0.0.1:4329/ --local-site --scripted-only --json
```

For a deployed project use its HTTPS root and remove `--local-site`. Scripted mode skips real-provider check P2. No paid API success, formal acceptance, production security certification or complete protocol interoperability is claimed.
