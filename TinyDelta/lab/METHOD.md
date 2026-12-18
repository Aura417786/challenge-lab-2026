# A test of small changes

## Why one threshold was inadequate

A thumbnail score pools ink into 24 × 32 cells, square-roots the cell masses, normalizes each vector and compares the cosine to 0.975. A second heuristic calls a pair an edit when whole-page registered ink correlation is below 0.97. Neither scalar gives a new stroke the same significance a person gives it. The main report includes their raw scores and ROC areas, so a poor cutoff cannot be the only explanation.

The model sees 52 numeric features. It has no semantic understanding of arithmetic. It does not infer whether the plus or minus sign is correct.

1. Composite over white and sample a common 576 × 768 grid. Measure local background contrast, colour channels, edge energy and a four-level pyramid.
2. Fit a six-parameter affine map from page A to B. Compare separated initial offsets so a repeated rule on lined paper is less likely to capture the fit. This is a local affine approximation. It cannot undo perspective or curled paper.
3. Measure undilated and neighbourhood-tolerant stroke residuals, colour, crop loss and clusters. Compare ink integrals in 8 × 8 and 16 × 16 windows against a wider neighbourhood, with compensation for gain and a penalty for mass crossing the window rim.
4. Evaluate 125 histogram-boosted trees, up to eleven leaves each. The sigmoid is a ranking score. It was not calibrated to the frequency of errors on actual user pages. During export, Python checks tree traversal predictions to within 1e-9.
5. Escalate a change score above or equal to 0.68 when correlation exceeds 0.53. Only a score at or below the validation-selected 0.17 can suggest a repeat, with minimum ink, contrast, overlap, relative sharpness and transform checks in `src/judge.mjs`. Other cases request a person. In the browser an aspect or size mismatch can force a review, and different extracted PDF text blocks a repeat. This is a veto, never a positive indication that the pages are identical.

## Splits and estimation

A worksheet is the sampling unit. One page has a small change. Direction is randomized. Each underlying sheet yields one pair with a difference and a companion pair without one, sharing noise, lighting and geometry. The training set uses 1,980 sheet seeds from 1100. Development uses 450 from 11001. Locked evaluation uses 540 from 31001, and stronger camera changes use 270 from 41001. Intervals do not overlap. Templates and fonts are shared, so this tests new generated cases rather than unseen document families.

The original rules and model were frozen before both held generated sets and the slide benchmark. The 900 development rows selected the repeat threshold and cannot support a held-out claim. The direct 0.5 comparison reached 881/900 without the extra mass features and 900/900 with them. Model selection used these examples. On the two fresh sets the forced prediction reached 1,079/1,080 and 529/540. The gate is evaluated separately. Report all three outcomes, including the 87 and 185 reviews. High abstention is a real cost.

For each metric based on edits, the interval uses one Bernoulli observation per sheet and a 95% Wilson score interval. `gainCI` uses 4,000 deterministic paired bootstraps of sheets. Each sampled unit contributes both trials. The interval compares the forced 0.5 classifier with each forced baseline. It does not describe the three-way advisory rule.

## Layout transfer and the separate lens repair

All 85 pages of OpenIntro chapter 1 were rasterized. A camera transformation produced an unchanged control, then the same transformation was applied to an inserted point, line, coloured mark or question mark on a relatively bright area. These backgrounds are real slides. The changes are deliberate and the photographs are simulated. The forced decision was right on 151/170 trials. There were 42 reviews using the actual recommendation rule. Of 84 neighbouring source page pairs, 76 had different extracted text. Their semantics are unlabelled. These 84 comparisons are not used for accuracy.

The first location was within a 30-pixel radius in 56 of the 85 edited layouts. After inspecting those errors, the AI developer added a separate locator that discounts borders and looks for ink without a nearby counterpart. Chapter 1 became development material for this locator. The model, score, transforms and advice were unchanged. A separate SHA-256 manifest was written before evaluating chapter 2. The original and revised locations hit 58 and 86 of 96 new targets. Both chapters are from one series. This is a new chapter, not a new publisher. Chapter 2 is a changed-only localization test. It does not measure false repeat rates. The revised locator also hit 537/540 and 253/270 on the two existing generated sets. Those are regression checks.

## Reproduction

Node 24.22.2, npm lockfile, Windows 64-bit, Python 3.13.15 and packages pinned in `requirements.txt`. Rendering uses the optional native canvas included by PDF.js. System fonts, native rendering and library versions may change newly generated values. The committed feature rows avoid that dependency for checking the published model scores.

Use a separate working copy for fitting. Training replaces the model file.

```sh
python -m pip install -r lab/requirements.txt
node lab/paired.mjs train
node lab/paired.mjs validation
node lab/rescore.mjs train
node lab/rescore.mjs validation
python lab/model.py --prefix v2-
python lab/model.py --prefix v3-
```

The final command exports a portable model. If its digest differs, keep the recorded model and create a new experiment under a new name. Do not replace the published freeze. To run the original frozen evaluation from the release source, use the following in a clean copy.

```sh
node lab/locked.mjs locked
node lab/locked.mjs stress
python lab/field.py local-copy-of-chp1.pdf
node lab/field.mjs
node lab/eval.mjs --save
python lab/field2.py local-copy-of-chp2.pdf
node lab/spot.mjs 1
node lab/spot.mjs 2
node lab/spot-synthetic.mjs
```

Supply the exact [Chapter 1 PDF](https://github.com/OpenIntroStat/openintro-statistics-slides/blob/master/Chp%201/chp1.pdf) and [Chapter 2 PDF](https://github.com/OpenIntroStat/openintro-statistics-slides/blob/master/Chp%202/chp2.pdf) from OpenIntro. Both input hashes are verified before rendering. No original page text, photos or slide thumbnails are distributed. The exact synthetic mark coordinates are in the benchmark records. No marker coordinates are inputs to the model.

The earlier one-seed registration test can be reproduced with `node lab/generate.mjs train` and `node lab/alignment-audit.mjs`. It selected only 76 hard instances from the first 480 training sheets. The improvement from 19 to 72 hits is diagnostic only.

## The language test

Short phrases, represented by TF-IDF-weighted word and character fragments, provide a read-only nearest-example baseline. The count of phrases is defined by `src/intent.mjs`. A subsequent rule pass considers all clauses and gives priority to disclosure, handoff and forbidden actions. Prompts, outputs and the original source hashes are in `evidence/tricks-*.json`. The fixed English bank includes 30 trick requests, 12 allowed controls and 12 further phrasings. All were visible before repair. The 720 compounds exhaust both orders of trick plus control. They are correlated, not independent questions or people.

An imperfect router can still select the wrong explanation. No response type grants permission to erase, transmit or approve files. Time trial scores and custom questions are session-local. Downloaded results exclude the words typed. Browser automation checks the experience and supplies no human performance evidence.
