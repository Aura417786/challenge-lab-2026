import test from "node:test";
import assert from "node:assert/strict";
import { audit, trials } from "../src/recount.mjs";
import packet from "../words/word-decisions.json" with { type: "json" };
import score from "../words/word-results.json" with { type: "json" };

test("all matrix views recount from individual decisions, including skips", () => {
  assert.equal(packet.model, score.model);
  assert.equal(packet.rule, score.rule);
  for (const [k, c] of Object.entries(trials))
    for (const wet of [false, true]) {
      const read = audit(packet, k, wet);
      assert.equal(
        read.counts.reduce((a, b) => a + b, 0),
        score.clips,
      );
      if (c.line) {
        const r = score.stats[c.line[Number(wet)]];
        assert.equal(read.flag, r.flag);
        assert.equal(read.link, r.proposed);
        assert.equal(read.counts[4], r.skip);
        if (k === "swap") assert.equal(read.counts[0], r.correct);
        assert.equal(read.counts[3], r.proposed - r.correct);
      }
      if (c.spot) {
        const u = score.pointers[(wet ? "noise-" : "clean-") + c.spot];
        assert.equal(read.counts[4], u.skip);
        assert.equal(read.flag, u.flag);
        assert.equal(read.pin, u.pins);
        if (k !== "original") assert.equal(read.counts[0], u.located);
      }
    }
});
test("plot refuses bad data and nonreciprocal links", () => {
  assert.throws(() => audit(packet, "word", "true"));
  assert.throws(() => audit(packet, "unknown", true));
  const data = structuredClone(packet);
  data.rows[1][4][data.order.indexOf("swap")][0][2] = 0;
  assert.throws(() => audit(data, "swap", false));
  const spot = data.rows[1][3][data.spots.indexOf("noise-uniform")][0];
  spot[1] = spot[2];
  assert.throws(() => audit(data, "word", true));
});
