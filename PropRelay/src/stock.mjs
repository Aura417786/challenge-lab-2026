/** Invented stock for a sample theatre, with packed dimensions in cm. */
export const roles = {
  seat: "Seat",
  light: "Lamp",
  phone: "Telephone",
  case: "Luggage",
};
export const eras = {
  rail: "Night train",
  radio: "Radio hour",
  motel: "Motel lobby",
};
export const goals = {
  style: "Period match",
  cost: "Lowest fee",
  light: "Lightest load",
};
export const vehicles = {
  cart: { name: "Hand cart", w: 81, d: 94, h: 94, kg: 36 },
  hatch: { name: "Hatchback", w: 106, d: 116, h: 100, kg: 60 },
  van: { name: "Studio van", w: 138, d: 192, h: 146, kg: 170 },
};
export const brief = {
  scene: "rail",
  goal: "style",
  from: "2027-02-12",
  to: "2027-02-14",
  van: "hatch",
  cap: 85,
  extra: 0,
  pins: {},
};
export const notes = {
  rail: "A ticket office just before midnight, 1934. Warm wood, green glass and a brass-trimmed case.",
  radio:
    "A detective takes a call in a radio booth, 1956. A soft chair, a gooseneck light and black vinyl.",
  motel:
    "A roadside lobby at sunrise, 1978. Saturated color, molded plastic and chrome.",
};
export const icons = [
  "chair",
  "stool",
  "armchair",
  "banker",
  "lamp",
  "cone",
  "rotary",
  "desk",
  "push",
  "trunk",
  "travel",
  "duffel",
];
const assigned = {
  chair: "seat",
  stool: "seat",
  armchair: "seat",
  banker: "light",
  lamp: "light",
  cone: "light",
  rotary: "phone",
  desk: "phone",
  push: "phone",
  trunk: "case",
  travel: "case",
  duffel: "case",
};
export const isDate = (v) =>
  typeof v === "string" &&
  /^20\d{2}-\d\d-\d\d$/.test(v) &&
  Number.isFinite(Date.parse(v + "T00:00:00Z")) &&
  new Date(v + "T00:00:00Z").toISOString().startsWith(v + "T");
export function shelf(origin, items) {
  return items.map(
    ([id, name, art, hue, w, d, h, kg, fee, look, off = [], turn = true]) => ({
      id,
      name,
      art,
      role: assigned[art],
      origin,
      hue,
      w,
      d,
      h,
      kg,
      fee,
      look,
      off,
      turn,
    }),
  );
}
export const home = shelf("house", [
  ["A-01", "Bentwood No. 6", "chair", "9D4727", 55, 51, 94, 10, 26, "rail"],
  ["A-02", "Studio swivel", "stool", "2D729A", 46, 45, 72, 8, 16, "motel"],
  [
    "A-03",
    "Club armchair",
    "armchair",
    "2C5E54",
    75,
    81,
    96,
    28,
    28,
    "radio",
    [["2027-02-11", "2027-02-14"]],
  ],
  ["B-01", "Banker’s lamp", "banker", "117654", 45, 34, 52, 7, 18, "rail"],
  ["B-02", "Angle task light", "lamp", "2C598A", 38, 23, 43, 5, 14, "radio"],
  [
    "B-03",
    "Tangerine bell",
    "cone",
    "D25222",
    34,
    35,
    45,
    4,
    11,
    "motel",
    [["2027-02-10", "2027-02-12"]],
  ],
  ["C-01", "Ringer 302", "rotary", "26323C", 34, 30, 30, 4, 12, "rail"],
  ["C-02", "Desk set 500", "desk", "982E27", 30, 26, 23, 4, 10, "radio"],
  ["C-03", "Ivory push set", "push", "C18D41", 29, 24, 20, 3, 8, "motel"],
  ["D-01", "Brass traveler", "travel", "AA5B2B", 71, 39, 50, 14, 21, "rail"],
  [
    "D-02",
    "Steamer trunk",
    "trunk",
    "485C66",
    88,
    57,
    59,
    22,
    20,
    "radio",
    [],
    false,
  ],
  ["D-03", "Canvas weekender", "duffel", "927139", 57, 32, 35, 6, 15, "motel"],
]);
const reject = () => {
  throw Error("The stock file failed validation. No inventory was changed.");
};
export function validateCatalog(items, origin) {
  if (
    !Array.isArray(items) ||
    items.length > 20 ||
    items.length === 0 ||
    !["house", "loft", "local"].includes(origin)
  )
    reject();
  const seen = new Set(),
    sizes = {};
  return items.map((r) => {
    if (!r || typeof r !== "object" || Array.isArray(r)) reject();
    const {
      id,
      name,
      art,
      role,
      origin: room,
      hue,
      w,
      d,
      h,
      kg,
      fee,
      look,
      off,
      turn,
    } = r;
    if (
      typeof id !== "string" ||
      !/^[A-Z]-[0-9]{2}$/.test(id) ||
      seen.has(id) ||
      room !== origin
    )
      reject();
    if (
      !{ house: "ABCD", loft: "EFGH", local: "IJKLMNOPQRSTUVWXYZ" }[
        origin
      ].includes(id[0])
    )
      reject();
    if (
      !icons.includes(art) ||
      role !== assigned[art] ||
      typeof name !== "string" ||
      !/^[\p{L}\p{M}\p{N} &.'’()#-]{1,38}$/u.test(name) ||
      !name.trim()
    )
      reject();
    if (
      typeof hue !== "string" ||
      !/^[0-9A-F]{6}$/.test(hue) ||
      typeof turn !== "boolean" ||
      typeof look !== "string" ||
      !Object.hasOwn(eras, look)
    )
      reject();
    if (
      ![w, d, h, kg, fee].every((v) => Number.isSafeInteger(v) && v <= 999) ||
      Math.min(w, d, h, kg) < 1 ||
      fee < 0
    )
      reject();
    if (
      !Array.isArray(off) ||
      off.length > 12 ||
      off.some(
        (range) =>
          !Array.isArray(range) ||
          range.length !== 2 ||
          !range.every(isDate) ||
          range[1] < range[0],
      )
    )
      reject();
    sizes[role] = (sizes[role] || 0) + 1;
    if (sizes[role] > 5) reject();
    seen.add(id);
    return {
      id,
      name,
      art,
      role,
      origin: room,
      hue,
      w,
      d,
      h,
      kg,
      fee,
      look,
      off: off.map((r) => r.slice()),
      turn,
    };
  });
}
