# Challenge Lab


A collection of small, testable answers to real problems. Open a demo, change one thing, then inspect what happened. Each project includes its own source, tests, limitations and dependency notices.


[中文导览](GUIDE.zh.md) · [Reproduce the builds](#reproduce-the-builds) · [Source integrity](SOURCES.md)


## Try a pair

| Fold a box around the thing in your pocket | Repair a caption that lands too late |
|:--|:--|
| [![Turn three measurements into a printable box](previews/Foldwell.png)](https://foldwell-paper-lab.huafeihua560.chatgpt.site/) | [![Repair caption drift without uploading a recording](previews/Slipcut.png)](https://slipcut-captions.huafeihua560.chatgpt.site/) |
| [Foldwell](https://foldwell-paper-lab.huafeihua560.chatgpt.site/) · [Source](Foldwell) | [Slipcut](https://slipcut-captions.huafeihua560.chatgpt.site/) · [Source](Slipcut) |

## Field guide

| Live demo | What to try | Evidence and limits |
|:--|:--|:--|
| **[Foldwell](https://foldwell-paper-lab.huafeihua560.chatgpt.site/)**<br>[Source](Foldwell) | Enter the size of a small object. Try folding a lid, then check the clearance and paper fit on the print sheet. | 4,082 feasible layouts from 4,800 seeded combinations. A real paper fit still needs a print test. |
| **[Slipcut](https://slipcut-captions.huafeihua560.chatgpt.site/)**<br>[Source](Slipcut) | Move the caption track out of sync, then listen before accepting each suggested edit. | Median error fell from 806 to 67 ms across controlled edits for 33 held-out speakers. One case was held for review. |
| **[Jetloom 9](https://jetloom-nine.huafeihua560.chatgpt.site/)**<br>[Source](https://github.com/Aura417786/jetloom) | Fly a 36-second heat. In the flight recorder, hold one input for another 200 ms. The lead changes hands. | Two independent implementations agreed across 2,399,760 sampled simulation ticks. Real controllers still need field testing. |
| **[PlotDuet](https://plotduet-listen.huafeihua560.chatgpt.site/)**<br>[Source](PlotDuet) | Play the lines in stereo or mono, listen for a crossing and check the numbers on either side. | The exercise uses measured annual data. No listening study with human participants has been run. |
| **[OncePress](https://oncepress-trace-lab.huafeihua560.chatgpt.site/)**<br>[Source](OncePress) | Follow a lost receipt through two traces. See how a single atomic write changes the retry. | 72 local agent trials. The Sentry SDK captured the traces locally. Cloud replication remains open. |
| **[Showback](https://showback-review.huafeihua560.chatgpt.site/)**<br>[Source](Showback) | Read a practice notice blind, reveal its source, and check the time and room separately. | Simulated upstream responses exercise the integration. Live signing and review by fluent signers have not been evaluated. |
| **[Prop Relay](https://prop-relay-stage.huafeihua560.chatgpt.site/)**<br>[Source](PropRelay) | Try a $50 set budget. Approve a second stock search, place the lamp and inspect the receipt. | The two public sites exchange stock data. The official public agent check remains incomplete. |
| **[TinyDelta](https://tiny-delta-desk.huafeihua560.chatgpt.site/)**<br>[Source](TinyDelta) | Compare a plus and a minus on almost identical pages, keep both, then undo a different removal. | The technical report separates synthetic edits, real lecture pages and remaining misses. Student fieldwork is pending. |

## Reproduce the builds


Use Node.js 24 and npm. Pick a project directory and run the commands below. The stand-alone race lives in its own repository.


~~~sh
cd Foldwell
npm ci --ignore-scripts
npm test
npm run build
~~~


Each README covers project-specific steps, including Python replay experiments, simulated upstream services and optional credentials. The public demos contain no account keys.


## How to read the results


These are AI-assisted engineering projects. The figures above describe local tests or controlled studies. See the linked methods for samples and failure cases. Every demo has a different scope. No competition placement or sponsor approval is implied.


## License


Original code is available under [MIT](LICENSE). Preserve the THIRD_PARTY.txt in each project when redistributing data, fonts, libraries or other components.
