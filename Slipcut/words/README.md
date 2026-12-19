# The letter check

A caption can be on time and still be wrong. Open [One wrong word](https://slipcut-captions.huafeihua560.chatgpt.site/#word). The second cue says a phone rang. The speaker says “bell.” We compare the supplied caption to speech evidence and ask an editor to listen. The app never fills a correction with the model's guess.

## Read the test first

Use [Words & swaps](https://slipcut-captions.huafeihua560.chatgpt.site/#evidence) to switch conditions. Every column is one reader. Use the arrow keys or open a row of decisions. [An incorrect suggestion](https://slipcut-captions.huafeihua560.chatgpt.site/#exception) goes straight to the clean partial-exchange case. The chart counts the same numeric decisions checked by the Python and JavaScript tests. No original corpus text or recording is in that file.

We fixed the model, inference code, evaluation, score definitions and sampling rule in [word-freeze.json](word-freeze.json) before the independent run. This is a local record of consistency, with no external timestamp authority. Each of 40 unseen **LibriSpeech test-clean** readers supplied 12 complete recordings. We sampled by hash order within reader, requiring at least five words and 2.25–14 seconds per clip. There were 480 recordings, totaling 3,208.2 seconds. Conditions reuse those same recordings. All captions use the original recording window. These figures isolate the word check from timing repair.

### Can similar-length lines be put back together?

We sorted each reader's clips by the count of alphabetic letters, paired adjacent clips and exchanged their entire captions. We counted every line, including abstentions. Before testing, the criterion was to flag at least 80% of exchanged lines with at most 5% **whole-line** warnings on unchanged clean lines. A separate word hint has its own false alarm rate below.

| Condition | Whole lines flagged | Correct / proposed links, counted in lines | Skipped |
| --- | ---: | ---: | ---: |
| Unchanged, clean | 0 / 480 | 0 / 0 | 0 |
| Whole exchange, clean | 480 / 480 | 480 / 480 | 0 |
| Unchanged with hiss | 14 / 480 | 0 / 0 | 0 |
| Whole exchange with hiss | 480 / 480 | 380 / 380 | 0 |
| One pair switched per reader | 80 / 80 changed, 0 / 400 others | 80 / 80 | 0 |
| Whole exchange, true partner missing, clean or with hiss | 480 / 480 in each | 0 / 0 in each | 0 |
| Splice at the middle word | 410 / 480 | 0 / 0 | 0 |
| Crossed endings with independently chosen cuts | 335 / 480 | 0 / 2 | 1 |
| Same crossed endings under hiss | 376 / 480 | 0 / 2 | 1 |

Here 480 correct links are 240 reciprocal pairs. With hiss the model suggested 190 of 240 pairs. A zero denominator means there were no proposals. One full swap was wrong on crossed endings in each sound condition. In the clean case see reader 31, lines 05 and 10. Under noise see reader 01, lines 07 and 12. That is why every exchange remains a preview. A separate SRT needs both an explicit choice and timing acceptance.

A simple duration check used absolute log deviation from the training readers' median letter rate. With its own clean calibration cutoff it flagged 60 of the 480 exchanges and 27 of the 480 unchanged lines. Matching by length deliberately makes this a demanding task for a duration-only rule. Among the 126 exchanged lines whose letter totals differed by at most two, the acoustic check flagged all 126.

### Can it point to a single word?

The position is chosen by a deterministic hash of the recording key, independently of the acoustic model. Replace that word with the closest-length distinct word from the partner caption. Break ties in reading order. A second test always uses the middle position. The two interventions can coincide. Each result is conditional on these synthetic errors. The measure is the exact word index, independent of the approximate time range used to play it.

| Condition | Exact word / all lines | Exact / marked | Separate line flags | 95% interval, exact / all |
| --- | ---: | ---: | ---: | ---: |
| Hashed position | 387 / 480 | 387 / 391 | 1 | 78.1–83.3% |
| Hashed position with hiss | 169 / 480 | 169 / 178 | 29 | 29.2–41.5% |
| Middle position | 386 / 480 | 386 / 391 | 0 | 77.1–83.8% |
| Middle position with hiss | 186 / 480 | 186 / 193 | 32 | 31.8–45.8% |

On unchanged lines **26 / 480 clean** and **33 / 480 noisy** recordings drew a needless word hint. Counting whole-line flags as well, the editor sees 26 / 480 clean and 47 / 480 noisy false warnings. A line warning suppresses the word hint. The word detector still misses many short substitutions. Accuracy on names, meaning, accents, translations, songs, noisy meetings and real editor workloads is unmeasured.

Hiss is deterministic additive white noise at a target 12 dB SNR before clipping. Other recordings can behave very differently. All two-sided intervals use 10,000 percentile bootstrap resamples of readers, with shared draws. Every reader passed the primary clean line task, so its interval has zero empirical spread. This does not imply a guarantee for unseen audio.

## What was learned

1. **Acoustics.** Four pinned shards of clean/train.100 supplied 8,153 eligible recordings from 73 readers, about 28.3 hours of training audio. A frozen [wav2vec 2.0 teacher](https://huggingface.co/facebook/wav2vec2-base-960h) provided frame scores for this training subset. A 1,521,949-parameter network learns from both the transcript and those scores. The objective combines 34% CTC with 66% temperature-scaled divergence at 1.72. Three bidirectional GRU layers have 160 units per direction. The 1,568,568-byte file stores quantized matrices with per-output scaling. Teacher weights, audio and targets are excluded.
2. **Selection.** Sixteen dev-clean readers, with 16 clips each, selected epoch 18 of 18 by character error rate, then word error rate. Greedy errors on that selection set were 16.29% by character and 47.27% by word. Greedy decoding alone would make a poor transcription service. The checker asks a narrower question using the supplied text.
3. **Alignment.** The browser computes local spectral features and one distribution over 29 symbols every 20 ms. A CTC dynamic program finds the least costly legal alignment. It handles repeats and counts unsupported peaks, edits, forced blanks and a rotated-text control. Twelve features feed a logistic line test.
4. **Development.** Of the other 24 dev-clean readers, 16 supplied fitting examples and eight set the operating thresholds. The line fit uses intact and switched captions, clean and noisy. Only unique flagged lines compete for a swap. Search up to five edit-distance neighbors, require strong, unambiguous improvement in both directions and require gains in both halves of the observed speech. A prefix/suffix edit calculation vetoes an exchange if recombining pieces explains both recordings much better.
5. **Pointers.** The 64 shallow boosted trees rank words by 41 features of their forced alignment. They do not take token identity, vocabulary frequency or word position. The fit includes unchanged captions plus seven alternative single-word perturbations per recording. The middle and designated hashed variants are excluded from training by variant ID. Different draws can target the same token. Calibrate on the per-line maximum on unchanged speech. Only the highest candidate above threshold can appear. When the line is unassessed or already flagged there is no pointer.
6. **Playback and privacy.** Every comparison runs in a disposable worker. The editor validates the bounded result schema and receives a word index and frame range, never the decoder text. Unsupported lines are listed explicitly. A local overlap-add renderer stretches just the highlighted phrase. The original full-speed source is always available. There is no cloud speech endpoint.

The [development record](development.json) shows the trade-off that led to the last two checks. A conservative partner threshold found only 4 of 384 noisy links. The next rule found 302 but proposed six links, or three false pairs, on clean middle splices. Requiring improvement in both parts and comparing a partial exchange reduced this to two, then zero, retaining the same noisy links. Those development comparisons informed the design and are excluded from the independent results above.

## Reproduce without downloading a corpus

Use Node 24 and CPython 3.13. Start in this folder. A fresh Python environment with NumPy, SoundFile, Requests and threadpoolctl is enough to verify the numeric packet. The full optional lab needs the pinned dependencies and a PyTorch wheel matched to the machine.

~~~sh
node --test *.test.mjs
python -m pip install numpy==2.5.5 soundfile==0.14.0 requests==2.34.2 threadpoolctl==3.8.0
python seal.py verify
python counts.py
~~~

Each record in [word-decisions.json](word-decisions.json) contains backend, per-window latency in microseconds, numeric duration and letter counts, word decisions, and whole-line decisions. The named axis order is in the header. A word row is [target index, proposed index, word count, line state] with −1 for absence. A line row is [state, expected partner, suggested partner] with null for absence. Indices are zero-based, states 0, 1 and 2 mean clear, flag and skip. Reader numbers in the UI are anonymous one-based positions. The Python check reconstructs [the entire score](word-results.json), duration baseline and cluster intervals. Timings describe this run and vary on replay.

~~~sh
npm ci --ignore-scripts
node compile.mjs dot.wat dot.mjs --check
python -m pip install -r requirements.txt
python -m unittest discover -s . -p "test*.py"
python compare_mels.py
python compare_letters.py --weights letters.slp --seconds 12
~~~

The SIMD path is optional. Both JavaScript and WebAssembly returned the same top symbol as the Python model on all 599 frames of the parity probe. Python and JavaScript tree scores agreed on 14,064 calibration tokens. Parity checks test implementation consistency. They do not establish model quality.

## Replay from public audio

Use an isolated, writable copy. The commands below create sibling folders `artifacts` and `words7`. Allow space for compressed archives, decoded features and temporary arrays. Network access is needed only for dependency and asset installation. The reader manifests from development and training support the disjointness checks. To replay the supplied model, no GPU or teacher is required. A large download or an expired redirect may require retrying. The asset checker verifies exact upstream files.

~~~sh
python speech_assets.py readers dev-clean test-clean --fetch
python reeldata.py development
python reeldata.py training
python challenge.py --weights letters.slp --policy policy.json --out ../words7/replay.json --frozen-test
python tradeoff.py score ../words7/replay.json --policy policy.json --reference reference.json --out ../words7/replay-result.json
~~~

Optional training used PyTorch 2.14.1 with a CUDA 13.0 build on a laptop GPU. Seeds and selected model are in [learn.json](learn.json). Floating point differences may change the model or selected epoch. Use fresh output names. Do not overwrite the supplied release or treat a new fit as the original frozen test.

~~~sh
python speech_assets.py teacher --fetch
python mentor.py --device cuda
python train_letters.py --name letterA --budget 22144 --epochs 18
python spot_data.py --weights ../words7/learn/letterA/best.slp --target ../words7/places
python spot_fit.py --blocks ../words7/places --weights ../words7/learn/letterA/best.slp --out ../words7/pointer.json
python challenge.py --weights ../words7/learn/letterA/best.slp --out ../words7/development.json
python tradeoff.py fit ../words7/development.json --pointer ../words7/pointer.json --policy ../words7/candidate.json --reference ../words7/control.json
~~~

[LibriSpeech](https://www.openslr.org/12/) and its [Hugging Face distribution](https://huggingface.co/datasets/openslr/librispeech_asr) are credited under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The released derivative word model and measurements use the same attribution terms. Teacher revision, download checksums and training transform details are in `downloads.json`, `mentor.py` and `student.py`. Also see `../THIRD_PARTY.txt`. Original code is MIT.
