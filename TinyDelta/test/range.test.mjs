import { test } from "node:test";
import assert from "node:assert/strict";
import { rangeNumbers } from "../src/range.mjs";
test("only the requested original pages, in their original order", () => {
  assert.deepEqual(rangeNumbers("7, 3-5, 6–7", 44), [3, 4, 5, 6, 7]);
  assert.deepEqual(rangeNumbers("", 3), [1, 2, 3]);
  for (const s of [
    "1",
    "1,1",
    "0,1,2",
    "9-1",
    "1-999999999",
    "bad",
    "3-",
    "1,2,",
    "1,-2,3",
    "",
  ]) {
    assert.throws(() => rangeNumbers(s, 100));
  }
});
