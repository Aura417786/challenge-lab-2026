# PlotDuet

[Open the demo](https://plotduet-listen.huafeihua560.chatgpt.site/) · [Download original source](https://plotduet-listen.huafeihua560.chatgpt.site/source.zip)

[![Hear two energy sources trade places](../previews/PlotDuet.png)](https://plotduet-listen.huafeihua560.chatgpt.site/)

Two series. Two voices. One keyboard. Listen for the moment the lead changes, then check the two real observations on either side.

## Listen

Open the page and use K to play. Try the two voices separately with 1 and 2. Press J to hear the next crossing and its surrounding interval. Step through exact rows using Left and Right, or read the table with T. Press H to hide the graph and try to tell which voice ends higher. Press ? for all shortcuts. If a select menu has focus, Tab away first.

Import a three-column CSV up to 2 MB with numeric x coordinates and two y columns. A blank, NA or null marks a gap. Duplicate or descending x values and invalid numbers trigger an error with a row number. The file stays in this tab. WAV export uses the same PCM synthesizer and current listening settings.

## Try a lesson

[Start set 41](https://plotduet-listen.huafeihua560.chatgpt.site/#ear=41) or press **E** to open Ear training. Try the two short instrument samples, then play a whole clip with **K** before answering. The six clips last 3.6 seconds each. You get a question about relative pitch, a change of leader or a missing value. After each answer, replay with the moving cursor, expand the seven measurements and check the reasoning. Close the dialog with Escape.

The second and fourth clips of set 41 make a useful contrast. A single low tap marks two lines meeting. Two high bells mark a change and a recovery. Learners can compare a matched set in stereo and mono, or swap to a new set. “Link to this set” produces a public URL containing only the unsigned lesson number. No answers or imported CSV are sent. “Save results” generates a local JSON record including the number, synthetic measurements, selected answers and complete pre-answer plays in the final listening mode. Results are practice feedback. They carry no identity or security guarantees.

## Build

Install Node.js 22+ and npm. Run `npm ci`, `npm test`, `npm run build` and `npm start`, then open http://127.0.0.1:4313. The chart, fonts, examples, audio engine and CSV reader are bundled. No API key or external model is used.

## Method

Time is proportional to x. A common two-octave map sends y to 165 × 2^(2 × normalized_y) Hz. A value has the same pitch in either channel. The left is almost sinusoidal, the right has odd harmonics. A mono option mixes both voices. An event chime is higher for a change of leader and lower for a touch or tie. The audio stops across a missing interval. Step mode can still read a single isolated point.

For linearly joined points, a strict sign change in the paired difference implies an interpolated crossing. A run of exact zeros counts once. Opposite known signs across that run imply a reversal. Otherwise the run is a touch or a tie with insufficient evidence. Missing values break the chain. The app differentiates observed rows from interpolated positions. It does not infer the day, cause or real trajectory between annual observations.

The graph is a complement to the keyboard inspector, a semantic table and live-region point summaries. Use those routes for precise comparisons. Audio alone cannot communicate every decimal. Dense signals may mask chimes and a stereo mix may not work well for every listener. The tests validate behavior. No claims about blind-user outcomes or assistive technology certification are made.

## Signal checks

Run `node --test test/signal.test.mjs` after installing the dependencies. The test decodes signed 16-bit values from the WAV bytes. It measures pitch by rising zero crossings on an independent logarithmic sweep, then estimates marker onset from the difference of the exported tracks with cues on and off. Onset expectations use the published numbers directly. There are two series pairs, four sample rates, three durations and two channels. All 48 checks pass within one stereo sample frame. A separate fixture tests the lower 830 Hz touch cue in mono.

At the default 24 kHz, the sweep yielded 2,738 frequency comparisons. The median absolute deviation was 0.0140 cents, with a 95th percentile of 0.1196 cents. A cent is one hundredth of a semitone. This is a signal check on controlled ramps. Speakers, human hearing, dense graphs and missing values can all change the experience. No participants were tested.

## Data and credits

Bundled annual electricity series are a December 17, 2026 retrieval of [U.S. Energy Information Administration, Monthly Energy Review, table 7.2a](https://www.eia.gov/totalenergy/data/browser/index.php?tbl=T07.02A), all sectors, 2000–2025. The conventional hydro series excludes pumped storage. Million kWh are divided by 1,000 and rounded to 0.01 TWh. The snapshot is fixed for repeatable tests. Recreate from a saved original with `python prepare.py filename.csv`. Running it without arguments fetches the upstream table, which may be revised. See [EIA terms](https://www.eia.gov/about/copyrights_reuse.php). The third built-in exercise is synthetic.

OpenAI Codex assisted with design, code, tests and documentation. The sound generator, event detector and SVG chart were written for this project. Papa Parse reads CSV, Lucide provides icons, Fontsource provides Manrope and Newsreader, esbuild bundles the app, and fflate packages source. See THIRD_PARTY.txt. Original software is MIT licensed.
