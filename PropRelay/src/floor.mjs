import { vehicles, goals, eras, roles } from "./stock.mjs";
export const palette = ["#F6CC98", "#A6DEC9", "#A8CBF7", "#F3B3AD"];
const fmt = (n) => Math.round(n * 100) / 100;
export function floorSVG(data) {
  const v = vehicles[data.van],
    scale = Math.min(222 / v.d, 135 / v.w);
  const wd = fmt(v.d * scale),
    ht = fmt(v.w * scale),
    x = 210 - wd / 2 + 16,
    y = 102 - ht / 2;
  const blocks = data.layout
    .map((b) => {
      const ix = data.items.findIndex((i) => i.id === b.id);
      const cx = fmt(x + scale * b.y),
        cy = fmt(y + scale * b.x),
        w = fmt(scale * b.d),
        h = fmt(scale * b.w);
      const size = Math.min(14, Math.max(8, w / 3.3), Math.max(8, h * 0.46));
      return `<g class="crate" data-code="${b.id}"><rect x="${cx + 1}" y="${cy + 1}" width="${Math.max(1, w - 2)}" height="${Math.max(1, h - 2)}" rx="2" fill="${palette[ix]}" stroke="#16385d" stroke-width="1.4"/>
  <g stroke="#1b3654" opacity=".36" fill="none"><path d="M${cx + 6} ${cy + 5}h6m-6 0v6M${cx + w - 6} ${cy + h - 5}h-6m6 0v-6"/></g>
  ${Math.min(w, h) > 12 ? `<text x="${cx + w / 2}" y="${cy + h / 2 + size * 0.32}" fill="#102544" font-weight="700" font-size="${size}" text-anchor="middle">${b.id}</text>` : ""}</g>`;
    })
    .join("");
  return `<svg viewBox="0 0 410 207" role="img" aria-label="Overhead layout, cab on left and rear door on right. Floor ${v.w} by ${v.d} centimetres. Exact coordinates are available in Explore layout." xmlns="http://www.w3.org/2000/svg" stroke-linejoin="round" font-family="ui-monospace,monospace">
 <defs><pattern id="grid${v.w}" x="0" y="0" width="13" height="13" patternUnits="userSpaceOnUse"><path d="M0 13V0H13" fill="none" stroke="#dfeeff" opacity=".16" stroke-width="1"/></pattern></defs>
 <rect x="0" y="0" width="410" height="207" rx="10" fill="#183A74"/>
 <rect width="410" height="207" rx="10" fill="url(#grid${v.w})"/>
 <g stroke="#b8d5ff" fill="none" stroke-width="1.5">
 <rect x="${x - 5}" y="${y - 5}" width="${wd + 10}" height="${ht + 10}" rx="4"/>
 ${
   ["cart"].includes(data.van)
     ? `<path d="M${x - 6} ${y + 14}h-42v${ht - 28}h42"/><path d="M${x - 48} ${y + 19}v${ht - 38}" stroke-width="7"/>`
     : `
 <path d="M${x - 5} ${y - 4}l-45 5q-26 7-26 28v${ht - 58}q0 22 26 29l45 4Z"/>
 <path d="M${x - 43} ${y + 7}q-15 12-15 19v${ht - 52}q0 10 15 19l18 -7v-${ht - 28}Z" fill="#3b639a"/>
 <path d="M${x - 14} ${y + 7}v${ht - 14}M${x - 69} ${y + 34}v${ht - 68}"/>
 <path d="M${x - 37} ${y + 2}l6 -11h5l-1 11M${x - 37} ${y + ht - 2}l6 11h5l-1 -11"/>
 <path d="M${x - 72} ${y + 25}l6 -9M${x - 72} ${y + ht - 25}l6 9" stroke-width="4"/>`
 }
 <path d="M${x + wd + 7} ${y + 3}l16 -5M${x + wd + 7} ${y + ht - 3}l16 5" stroke-width="3"/>
 <path d="M${x} 18H${x + wd}M${x} 14v8M${x + wd} 14v8" opacity=".7"/>
 <path d="M384 ${y}v${ht}M380 ${y}h8M380 ${y + ht}h8" opacity=".7"/>
 </g>
 <g fill="#e1ecff" font-size="12"><rect x="${x + wd / 2 - 35}" y="7" width="70" height="18" rx="4" fill="#183A74"/><text x="${x + wd / 2}" y="22" text-anchor="middle">${v.d} cm</text>
 <g transform="translate(384 102) rotate(90)"><rect x="-32" y="-10" width="64" height="20" rx="4" fill="#183A74"/><text x="0" y="4" text-anchor="middle">${v.w} cm</text></g>
 <text x="23" y="190" font-size="10" letter-spacing="1.2">PLAN / CM</text>
 <text x="370" y="190" font-size="10" text-anchor="end" letter-spacing="1.2">LOAD FROM REAR ←</text></g>
 ${blocks}</svg>`;
}
export function placement(data, it) {
  const b = data.layout.find((r) => r.id === it.id);
  return {
    w: b.w,
    d: b.d,
    fromCab: b.y,
    fromSide: b.x,
    turn: b.rotated ? "90°" : "0°",
  };
}
export function pickText(data) {
  const v = vehicles[data.van];
  return [
    "PROP RELAY   /   PICK LIST",
    data.ref ? "Local hold " + data.ref : "Quote only · No reservation",
    eras[data.scene] + " · " + data.from + " through " + data.to + " inclusive",
    goals[data.goal] +
      " · " +
      v.name +
      " · floor " +
      v.w +
      " × " +
      v.d +
      " cm, height " +
      v.h +
      " cm",
    "$" + data.cost + " per run · " + data.mass + " kg",
    "Includes $" +
      data.travel +
      " estimated second-stop cost. Item fees $" +
      (data.cost - data.travel) +
      ".",
    "",
    ...data.items.flatMap((it) => {
      const s = placement(data, it);
      return [
        "[ ] " +
          it.id +
          "  " +
          it.name +
          " / " +
          roles[it.role] +
          " / " +
          it.origin.toUpperCase() +
          "  $" +
          it.fee,
        "    Packed W × D × H   " +
          it.w +
          " × " +
          it.d +
          " × " +
          it.h +
          " cm, " +
          it.kg +
          " kg",
        "    Top-down diagram   " +
          s.fromCab +
          " cm from the cab, " +
          s.fromSide +
          " cm from top edge, turn " +
          s.turn,
        "",
      ];
    }),
    "Coordinates assume an empty rectangular floor. Check door clearance, wheel arches, tie-downs, payload and safe handling separately.",
    "This sheet does not contact an owner or grant permission to borrow.",
  ].join("\n");
}
