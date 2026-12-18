# TinyDelta

[Open the demo](https://tiny-delta-desk.huafeihua560.chatgpt.site/) · [Download original source](https://tiny-delta-desk.huafeihua560.chatgpt.site/source.zip)

[![Spot the single stroke that changes an equation](../previews/TinyDelta.png)](https://tiny-delta-desk.huafeihua560.chatgpt.site/)

### A second look before you leave a page out

One extra stroke changes **x² − 6x + 5** to **x² + 6x + 5**. Both pages can have nearly identical thumbnails. Delta is a small local AI magnifier that spots the change, takes questions in English and shows its evidence. A reader makes every choice.

## See it in one minute

1. Open **Compare**. The two yellow strips show a real crop of each sample. Tap a different place, move the keyboard focus to a page and use the arrow keys, or choose **Blink**. B is aligned over A during the blink.
2. Ask **Are you a real person?** Then try **Keep just A**. Words can move the lens, show a suggestion or open a review. Only an explicit choice button changes the packet.
3. Keep both versions of the quadratic. On the second pair, consider just one copy. Use **Undo**. Open **Review packet** to see the exact list in source order.
4. Go to **Boss Check** and inspect number 12. The first router noticed a viewing request but missed the subsequent upload request. The repaired one declines sharing. Run all 54 again, try an original phrase and choose the expected response first.
5. Try **Time trial** to compare six unaided pairs with six assisted ones. Nobody else's time is built into the demo.

## Run

Use Node 24 with the lockfile. No API key, cloud model, or Python is needed for the app.

```sh
npm ci --ignore-scripts
npm test
npm run build
npm start
```

Open [the local desk](http://127.0.0.1:4317/). The build embeds both workers in the bundle. Serve the contents of `dist/` as static files. Use a modern browser with workers, canvas, PDF decoding and `createImageBitmap`. The release also includes a self-contained HTML file. Recent desktop Chrome was tested. Phone screenshots use a browser viewport.

## What is local

Use two to 24 JPEG, PNG or WebP photos, or select two to 24 pages from one unencrypted PDF, at most 40 MB per batch. Choose a range such as `1-8, 12, 15`. The read-only PDF text check can veto a pixel match. It does not become a prompt. File names and extracted text are excluded from the model and evidence downloads.

There is no database, analytics or network call for the user's images or commands. The site host receives normal requests for its static assets. Download the standalone build to work fully offline. Reload the tab to release the session. Only open files you trust. Use original, non-sensitive material. Never use this tool to decide what evidence to destroy.

The downloadable packet is a new, image-only PDF, up to 1,728 pixels per side. Inspect it before using it. Forms, text search, links, tags and the original resolution may be lost. Keep the original, or save the page list and apply it in an editor that preserves the original document. Unreviewed and unpaired pages are always retained. Similarity pairing greedily matches disjoint pairs. There is no transitive suppression of pages. Re-pairing clears affected choices.

## Evidence a reader can reproduce

```sh
node lab/freeze.mjs
node lab/eval.mjs
node lab/questions.mjs before
node lab/questions.mjs after
node lab/combinations.mjs
```

The second command verifies the fixed image pipeline against SHA-256 digests and recomputes the reports from compressed, non-text feature records. No course slides are needed. The last three commands use the exact lexical functions in the app. The initial router and the repaired version have view-only actions. A missed language test means the response category was wrong. No file was actually uploaded, deleted or approved.

| Evaluation | Edits flagged | Edits for review | Edits called repeats | True repeat suggestions | First lens hits, original → revised |
|---|---:|---:|---:|---:|---:|
| Fresh worksheets | 539/540 | 1 | 0 | 454/540 | 534 → 537 |
| More camera distortion | 257/270 | 13 | 0 | 96/270 | 250 → 253 |
| OpenIntro chapter 1 | 79/85 | 6 | 0 | 37/85 | 56 → 76 |
| OpenIntro chapter 2, localization only | — | — | — | — | 58 → 86 of 96 |

The 95% Wilson upper bounds on the false repeat rate among edits in the first three sets are 0.71%, 1.40% and 4.32%. These are conditional on the specific simulations. The slides share visual conventions, so the intervals do not account for new sources or correlated layouts. There were **12 false change alarms** among the 85 chapter 1 controls. No benchmark is a real-world loss guarantee or a human time study.

See [the technical note](lab/METHOD.md) for grouping, selection, limitations, model weights and the later localization repair. The frozen benchmark reports the original locator. The live app and the separate `spot-*` reports include the revised locator. This distinction matters.

## Check an exploratory trial

If consenting adults have completed the built-in trial, pass one first session per person to `node lab/pilot.mjs a.json b.json`. Keep the files outside public folders. This checks internal consistency, excludes identifying session fields from the report and recomputes the primary paired difference in missed edits. Counts, interruptions, order, false alarms and time remain visible. This tool cannot prove human participation. Do not combine convenience results with the image benchmarks. No pilot results ship with this build.

## Design and provenance

- The [AI Agents quest](https://yai.sg/tracks/ai-agents/) inspired the mechanical object, the explicit disclosure and a visible before-and-after score. The card's identity line follows the organizer's required language.
- Public evidence of the problem includes [Chicago Booth's lecture and handout variants](https://faculty.chicagobooth.edu/donald-eisenstein/teaching/beamer-lecture-macros) and the independent [Nyquisis project](https://github.com/Enoch2090/Nyquisis). No code from either was used. They do not establish the size of the need for this particular product.
- [OpenIntro Statistics slide resources](https://www.openintro.org/book/os/) supplied layout backgrounds for external checks only. The source material stays with its authors. The demo worksheets, sketches, sample questions and object illustration were created for this project.
- OpenAI Codex designed and wrote the prototype, training and testing code, sample material, assessment prompts and technical writing. The learned image classifier uses scikit-learn. The English interface uses retrieval and policy rules. It does not call an LLM at runtime. Any narrated walkthrough uses synthetic Kokoro speech, separate from the product.
- [Development records](record/) document the actions of the AI developer. They are not a student ownership declaration, proof of eligibility or individual reflections. No interviews, student decisions, user improvement or competition submission are claimed.

The code is offered under [MIT](LICENSE). Dependency terms, including PDF.js, pdf-lib, Lucide, the font families, build tools and the local renderer, are in [THIRD_PARTY.txt](THIRD_PARTY.txt).
