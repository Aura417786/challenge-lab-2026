# Prop Relay

[Open the demo](https://prop-relay-stage.huafeihua560.chatgpt.site/) · [Download original source](https://prop-relay-stage.huafeihua560.chatgpt.site/source.zip)

[![Borrow a stage lamp across two websites](../previews/PropRelay.png)](https://prop-relay-stage.huafeihua560.chatgpt.site/#audit)

A small production needs four props for a three-day run. A second theatre could lend a better lamp. Is a second pickup still worth it?

Prop Relay links two independent public catalogs in the browser. The stage manager delegates comparisons, reads only permitted stock and proposes a reversible hold in this browser. A deterministic planner checks dates, period, fees, payload, height and a two-dimensional packing certificate before the user sees a kit. Each recommended ID maps to a position and a row on the downloadable pick list.

[Replay the real model error](https://prop-relay-stage.huafeihua560.chatgpt.site/#audit). Why did a model that got the $49 kit right replace its only lamp with a telephone? Compare the two suggested swaps, then close the record to plan your own run.

## Try it in a minute

1. Start with Night train, February 12–14, 2027, Hatchback and Period match. With a clean ledger, the best four-piece house kit is $77.
2. Ask **What fits for $50?** and apply the preview. The best possible house price is $53. A quote alone never changes the brief.
3. Ask **Check both rooms**. Decline and verify the stock count stays at 12. Ask again, approve the public inventory reads for this turn and inspect the 20-piece catalog. Four period matches now cost $49. Open **Explore layout** and check the IDs.
4. Choose **Compare pickup costs**. Move to $2. The $50 ceiling now favors one pickup and a different lamp at $39. The estimate is yours to set. Apply the change or leave the brief untouched.
5. Ask **Hold this kit**. Compare the itemized review with the desk. Decline once, then approve. **Holds** will show the receipt, load, digest check and release action. **Reset brief** leaves existing holds intact.
6. **Agent log** shows the tool path and on-demand refusal tests. No provider account is needed for the built-in workflow.

## Build locally

Use Node.js 24 with npm. From the root of the extracted source, run the following commands.

```sh
npm ci
npm test
npm run build
npm start
```

Open [the stage](http://127.0.0.1:4329/) and [the independent inventory](http://127.0.0.1:4330/). Use the loopback addresses exactly as shown. Ports define the two origins. File URLs lack the HTTP discovery endpoints and the second site's MCP service.

To deploy, build once with both intended **origins** in the order inventory first, desk second. Replace both sample origins with hosts you control. Do not add a slash.

```sh
node build.mjs https://inventory.example.org https://planner.example.org
```

Publish `dist/loft.js` at the inventory root and `dist/worker.js` at the planner root on a compatible ES module worker host that invokes `default.fetch(Request)`. Each file embeds its assets. The serving host must preserve the HTTPS origin, response types, CORS, CSP and the POST /stock-service endpoint. Never put an API secret into a bundle. The default build serves the local pair again.

## What runs where

- **Published contracts.** `src/publication.mjs` builds the manifests, JSON subset of Neuro SAN HOCON, links, discovery files and action schemas. `/prop_relay` and `/loft_inventory` are precise network names. The caller reads the manifest and the named graph, checks tool schemas and origins, detects cycles and executes the graph in the current tab.
- **Inference.** A seven-label local linear classifier plus a bounded tool policy supports short English requests. This mode uses no large language model. Select **Model** to opt into a streaming tool-capable provider. Default BYOK route is OpenRouter with `openai/gpt-4.1-mini`. OpenAI is also selectable. Local development adds a keyless loopback endpoint on 9931. No supplier contract, free quota or availability is implied. The built-in route stays usable without a key. Draft model prose stays off the page. The desk renders checked results and may display a separate short provider status.
- **Privacy boundary.** Connecting sends prompts, published agent instructions, tool output and authorization to the selected provider. Charges and provider retention may apply. Use a revocable limited key only on a trusted browser. The app holds it in page memory, rejects credentials in the chat box heuristically, masks split key echoes and never places the key in site logs, network definitions or inventory calls. Forget the key to restore local mode. Provider errors are terminal for that turn.
- **Partner reads.** The separate site serves eight invented props via a stateless, read-only MCP endpoint using the 2025-06-18 protocol. The user approves each application-level contact, or just this turn's batch. The partner server sees ordinary network metadata, including IP. It gets no chat, dates, caller key or credentials. The browser executes the partner graph with the caller's inference route and a fixed public inventory request. An allowlist, closed peer policy, explicit consent, omitted credentials, no referrers and refused redirects apply. Nothing is booked remotely.
- **Bounded turns.** Up to 120 seconds, 12 partner contacts, 20 inference calls, 24 tool calls, nine agent entries, depth four and eight steps per agent. A published graph never imports code into the page. The only actions run through a local registry in `site-actions.js`. Raw external text is presented as text. Never treat a model response as proof that a reservation was made.
- **Holds.** Each approval is bound to a particular snapshot, dates and random request ID. The browser checks conflicts again inside a single IndexedDB transaction. An ambiguous acknowledgement requires inspection before another write. Tabs learn about changes through BroadcastChannel. Clearing site data discards holds. No synchronization across people, profiles or devices. The SHA-256 digest checks internal consistency. Anyone with the data could compute it. There is no owner signature.
- **Physical assumptions.** Whole USD per run, centimeters and kilograms. Dates include both endpoints, at most 14 days. A second room costs the user-supplied $0–30 estimate. The solver uses an empty rectangular floor, optional quarter turns and no stacking. The geometry is illustrative. Measure actual clearances, doors and obstructions, leave margins and have a qualified person check vehicle limits, loading and restraints.

## Bring your own stock

Use **Prop room → Download import example**, edit the JSON and load it under **Use a private catalog**. Only use shareable item descriptions. Imported data disables the partner and the external model. The inventory lives in this tab. A confirmed hold still saves those items to IndexedDB. Reuse the same unique IDs to refer to the same physical items across imports.

Each file is an array of at most 20 items under 100 KB, at most five per role with at least one per role. Preserve the example's artwork and role pairs. The parser checks the following fields.

| Field | Accepted value |
| --- | --- |
| origin, id | `local`, one letter I–Z, hyphen, two digits, unique |
| name, hue | 1–38 common letters, marks, digits or simple punctuation and a six-digit uppercase RGB hex value |
| role, art | seat, light, phone or case with an illustrated subtype in `src/stock.mjs` |
| w, d, h, kg, fee | Integer 1–999. Only fee may be zero |
| look, turn | rail, radio or motel and a boolean permitting a quarter turn |
| off | At most 12 pairs of inclusive ISO dates in 2000–2099 |

## Reproduce and reuse

[Evidence and boundaries](EVIDENCE.md) includes benchmarks, failure cases and conformance instructions. Original work is released under [MIT](LICENSE). [Third-party notices](THIRD_PARTY.txt) cover fonts, icons and dependencies. The sample theaters, drawings, catalog and dialogue examples were created for this project. The design and implementation used AI assistance. No customer or third-party inventory is represented.

Protocol references are the [opening specification](https://github.com/cognizant-ai-labs/agentic-web/blob/e4a8727d5c6807233b8976f28494bbdac7bc1c6e/docs/worldwide_agentic_web_mvp_spec.md) and [MCP lifecycle](https://modelcontextprotocol.io/specification/2025-06-18/basic/lifecycle).
