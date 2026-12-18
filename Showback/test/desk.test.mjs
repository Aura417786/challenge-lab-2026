import test from "node:test";
import assert from "node:assert/strict";
import {
  inspect,
  practice,
  speak,
  check,
  reconcile,
  validateReply,
  fingerprint,
  fields,
} from "../src/desk.mjs";

const f = practice[0].facts;
const cues = (s) =>
  s.split("|").map((text, i) => ({ text, start: i * 3, end: i * 3 + 3 }));
const reviewed = (text, values = f) =>
  Object.fromEntries(inspect(values, cues(text)).map((r) => [r.key, r]));
test("a controlled round-trip catches different rooms while binding to the right slice", () => {
  const r = inspect(f, practice[0].segments);
  assert.deepEqual(
    r.filter((x) => x.state !== "echo").map((x) => x.key),
    ["room"],
  );
  assert.equal(r.find((x) => x.key === "room").refs[0].start, 3.2);
});
test("rendered copy returns all five facts for every hour and every room format", () => {
  for (const room of ["A1", "B12", "334", "241", "L905"])
    for (let h = 0; h < 24; h++)
      for (const min of ["00", "15", "30", "45"]) {
        let data = { ...f, room, time: String(h).padStart(2, "0") + ":" + min };
        const rows = inspect(data, cues(speak(data)));
        assert.ok(
          rows.every((x) => x.state === "echo"),
          speak(data) +
            " " +
            JSON.stringify(rows.filter((x) => x.state !== "echo")),
        );
      }
});
test("contradictions and exclusions do not become clean echoes", () => {
  assert.equal(reviewed("On Saturday or Sunday").day.state, "ambiguous");
  assert.notEqual(reviewed("Not Saturday.").day.state, "echo");
  assert.notEqual(reviewed("Do not go to room " + f.room).room.state, "echo");
  assert.notEqual(reviewed("Tickets are not free").price.state, "echo");
  assert.equal(reviewed("A fee of fifteen dollars.").price.state, "conflict");
  assert.equal(
    reviewed("Free admission | The price is $5.").price.state,
    "ambiguous",
  );
  assert.notEqual(reviewed("Not at five p.m.").time.state, "echo");
  assert.equal(reviewed("At 5").time.state, "ambiguous");
  assert.equal(reviewed("Free parking.").price.state, "missing");
  assert.equal(reviewed("No registration needed.").booking.state, "echo");
  assert.equal(reviewed("You must register.").booking.state, "conflict");
});
test("spelling variants and an unambiguous 24 hour time are normalized", () => {
  const v = reviewed(
    "Saturday, five p.m. | Room b twelve | No charge. Walk-ins welcome.",
  );
  for (const r of Object.values(v)) assert.equal(r.state, "echo", r.key);
  assert.equal(reviewed("At 17:00").time.state, "echo");
  assert.equal(reviewed("At 5:15 pm").time.state, "conflict");
  assert.equal(reviewed("At 17:01").time.state, "conflict");
});
test("trust boundary rejects excess, invisible and implausible input", () => {
  for (const wrong of [
    { day: "Tom" },
    { time: "27:59" },
    { room: "///" },
    { title: "A\\B" },
    { title: "Hello\u202Etxt" },
    { booking: "maybe" },
    { price: "3000" },
  ])
    assert.throws(() => check({ ...f, ...wrong }));
  assert.deepEqual(check({ ...f, counter: 7 }), f);
});
test("reply is bound to revision, audited as data and cannot certify itself", async () => {
  const ref = await fingerprint(f, "abc", "nonce");
  assert.notEqual(
    ref,
    await fingerprint({ ...f, room: "A12" }, "abc", "nonce"),
  );
  assert.notEqual(ref, await fingerprint(f, "xyz", "nonce"));
  const response = {
    schema: "showback/1",
    ref,
    answers: Object.fromEntries(fields.map(({ key }) => [key, f[key]])),
    note: "",
    decision: "read",
  };
  assert.throws(() => validateReply(response, "bad"));
  assert.throws(() =>
    validateReply(
      { ...response, answers: { ...response.answers, time: 2 } },
      ref,
    ),
  );
  const reply = validateReply({ ...response, approved: true }, ref);
  assert.equal(reply.approved, undefined);
  const clean = inspect(f, cues(speak(f)));
  assert.equal(reconcile(clean, null).status, "waiting");
  assert.equal(reconcile(clean, reply).status, "compare");
  assert.equal(
    reconcile(clean, { ...reply, decision: "revise" }).status,
    "revision",
  );
  assert.equal(
    reconcile(inspect(f, practice[0].segments), reply).status,
    "investigate",
  );
  assert.equal(
    reconcile(clean, { ...reply, answers: { ...reply.answers, room: "" } })
      .status,
    "revision",
  );
});
