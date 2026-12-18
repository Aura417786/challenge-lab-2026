import { test } from "node:test";
import assert from "node:assert/strict";
import { Turn } from "../src/protocol.mjs";
import { provider, routes } from "../src/inference.mjs";

test("default web transport calls a global function detached from Turn", async () => {
  function browserFetch() {
    assert.equal(this, undefined);
    return Response.json({ ok: true });
  }
  const t = new Turn({ origin: "https://room.test", fetcher: browserFetch });
  assert.deepEqual(await t.json("https://room.test/m", "Manifest"), {
    ok: true,
  });
});
const response = (chunks) =>
  new Response(
    chunks
      .map(
        (content) =>
          "data: " +
          JSON.stringify({ choices: [{ delta: { content } }] }) +
          "\n\n",
      )
      .join("") + "data: [DONE]\n\n",
    { headers: { "content-type": "text/event-stream" } },
  );
for (const [chunks, fails] of [
  [["hi secret", "-echo-value"], true],
  [["hello secret", "-echo-", "v", "alue test"], true],
  [["near se", "cret-ec", "ho-va", "lue"], true],
  [["test secre", "t-else partial", " secret-ec"], false],
]) {
  test(
    "buffer secret fragments across SSE replies (" +
      chunks.length +
      " chunks, fail=" +
      fails +
      ")",
    async () => {
      let shown = "";
      const invoke = provider({
        base: routes[0],
        model: "test",
        key: "secret-echo-value",
        origin: "https://room.test",
        fetcher: async () => response(chunks),
      });
      const run = invoke({
        messages: [],
        tools: [],
        onText: (chunk) => {
          shown += chunk;
        },
      });
      if (fails) {
        await assert.rejects(run, /credential/);
        assert.doesNotMatch(shown, /secret/);
      } else {
        await run;
        assert.equal(shown, chunks.join(""));
      }
    },
  );
}
