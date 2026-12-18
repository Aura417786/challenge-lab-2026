// Original illustrated lecture cards. Both sides are drawn from the same recipe.
// No truth positions are supplied to the scanning or highlighting code.
import { W, H } from "./scan.mjs";
export const chapters = [
  "Quadratics",
  "Wave motion",
  "Scale factors",
  "Series",
];
const blue = "#163f83",
  navy = "#153052",
  teal = "#037969",
  orange = "#ce421e",
  slate = "#666f72";
export function surface(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
function sheet(chapter, variant, extras = 0) {
  const canvas = surface(W * 2, H * 2),
    g = canvas.getContext("2d");
  g.scale(2, 2);
  const line = (x, y, u, v, color = blue, t = 2) => {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(u, v);
    g.strokeStyle = color;
    g.lineWidth = t;
    g.stroke();
  };
  const rect = (x, y, w, h, color) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  const circle = (x, y, r, c) => {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = c;
    g.fill();
  };
  const txt = (x, y, s, font = "500 20px DM", col = navy) => {
    g.font = font;
    g.fillStyle = col;
    g.fillText(s, x, y);
  };
  const mono = (x, y, s, col = blue) => txt(x, y, s, "14px Plex", col);
  const pencil = (path, col = blue, width = 2) => {
    g.strokeStyle = col;
    g.lineWidth = width;
    g.lineCap = "round";
    g.stroke(new Path2D(path));
  };
  rect(0, 0, W, H, "#fffefa");
  for (let j = 22; j < H; j += 20) line(0, j, W, j, "#b8c5d03b", 0.9);
  for (let i = 20; i < W; i += 20) line(i, 0, i, H, "#b8c5d03b", 0.8);
  rect(36, 32, 33, 29, blue);
  txt(44, 53, "0" + (chapter + 1), "15px Plex", "#fff");
  mono(84, 52, ["ALGEBRA", "PHYSICS", "UNITS", "ANALYSIS"][chapter]);
  mono(406, 52, "STUDY NOTES");
  line(36, 78, 540, 78, blue, 2);
  txt(
    35,
    135,
    ["Quadratic roots", "Waves & phase", "Scale factors", "Partial sums"][
      chapter
    ],
    "600 49px News",
    navy,
  );
  const sub = [
    "Check both signs before factoring.",
    "Mark one full period on the graph.",
    "Keep the same length in each row.",
    "Compare the first three terms.",
  ][chapter];
  txt(38, 168, sub, "500 20px DM", slate);
  rect(38, 204, 500, 91, "#fff0af");
  line(38, 204, 38, 295, "#d4a72f", 4);
  if (chapter === 0) {
    txt(73, 264, "f (x) = x²", "italic 43px News", blue);
    line(257, 249, 285, 249, blue, 3.9);
    if (variant) line(271, 235, 271, 263, blue, 3.9);
    txt(305, 264, "6x + 5", "italic 43px News", blue);
    pencil("M431 249 Q464 252 479 231 L475 241 M479 231 L468 232", orange, 2.5);
    txt(447, 274, "sign?", "italic 23px News", orange);
  } else if (chapter === 1) {
    txt(90, 264, "y = A sin ( 2π f t + φ )", "italic 40px News", blue);
  } else if (chapter === 2) {
    g.textAlign = "right";
    txt(258, 264, "1 m  =  1", "italic 40px News", blue);
    g.textAlign = "left";
    txt(270, 264, "0² cm", "italic 40px News", blue);
    if (variant) circle(265, 261, 3.9, blue);
  } else txt(120, 266, "sₙ = 1 + r + ··· + rⁿ", "italic 43px News", blue);
  const name = [
    "Sketch the shape",
    "Find the peaks",
    "Convert the unit",
    "Draw the sequence",
  ][chapter];
  txt(38, 346, name, "700 22px DM", navy);
  line(36, 360, 251, 360, orange, 2.2);
  const l = 49,
    t = 398,
    w = 245,
    h = 173;
  rect(l, t, w, h, "#f2f7f7");
  for (let i = 0; i < 12; i++)
    line(l + i * 22, t, l + i * 22, t + h, "#cbdcde", 0.8);
  for (let i = 0; i < 8; i++)
    line(l, t + i * 23, l + w, t + i * 23, "#cbdcde", 0.8);
  pencil(
    "M49 485 H294 L285 480 M294 485 L285 490 M170 567 V391 L165 399 M170 391 L175 399",
    navy,
    1.6,
  );
  if (chapter === 0) {
    pencil("M76 402 Q166 700 263 401", blue, 4.2);
    circle(106, 485, 5.7, orange);
    circle(231.5, 485, 5.7, orange);
    pencil("M228 514 Q240 564 183 551 L193 547 M183 551 L192 558", teal, 2.4);
    txt(304, 418, "A. Factor first", "italic 27px News", blue);
    txt(305, 464, "B. Find both roots", "italic 27px News", blue);
    txt(305, 510, "C. Substitute", "italic 27px News", blue);
    txt(305, 556, "D. Check signs", "italic 27px News", blue);
  } else if (chapter === 1) {
    pencil("M49 485 Q80 345 111 485 T173 485 T235 485 T297 485", blue, 3.5);
    line(80, 414, 204, 414, teal, 2);
    for (let x of [80, 204]) circle(x, 414, 5, orange);
    txt(321, 433, "A   amplitude", "italic 26px News", blue);
    txt(321, 482, "T   period", "italic 26px News", blue);
    txt(321, 530, "f    frequency", "italic 26px News", blue);
  } else if (chapter === 2) {
    pencil("M59 556 L278 408", blue, 3.5);
    for (let i = 1; i < 5; i++) circle(59 + i * 45, 556 - i * 30, 4, orange);
    txt(317, 433, "1 km = 10³ m", "italic 28px News", blue);
    txt(317, 482, "1 cm = 10 mm", "italic 28px News", blue);
    txt(317, 530, "1 m = 10³ mm", "italic 28px News", blue);
  } else {
    for (let i = 0; i < 8; i++)
      circle(62 + i * 30, 555 - 137 * (1 - 0.65 ** i), 5, teal);
    txt(321, 433, "r = 1/2", "italic 27px News", blue);
    txt(321, 482, "|r| < 1", "italic 27px News", blue);
    txt(321, 530, "n = 0, 1, 2, …", "italic 27px News", blue);
  }
  mono(40, 613, "CHECKPOINT", teal);
  rect(39, 630, 18, 18, "#fff");
  g.strokeStyle = teal;
  g.lineWidth = 1.6;
  g.strokeRect(39, 630, 18, 18);
  pencil("M42 636 L49 644 L63 625", teal, 2.8);
  txt(
    74,
    646,
    [
      "Use the diagram as a guide.",
      "Label both axes.",
      "Carry the units into the answer.",
      "Write a bound for the tail.",
    ][chapter],
    "500 19px DM",
    navy,
  );
  line(36, 688, 540, 688, blue, 1.5);
  mono(38, 725, "SEMINAR     /     REVISION SHEET");
  mono(464, 725, "0" + (chapter + 1) + " / 04");
  return canvas;
}
function angle(original, x, y, theta, blur = 0) {
  const c = surface(original.width, original.height),
    g = c.getContext("2d");
  g.fillStyle = "#f0ede4";
  g.fillRect(0, 0, c.width, c.height);
  g.translate(c.width / 2 + x, c.height / 2 + y);
  g.rotate(theta);
  g.filter = "brightness(0.965) " + (blur ? "blur(" + blur + "px)" : "");
  g.drawImage(original, -c.width / 2, -c.height / 2);
  return c;
}
export function samples() {
  return chapters.flatMap((title, index) => {
    const a = sheet(index, false);
    const b =
      index === 0
        ? sheet(0, true)
        : index === 1
          ? angle(a, 5, -6, 0.004)
          : index === 2
            ? angle(sheet(2, true), -5, 4, -0.003)
            : angle(a, 72, 22, 0.016, 2.7);
    return [a, b].map((canvas, j) => ({
      canvas,
      title,
      width: canvas.width,
      height: canvas.height,
      slot: index * 2 + j + 1,
      sample: true,
    }));
  });
}
