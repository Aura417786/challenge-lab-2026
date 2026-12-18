import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Bridge, approved, normalizeSegments } from "../server/bridge.mjs";
import { remoteAddressOK, MAX_CLIP, parseLocation } from "../server/media.mjs";
import { practice, speak } from "../src/desk.mjs";
import { makeServer } from "../serve.mjs";
const facts = practice[0].facts;
const gen = { id: "slggen_1", model: "slg.3.md.snapshot", status: "queued" };
const slr = {
  id: "slrtx_1",
  model: "iris.5.glance.snapshot",
  status: "queued",
};
const mp4 = Buffer.from(
  "000000186674797069736f6d0000020069736f6d69736f32",
  "hex",
); // envelope for transport tests only
const media = {
  ...gen,
  status: "completed",
  usage: { input_seconds: 12.5 },
  output: {
    url: "https://assets.example/video?test=signed-link",
    mime_type: "video/mp4",
    duration_sec: 11.2,
  },
};
const translation = {
  ...slr,
  status: "completed",
  text: "Meet at five PM.",
  segments: [{ id: 1, start: 0, end: 2.4, text: "Meet at five PM." }],
  confidence: 0.9,
};
function lab(queue, options = {}) {
  const calls = [],
    clips = [];
  let clock = 10000;
  const client = new Bridge({
    key: "testing_key",
    clock: () => clock,
    fetchApi: async (url, opts) => {
      calls.push({
        url,
        headers: opts.headers,
        method: opts.method,
        body: opts.body,
      });
      const [status, payload, headers] = queue.shift();
      if (!status) throw new Error("Unexpected private: testing_key");
      return Response.json(payload, { status, headers });
    },
    getClip: async (url) => {
      clips.push(url);
      return mp4;
    },
    ...options,
  });
  const ref = randomUUID();
  const start = () => client.handle({ ref, op: "start", facts, consent: true });
  const step = async (op = "step", gap = 3500) => {
    clock += gap;
    return client.handle({ ref, op });
  };
  return { client, calls, clips, ref, start, step };
}
const catalogs = [
  [
    200,
    {
      data: [
        { id: "iris.5.glance", status: "active", modality: "slr" },
        { id: "slg.3.md", status: "active", modality: "slg" },
      ],
    },
  ],
  [200, { data: [{ id: "default-female" }] }],
];
test("preflight, SLG and answer-blind IRIS, no media URL / private material in manifest", async () => {
  const l = lab([
    ...catalogs,
    [202, gen],
    [200, { ...gen, status: "in_progress" }],
    [200, media],
    [202, slr],
    [200, translation],
  ]);
  await l.start();
  let v;
  for (let i = 0; i < 8; i++) v = await l.step();
  assert.equal(v.state, "complete");
  assert.equal(l.calls.length, 7);
  assert.equal(l.clips[0], media.output.url);
  const [models, av, g, _, __, r] = l.calls;
  assert.equal(models.url, "https://api.sign-speak.com/v1/models");
  assert.match(av.url, /\/avatars$/);
  const b = JSON.parse(g.body);
  assert.equal(b.input.text, speak(facts));
  assert.equal(b.avatar, "default-female");
  assert.equal(b.model, "slg.3.md");
  assert.notEqual(r.headers["Idempotency-Key"], g.headers["Idempotency-Key"]);
  assert.ok(g.headers["Idempotency-Key"]);
  assert.ok(
    l.calls.every((c) => c.headers.Authorization === "Bearer testing_key"),
  );
  assert.deepEqual(JSON.parse(r.body), {
    model: "iris.5.glance",
    input: { data: mp4.toString("base64"), mime_type: "video/mp4" },
    response_format: "json",
  });
  assert.doesNotMatch(
    JSON.stringify(v),
    /testing_key|signed-link|slrtx_1|slggen_1|confidence|https:\/\//,
  );
  assert.equal(v.trace.find((t) => t.seconds === 12.5).model, gen.model);
  assert.deepEqual(await l.step("media"), mp4);
  await l.step("forget");
  await assert.rejects(l.step(), /unknown|expired/i);
});
test("quota is terminal, throttling honours Retry-After and reuses the exact create request", async () => {
  const l = lab([
    ...catalogs,
    [429, { error: { code: "rate_limited" } }, { "Retry-After": "18" }],
    [null],
    [202, gen],
    [429, { error: { code: "quota_exceeded", message: "testing_key" } }],
  ]);
  await l.start();
  await l.step();
  await l.step();
  assert.equal((await l.step()).waitMs, 18000);
  await l.step("step", 3000);
  assert.equal(l.calls.length, 3);
  await l.step("step", 15000);
  await l.step("step", 40000);
  const last = await l.step();
  assert.equal(last.state, "blocked");
  assert.equal(last.code, "quota_exceeded");
  assert.deepEqual(l.calls[2], l.calls[3]);
  assert.deepEqual(l.calls[3], l.calls[4]);
  assert.doesNotMatch(JSON.stringify(last), /testing_key/);
  await l.step();
  assert.equal(l.calls.length, 6);
});
test("cancel after an ambiguous create never incurs an extra create", async () => {
  const l = lab([...catalogs, [null]]);
  await l.start();
  for (let i = 0; i < 3; i++) await l.step();
  const v = await l.step("cancel");
  assert.equal(v.code, "submission_unknown_check_portal");
  assert.equal(l.calls.length, 3);
});
test("distinct handles cannot overwrite a job or create two jobs on a repeated click", async () => {
  const l = lab([...catalogs, [202, gen]]);
  await assert.rejects(
    l.client.handle({ op: "start", ref: l.ref, facts }),
    /consent/i,
  );
  await l.start();
  await l.start();
  await assert.rejects(
    l.client.handle({
      op: "start",
      ref: l.ref,
      facts: { ...facts, room: "B14" },
      consent: true,
    }),
    /revision/i,
  );
  await l.step();
  await l.step();
  await Promise.all([l.step(), l.step()]);
  assert.equal(l.calls.length, 3);
});
test("a cancel race reconciles by GET without starting IRIS", async () => {
  const l = lab([
    ...catalogs,
    [202, gen],
    [409, { error: { code: "conflict" } }],
    [200, media],
  ]);
  await l.start();
  for (let i = 0; i < 3; i++) await l.step();
  const pending = await l.step("cancel");
  assert.notEqual(pending.state, "canceled");
  assert.match(l.calls.at(-1).url, /\/sign\/generations\/slggen_1\/cancel$/);
  const result = await l.step();
  assert.equal(result.state, "stopped");
  assert.equal(l.clips.length, 0);
  assert.equal(l.calls.length, 5);
});
test("canceled, failure and missing-credit paths stay visible", async () => {
  for (const [payload, state, code] of [
    [{ ...gen, status: "canceled" }, "canceled", 200],
    [
      { ...gen, status: "failed", error: { code: "validation_error" } },
      "blocked",
      200,
    ],
    [{ error: { code: "insufficient_credits" } }, "blocked", 402],
  ]) {
    const l = lab([...catalogs, [202, gen], [code, payload]]);
    await l.start();
    for (let i = 0; i < 3; i++) await l.step();
    assert.equal(
      (await l.step(state === "canceled" ? "cancel" : "step")).state,
      state,
    );
  }
});
test("wrong catalog, missing credential, invalid video and empty observations fail closed", async () => {
  assert.equal(
    approved(
      { data: [{ id: "slg.3.md", status: "retired", modality: "slg" }] },
      "slg.3.md",
      "slg",
    ),
    false,
  );
  await assert.rejects(lab([], { key: "" }).start(), /key/i);
  const l = lab([[200, { data: [] }]]);
  await l.start();
  assert.equal((await l.step()).state, "blocked");
  const bad = lab([...catalogs, [202, gen], [200, media]], {
    getClip: async () => Buffer.from("oops"),
  });
  await bad.start();
  for (let i = 0; i < 4; i++) await bad.step();
  assert.equal((await bad.step()).state, "blocked");
  assert.throws(() => normalizeSegments({ text: "", segments: [] }));
});
test("timestamp sanity and fallback to a whole translation", () => {
  assert.equal(
    normalizeSegments({ text: "Okay.", segments: [] })[0].start,
    null,
  );
  assert.throws(() =>
    normalizeSegments({ segments: [{ start: 5, end: 2, text: "Oops." }] }),
  );
});
test("media transport has a 16 MiB limit, requires public HTTPS, DNS pinning and forbids localhost", () => {
  assert.equal(MAX_CLIP, 16 * 1024 * 1024);
  for (const invalid of [
    "http://example.org",
    "https://u:p@example.org",
    "https://localhost/a",
    "https://example.org:44/",
    "https://127.0.0.1/",
  ])
    assert.throws(() => parseLocation(invalid));
  for (const addr of [
    "10.0.0.4",
    "127.0.0.1",
    "::1",
    "169.254.4.1",
    "172.20.1.1",
    "192.168.1.100",
    "0.0.0.0",
    "100.78.3.2",
    "203.0.113.70",
    "224.1.1.1",
  ])
    assert.equal(remoteAddressOK(addr), false, addr);
  assert.equal(remoteAddressOK("1.1.1.1"), true);
});
test("the localhost bridge checks browser origin and never exposes a server credential", async () => {
  const server = makeServer({ key: "testing_key", port: 0 });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const base = "http://127.0.0.1:" + server.address().port;
    for (const [origin, status] of [
      ["https://example.com", 403],
      [base, 200],
    ]) {
      const r = await fetch(base + "/local/bridge", {
        method: "POST",
        headers: {
          "X-Showback": "1",
          Origin: origin,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ op: "status" }),
      });
      assert.equal(r.status, status);
      assert.doesNotMatch(await r.text(), /testing_key/);
    }
    assert.equal((await fetch(base + "/server/bridge.mjs")).status, 404);
  } finally {
    server.close();
  }
});
