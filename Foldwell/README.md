# Foldwell

[Open the demo](https://foldwell-paper-lab.huafeihua560.chatgpt.site/) · [Download original source](https://foldwell-paper-lab.huafeihua560.chatgpt.site/source.zip)

[![Four cases from six sheets](../previews/Foldwell.png)](https://foldwell-paper-lab.huafeihua560.chatgpt.site/#x=63&y=88&z=32&stock=0.25&gap=1&style=sleeve&paper=A5&count=100&sample=10&height=3.2&set=4)

**A paper box studio for the objects on your desk.** Give it three dimensions. Try a tray, lift-off lid or sliding case, then print the actual cutting pattern. Everything runs in the browser.

## Four players. One hundred cards. One small printer.

[Open the four-case layout](https://foldwell-paper-lab.huafeihua560.chatgpt.site/#x=63&y=88&z=32&stock=0.25&gap=1&style=sleeve&paper=A5&count=100&sample=10&height=3.2&set=4) · [Try the original problem](https://foldwell-paper-lab.huafeihua560.chatgpt.site/#x=63&y=88&z=32&stock=0.25&gap=1&style=sleeve&paper=A5&count=100&sample=10&height=3.2) · [Design a box](https://foldwell-paper-lab.huafeihua560.chatgpt.site/)

Suppose ten cards measure 3.2 mm and each card is 63 × 88 mm. A single case for 100 cards runs off A5. Pick **Keep all 100 items**. The first solution is three matching cases holding 34, 33 and 33 cards. Choose **Try 4 equal piles**. Now each player gets 25, and the paper count stays at six sheets. Click sheet 5. Two tray bases share the page. Compared with printing the four cases separately, the set saves two sheets. **Save set PDF** downloads the whole set, with optional letters and item ranges. Colors are for the preview.

At actual size the trays measure 65 × 90 × 9 mm inside. Print one trial first. Check the 50 mm gauge and the physical fit. To share the arrangement use **Copy set link** at the standard print scale. No tracking query, filesystem path, free text or local printer compensation is included. A positive count and exact measured sample are needed for this route.

## See the interface change

Choose **Describe your object** and try this brief.

> A sliding sleeve for 80 cards, 63 × 88 mm. 10 cards measure 3.2 mm.

1. **Stack size** appears. Two taps on **+** take the deck to 100 cards. The estimated height rises from 25.6 to 32 mm. You can enter an exact count and press Enter. **Enter height by hand** switches back to a measured object.
2. Change **Paper** to A5. The sleeve no longer fits. **Inspect OpenUI** now lists `Stack`, `Refit` and `TiledMaster`. The current stack limit, 37, is an option. Only pressing the fit button changes the count.
3. To make one large case instead of a set, keep the count at 100 and open **Cut sheet**. Choose a numbered sheet to see its neighbours. **Review & print** gives a four-page tracing pattern. Alternatively, **Use A4** restores two direct-print sheets. For each continuous piece, choose stock big enough to hold the complete part.
4. On A4 select **Folded**. Drag to rotate or play to see the panels turn about the creases. Choose **Save PDF** to print, or export separate cut and score layers in SVG via the adjacent menu.
5. Choose **Test the fit**. Download one sheet and print at actual size. Enter the two edge lengths of the black square. Try 47.5 and 50 to see why one scale factor cannot repair uneven output. Try 47.5 twice. Review the new sheet count before applying ×1.0526. Reprint and measure the **green L**. Each arm should read 50 mm. Only the black square is used to set the factor. The cutter and shared links always start without printer compensation.
6. Cut and fold the two narrow U-shaped strips before spending a full sheet of card. They reproduce the base in cross-section. A checks width and B checks length. If one is too long for the page, Foldwell leaves it off and gives dimensions for a hand test. Check corners, seams and closure on a single assembled box before making a batch.

A second route is “A slide case for photos, 8.4 cm × 12 cm × 28 mm on A5”. This uses direct height and offers a five-page tracing pattern. A4 needs two sheets.

## Assembling a tracing pattern

Use these sheets only as a pattern for a larger piece of card. Print all pages using one setting. Measure every gauge and note the page identifiers on the back. Trim at the green registration ticks. Bring the trimmed edges together without overlap and tape on the back. Transfer the outline, crease positions and adhesive areas to one piece of card per part. Score the crease lines before cutting. The three millimetres of bleed on each side are discarded at trimming.

## Run from source

Use Node 22 or later and npm. Run `npm ci`, `npm test`, `npm run build`, then `npm start`. Open http://127.0.0.1:4325. The build makes its own downloadable source archive. No third-party inference requests, keys or account are required.

## OpenUI is the control surface

The request becomes a typed UI program. An on-device nearest-neighbour model scores closure intents using TF-IDF weighted word and character features against a small, authored collection. A separate parser converts explicit dimensions and handles mixed units. Uncertain requests get an editable tray. Missing dimensions require clarification. The extra stack grammar accepts a count, two face dimensions with units and a measured sample of the same items. Use decimal points and explicit units for mixed sizes. This is deliberately a constrained local model with no remote LLM.

The model selects the construction. The geometric planner contributes hard constraints. Together they produce **OpenUI Lang**. The official `@openuidev/react-lang` Renderer instantiates a Workbench tree with controls for size, closure-specific fit, cardstock, paper, output, calibration and conditional repair. Open **Inspect OpenUI** to see the live program. Changing the object can add or remove a repair control. Only alternatives validated by the packer are offered. No user-supplied strings are executed.

## Engineering notes

- `src/interpret.mjs` handles intent inference, measurement parsing and compilation. `src/main.jsx` defines the OpenUI library with Zod.
- `src/paper.mjs` builds cut polygons, fold segments, adhesive tabs and an exhaustive one/two-rectangle orientation search. It respects 9 mm side margins, 18 mm top and bottom regions, and a 6 mm gutter. It never scales down a design just to fit.
- `src/stack.mjs` scales a measured pile as integer micrometres, rounding the forecast up to 0.01 mm. The valid count is between 1 and 9,999 and estimated stack depth must be 5–1,000 mm. An exact binary search finds the last count with a complete layout. Under this construction every bounding dimension is nondecreasing with count. Reusing any feasible placement for fewer cards remains feasible. This is a geometric capacity estimate. Sleeve bulk and nonuniform or compressible stacks can affect real fits.
- `src/tiles.mjs` partitions full-size geometry into registration windows when direct printing fails. It clips lines to a three millimetre bleed, keeps labels outside the trim and limits masters to 12 pages. Each part stays continuous after tracing.
- `src/output.mjs` transforms shared geometry into PDF points or SVG millimetres. SVG score lines are continuous, separate from cuts. In the PDF, blue dashes are for scoring, dots indicate glue, and dark contours are for cutting.
- `src/proof.mjs` writes the raw square, verification arms and zero to two complete strips. The average of two readings is rounded to 0.1 mm. A spread above 0.2 mm pauses the suggestion. That is a workshop rule, not a certified tolerance. The single-line calibration remains available for a known uniform factor. Clear it when the printer, media or settings change.
- `src/view.jsx` uses orthographic projection of articulated paper panels. The illustration is a kinematic preview. The print pattern governs manufacture.
- Run `npm test` for the seeded 4,800-case layout audit and targeted tests for printer scale, mixed units, invalid inputs, tabs, closures and vector output.

## Why the set fits

**CaseSet** is a conditional OpenUI component. It appears only for a measured pile with at least one valid split. Every group must meet the ordinary 5–1,000 mm stack limit, and the largest group must fit continuously on the selected stock. The studio considers 2–12 cases. Each case receives the same dimensions, calculated from the fullest group. Contiguous item ranges differ in length by at most one. Sharing and export preserve the original total.

For each count the planner solves two small problems. First it builds all useful bounding rectangles for a specified number of bases and covers. Both right-angle orientations are available. Each step joins two layouts along a horizontal or vertical cut with 6 mm between them. A rectangle dominated in width and height cannot improve a larger join. Then a second dynamic program covers the inventories using the fewest printable sheets. Ties favor layouts with more matching pieces together. This minimum applies to rectangular parts with recursive straight cuts, rotations by 90 degrees, and the stated margins and gap. Interlocking irregular outlines, arbitrary rotations, mixing different case sizes or changing the blade spacing could yield other layouts.

A separate exhaustive search over partitions of up to eight individually labelled parts checked 320 small instances, including impossible inputs. The suite also checks margins, clearance, original item coverage, label pairing and sheet references in 422 configurations containing 3,799 placements. See [the cases](test/sets.test.mjs) and [the planner](src/sets.mjs).

## Verify the paper files

The tests also rejoin 9,359 page windows from 1,708 eligible designs in a separate 2,400-case sweep. A count comparison checks the search against direct enumeration for 180 layouts. To audit the rendered PDFs with a second implementation, use Python 3.10+ and an empty output path.

```sh
node proof/fixtures.mjs proof-pdfs
python -m pip install pymupdf==1.28.2
python proof/readback.py proof-pdfs
python proof/trials.py proof-pdfs
node proof/sets.mjs set-pdfs
python proof/sets.py set-pdfs
```

The first reader checks seven PDFs (25 pages). It measures actual vector segments in millimetres, finds the green trims and integrates cut and crease lengths inside each trimmed sheet. Checks include page size, margin, identifiers, ruler and agreement with independent dimensional formulas within 0.01 mm of total path length per file. The second reader measures the six one-page proofs separately. It recovers both ruler axes, the corner check, the outline and crease positions of every available strip. A seeded 4,000-layout simulation in the Node suite checks strip selection and placement. A third reader checks six set exports, another 30 pages and 52 pieces. It closes the cut paths, assigns each crease to a piece and recovers the writing panels. It checks sheet clearance, inside dimensions, numbers, piece matches and the unlabelled option. Together the readers verify 19 PDFs and 61 pages of digital geometry. Byte hashes can change with PDF creation time. Generated proof files stay outside the source ZIP.

## Limits and attribution

Dimensions are nominal. Measure the real item, choose clearance, and make one test fit before a batch. The model does not calculate exact neutral-axis bend allowances or humidity. It assumes uniform printer scaling and paper up to 0.6 mm in the studio. Colour is preview-only. No measured physical production or user-study results are claimed.

Designed and implemented with OpenAI Codex. The UI uses OpenUI React Lang, React, Zod and Lucide. PDF generation uses pdf-lib. DM Sans and Space Grotesk come from Fontsource. See THIRD_PARTY.txt for notices. Original source is MIT licensed.
