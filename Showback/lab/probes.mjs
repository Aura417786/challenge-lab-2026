import { inspect, practice } from "../src/desk.mjs";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
// Post-freeze English probes, developed by the same author. Score only the specified field.
const prompts = {
  day: [
    "Looking forward to seeing you on Saturday.",
    "SATURDAY AT 17:00",
    "Doors open on the Saturday of the fair.",
    "The Saturday session starts at 5 pm.",
    "Next Sat at five.",
    "This coming Saturday is print day.",
    "Saturday is full. Join us on Sunday.",
    "The do-over is Thursday, same room.",
    "Saturday has been postponed.",
    "The following day after Saturday.",
    "The day of the event is still being discussed.",
    "We are off Saturday. Drop by tomorrow.",
  ],
  time: [
    "It kicks off at 17:00 sharp.",
    "Meet at five in the afternoon.",
    "5 p.m., Saturday, room B twelve.",
    "Starts at 5pm local time.",
    "We begin the session at seventeen hundred hours.",
    "See you at 5:00 PM.",
    "The gallery closes at 5 pm.",
    "The event kicks off at 15:00.",
    "Half past five pm in room B12.",
    "Join us at five thirty p.m.",
    "Start time is to be decided.",
    "Arrive no later than 5pm.",
  ],
  room: [
    "Head upstairs to room B-12.",
    "Room #B12 at the center.",
    "B12 is where we meet.",
    "Check in by room B twelve.",
    "The event is in room b12.",
    "Please come to rm B12 at five.",
    "Room B12 has moved to room C12.",
    "Use the room directly opposite room B12.",
    "The room is still to be decided.",
    "Upstairs, in room B102.",
    "The new venue is in room D 1 2.",
    "Meet in room B12A.",
  ],
  price: [
    "No fee to enter.",
    "Entry is free for everyone.",
    "This event is free.",
    "There is a zero-dollar ticket price.",
    "Anyone can attend at no cost.",
    "The tickets cost $0.",
    "Free admission if you bring a referral.",
    "The cost is nine dollars and fifty cents.",
    "No charge for children. Adults pay $4.",
    "Free coat check, with an admission charge.",
    "The event is free for residents.",
    "Pay what you can at the door.",
  ],
  booking: [
    "Walk ins are allowed for everyone.",
    "People can register or walk in.",
    "No sign-up is required for the fair.",
    "No need to sign up in advance.",
    "You can just come.",
    "Registration is not necessary.",
    "Advance booking is compulsory.",
    "You have to sign up online and show a ticket.",
    "You do not need to sign up again if you already registered.",
    "We cannot accept walk-ins.",
    "No reservation is needed for the lobby, but the session requires one.",
    "Reserve first. Space is limited.",
  ],
};
const sha = (b) => createHash("sha256").update(b).digest("hex");
const src = sha(
  (await readFile("src/desk.mjs", "utf8")).replaceAll("\r\n", "\n"),
);
const schema = sha(
  (await readFile("src/schema.mjs", "utf8")).replaceAll("\r\n", "\n"),
);
if (import.meta.main) {
  const rows = [];
  for (const [key, phrases] of Object.entries(prompts)) {
    assert.equal(phrases.length, 12);
    for (const [i, text] of phrases.entries()) {
      const state = inspect(practice[0].facts, [
        { text, start: null, end: null },
      ]).find((r) => r.key === key).state;
      const shouldFlag = i >= 6;
      rows.push({
        key,
        text,
        shouldFlag,
        state,
        correct: (state !== "echo") === shouldFlag,
      });
    }
  }
  const summary = {
    changed: 30,
    flagged: rows.filter((r) => r.shouldFlag && r.correct).length,
    same: 30,
    extra: rows.filter((r) => !r.shouldFlag && !r.correct).length,
  };
  const audit = {
    src,
    schema,
    questions: sha(JSON.stringify(prompts)),
    summary,
    rows,
  };
  if (process.argv.includes("--check"))
    assert.deepEqual(
      audit,
      JSON.parse(await readFile("lab/probes.json", "utf8")),
    );
  else
    await writeFile("lab/probes.json", JSON.stringify(audit, null, 2) + "\n");
  console.log(src, schema, summary);
  for (const q of rows.filter((q) => !q.correct))
    console.log(q.shouldFlag ? "miss" : "extra", q.text);
}
