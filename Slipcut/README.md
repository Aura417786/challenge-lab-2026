# Slipcut

[Open the demo](https://slipcut-captions.huafeihua560.chatgpt.site/) · [Download original source](https://slipcut-captions.huafeihua560.chatgpt.site/source.zip)

[![Catch a word that sounds wrong even when the timing fits](../previews/Slipcut.png)](https://slipcut-captions.huafeihua560.chatgpt.site/#word)

**Which word did you hear?** [Play the second cue](https://slipcut-captions.huafeihua560.chatgpt.site/#word). The line starts and ends on time. The phone never rang.

Slipcut is a local editing desk for short recordings. It finds timing changes, warns when English captions fit another line, and points to a word worth checking. Every decision is reversible. Close the tab to discard the working set. You decide what to keep.

[One wrong word](https://slipcut-captions.huafeihua560.chatgpt.site/#word) · [Two switched lines](https://slipcut-captions.huafeihua560.chatgpt.site/#swap) · [Batch](https://slipcut-captions.huafeihua560.chatgpt.site/#queue) · [Independent test](https://slipcut-captions.huafeihua560.chatgpt.site/#evidence) · [A mistake](https://slipcut-captions.huafeihua560.chatgpt.site/#exception)

## Give it a minute

1. Under **One wrong word**, open **1 to review**. Listen to the full cue, then use **Hear ½×** to check the amber phrase. Enter the word you heard. You can undo it. Timing acceptance unlocks **Save new SRT** in the word panel. The normal SRT and VTT always keep the source text.
2. In **Swapped lines**, compare cues 04 and 09. Play both and click **Try swap**. Audio stays in the same place. Changing times discards word choices and requires another check.
3. In **Midway edit**, switch A and B near 16 seconds. One shift would damage the other half. Try **Test worker interruption** and inspect the retry in the agent log.
4. Open **Batch** and try five variants of one recording. A timing hold blocks automatic acceptance and stops the batch from comparing unreliable text windows. Open a flagged pair to rerun it in the editor. Try importing an audio file without a matching subtitle to see an intake error.
5. Under **Benchmarks → Words & swaps**, select **One changed word**. Add hiss, try the unchanged control, and inspect a reader. The browser recomputes the chart from per-line decisions. For one failure, select **Crossed endings**, clean, reader 31. Lines 05 and 10 share parts of their captions. Exchanging entire lines would be a mistake.

## Evidence at a glance

| Question | Direct observation | Failure or limit |
| --- | --- | --- |
| Timing after an edit | Mean absolute boundary error went from 806.4 to 66.8 ms across 165 controlled cases from 33 unseen readers. One translation alone gave 399.3 ms. | One hold counts at its full original error. The 95th percentile error was 301 ms. |
| Did the words move to another line? | With 40 different test readers, 240 of 240 full swaps were linked on clean speech. A duration rule flagged 60 of 480 switched lines. | On 12 dB hiss, 190 of 240 pairs were linked. The system also suggested a full swap for one pair of crossed endings in each sound condition. |
| Is there just one wrong word? | At a position fixed by a hash, 387 of 480 changes were pinpointed. Of 391 marks, four were on the wrong word. | Hiss reduced exact locations to 169. On unchanged captions 26 / 480 clean and 47 / 480 noisy lines showed at least one warning. |

Both studies fixed the evaluation code and policy before their respective independent runs. The word test uses original sentence windows. The timing test inserts known edits. They measure distinct stages. Neither measures real-world labor savings or the accuracy of automatically published captions.

**[Word study, numeric replay and training recipe](words/README.md)** · [Frozen decisions](words/word-decisions.json) · [Results](words/word-results.json) · [Model selection](words/learn.json) · [Timing intervals](lab/intervals.json)

## Run

Use Node.js 24. All five trained components are included. No API account or Python environment is needed to run the app.

~~~sh
npm ci --ignore-scripts
npm test
npm run build
npm start
~~~

Open http://127.0.0.1:4317. Use modern Web Audio, Web Workers and Web Crypto over HTTPS or localhost. The small WebAssembly kernel has a JS fallback. Changing a frozen letter checkpoint, policy or evaluation source fails the build verification. Inference runs in the browser. After the files have loaded the editor works offline. The host can see the initial asset requests. The app makes no calls to a transcription service and stores no project in local storage.

## Operating boundary

Use one audio file of 0.6 seconds to ten minutes, up to 45 MiB, with at most 600 chronological, non-overlapping plain-text subtitles up to 1 MiB. Use UTF-8. Named WebVTT identifiers, cue settings, styles and metadata blocks are rejected. The browser must decode the audio codec. The examples use newly written dialogue voiced with Kokoro. The English checker uses spelling and acoustic evidence. It does not assess meaning, identify speakers, translate, or turn arbitrary audio into a new transcript. Numbered phrases, stage directions, short or unsupported cues may be skipped. Unrelated captions with similar timing can pass the timing gate.

**Batch constraints.** Select up to 24 files, 12 matched pairs and 200 MiB. Names pair by normalized stem. Ambiguous matches, missing files and bad inputs stay visible. The scheduler decodes one pair at a time, keeps the current editor separate and tracks small results in memory. Pause or close to stop. Resume restarts an interrupted pair and skips finished ones. The batch report includes the slot, status and diagnostic numbers. It omits names, text, audio and fingerprints. Keep the original order to match slots. Selecting a new batch replaces that list. Reopening a result verifies its audio bytes and parsed captions against a SHA-256 fingerprint and runs the checks again.

**Keep control.** A standard export applies times without changing the words. A separate reviewed SRT can apply requested swaps or editor-typed words. The local edit list stores a pair fingerprint and boundaries for restoring timing. It does not store any typed corrections. Treat it as private if the source is private. Save changes before switching pairs or closing the tab.

## How the agents decide

```text
audio + cues -> pair validator -> Listener (Reed-48) -> saved frame vector
                                             |       -> waveform and scrubber
                                             v
               Aligner compares shift, affine clock and one splice
                                             |
               Reviewer checks coverage, internal pauses and text
                                             |
               hold + usable variation? ---- yes ----> Restorer
                                             |         spectral subtraction
                                             |         Reed-72 second opinion
                                             |         check against raw evidence
                                             v
                            A/B preview or hold -> human decision
                                             |
                    +------------------------+--------------------+
                    |                                             |
            Timing acceptance                              Word check
                    |                                    letters -> alignment
                    |                                    link or single pin
                    |                                    audition and undo
                    v                                             |
    original words, new times or edit list                  human choices
                    |                                             |
                    +---------> separate reviewed copy <----------+
```

The coordinator schedules local machine learning and deterministic tools. The five learned components are two speech activity detectors, a distilled character network, a line classifier and a word ranker. Search, validation, recovery and export use explicit policies. There is no hidden LLM or remote worker.

1. Decode with Web Audio, mix to mono at 16 kHz and evaluate 42 acoustic features every 20 ms. Feature extraction is shared by the training and inference programs. The shipped 48-tree model learned from 50,025 generated frames.
2. Maximize twice the posterior mass inside caption intervals divided by total speech mass plus caption duration. Prefix sums turn an interval query into two reads. Start with a shift within eight seconds. Below a 94% fit, consider a clock ratio between 0.94 and 1.06 for at least five cues, then a single cut with at least three cues on either side. A prefix/suffix maximizer avoids an exhaustive pair of offsets at each possible cut.
3. Reject weak evidence, distant competing peaks, impossible timing, collisions or changed words. Check at least two interior gaps of 210 ms or more. Require mean inside-minus-gap activity of 0.52 or, for inside activity of at least 0.91, 0.40. The threshold was developed on the clean collection. A long silence at either end cannot satisfy this check.
4. If the reviewer holds a sufficiently varied recording, the coordinator can request a second detector. Estimate stationary spectral energy over evenly spaced 512-sample windows, suppress persistent energy, then evaluate 72 trees learned on noisy training mixtures. Recheck the proposal against the original frame evidence. A drop of more than 0.8 percentage points blocks it. Playback never uses the filtered copy.
5. Isolate tool execution in browser workers. Retry a transient timeout or interruption once per stage, with a 24-second limit per attempt. A malformed file receives no retry. Cancel stops the current job. The interruption button kills the first alignment worker after dispatch. The coordinator resumes from the acoustic checkpoint in memory. A tab reload loses this checkpoint. Only the downloadable edit list persists across sessions, and it requires the same audio bytes and parsed captions.

6. The optional letter worker checks English lines and retries an interrupted run once. It has a 30-second inactivity deadline renewed by progress. It compares complete captions and suppresses a link when the text is duplicated, the preference is one-sided, evidence fails in either half, or a partial exchange explains both recordings better. A word pointer can appear only on a line without a whole-line warning. No decoded string leaves the worker. An exception in the optional path leaves timing review available.
7. The editor shows acoustic support counts, identifies playback ranges and plays the source at full speed. Slow playback stretches a short mono excerpt using locally matched, overlapping waves. This can soften transients. The UI validates the decision count, allowed fields, indices, symmetry, active cue text and times and new SRT before export.

## Browser capacity check

A local Chrome 159 run went offline after loading the app. A ten-minute file containing 210 captions took 6.56 seconds for decoding and the two reviews. A second ten-minute file with deliberately truncated speech at 600 cues took 2.53 seconds and stayed on hold. A batch of 12 copies of the 34.4-second clip finished in 6.03 seconds in that run. These are individual observations on synthetic repeated inputs. Performance depends on the device and load. The second case checks refusal at the limits and contributes no word accuracy estimate.

Run `node lab/make-load.mjs` once in a new copy, then choose all files in each of `.scratch/batch/limits` and `.scratch/batch/twelve` separately. The original [stress log](lab/batch-stress.json) includes retries and main-thread timer spacing. Test cancellation, mix in malformed UTF-8, or try the original examples without generating any extra files.

## Independent timing benchmark

Before opening the final evaluation, the production model files, policy, test generator and scoring scripts were fingerprinted in `lab/external-freeze.json`. The earlier freeze files preserve the first model study. The later dev-clean work was used for development. System-clock hashes support consistency checks. They do not constitute an external timestamping service.

The independent collection used 33 previously unseen LibriSpeech dev-other readers, ten distinct recordings each. Each reader supplied a constructed reel, transformed five ways. This is **33 independent reader groups**. We also put three unrelated timing patterns on each reel and scaled them to similar total durations.

| Mean absolute error (ms) | Input | One shift | Complete policy |
|---|---:|---:|---:|
| All 165 cases | 806.4 | 399.3 | **66.8** |
| Already aligned | 0.0 | 0.0 | 0.0 |
| Offset | 1,031.1 | 54.2 | 36.6 |
| Drift | 1,162.0 | 1,006.0 | 51.0 |
| One splice | 807.5 | 710.5 | 114.1 |
| Loose edges | 1,031.5 | 225.9 | 132.6 |

- Count both ends of every caption. A hold keeps the original timestamps and contributes their full error. The one-shift comparator uses identical raw probabilities and a fixed translation, without the extra interior-pause gate.
- The primary path alone averaged 142.8 ms. The second path recovered 19 cases and one remained on hold. No matched case finished with a worse mean error. The 95th percentile over individual boundaries was 301 ms. At 8 dB added-noise SNR, the mean was 116.6 ms and the 95th percentile was 444 ms. SNR groups contain different speakers.
- A 10,000-draw paired reader bootstrap gave a 95% interval of 50.1–86.5 ms for the complete policy, and 283.4–383.9 ms for its improvement over the one-shift comparator. This describes variability among these readers under the chosen perturbations.
- All 99 mismatched patterns were held on the new collection. On the two development sets, 117/120 and 118/120 were held. A timing model cannot distinguish captions that have the right rhythm but the wrong words.
- These are controlled transformations. We know the inserted offset and clip boundaries, not a professional editor's preferred reading time. No user study, production time savings or guaranteed language accuracy is claimed.

The first detector's synthetic benchmark used four unseen Kokoro voices and 12 mixes. Its frame-level F1 was 0.934 against a 0.833 relative-volume comparator. See `lab/frames.json`, `lab/timing.json`, `lab/*-final.json` and `lab/intervals.json`. The synthetic frame labels come from clean acoustic activity.

## Reproduce the lab

The viewer and tests use the supplied weights. The `lab` directory covers timing. For the separate English speech model see [the word lab](words/README.md). For training or independent evaluation, install the locked Python 3.13 requirements into an isolated environment. The lab scripts run from the repository root and use `.scratch` for generated waveforms.

1. Obtain the two public [LibriSpeech archives](https://www.openslr.org/12/) and verify them against the published checksums. The scripts check them again before streaming FLAC data. They never extract archive paths.
2. For retraining the initial detector, obtain Kokoro v1.0 FP16 ONNX and voices-v1.0.bin from [kokoro-onnx releases](https://github.com/thewh1teagle/kokoro-onnx/releases). Name the model file `kokoro-v1.0.fp16.onnx`. The scripts include the original lines and seeds. Generated samples can differ across runtime and phonemizer builds.
3. Perform new training in a disposable copy. The supplied digest tests intentionally flag altered weights. For evaluation of the supplied release, skip the optional training blocks.

```sh
python -m pip install -r lab/requirements.txt
# Optional initial training
python lab/voices.py /path/to/kokoro
python lab/mix.py
python lab/train.py
node lab/check.mjs

# Create the two disjoint development clip sets
python lab/readers.py /path/to/dev-clean.tar.gz
python lab/readers.py /path/to/dev-clean.tar.gz --repeat

# Optional secondary model training, using the first 400 clips only
python lab/noisy.py /path/to/dev-clean.tar.gz
python lab/fit_rescue.py

# Score the development conditions and independent collection
node lab/final_eval.mjs readers repeat
python lab/new_readers.py /path/to/dev-other.tar.gz
node lab/final_eval.mjs external
python lab/intervals.py
```

The earlier single-detector results can be regenerated with `node lab/readers.mjs`, `node lab/negative.mjs` and the same commands with `--repeat`. Those diagnostic negative pairings differ from the final protocol. The first 400 dev-clean clips contributed to training the second detector. The next 400 informed development decisions. Only dev-other supplies the independent evaluation. Earlier preflight on dev-clean encountered insufficient clips for one reel before inference. The disjoint surplus rule and hashes are in `lab/repeat-freeze.json`.

## Credits and terms

Code is MIT. Synthetic narrative text and lab code were developed with AI assistance. The second detector's weight file, word models and LibriSpeech-derived measurements are distributed with [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) attribution. This archive excludes all LibriSpeech audio. Source corpus by Vassil Panayotov, Guoguo Chen, Daniel Povey and Sanjeev Khudanpur, *LibriSpeech: an ASR corpus based on public domain audio books*, ICASSP 2015. Processing included endpoint trimming, reassembly, signal mixing, feature extraction, fitting and aggregate reporting.

Kokoro-82M by hexgrad, Apache 2.0, provided the synthesized example voices via kokoro-onnx. The audio drama is original. No Kokoro weights are bundled. The viewer uses Manrope, IBM Plex Mono, Lucide, esbuild and fflate. Their licenses are in THIRD_PARTY.txt. The lab uses NumPy, SciPy, SoundFile, scikit-learn, ONNX Runtime, kokoro-onnx and eSpeak for training only. The separate word experiment distills the Apache-licensed Facebook AI wav2vec 2.0 Base 960h teacher. Original sound, code and experiments were produced with AI assistance. See THIRD_PARTY.txt for the model sources, licenses and optional tooling. Public source contains no user recordings.

