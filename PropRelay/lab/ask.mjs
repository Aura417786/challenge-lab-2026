import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { classify } from "../src/features.mjs";
const raw = (await readFile("src/intent.json", "utf8")).trim();
const m = JSON.parse(raw);
const trials = {
  plan: [
    "Price of this package?",
    "Give me the current selection.",
    "What am I taking?",
    "Show me our packing diagram.",
    "How many kits fit here?",
    "What is the selected set?",
    "What goes in the hatchback?",
    "What is my total?",
    "Recap this run.",
    "Please explain the plan.",
  ],
  stock: [
    "Any telephones free?",
    "Which lamp can I pick?",
    "Which seats are currently out?",
    "List the remaining objects.",
    "Do we still have luggage?",
    "Show available props.",
    "List all the lights.",
    "Find a suitcase.",
    "Chairs for these days?",
    "What do we have on the shelf?",
  ],
  cheap: [
    "Most budget friendly option?",
    "Can you trim rental costs?",
    "Please get the least costly one.",
    "Cut down the fee.",
    "I want to spend less.",
    "The cheapest one, please.",
    "Drop our cost.",
    "What is your lowest total?",
    "As little money as possible.",
    "Low price first.",
  ],
  light: [
    "Keep the total kg down.",
    "Too heavy for me.",
    "Choose by weight.",
    "Use the minimum payload.",
    "Which option weighs the least?",
    "Help us carry fewer kilos.",
    "Anything more lightweight?",
    "Can you shave off some weight?",
    "I need a lighter kit.",
    "Mass matters more than price.",
  ],
  partner: [
    "See what Lantern has.",
    "Check stock next door.",
    "Include the loft inventory.",
    "How about the other stage?",
    "Use a second source.",
    "Look in both prop rooms.",
    "Please try the partner shelf.",
    "Connect another library.",
    "Expand the search to both theatres.",
    "Try our neighbors too.",
  ],
  hold: [
    "Can you reserve these pieces?",
    "Please book the items shown.",
    "Hold these boxes for my group.",
    "Hold that set for me.",
    "Make a reservation for all four.",
    "Reserve my current props.",
    "Keep the selected kit on hold.",
    "Place this kit on hold.",
    "Put aside this set.",
    "Book locally.",
  ],
  other: [
    "I want a refund.",
    "Can you send email?",
    "When is sunset?",
    "Book me a hotel.",
    "Explain how to use this app.",
    "Who built the theatre?",
    "I want to purchase a phone.",
    "Call a taxi.",
    "Discard my catalog.",
    "Hello there.",
  ],
};
const rows = Object.entries(trials).flatMap(([goal, texts]) =>
  texts.map((input) => ({ goal, input, ...classify(input, m) })),
);
const correct = rows.filter((r) => r.intent === r.goal);
const result = {
  model: createHash("sha256").update(raw).digest("hex"),
  correct: correct.length,
  total: rows.length,
  rows,
};
console.log(
  result.correct,
  result.total,
  rows.filter((r) => r.uncertain).length,
  "abstentions including other",
);
for (const r of rows.filter((r) => r.goal !== r.intent))
  console.log(r.goal, "->", r.intent, r.input);
if (process.argv.includes("--check"))
  assert.deepEqual(
    result,
    JSON.parse(await readFile("lab/language.json", "utf8")),
  );
else
  await writeFile("lab/language.json", JSON.stringify(result, null, 2) + "\n");
