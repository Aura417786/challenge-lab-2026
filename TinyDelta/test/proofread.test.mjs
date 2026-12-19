import test from "node:test";
import assert from "node:assert/strict";
import {
  readLayer,
  findEdits,
  alignEdits,
  safeExcerpt,
  pageBox,
} from "../src/proofread.mjs";
import { metadata } from "../src/packet.mjs";
const page = (text, more = {}) => ({
  text,
  pdf: true,
  width: 612,
  height: 792,
  ...more,
});
const edit = (a, b) => findEdits(page(a), page(b));
const change = (a, b) => edit(a, b).list.map((e) => [e.a.mark, e.b.mark]);
test("locate true punctuation, deletion, and insertion without rewriting the packet", () => {
  assert.deepEqual(change("Size 3.4 cm", "Size 34 cm"), [[".", ""]]);
  assert.deepEqual(change("Buy A", "Buy A and B"), [["", " and B"]]);
  assert.deepEqual(change("x − y ≤ 9", "x + y ≤ 7"), [
    ["−", "+"],
    ["9", "7"],
  ]);
  assert.deepEqual(change("ABC", "xyz"), [["ABC", "xyz"]]);
  const r = edit("xyc", "xzc");
  assert.equal(r.list[0].a.left, "x");
  assert.equal(r.list[0].a.right, "c");
});
test("the text veto and the explanation share whitespace and NFC rules", () => {
  for (const [a, b] of [
    ["  café\nx", "cafe\u0301 \t x"],
    ["−", "-"],
    ["Ⅲ", "III"],
    ["A B", "AB"],
    ["a", "A"],
    ["纸 上", "纸\n上"],
  ]) {
    const meta = metadata(page(a), page(b));
    assert.equal(edit(a, b).kind, meta.textConflict ? "different" : "same");
  }
  assert.equal(edit("", "").kind, "absent");
  assert.equal(edit("n", "").kind, "partial");
  assert.equal(
    findEdits(page("a"), page("a", { textFailure: true })).kind,
    "partial",
  );
  assert.equal(findEdits(page("a"), { text: "a" }).kind, "image");
  assert.equal(edit("2".repeat(200) + "x", "3".repeat(200) + "x").kind, "wide");
  assert.equal(edit("α".repeat(40000), "β").kind, "large");
});
test("diff units do not split combining marks, emoji or CJK characters", () => {
  assert.deepEqual(change("检验6个点", "检验9个点"), [["6", "9"]]);
  assert.deepEqual(change("cafe\u0301 祭", "cafè 祭"), [["é", "è"]]);
  assert.deepEqual(change("a👩🏽‍🔧b", "a👩🏽‍🎨b"), [["👩🏽‍🔧", "👩🏽‍🎨"]]);
  assert.equal(
    safeExcerpt("a\u202Eb\u200bc\u2066"),
    "a[U+202E]b[U+200B]c[U+2066]",
  );
});
test("check shortest insertion and deletion distance and exact reconstruction for every small binary string", () => {
  const words = Array.from({ length: 63 }, (_, i) =>
    (i + 1).toString(2).slice(1),
  );
  function distance(a, b) {
    let r = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (const [i, s] of a.entries()) {
      const old = r;
      r = [i + 1];
      for (const [j, t] of b.entries())
        r.push(s === t ? old[j] : Math.min(old[j + 1], r[j]) + 1);
    }
    return r.at(-1);
  }
  for (const aa of words)
    for (const bb of words) {
      const a = Array.from(aa),
        b = Array.from(bb);
      const blocks = alignEdits(a, b);
      assert.equal(
        blocks.reduce((n, [i, j, k, l]) => n + j - i + l - k, 0),
        distance(a, b),
        aa + " ↔ " + bb,
      );
      let x = 0,
        y = 0;
      for (const [i, j, k, l] of blocks) {
        assert(i >= x && j >= i && k >= y && l >= k);
        assert.deepEqual(a.slice(x, i), b.slice(y, k));
        x = j;
        y = l;
      }
      assert.deepEqual(a.slice(x), b.slice(y));
    }
});
const vp = {
  width: 400,
  height: 600,
  transform: [2, 0, 0, -2, 0, 600],
  scale: 2,
};
const item = (str, x, y, extra = {}) => ({
  str,
  transform: [9, 0, 0, 9, x, y],
  height: 9,
  width: 60,
  dir: "ltr",
  ...extra,
});
test("associate the nearest source line with the actual character run on each page", () => {
  const a = page(
    "",
    readLayer(
      [item("Cost", 10, 200, { hasEOL: true }), item("€ 9.00", 10, 120)],
      vp,
    ),
  );
  const b = page(
    "",
    readLayer(
      [item("Cost", 10, 200), item("   € 8", 12, 135), item(".00", 19, 135)],
      vp,
    ),
  );
  assert.equal(a.text, "Cost\n€ 9.00");
  const m = findEdits(a, b).list[0];
  assert.equal(m.a.mark, "9");
  assert.equal(m.b.mark, "8");
  assert(m.a.box.y > m.b.box.y);
  assert(m.a.box.y >= 0.5 && m.a.box.y < 0.7);
  assert(m.a.box.x < 0.06 && m.a.box.w > 0.27);
  assert.equal(a.text, "Cost\n€ 9.00");
  assert.equal(m.a.anchor, "direct");
  assert.equal(findEdits(a, page("Cost")).list[0].b.box, null);
});
test("missing or out-of-frame coordinates never invent a position", () => {
  for (const el of [
    item("x", -2000, 0),
    item("x", 0, 100, { width: Infinity }),
    { str: "x" },
    item("x", 10, 30, { dir: "ttb" }),
  ]) {
    assert.equal(pageBox(el, vp), null);
  }
  const rot = pageBox(item("a", 10, 30), {
    ...vp,
    width: 600,
    height: 400,
    transform: [0, 2, 2, 0, 0, 0],
  });
  assert(rot.h > rot.w && rot.y >= 0);
  assert.equal(readLayer([{ str: "c".repeat(190001) }], vp).textFailure, true);
});
test("edit budget is deterministic and long unchanged regions stay inexpensive", () => {
  assert.equal(alignEdits([..."aaaa"], [..."bbbb"], 7), null);
  assert.deepEqual(alignEdits([..."aaaa"], [..."bbbb"], 8), [[0, 4, 0, 4]]);
  const x = "abc ".repeat(4000);
  assert.deepEqual(change(x + "2", x + "3"), [["2", "3"]]);
  assert.equal(edit("x".repeat(200), "2".repeat(200)).kind, "wide");
});

test("show adjacent lines only when they carry part of the actual change", () => {
  const prefix = "Reference\nPage 004\n";
  const suffix = "\r\nNext row\nClose";
  const { a, b } = edit(
    prefix + "Weight 15 g" + suffix,
    prefix + "Weight 1.5 g" + suffix,
  ).list[0];
  assert.equal(a.left, "Weight 1");
  assert.equal(a.right, "5 g");
  assert.equal(b.mark, ".");
  assert.equal(b.right, "5 g");
});
