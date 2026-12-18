import { days, fields, check, valueOk } from "./schema.mjs";
export { days, fields, check, validateReply } from "./schema.mjs";
const base = {
  title: "Print fair",
  day: "Saturday",
  time: "17:00",
  room: "B12",
  price: "0",
  booking: "open",
};
const scenes = (...a) => a.map(([start, end, text]) => ({ start, end, text }));
export const practice = [
  {
    facts: base,
    kind: "ink",
    segments: scenes(
      [0, 3.2, "The print fair starts on Saturday at 5 PM."],
      [3.2, 5.6, "Meet in room B21."],
      [5.6, 7.7, "Admission is free."],
      [7.7, 10.5, "No registration is needed."],
    ),
  },
  {
    facts: {
      ...base,
      title: "Bike workshop",
      day: "Tuesday",
      time: "15:30",
      room: "108",
      price: "5",
      booking: "required",
    },
    kind: "ride",
    segments: scenes(
      [0, 3.4, "Bike workshop on Tuesday at 3:30 pm."],
      [3.4, 5.1, "It is in room 108."],
      [5.1, 8.8, "Tickets are fifteen dollars. Walk-ins welcome."],
    ),
  },
  {
    facts: {
      ...base,
      title: "Film club",
      day: "Friday",
      time: "19:00",
      room: "A6",
    },
    kind: "film",
    segments: scenes(
      [0, 2.9, "Film club, Friday at seven pm."],
      [2.9, 5.4, "Go to room A six."],
      [5.4, 7.2, "There is no charge."],
      [7.2, 9.5, "You can just show up."],
    ),
  },
  {
    facts: {
      ...base,
      title: "Open studio",
      day: "Sunday",
      time: "12:00",
      room: "209",
      price: "8",
      booking: "required",
    },
    kind: "open",
    segments: scenes(
      [0, 3, "The open studio starts Sunday at noon."],
      [3, 5.4, "Look for room 209."],
      [5.4, 8.5, "Admission costs $8."],
      [8.5, 10.8, "Please sign up in advance."],
    ),
  },
];
export function display(k, v) {
  if (v == null || v === "") return "Unclear";
  if (k === "time") {
    const [h, m] = v.split(":").map(Number);
    return (
      (h % 12 || 12) +
      ":" +
      String(m).padStart(2, "0") +
      " " +
      (h < 12 ? "AM" : "PM")
    );
  }
  if (k === "price") return v === "0" ? "Free" : "$" + v;
  if (k === "booking") return v === "required" ? "Required" : "Optional";
  return v;
}
export function speak(data) {
  const f = check(data);
  return (
    f.title +
    " starts on " +
    f.day +
    " at " +
    display("time", f.time) +
    ". Meet in room " +
    f.room +
    ". " +
    (f.price === "0"
      ? "Admission is free."
      : "Tickets cost $" + f.price + ".") +
    " " +
    (f.booking === "required"
      ? "Registration is required."
      : "No registration is needed.")
  );
}
const singles =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const words = [
  ...singles,
  ..."twenty thirty forty fifty sixty seventy eighty ninety".split(" "),
];
const numPattern = new RegExp("\\b(?:" + words.join("|") + ")\\b", "g");
export function normalize(t) {
  const raw = t
    .toLowerCase()
    .normalize("NFKC")
    .replace(/(\d)(am|pm)\b/g, "$1 $2")
    .replace(/\b([ap])\s*\.?\s*m\b\.?/g, "$1m")
    .replace(/[‐‑–—-]/g, " ")
    .replace(/\u2019/g, "'");
  return raw
    .replace(numPattern, (token, i) => {
      const k = words.indexOf(token);
      return String(k < 20 ? k : (k - 18) * 10);
    })
    .replace(/\b([2-9]0) ([1-9])\b/g, (s, a, b) =>
      String(Number(a) + Number(b)),
    )
    .replace(/\s+/g, " ")
    .trim();
}
const negTail =
  /(?:\bnot|\bexcept|\bnever|\bcancelled|\bcanceled|n't|\binstead of|\bno longer|\bavoid|\bdon't|\bfrom|\bbefore|\bafter|\buntil|\babout|\baround)(?:\s+[\w']+){0,4}\s*$/;
function occurrences(raw, emit) {
  const s = normalize(raw)
    .replace(
      /\b(\d{1,2})(?::(\d\d))? in the (morning|evening|afternoon)\b/g,
      (_, h, m, p) =>
        h + (m ? ":" + m : "") + " " + (p === "morning" ? "am" : "pm"),
    )
    .replace(/\breservations are\b/g, "reservation is")
    .replace(/\bregistration isn't\b/g, "registration is not")
    .replace(
      /\b(?:find us|meet|meet us|located) in ([a-z]\d{1,3})\b/g,
      "meet in room $1",
    )
    .replace(
      /\b(?:everyone|all) (?:gets?|can come) in for free\b/g,
      "free admission",
    );
  const find = (re, accept) => {
    for (const m of s.matchAll(re)) {
      const before = s.slice(0, m.index),
        after = s.slice(m.index + m[0].length);
      const doubtful =
        negTail.test(before) ||
        /^\s+(?:(?:is|was|are) )?(?:not|cancelled|canceled|closed|instead)\b/.test(
          after,
        ) ||
        /^\s*\?/.test(after) ||
        /^[ .,:-]*(?:(?:it|will|is|was|has|been|are|then) )*(?:not|cancelled|canceled|closed|postponed|sorry|disregard|correction)\b/.test(
          after,
        ) ||
        /\b(?:members?|kids|students?|staff|guests?|adults?) only\b/.test(s) ||
        /\b(?:provided|unless|except|as long as|actually|scratch that|rather than)\b/.test(
          s,
        );
      accept(m, before, after, doubtful);
    }
  };
  find(
    /\b(mon(?:day)?|tue(?:sday|s)?|wed(?:nesday)?|thu(?:rsday|rs)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b/g,
    ([t], b, a, odd) =>
      emit(
        "day",
        days.find((d) => d.toLowerCase().startsWith(t)),
        odd,
      ),
  );
  find(/\b(noon|midnight)\b/g, ([t], b, a, odd) =>
    emit("time", t === "noon" ? "12:00" : "00:00", odd),
  );
  find(
    /(?<![\d:$])\b(\d{1,2})(?:(:| )(\d\d))?(?:\s*(am|pm))?\b/g,
    ([all, h, sep, minute, ampm], b, a, odd) => {
      const context =
        /\b(at|starts?|starts? at|from|until|before|after|to|or|around|by|about)\s+$/.test(
          b,
        );
      if (!ampm && sep !== ":" && !context) return;
      if (/\b(?:room|rm) [a-z]? ?$/.test(b) || /^\s*dollars?\b/.test(a)) return;
      if (
        Number(h) > 23 ||
        Number(minute) > 59 ||
        (ampm && (+h === 0 || +h > 12))
      )
        return emit("time", "", true);
      if (!ampm && +h >= 1 && +h <= 12) return emit("time", "", true);
      const hour = ampm
        ? (Number(h) % 12) + (ampm === "pm" ? 12 : 0)
        : Number(h);
      const closing =
        /\b(?:end|ends|finish|finishes|close|closes|closing|until|last admission|doors open)(?: at| by)?\s*$/.test(
          b,
        ) ||
        /^\s+(?:(?:is|when|we|it|the|our|will) )*(?:end|ends|finish|finishes|close|closes|closing|deadline)\b/.test(
          a,
        );
      emit(
        "time",
        String(hour).padStart(2, "0") + ":" + (minute || "00"),
        odd || closing,
      );
    },
  );
  find(
    /\b(?:room|rm\.?)\s*(?:number\s*|#\s*)?([a-z]?)\s*(\d{1,3}(?:\s+\d\b){0,2})\b/g,
    ([m, p, n], b, a, odd) => {
      const v = p.toUpperCase() + n.replace(/ /g, "");
      emit(
        "room",
        v,
        odd ||
          !valueOk("room", v) ||
          /^\s*(?:(?:or|and|to)\s+)?(?:\d|[a-z]\s*\d)/.test(a),
      );
    },
  );
  find(
    /\b(?:free (?:admission|entry|event|tickets?)|no (?:admission )?(?:charge|cost|fee)|(?:admission|entry|tickets?|event|it)(?: is| are|'s| costs?)? free|free of charge)\b/g,
    (m, b, a, odd) =>
      emit(
        "price",
        "0",
        odd || /^\s+for (?!all\b|everyone\b|everybody\b)/.test(a),
      ),
  );
  if (/^free[.!]?$/.test(s)) emit("price", "0", false);
  find(
    /(?:\$\s*(\d{1,4}(?:\.\d+)?)\b|\b(\d{1,4}(?:\.\d+)?)\s*(?:usd|dollars?|bucks)\b)/g,
    ([x, p, q], b, a, odd) => {
      const value = String(Number(p || q));
      emit(
        "price",
        value,
        odd ||
          !valueOk("price", value) ||
          /^\s*(?:off|discount|deposit|for parking|donation|materials?|to |per |more|extra|or )\b/.test(
            a,
          ) ||
          /\b(?:over|under|donation|deposit|save|minimum|maximum|parking|up to)\s*(?:of |is )?$/.test(
            b,
          ),
      );
    },
  );
  const optional =
    /\b(?:no (?:registration|sign up|reservation)(?: (?:is )?(?:required|needed|necessary))?|(?:registration|sign up|reservation) (?:is )?(?:optional|not required|not needed|not necessary)|(?:you )?(?:do not|don't) (?:need|have) to (?:register|sign up)|walk ins (?:are )?(?:welcome|allowed)|just (?:come|show up)|no need to (?:sign up|register))\b/g;
  const required =
    /\b(?:(?:registration|sign up|reservation) (?:is )?(?:required|mandatory|necessary|needed)|(?:you )?(?:must|have to|need to|please) (?:register|sign up|book)|(?:register|sign up) in advance|no walk ins)\b/g;
  const taken = [];
  find(optional, (m, b, a, odd) => {
    taken.push([m.index, m.index + m[0].length]);
    emit("booking", "open", odd);
  });
  find(required, (m, b, a, odd) => {
    if (!taken.some(([lo, hi]) => lo <= m.index && m.index < hi))
      emit("booking", "required", odd);
  });
}
export function inspect(f, segments) {
  const facts = check(f),
    found = new Map(fields.map((x) => [x.key, []]));
  for (const [index, cue] of segments.entries())
    occurrences(cue.text, (key, value, odd) =>
      found
        .get(key)
        .push({ value, odd, start: cue.start, end: cue.end, index }),
    );
  return fields.map(({ key, label }) => {
    const refs = found.get(key);
    const choices = [...new Set(refs.map((c) => c.value))];
    const intended = facts[key];
    const state =
      refs.length === 0
        ? "missing"
        : refs.some((c) => c.odd) || choices.length > 1
          ? "ambiguous"
          : choices[0] === intended
            ? "echo"
            : "conflict";
    return { key, label, intended, state, choices, refs };
  });
}
export async function digest(input) {
  const data =
    typeof input === "string" ? new TextEncoder().encode(input) : input;
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
}
export async function fingerprint(facts, mediaHash, nonce) {
  return digest(JSON.stringify(["showback/1", check(facts), mediaHash, nonce]));
}
export function reconcile(rows, reply) {
  const matches = rows.filter((r) => r.state === "echo").length;
  const differences = reply
    ? rows.filter((r) => r.intended !== reply.answers[r.key]).map((r) => r.key)
    : [];
  const status = !reply
    ? "waiting"
    : reply.decision === "revise" || differences.length
      ? "revision"
      : matches < rows.length
        ? "investigate"
        : "compare";
  return { status, matches, differences };
}
