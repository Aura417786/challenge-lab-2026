import { inspect, practice } from "../src/desk.mjs";
import { writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

// Hand-authored English minimal pairs. These are development examples, not model outputs.
export const groups = {
  day: [
    ["Saturday", "Sunday"],
    ["Meet on Sat.", "Meet on Tue."],
    ["We meet Saturday at five PM.", "We meet not on Saturday but Sunday."],
    ["Doors open Saturday.", "Doors open every day except Saturday."],
    ["Saturday only.", "Saturday or Sunday."],
    [
      "The session moved to Saturday.",
      "The session moved from Saturday to Monday.",
    ],
    ["The event is on Saturday.", "The event is on Saturday?"],
    ["This Saturday.", "Sat. is canceled."],
    ["Saturday will work.", "Saturday will not work."],
    ["Mark Saturday on the calendar.", "Mark the weekend on the calendar."],
  ],
  time: [
    ["at five PM", "at five AM"],
    ["We start at 17:00.", "We start at 17:30."],
    ["At 5:00 p.m.", "At 5:10 p.m."],
    ["Starts at 5 PM.", "Starts at 5."],
    ["Come at 5 PM.", "Come before 5 PM."],
    ["Five pm.", "Five to six pm."],
    ["Start at 5 pm.", "Start at 5 pm or 6 pm."],
    ["Join us at 5 PM.", "Join us after 5 PM."],
    ["5 pm sharp.", "5 pm is when we close."],
    ["It begins at 5 in the afternoon.", "It begins at 5 in the morning."],
  ],
  room: [
    ["Room B12.", "Room B21."],
    ["Room B twelve.", "Room B twenty-one."],
    ["Rm. B12", "Rm. D12"],
    ["It is in room B one two.", "It is in room B one three."],
    ["Room B-12", "Room B-13"],
    ["Go to room number B12.", "Do not go to room number B12."],
    ["Please use room B12.", "Please use room B12 or B14."],
    ["In room B12.", "In room B12, sorry, B15."],
    ["Room B12 upstairs.", "Room B12 is closed."],
    ["Find us in B12.", "Find us in B22."],
  ],
  price: [
    ["Free entry.", "Five dollars for entry."],
    ["There is no charge.", "There is a $10 charge."],
    ["Tickets are free.", "Tickets are not free."],
    ["It is free.", "Parking is free."],
    ["Free admission.", "Free admission for members only."],
    ["Admission is $0.", "Admission is $50."],
    ["Free of charge.", "Not free of charge."],
    ["There is no admission fee.", "There is a small fee."],
    ["Cost is zero dollars.", "Cost is fifteen dollars."],
    ["Everyone gets in for free.", "Get in for five dollars."],
  ],
  booking: [
    ["Walk-ins are welcome.", "No walk-ins."],
    ["Registration is optional.", "Registration is required."],
    ["You do not need to sign up.", "You need to sign up."],
    ["You can just show up.", "You must register."],
    ["Sign-up is not required.", "Sign-up is mandatory."],
    ["Reservations are optional.", "Reservations are required."],
    ["No registration needed.", "Registration needed."],
    ["No need to register.", "Please register."],
    ["No sign-up.", "Sign up in advance."],
    [
      "No reservation is necessary.",
      "No reservation is necessary for staff only.",
    ],
  ],
};
export function evaluate() {
  const rows = [];
  for (const [key, pairs] of Object.entries(groups)) {
    for (const pair of pairs) {
      for (const [i, text] of pair.entries()) {
        const state = inspect(practice[0].facts, [
          { start: 0, end: 1, text },
        ]).find((r) => r.key === key).state;
        rows.push({
          key,
          text,
          shouldFlag: !!i,
          state,
          correct: (state !== "echo") === !!i,
        });
      }
    }
  }
  const dangerous = rows.filter((r) => r.shouldFlag),
    same = rows.filter((r) => !r.shouldFlag);
  const summary = {
    total: rows.length,
    flagged: dangerous.filter((r) => r.correct).length,
    changed: dangerous.length,
    extra: same.filter((r) => !r.correct).length,
    paraphrases: same.length,
  };
  return { summary, rows };
}
if (import.meta.main) {
  const obj = evaluate();
  const hash = (b) => createHash("sha256").update(b).digest("hex");
  obj.code = hash(await readFile("src/desk.mjs"));
  obj.cases = hash(JSON.stringify(groups));
  console.log(obj.summary);
  console.log(obj.rows.filter((r) => !r.correct).map((r) => r.text));
  await writeFile("lab/result.json", JSON.stringify(obj, null, 2) + "\n");
}
