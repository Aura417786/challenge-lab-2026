# Slipcut

[Open the demo](https://slipcut-captions.huafeihua560.chatgpt.site/) · [Download original source](https://slipcut-captions.huafeihua560.chatgpt.site/source.zip)

[![Repair caption drift without uploading a recording](../previews/Slipcut.png)](https://slipcut-captions.huafeihua560.chatgpt.site/)

Local caption timing repair for a short spoken recording. The editor compares the original and proposed captions on a single playhead, displays the acoustic evidence, and exports a separate SRT or WebVTT after human acceptance.

## Run

Use Node 24. Everything required for inference is in the archive, including the trained trees and the original demo clip.

```sh
npm ci --ignore-scripts
npm test
npm run build
npm start
```

Open http://127.0.0.1:4317. Choose **Midway edit**, listen across cues 6 and 7, toggle A and B and open the agent log. Test worker interruption to kill the alignment worker after it receives a job. A second worker reuses the already-computed speech evidence. Undo reverses timing edits. The upload control is a local file picker.

## Operating boundary

Use one audio file of up to ten minutes and 45 MB, with at most 600 chronological, non-overlapping plain-text subtitles. Named WebVTT identifiers, cue settings, styles and metadata blocks are rejected. Use a browser with Web Audio, Web Workers and Web Crypto on localhost or HTTPS. A local edit list stores only a SHA-256 pair fingerprint and the requested boundaries. It contains no caption text or audio. Treat it as private if the source is private.

The examples use a newly written short radio mystery, voiced with Kokoro. No transcription, translation or speaker identification takes place. A change in timing is a hypothesis for a human editor. Words, meaning, language and punctuation are outside the model. Songs, several splices, large stretches, tightly packed continuous speech and unrelated material may be misaligned. The speaker detector can be fooled by music. This is a timing assistant for review, never an automatic publishing tool.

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
                           ordered round-trip SRT, VTT or local edit list
```

The coordinator calls local tools. The trained components are two gradient-boosted speech detectors. The alignment and review agents use explicit search and decision policies. There is no cloud service, user account, prompt, artificial delay or transcription model.

1. Decode with Web Audio, mix to mono at 16 kHz and evaluate 42 acoustic features every 20 ms. Feature extraction is shared by the training and inference programs. The shipped 48-tree model learned from 50,025 generated frames.
2. Maximize twice the posterior mass inside caption intervals divided by total speech mass plus caption duration. Prefix sums turn an interval query into two reads. Start with a shift within eight seconds. Below a 94% fit, consider a clock ratio between 0.94 and 1.06 for at least five cues, then a single cut with at least three cues on either side. A prefix/suffix maximizer avoids an exhaustive pair of offsets at each possible cut.
3. Reject weak evidence, distant competing peaks, impossible timing, collisions or changed words. Check at least two interior gaps of 210 ms or more. Require mean inside-minus-gap activity of 0.52 or, for inside activity of at least 0.91, 0.40. The threshold was developed on the clean collection. A long silence at either end cannot satisfy this check.
4. If the reviewer holds a sufficiently varied recording, the coordinator can request a second detector. Estimate stationary spectral energy over evenly spaced 512-sample windows, suppress persistent energy, then evaluate 72 trees learned on noisy training mixtures. Recheck the proposal against the original frame evidence. A drop of more than 0.8 percentage points blocks it. Playback never uses the filtered copy.
5. Isolate tool execution in browser workers. Retry a transient timeout or interruption once per stage, with a 24-second limit per attempt. A malformed file receives no retry. Cancel stops the current job. The interruption button kills the first alignment worker after dispatch. The coordinator resumes from the acoustic checkpoint in memory. A tab reload loses this checkpoint. Only the downloadable edit list persists across sessions, and it requires the same audio bytes and parsed captions.

## Independent benchmark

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

The viewer and tests can run entirely with the supplied weights. For training or independent evaluation, install the locked Python 3.13 requirements into an isolated environment. The lab scripts run from the repository root and use `.scratch` for generated waveforms.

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

Code is MIT. Synthetic narrative text and lab code were developed with AI assistance. The second detector's weight file and LibriSpeech-derived measurements are distributed with [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) attribution. This archive excludes all LibriSpeech audio. Source corpus by Vassil Panayotov, Guoguo Chen, Daniel Povey and Sanjeev Khudanpur, *LibriSpeech: an ASR corpus based on public domain audio books*, ICASSP 2015. Processing included endpoint trimming, reassembly, signal mixing, feature extraction, fitting and aggregate reporting.

Kokoro-82M by hexgrad, Apache 2.0, provided the synthesized example voices via kokoro-onnx. The audio drama is original. No Kokoro weights are bundled. The viewer uses Manrope, IBM Plex Mono, Lucide, esbuild and fflate. Their licenses are in THIRD_PARTY.txt. The lab uses NumPy, SciPy, SoundFile, scikit-learn, ONNX Runtime, kokoro-onnx and eSpeak for training only. Public source contains no user recordings.

