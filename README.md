# Challenge Lab


A collection of small, testable answers to real problems. Open a demo, change one thing, then inspect what happened. Each project includes its own source, tests, limitations and dependency notices.


[中文导览](GUIDE.zh.md) · [Reproduce the builds](#reproduce-the-builds) · [Source integrity](SOURCES.md)


## Try a pair

| Fit four cases onto six sheets | Catch a word that changed |
|:--|:--|
| [![Four cases from six sheets](previews/Foldwell.png)](https://foldwell-paper-lab.huafeihua560.chatgpt.site/#x=63&y=88&z=32&stock=0.25&gap=1&style=sleeve&paper=A5&count=100&sample=10&height=3.2&set=4) | [![Catch a word that sounds wrong even when the timing fits](previews/Slipcut.png)](https://slipcut-captions.huafeihua560.chatgpt.site/#word) |
| [Foldwell](https://foldwell-paper-lab.huafeihua560.chatgpt.site/) · [Source](Foldwell) | [Slipcut](https://slipcut-captions.huafeihua560.chatgpt.site/) · [Source](Slipcut) |

## Field guide

| Live demo | What to try | Evidence and limits |
|:--|:--|:--|
| **[Foldwell](https://foldwell-paper-lab.huafeihua560.chatgpt.site/)**<br>[Source](Foldwell) | Open the [100-card set](https://foldwell-paper-lab.huafeihua560.chatgpt.site/#x=63&y=88&z=32&stock=0.25&gap=1&style=sleeve&paper=A5&count=100&sample=10&height=3.2&set=4). Switch between three and four cases. Look for two bases on sheet five. | 19 PDF exports and 61 pages verified in a separate reader. Real cardstock still needs a test fold. |
| **[Slipcut](https://slipcut-captions.huafeihua560.chatgpt.site/)**<br>[Source](Slipcut) | [Find the wrong word](https://slipcut-captions.huafeihua560.chatgpt.site/#word), check a [batch](https://slipcut-captions.huafeihua560.chatgpt.site/#queue) or inspect a [false swap](https://slipcut-captions.huafeihua560.chatgpt.site/#exception). | 387 / 480 single words localized on clean read speech, 169 with hiss. [Timing](Slipcut) and [word checks](Slipcut/words) have separate controls. |
| **[Jetloom 9](https://jetloom-nine.huafeihua560.chatgpt.site/)**<br>[Source](https://github.com/Aura417786/jetloom) | Fly a 36-second heat. In the flight recorder, hold one input for another 200 ms. The lead changes hands. | Two independent implementations agreed across 2,399,760 sampled simulation ticks. Real controllers still need field testing. |
| **[PlotDuet](https://plotduet-listen.huafeihua560.chatgpt.site/)**<br>[Source](PlotDuet) | Listen to the [same six clips](https://plotduet-listen.huafeihua560.chatgpt.site/#ear=41), check measured rows and tell a touch from a reversal. | All 48 WAV cue onsets were within one stereo frame of the calculated crossing. No human listening study. |
| **[OncePress](https://oncepress-trace-lab.huafeihua560.chatgpt.site/#lock)**<br>[Source](OncePress) | Toggle the busy writer. Try losing the request instead of the reply. Inspect the two ledgers and the actual Sentry SDK spans. | 72 initial trials, then 250 controlled runs. Reading first recovered 10 of 10 committed receipts under contention. The uncommitted control recovered zero. Local captures only. |
| **[Showback](https://showback-review.huafeihua560.chatgpt.site/)**<br>[Source](Showback) | [Compare three practice files](https://showback-review.huafeihua560.chatgpt.site/#compare). Select A for a match or C for a visual mark. The room is still disputed. | 33 tests. The offline card can link a separate signed video. The provider was simulated. No live ASL assessment. |
| **[Prop Relay](https://prop-relay-stage.huafeihua560.chatgpt.site/)**<br>[Source](PropRelay) | Try a $50 set budget. Approve a second stock search, place the lamp and inspect the receipt. | The two public sites exchange stock data. The official public agent check remains incomplete. |
| **[TinyDelta](https://tiny-delta-desk.huafeihua560.chatgpt.site/#proofread)**<br>[Source](TinyDelta) | Find the factor of ten, the reversed instruction and the plot that fools a text check. [Try the original camera lens](https://tiny-delta-desk.huafeihua560.chatgpt.site/). | 26 tests, an offline check on 12 generated PDF pairs at four rotations and a separate image benchmark. No student field results. |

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
