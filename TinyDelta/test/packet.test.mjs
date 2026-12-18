import { test } from "node:test";
import assert from "node:assert/strict";
import {
  pairing,
  packet,
  changeChoice,
  rewire,
  undo,
  metadata,
} from "../src/packet.mjs";
const pages = Array.from({ length: 5 }, (_, i) => ({
  id: i,
  thumb: Float32Array.from([i % 2 === 0 ? 1 : 0, i % 2 === 0 ? 0 : 1]),
  width: 768,
  height: 1024,
}));
test("non-adjacent copies form disjoint pairs. Singletons always remain", () => {
  let rows = pairing(pages, "similar");
  assert.deepEqual(
    rows.map((v) => v.ids),
    [[0, 2], [1, 3], [4]],
  );
  assert.deepEqual(packet(rows, 5), [0, 1, 2, 3, 4]);
  const history = [];
  changeChoice(rows, 0, "B", history);
  changeChoice(rows, 1, "A", history);
  assert.deepEqual(packet(rows, 5), [1, 2, 4]);
  undo(rows, history);
  assert.deepEqual(packet(rows, 5), [1, 2, 3, 4]);
  assert.throws(() => changeChoice(rows, 2, "B", history));
  assert.throws(() => changeChoice(rows, 1, "none", history));
});
test("pair selection can never hide an indirectly compared page", () => {
  const rows = pairing(pages, "order");
  changeChoice(rows, 0, "A", []);
  changeChoice(rows, 1, "B", []);
  const third = rewire(rows, 0, 4);
  assert.deepEqual(
    third.map((x) => x.ids),
    [[0, 4], [1], [2, 3]],
  );
  assert.deepEqual(packet(third, 5), [0, 1, 3, 4]);
  const fourth = rewire(third, 0, 3);
  assert.deepEqual(packet(fourth, 5), [0, 1, 2, 3, 4]);
  assert.throws(() => rewire(rows, 0, 12));
  assert.throws(() => packet([{ ids: [0, 1] }, { ids: [1, 2] }], 3));
});
test("PDF text can veto a pixel match and is never passed to the intent router", () => {
  const a = { width: 800, height: 1200, text: "n = 1", pdf: true };
  assert.ok(metadata(a, { ...a, text: "n = 10" }).textConflict);
  assert.ok(metadata(a, { ...a, text: "  " }).textUnavailable);
  assert.ok(!metadata(a, { ...a, text: "n  =  1" }).textConflict);
  assert.ok(metadata(a, { ...a, width: 610 }).ratioGap > 0.05);
  assert.ok(!metadata(a, a).textConflict);
});
