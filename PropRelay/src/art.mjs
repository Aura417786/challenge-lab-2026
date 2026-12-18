/** Original vector prop illustrations. Paths are shared across the inventory and the load sheet. */
const dark = "#1b2936",
  gold = "#ca913d";
const paint = (hex, p) => {
  const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (
    "rgb(" +
    rgb.map((v) => Math.round(v + (p < 0 ? v : 255 - v) * p)).join(",") +
    ")"
  );
};
const shape = (d, c, w = 1.6, s = dark) =>
  `<path d="${d}" fill="${c}" stroke="${s}" stroke-width="${w}" />`;
const line = (d, s = dark, w = 2) => shape(d, "none", w, s);
const oval = (x, y, rx, ry, c, s = dark, w = 1.5) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}" stroke="${s}" stroke-width="${w}"/>`;
const box = (x, y, w, h, r, c, s = dark, sw = 1.6) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}" stroke="${s}" stroke-width="${sw}"/>`;
const loop = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("");
function draw({ art, base, hi, lo, shade, metal, hatch, weave }) {
  const tube = (d, w = 10, c = base) =>
    line(d, dark, w + 2.4) + line(d, c, w) + line(d, hi, 1.5);
  const legs = shape(
    "M80 81L73 143Q74 148 79 145L89 87M145 84L147 138L152 138L155 85M108 74L110 127L116 127L118 78M164 78L177 139L183 138L173 76",
    shade,
  );
  if (art === "chair")
    return [
      tube("M99 84C98 48 80 15 114 11C160 4 179 21 167 84", 10),
      tube("M103 77C102 55 100 27 130 27C166 27 154 69 149 78", 6),
      shape("M104 19Q128 8 159 21L160 31Q130 20 104 31Z", shade, 1.3),
      tube("M98 73L97 135M164 72L171 134", 6, lo),
      tube("M82 96L72 153M144 95L149 151", 7),
      tube("M79 122Q106 137 146 122L167 104M78 122L97 104L166 104", 4, lo),
      shape(
        "M73 87L102 71L167 77Q182 86 170 94L144 106L79 99Q67 98 73 87Z",
        lo,
      ),
      shape(
        "M74 85Q89 71 117 70L157 73Q179 78 174 86L149 100L82 94Q67 92 74 85Z",
        shade,
      ),
      oval(122, 84, 38, 10, "#d2a574", dark, 1.2),
      oval(122, 84, 37, 9, weave, "none", 0),
      line("M80 90L145 96L169 84", hi, 1.8),
      line("M114 41Q120 34 139 38", hi, 1.2),
      oval(80, 151, 14, 1.7, "#29304022", "none"),
    ].join("");
  if (art === "stool")
    return [
      shape(
        "M119 84L106 131L57 144L57 150L116 141L174 154L180 148L131 130L125 85Z",
        metal,
      ),
      oval(120, 92, 12, 11, lo),
      box(113, 89, 15, 41, 3, metal),
      shape(
        "M70 73Q45 44 59 28Q78 7 121 10Q176 12 178 38L171 75C170 109 69 112 70 73Z",
        shade,
      ),
      oval(121, 75, 56, 21, base),
      line("M63 40C83 15 139 14 165 31M78 76Q121 51 165 73", hi, 3),
      line("M85 96Q120 106 151 93", lo, 2),
      loop(3, (i) => oval(91 + i * 25, 40, 2.6, 3.7, lo)),
    ].join("");
  if (art === "armchair")
    return [
      legs,
      box(58, 18, 135, 95, 26, lo),
      box(62, 18, 122, 91, 26, shade),
      line("M70 89Q63 25 94 25H155Q176 25 176 50", hi, 3),
      loop(4, (i) =>
        loop(2, (j) => oval(85 + i * 24, 38 + j * 20, 2.5, 3, lo)),
      ),
      box(58, 76, 126, 57, 13, lo),
      box(63, 75, 115, 39, 14, shade),
      box(67, 79, 107, 23, 11, base),
      box(39, 54, 37, 75, 17, shade),
      box(166, 54, 37, 75, 17, shade),
      line("M46 102V72Q45 63 59 62M172 101V73Q171 63 188 62", hi, 3),
    ].join("");
  if (art === "banker")
    return [
      oval(120, 142, 50, 10, lo),
      oval(120, 137, 49, 10, metal),
      oval(120, 134, 38, 7, "#8e6129"),
      shape(
        "M87 133Q115 122 114 113L114 72H126V113Q125 123 153 133Q120 140 87 133Z",
        metal,
      ),
      oval(120, 112, 9, 4, metal),
      oval(120, 79, 10, 5, metal),
      tube("M52 46V65Q50 80 73 80H168Q188 80 188 61V46", 5, gold),
      box(43, 40, 154, 12, 6, metal),
      oval(46, 46, 5, 7, gold),
      oval(193, 46, 5, 7, gold),
      shape(
        "M50 56Q60 20 78 17Q115 9 171 20Q187 22 192 54L173 68L67 65Z",
        shade,
        2,
      ),
      shape("M51 54Q95 62 191 54Q170 78 77 68Q61 65 51 54Z", "#f9eac2"),
      line("M60 48Q71 21 86 23L154 26", hi, 4),
      line("M65 48L77 34", "#fff9da", 2),
      line("M176 28L182 51L66 54", lo, 2),
      line("M154 66Q150 75 155 96", dark, 1.2),
      loop(7, (i) =>
        oval(
          153 + (i < 3 ? -1 : i > 5 ? 2 : 0),
          70 + i * 4.3,
          1.3,
          1.3,
          gold,
          dark,
          0.5,
        ),
      ),
      oval(156, 103, 3, 6, metal),
      line("M98 134L115 124M77 137L89 139", "#fff4ba", 1.5),
    ].join("");
  if (art === "lamp")
    return [
      oval(98, 143, 51, 11, lo),
      oval(98, 138, 51, 11, shade),
      tube("M97 137L60 65L135 25", 11),
      tube("M108 134L73 69L140 32", 4, lo),
      ...[
        [60, 65],
        [97, 137],
        [135, 28],
      ].map(([x, y]) => oval(x, y, 8, 8, metal)),
      shape("M122 37L135 15Q148 11 161 29L203 43L163 87L144 50Z", shade),
      shape("M161 87Q172 59 203 43Q192 72 161 87Z", "#fff1bc"),
      oval(182, 67, 10, 9, "#faeeb9"),
      line("M143 22L157 34L193 43", hi, 3),
    ].join("");
  if (art === "cone")
    return [
      oval(120, 145, 49, 9, lo),
      shape("M72 141Q115 118 112 103V54H128V103Q126 117 168 141Z", shade),
      shape("M56 74L91 18Q120 11 151 18L184 74Q127 89 56 74Z", shade),
      oval(120, 75, 64, 10, "#f6e5bd"),
      oval(120, 81, 13, 9, "#ffedb0"),
      line("M72 68L101 23H122", hi, 4),
    ].join("");
  if (["rotary", "desk", "push"].includes(art)) {
    const push = art === "push";
    return [
      line("M52 42C15 57 25 137 62 137L76 127", dark, 3),
      loop(10, (i) =>
        oval(
          37 + Math.sin(3.3 + i * 0.28) * 6,
          55 + i * 6,
          6,
          3,
          "none",
          dark,
          2.2,
        ),
      ),
      shape(
        "M48 110L67 60L93 51L159 52L191 109L185 131Q125 145 52 135Z",
        lo,
        2.4,
      ),
      shape("M50 112L80 52H155L183 116L178 129L58 129Z", shade, 2),
      line("M56 115L80 65M58 134L154 134", hi, 2),
      box(67, 51, 104, 18, 7, lo),
      shape(
        "M37 44Q38 30 54 28L77 25Q110 10 163 23L184 25Q202 24 204 43L204 55Q186 65 166 54L162 43Q129 34 81 43L74 56Q53 65 34 55Z",
        shade,
        2.3,
      ),
      shape("M34 51Q52 56 76 50L77 59Q51 67 33 58Z", lo),
      shape("M164 50Q184 55 205 50L205 58Q184 66 165 58Z", lo),
      line(
        "M43 40Q47 29 66 31M81 29Q117 19 157 29M173 31Q196 26 196 40",
        hi,
        3,
      ),
      push
        ? box(81, 77, 72, 44, 4, lo) +
          loop(3, (i) =>
            loop(3, (j) =>
              box(91 + i * 18, 81 + j * 12, 15, 10, 2, "#fff2d3", dark, 1),
            ),
          )
        : oval(118, 97, 37, 27, lo) +
          oval(118, 96, 35, 26, metal) +
          oval(118, 96, 31, 23, base) +
          loop(10, (i) => {
            const t = i * 0.548 + 0.4;
            return oval(
              118 + 24 * Math.cos(t),
              96 - 17.2 * Math.sin(t),
              5.2,
              4,
              "#fcebc8",
              dark,
              1,
            );
          }) +
          oval(118, 96, 13, 10, "#f3e7d0", dark, 1.3) +
          line("M111 94H125M115 98H121", dark, 1),
      line("M164 71L180 112", hi, 2),
    ].join("");
  }
  if (art === "duffel")
    return [
      shape(
        "M29 126L35 82Q43 46 67 43H173Q204 43 209 84L213 126Q202 149 62 142Q32 139 29 126Z",
        shade,
        2,
      ),
      box(47, 76, 60, 49, 9, base),
      line("M36 67H196M47 80H109", hi, 3),
      shape("M167 44Q216 43 212 123L194 141H165Z", lo),
      tube("M73 136L82 46C81 6 150 6 149 46L146 139", 7, "#9b6136"),
      line("M158 105H186M162 110H186M163 115H184", hi, 1.5),
    ].join("");
  const tall = art === "trunk",
    y = tall ? 38 : 53;
  return [
    shape(
      "M92 55V32Q92 22 102 22H137Q148 23 148 33V54H139V34H101V53Z",
      "#703a23",
      2,
    ),
    shape(
      "M34 " + y + "L51 " + (y - 12) + "H198L211 " + y + "V126L193 142H38Z",
      lo,
      2,
    ),
    shape("M38 " + y + "L52 " + (y - 10) + "H196L183 " + y + "Z", hi),
    box(29, y, 163, 90 + (53 - y), 10, shade, dark, 2),
    box(35, y + 6, 151, 77 + (53 - y), 7, "none", hi, 1.1),
    shape(
      "M31 " +
        (y + 22) +
        "H191L209 " +
        (y + 12) +
        "V" +
        (y + 20) +
        "L191 " +
        (y + 30) +
        "H31Z",
      lo,
      1.4,
    ),
    ...[59, 153].map(
      (x) =>
        box(x, y - 1, 12, 91 + (53 - y), 3, lo, dark, 1.6) +
        box(x - 3, y + 20, 18, 16, 3, metal) +
        line("M" + (x + 2) + " " + (y + 39) + "V133", hi, 1.2),
    ),
    box(99, y + 17, 24, 16, 3, metal),
    oval(111, y + 27, 2.6, 3.5, dark),
    ...[32, 174].flatMap((x) =>
      [y + 1, 128].map(
        (yp) =>
          box(x, yp, 16, 13, 3, metal, dark, 1) +
          oval(x + 7, yp + 6, 1.5, 1.5, lo),
      ),
    ),
    tall
      ? box(94, 91, 37, 14, 5, metal) + box(98, 96, 29, 5, 2, lo)
      : `<g transform="translate(86,98) rotate(-14)"><rect width="41" height="23" fill="#f6d899" stroke="${dark}" rx="2"/><path d="M4 16L16 6L23 13L29 8L38 16Z" fill="#365d64"/><path d="M5 19H36" stroke="#b14c26" stroke-width="2"/></g>`,
    line("M198 " + (y + 25) + "V133", hi, 1.7),
  ].join("");
}
let id = 0;
export function art(item) {
  const uid = "p" + ++id,
    color = item.hue;
  const ref = (part) => "url(#" + uid + part + ")";
  const base = "#" + color,
    lo = paint(color, -0.4),
    hi = paint(color, 0.36);
  return `<svg class="object" viewBox="0 0 240 166" width="240" height="166" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" stroke-linejoin="round" stroke-linecap="round">
 <defs>
 <linearGradient id="${uid}s" x1="0" y1="0" x2=".8" y2="1"><stop stop-color="${hi}"/><stop offset=".33" stop-color="${base}"/><stop offset=".7" stop-color="${base}"/><stop offset="1" stop-color="${lo}"/></linearGradient>
 <linearGradient id="${uid}b"><stop stop-color="#7b4d17"/><stop offset=".35" stop-color="#f5d581"/><stop offset=".68" stop-color="#c99033"/><stop offset=".83" stop-color="#fff1aa"/><stop offset="1" stop-color="#80572e"/></linearGradient>
 <pattern id="${uid}w" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0 0L5 5M0 5L5 0" stroke="#663c23" stroke-width=".8"/></pattern>
 </defs>
 ${oval(121, 147, 90, 8, "#15213816", "none")}${oval(126, 146, 63, 5, "#15213812", "none")}
 ${draw({ art: item.art, base, lo, hi, shade: ref("s"), metal: ref("b"), weave: ref("w") })}
 </svg>`;
}
