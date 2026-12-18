# Foldwell

[Open the demo](https://foldwell-paper-lab.huafeihua560.chatgpt.site/) · [Download original source](https://foldwell-paper-lab.huafeihua560.chatgpt.site/source.zip)

[![Turn three measurements into a printable box](../previews/Foldwell.png)](https://foldwell-paper-lab.huafeihua560.chatgpt.site/)

**A paper box studio for the objects on your desk.** Give it three dimensions. Try a tray, lift-off lid or sliding case, then print the actual cutting pattern. Everything runs in the browser.

## Try it in one minute

1. Open the studio. Select **Describe your object** and enter “A slide case for 84 x 120 x 28 mm photos”.
2. The wrap is too large for the short axis of A4. The packer rotates it if a legal arrangement exists. Change the paper to **A5** to see an unprintable layout. Export locks. Choose a suggested paper or a different closure to recover.
3. Press Play and watch each rigid face turn around a crease. Drag to change the viewing angle.
4. Select **Cut sheet**. Use **Save PDF** for a printer, or open its export menu for a two-layer SVG for each sheet. Always use the PDF at actual size and check the test line.
5. If printer scaling persists, enter the measured length from the original 50 mm proof. At 47.5 mm, the printed coordinates expand by 50/47.5. The packer tries both orientations again. Clear the correction for a new printer or paper setting. SVG cutting files always use an uncorrected layout.

## Run from source

Use Node 22 or later and npm. Run `npm ci`, `npm test`, `npm run build`, then `npm start`. Open http://127.0.0.1:4325. The build makes its own downloadable source archive. No third-party inference requests, keys or account are required.

## OpenUI is the control surface

The request becomes a typed UI program. An on-device nearest-neighbour model scores closure intents using TF-IDF weighted word and character features against a small, authored collection. A separate parser converts explicit dimensions and handles mixed units. Uncertain requests get an editable tray. Missing dimensions require clarification. This is deliberately a constrained local model with no remote LLM.

The model selects the construction. The geometric planner contributes hard constraints. Together they produce **OpenUI Lang**. The official `@openuidev/react-lang` Renderer instantiates a Workbench tree with controls for size, closure-specific fit, cardstock, paper, output, calibration and conditional repair. Open **Inspect OpenUI** to see the live program. Changing the object can add or remove a repair control. Only alternatives validated by the packer are offered. No user-supplied strings are executed.

## Engineering notes

- `src/interpret.mjs` handles intent inference, measurement parsing and compilation. `src/main.jsx` defines the OpenUI library with Zod.
- `src/paper.mjs` builds cut polygons, fold segments, adhesive tabs and an exhaustive one/two-rectangle orientation search. It respects 9 mm side margins, 18 mm top and bottom regions, and a 6 mm gutter. It never scales down a design just to fit.
- `src/output.mjs` transforms shared geometry into PDF points or SVG millimetres. SVG score lines are continuous, separate from cuts. In the PDF, blue dashes are for scoring, dots indicate glue, and dark contours are for cutting.
- `src/view.jsx` uses orthographic projection of articulated paper panels. The illustration is a kinematic preview, not a material simulation. The print pattern governs manufacture.
- Run `npm test` for the seeded 4,800-case layout audit and targeted tests for printer scale, mixed units, invalid inputs, tabs, closures and vector output.

## Limits and attribution

Dimensions are nominal. Measure the real item, choose clearance, and make one test fit before a batch. The model does not calculate exact neutral-axis bend allowances or humidity. It assumes uniform printer scaling and paper up to 0.6 mm in the studio. Colour is preview-only. No measured physical production or user-study results are claimed.

Designed and implemented with OpenAI Codex. The UI uses OpenUI React Lang, React, Zod and Lucide. PDF generation uses pdf-lib. DM Sans and Space Grotesk come from Fontsource. See THIRD_PARTY.txt for notices. Original source is MIT licensed.
