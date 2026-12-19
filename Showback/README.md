# Showback

[Open the demo](https://showback-review.huafeihua560.chatgpt.site/) · [Download original source](https://showback-review.huafeihua560.chatgpt.site/source.zip)

[![Compare three replies without erasing a concern](../previews/Showback.png)](https://showback-review.huafeihua560.chatgpt.site/#compare)

A review desk for short signed community notices. A single transposed digit can put someone at the wrong door. Give the reviewer the clip without suggesting a room number, then compare their reply against the organizer's version.

The static app and local MP4 review work without an account. Four authored exercises are clearly marked as text practice. The Sign-Speak v1 integration uses a local Node bridge and has passed simulated transport tests. No live API call, signed footage, Deaf community testing or endorsement is claimed. English checks cannot verify ASL.

## Start with the disagreement

[Open the three-file exercise](https://showback-review.huafeihua560.chatgpt.site/#compare). Select B. The passage says B21, while the intended room is B12. Select A. All five fields on that file match the organizer, yet the request to revise is still visible. Select C and choose the mark. That file contains no typed answers. These are three authored examples for one English text exercise. They represent no human feedback. Leave examples returns to the empty desk.

## A private exchange

1. Open Print fair and save a reading card. Save my copy creates a separate private file for the organizer. Keep it apart from the reading card. Reopen it to continue on the same revision.
2. Open the reading card offline. Select line two and mark **Meaning**. No text entry is required. On a real clip, pause near a concern. Mark here captures up to 3.2 seconds with a lead-in. Select a mark to revisit the surrounding moment. Save at most six per file.
3. A reviewer can answer in ASL by choosing an existing, permitted MP4 under **Reply in a signed video**. The browser previews it locally. Confirm the file reference only with permission. A name and camera are never required. The card includes no signing instruction. The reader controls and field labels are in English. Agree on an accessible alternative when that is a barrier.
4. Save the JSON reply. Return it and any original response MP4 separately using a mutually agreed private channel. Do not send an MP4 a messaging app has re-encoded. If the original cannot be used privately, arrange a live conversation instead.
5. Load the JSON into the original or restored desk. Select a mark for a focused replay. With a separate MP4, use **Check response MP4** to compare the exact bytes before playback with a fluent person. The response is never given to the provider. Removing a reply or switching responses clears the attached player. Earlier downloads and copies made elsewhere require separate deletion.
6. Compare up to three distinct files per draft. A matching form cannot erase a request for changes. An unanswered field in a partially filled form needs follow-up. A reply with only marks or a signed video is treated as visual feedback and produces no field score. No majority vote or identity count is inferred. Reopening a new draft refuses replies tied to a different copy.
7. **New notice** accepts a permitted local MP4. The brief names a title, weekday, local time, room, whole-dollar fee and sign-up rule for one activity in an already understood week and place. Dates, time zones, ticket classes and accessibility arrangements belong in the full notice.

The practice artwork and cue times are original illustrations. They do not imitate signing. There is no camera or tracking code. The desk asks neither reader nor organizer for personal details.

## Run locally

Use Node.js 24 with npm. Run these commands at the unzipped root.

```sh
npm ci --ignore-scripts
npm test
node lab/probes.mjs --check
node lab/replay.mjs
npm run build
npm start
```

Open [the loopback desk](http://127.0.0.1:4318/). Use current Chrome, Edge or another browser with Web Crypto, MP4 playback and file downloads. Serve the app over HTTPS or loopback. A private review card also opens directly as a file. No npm packages or Node are needed by its recipient.

A local MP4 must be playable in the browser. The desk caps files at 16 MiB and three minutes. Choose silent ASL video without identifying details, embedded answers, subtitles, audio or location metadata. The program keeps the original bytes to preserve signing. Muting playback does **not** strip an audio stream. The desk inventories common MP4 tracks and requests an extra check for unidentified or additional tracks. Check every clip for identifiable details, private audio, embedded answers, captions and location data before making a card. This inventory does not inspect visual content. A reviewer may return a separate signed video or discuss the marked moment by an agreed accessible route.

## Optional Sign-Speak path

Use only an authorized developer account and permitted content. The operator supplies the environment variable `SIGN_SPEAK_API_KEY` to the Node process through a local secret manager, then runs `npm start`. The public demo and file copies cannot connect to the bridge. Never put a key into a URL, form, video, repository or support message. This is a single-user local tool. Do not expose port 4318 or put the server behind a reverse proxy.

1. In **New notice**, choose **Sign-Speak v1**. Review the generated public copy. The consent box is required. Sending the request can consume credits. The local service never initiates a paid upgrade.
2. The bridge checks availability of the active aliases and stock avatar, then posts to [SLG](https://docs.sign-speak.com/) with `slg.3.md`, `default-female` and a short text input. It polls the returned job.
3. Only a URL from the authenticated output is accepted. The media path checks HTTPS and public IPv4 DNS, pins an address and refuses redirects. No API key is transmitted to storage. It downloads the video into memory. Hosts unavailable on IPv4 fail closed.
4. IRIS receives the resulting bytes as base64 with type `video/mp4` and model `iris.5.glance`. There is no text, cue or answer hint. A completed reading populates the passage rail. An untimed result is shown as one passage. Playback can slow to 0.5× and repeat a selected cue.
5. **Evidence** shows service states and usage when returned. Save the result locally for comparison with the provider portal. Review it before sharing. Logs omit credentials, raw job IDs and temporary storage URLs. Job references in logs are short digests. A service trace includes the reading and may contain sensitive material.
6. Status checks pause after a bounded batch. Retryable responses respect Retry-After and reuse the original idempotency key and body. A service error never swaps in a practice scenario. Pausing or closing a page does not cancel a job. Use Request cancellation while it is available. Partial processing can still be charged. For uncertain submissions inspect the provider portal before trying again.

The public app has no bridge and no server secrets. The local service binds to IPv4 loopback, checks Host, Origin, a custom request header and content type, disables cross-origin sharing and keeps at most four sessions in memory. It drops idle sessions after roughly 30 minutes. Starting a new process loses job references. Live jobs at the service may survive. The service [job lifecycle](https://docs.sign-speak.com/guides/jobs) and [customer agreement](https://www.sign-speak.com/legal/customer) govern external retention. This app does not delete provider-side data.

## What travels

| File | Recipient | Contains |
| --- | --- | --- |
| Reading card HTML | Consenting reviewer | Self-contained player, full MP4 and blank form, or the practice reading. A random copy reference binds the response. |
| Reading JSON | Organizer | Reference, answers, recommendation, marks, optional note and optional video fingerprint and byte count. No video, local path or file name. |
| Private .showback | Organizer only | Full video if present, intended answers, reading and revision data. Does not include the reply or provider credentials. |
| Evidence JSON | Organizer only | Text, timing, all open responses, comparisons, hashes and applicable provider trace. |
| Signed response MP4 | Agreed fluent reviewer or organizer | Original separate file. Potentially identifying. Never read by a remote service through Showback. |
| Summary JSON | Organizer | Counts and categories of disagreement. Omits answers, media references, identifiers and free text. Review before sharing. |

A SHA-256 fingerprint can link the same video across files. Treat it as sensitive. The private copy and responses are unencrypted. Clearing the page or removing a file does not recall earlier exports. Agree in advance on how participants can withdraw and ask recipients to delete copies.

A random nonce binds the canonical event and video digest into a SHA-256 reference. The reader never receives this nonce. This prevents common mix-ups. The mechanism does not authenticate a person or prevent malicious edits. Only open HTML from an organizer you trust. The app uses a hash-locked script in the exported card and disallows network requests. Keep the original source and any signed alternatives available separately for the audience.

## Who decides

Use only short, static, low-risk notices alongside a clear written alternative. No emergency, individual, medical or legal use. Agree with Deaf ASL reviewers on access needs, payment, consent, how feedback will be used and deletion before exchange. Invite them to reject the format itself. The app does not distribute anything, record identity or approve a translation. If a reviewer requests a change, revise the notice and invite another reading. If the checker disagrees, let a fluent reviewer assess the complete idea.

These choices are informed by the [WFD charter](https://wfdeaf.org/wfd-charter-2/) and [WFD and WASLI statement on signing avatars](https://wfdeaf.org/wfd-wasli-issue-statement-signing-avatars/). No partnership is implied.

## Implementation and credits

See [the evidence notebook](EVIDENCE.md) for results and limits. The original application, English test cases, illustrations, packet design, bridge, tests and presentation were created with substantial AI assistance, including Codex. The program makes no claim to expertise in ASL. The optional model service is Sign-Speak. It is not bundled. API references were checked against the [v1 documentation](https://docs.sign-speak.com/openapi.json) and the [running API contract](https://api.sign-speak.com/v1/openapi.json). The schema itself is not redistributed.

Third-party build and UI dependencies include esbuild, fflate, Lucide, DM Sans, IBM Plex Mono and Newsreader. See THIRD_PARTY.txt and package-lock.json. The demo narration uses Kokoro through kokoro-onnx and includes captions. The source license applies to original code and artwork only. It gives no rights to provider output or clips supplied by others.
