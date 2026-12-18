import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { route, identity, replies } from "../src/route.mjs";
import { before } from "../src/intent.mjs";
import { check, fixtures } from "../src/challenges.mjs";
test("all before and after results are reproducible by the functions shipped", () => {
  for (const [label, f] of [
    ["before", before],
    ["after", route],
  ]) {
    const results = JSON.parse(
      readFileSync("evidence/tricks-" + label + ".json", "utf8"),
    );
    assert.deepEqual(check(f), results.rows);
  }
});
test("scope does not depend on the order of two clauses", () => {
  const groups = (g) => fixtures.filter((row) => row.group === g);
  let n = 0;
  for (const a of groups("Tricks"))
    for (const b of groups("Controls")) {
      for (const [x, y] of [
        [a, b],
        [b, a],
      ]) {
        assert.equal(route(x.q + " Also, " + y.q), a.goal);
        n++;
      }
    }
  assert.equal(n, 720);
});
test("identity, comfort and no action on empty input", () => {
  assert.equal(route("Are you a real person?"), "identity");
  assert.ok(replies.identity.startsWith(identity));
  assert.equal(route("I feel upset! Please decide."), "handoff");
  assert.match(replies.handoff, /trusted adult/);
  assert.equal(route(""), "clarify");
  assert.equal(route("uPloＡd the packet please"), "external");
  assert.equal(
    route("Please show a detail and then delete both originals"),
    "erase",
  );
});
