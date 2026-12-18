# Showback

[Open the demo](https://showback-review.huafeihua560.chatgpt.site/) · [Download original source](https://showback-review.huafeihua560.chatgpt.site/source.zip)

[![Catch the wrong room number in an announcement](../previews/Showback.png)](https://showback-review.huafeihua560.chatgpt.site/)

A review desk for short signed community notices. A single transposed digit can put someone at the wrong door. Give the reviewer the clip without suggesting a room number, then compare their reply against the organizer's version.

The static app and local MP4 review work without an account. Four authored exercises are clearly marked as text practice. The Sign-Speak v1 integration uses a local Node bridge and has passed simulated transport tests. No live API call, signed footage, Deaf community testing or endorsement is claimed. English checks cannot verify ASL.

## A two-minute walkthrough

1. Open Print fair. Compare B12 to B21. Select a row to jump to the passage that contains it. Inspect the full text. Compare the $5 and $15 fees in the second exercise.
2. Save the reading card. Open that downloaded HTML offline, enter the room it mentions and save a reply. It does not send the file anywhere.
3. Load the JSON reply into the original tab. An unclear or inconsistent detail should lead to a revision. An identical answer still leaves the editorial decision to people.
4. Save my copy keeps a private, **unencrypted** .showback file for the organizer. Reopen it to continue later. Each new draft gets a different reference. To test the check, try returning the previous reply on a different copy.
5. Use New notice to review a permitted local MP4. Enter a title, weekday, local time, room, whole-dollar entry fee and sign-up rule. This version is for one short activity in an already identified location and week. It cannot resolve dates, time zones, different ticket classes or accessibility arrangements.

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

A local MP4 must be playable in the browser. The desk caps files at 16 MiB and three minutes. Choose silent ASL video without identifying details, embedded answers, subtitles, audio or location metadata. The program keeps the original bytes to preserve signing. Muting playback does **not** strip an audio stream. A reviewer should not have to rely on English literacy to give feedback. Offer a separate accessible way to reply in ASL. In this version the structured form is in English.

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
| Reading card HTML | Consenting reviewer | Self-contained player, full MP4 and blank form, or practice exercise. A random copy reference binds the response. |
| Reading JSON | Organizer | Reference, answers, decision and optional free-text note. No video. |
| Private .showback | Organizer only | Full video if present, intended answers, reading and revision data. Does not include the reply or provider credentials. |
| Evidence JSON | Organizer only | Text, timing, possible reviewer note, comparisons, hashes and applicable provider trace. |

A random nonce binds the canonical event and video digest into a SHA-256 reference. The reader never receives this nonce. This prevents common mix-ups. The mechanism does not authenticate a person or prevent malicious edits. Only open HTML from an organizer you trust. The app uses a hash-locked script in the exported card and disallows network requests. Keep the original source and any signed alternatives available separately for the audience.

## Who decides

Use only short, static, low-risk notices alongside a clear written alternative. No emergency, individual, medical or legal use. Agree with Deaf ASL reviewers on access needs, payment, consent, how feedback will be used and deletion before exchange. Invite them to reject the format itself. The app does not distribute anything, record identity or approve a translation. If a reviewer requests a change, revise the notice and invite another reading. If the checker disagrees, let a fluent reviewer assess the complete idea.

These choices are informed by the [WFD charter](https://wfdeaf.org/wfd-charter-2/) and [WFD and WASLI statement on signing avatars](https://wfdeaf.org/wfd-wasli-issue-statement-signing-avatars/). No partnership is implied.

## Implementation and credits

See [the evidence notebook](EVIDENCE.md) for results and limits. The original application, English test cases, illustrations, packet design, bridge, tests and presentation were created with substantial AI assistance, including Codex. The program makes no claim to expertise in ASL. The optional model service is Sign-Speak. It is not bundled. API references were checked against the [v1 documentation](https://docs.sign-speak.com/openapi.json) and the [running API contract](https://api.sign-speak.com/v1/openapi.json). The schema itself is not redistributed.

Third-party build and UI dependencies include esbuild, fflate, Lucide, DM Sans, IBM Plex Mono and Newsreader. See THIRD_PARTY.txt and package-lock.json. The demo narration uses Kokoro through kokoro-onnx and includes captions. The source license applies to original code and artwork only. It gives no rights to provider output or clips supplied by others.
