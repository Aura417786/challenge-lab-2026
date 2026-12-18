import assert from "node:assert/strict";
import test from "node:test";
import { review } from "../src/context.mjs";
import { practice, inspect, speak } from "../src/desk.mjs";
test("a second review can only raise a flag, never dismiss an existing flag", () => {
  for (const { facts, segments } of practice) {
    const raw = inspect(facts, segments);
    const after = review(facts, segments);
    for (let i = 0; i < raw.length; i++)
      if (raw[i].state !== "echo") assert.equal(after[i].state, raw[i].state);
    assert.equal(
      review(facts, [{ text: speak(facts), start: null, end: null }]).filter(
        (r) => r.state !== "echo",
      ).length,
      0,
    );
  }
});
test("time and place are roles, conditional admission is uncertain", () => {
  for (const [key, text] of [
    ["time", "We have an arrival deadline of five PM."],
    ["room", "Meet in the corridor across from room B12."],
    ["price", "Free admission if you have a voucher."],
  ]) {
    const row = review(practice[0].facts, [{ text, start: 0, end: 1 }]).find(
      (r) => r.key === key,
    );
    assert.notEqual(row.state, "echo");
  }
});
