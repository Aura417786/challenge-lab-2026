// Deterministic virtual worksheets. Figures and short strings are generated locally.
import { W, H } from "../src/scan.mjs";
import { createCanvas, loadImage } from "@napi-rs/canvas";
export const variants = [
  "same",
  "sign",
  "point",
  "power",
  "digit",
  "tick",
  "tint",
  "bar",
  "underline",
  "note",
];
export function random(seed) {
  let v = seed >>> 0;
  return (n = 1) => {
    v = (Math.imul(v, 1664525) + 1013904223) >>> 0;
    let z = v ^ (v >>> 16);
    z = Math.imul(z, 0x45d9f3b);
    z = Math.imul(z ^ (z >>> 16), 0x45d9f3b);
    return (n * ((z ^ (z >>> 16)) >>> 0)) / 4294967296;
  };
}
function stroke(c, x, y, w, h, t = 1) {
  c.lineWidth = t;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x + w, y + h);
  c.stroke();
}
export function design(seed) {
  const r = random(seed);
  const img = createCanvas(W, H),
    c = img.getContext("2d");
  const tone = Math.round(227 + r(29));
  c.fillStyle =
    "rgb(" +
    tone +
    "," +
    Math.min(255, tone + 2) +
    "," +
    Math.max(202, tone - 6) +
    ")";
  c.fillRect(0, 0, W, H);
  if (r() < 0.68) {
    const step = 14 + Math.floor(r(10));
    c.strokeStyle = "rgba(70,133,208," + (0.08 + r(0.14)).toFixed(3) + ")";
    for (let i = step; i < H; i += step) stroke(c, 0, i, W, 0, 0.8);
    if (r() < 0.45)
      for (let i = step; i < W; i += step) stroke(c, i, 0, 0, H, 0.8);
  }
  const color = ["#193858", "#182c46", "#474258", "#0b181a", "#5c5849"][
    r(5) | 0
  ];
  const style = ["Georgia", "Arial", "Consolas", "Times New Roman"][r(4) | 0];
  const texts = [
    "Weekly review",
    "Method and result",
    "Workshop sheets",
    "Revision set",
    "Tutorial",
    "Exercise",
    "Discussion",
    "Numerical practice",
    "Data table",
    "Graph studies",
  ];
  const part = texts[r(texts.length) | 0];
  const mode = r(6) | 0;
  const num = () => r(97) | 0;
  c.fillStyle = color;
  c.strokeStyle = color;
  c.font = "bold " + (20 + (r(10) | 0)) + "px " + style;
  c.fillText(part + "  " + num(), 38, 48);
  stroke(c, 38, 64, 487, 0, 1.3);
  let size = 10 + (r(7) | 0);
  const spacing = 25 + (r(11) | 0);
  const target = 1 + Math.floor(r(16)),
    column = r(3) | 0;
  let x, y;
  for (let row = 0; row < 19; row++) {
    const cy = 97 + spacing * row;
    if ((mode === 0 || mode === 5) && row >= 13 && row !== target) continue;
    c.font = (r() < 0.15 ? "italic " : "") + size + "px " + style;
    c.fillText("" + (row + 1) + ".", 36, cy);
    if (mode === 1 && row !== target) {
      c.font = size - 2 + "px " + style;
      c.fillText(
        "Compare " +
          num() +
          " cases in set " +
          num() +
          " with the values in row " +
          num() +
          ".",
        70,
        cy,
      );
    } else
      for (let j = 0; j < 3; j++) {
        const cx = 72 + j * 154;
        const gap = row === target && j === column;
        const a = 1 + num(),
          b = 1 + num();
        if (gap) {
          x = cx + 50 + Math.floor(r(14));
          y = cy - 5;
        }
        if (mode === 2) {
          const width = gap ? 29 : 18 + Math.floor(r(71));
          c.fillRect(cx, cy - 10, width, 5);
          c.fillText("" + a, cx + 104, cy);
        } else if (mode === 3) {
          c.fillText("[" + a + ", " + b + "]", cx, cy);
          if (!gap) c.fillText("→ " + num(), cx + 77, cy);
        } else if (mode === 4) {
          c.fillText("x" + a, cx, cy);
          if (!gap) c.fillText(" = " + num() + " / " + b, cx + 35, cy);
        } else {
          c.fillText(a + "x", cx, cy);
          if (!gap)
            c.fillText((r() > 0.5 ? "+" : "−") + "  " + b + " y", cx + 42, cy);
          c.fillText("= " + num(), cx + 99, cy);
        }
      }
    if (mode === 2 && row % 4 === 0) stroke(c, 68, cy + 6, 455, 0, 0.45);
  }
  if (mode === 0 || mode === 5) {
    const low = 110 + spacing * 18;
    if (low + 80 < H - 12) {
      c.beginPath();
      c.moveTo(50, low + 64);
      c.lineTo(520, low + 64);
      c.stroke();
      for (let k = 0; k < 13; k++) {
        const height = 15 + r(40);
        c.fillRect(55 + k * 35, low + 64 - height, 15, height);
      }
    }
  }
  c.font = "12px " + style;
  c.fillText(String(seed % 32769), 480, H - 19);
  // The same background appears in both images. Even the point has a visible reference mark.
  c.fillStyle = color;
  c.strokeStyle = color;
  const kind = variants[1 + (seed % (variants.length - 1))];
  const s = 0.78 + r(0.72);
  if (kind === "sign") stroke(c, x - 7 * s, y, 14 * s, 0, 2 * s);
  if (kind === "point" || kind === "power") {
    c.fillText("3", x - 9, y + 4);
    c.fillText("8", x + 4, y + 4);
  }
  if (kind === "bar") stroke(c, x - 7 * s, y - 4 * s, 14 * s, 0, 1.6 * s);
  if (kind === "tick") {
    c.strokeRect(x - 8 * s, y - 6 * s, 16 * s, 14 * s);
  }
  if (kind === "underline" || kind === "note")
    c.fillText("n = 1", x - 12, y + 1);
  const copy = createCanvas(W, H),
    p = copy.getContext("2d");
  p.drawImage(img, 0, 0);
  p.font = "bold " + Math.round(size * s) + "px " + style;
  p.strokeStyle = color;
  p.fillStyle = color;
  if (kind === "sign") stroke(p, x, y - 7 * s, 0, 14 * s, 2 * s);
  if (kind === "point") {
    p.beginPath();
    p.arc(x, y + 3, 1.75 * s, 0, 2 * Math.PI);
    p.fill();
  }
  if (kind === "power") {
    p.font = "bold " + Math.round(9 * s) + "px " + style;
    p.fillText("2", x - 2, y - 5);
  }
  if (kind === "bar") stroke(p, x - 7 * s, y + 2 * s, 14 * s, 0, 1.7 * s);
  if (kind === "digit") p.fillText(String(1 + (seed % 8)), x - 5, y + 5);
  if (kind === "tick") {
    stroke(p, x - 5 * s, y, 4 * s, 5 * s, 2 * s);
    stroke(p, x - 1 * s, y + 5 * s, 9 * s, -13 * s, 2 * s);
  }
  if (kind === "tint") {
    c.fillStyle = "#207ce1";
    p.fillStyle = "#d15732";
    c.fillRect(x - 8, y - 3, 16, 6);
    p.fillRect(x - 8, y - 3, 16, 6);
  }
  if (kind === "underline") {
    p.strokeStyle = "#c63422";
    stroke(p, x - 14, y + 4, 28, 0, 2);
  }
  if (kind === "note") {
    p.fillStyle = "#ae2156";
    p.fillText("?", x + 17, y + 4);
  }
  return { img, copy, x, y, kind, s };
}

// Map a clean page through a bounded affine camera model, then add illumination and sensor noise.
export async function shoot(src, seed, quality = 0, mark = null) {
  const rng = random(seed);
  const photo = createCanvas(W, H),
    p = photo.getContext("2d");
  const rand = (v) => (rng(2) - 1) * v;
  const k = quality === 0 ? 0 : quality === 1 ? 0.5 : quality === 2 ? 1 : 1.55;
  const dx = rand(16 * k),
    dy = rand(19 * k),
    turn = rand(0.026 * k),
    zoom = 1 + rand(0.024 * k),
    aspect = rand(0.009 * k);
  p.fillStyle = "#f3f1eb";
  p.fillRect(0, 0, W, H);
  p.save();
  p.translate(W / 2 + dx, H / 2 + dy);
  p.rotate(turn);
  p.scale(zoom + aspect, zoom - aspect);
  p.transform(1, rand(0.004 * k), rand(0.009 * k), 1, 0, 0);
  p.imageSmoothingEnabled = true;
  if (mark) {
    const { a, b, c, d, e, f } = p.getTransform();
    const x = mark.x - W / 2,
      y = mark.y - H / 2;
    mark.x = a * x + c * y + e;
    mark.y = b * x + d * y + f;
  }
  p.drawImage(src, -W / 2, -H / 2, W, H);
  p.restore();
  const radius = quality > 0 ? (rng() < 0.45 ? 0.42 + rng(k * 0.56) : 0) : 0;
  if (radius > 0.25) {
    const blurred = createCanvas(W, H),
      other = blurred.getContext("2d");
    other.filter = "blur(" + radius.toFixed(2) + "px)";
    other.drawImage(photo, 0, 0);
    p.drawImage(blurred, 0, 0);
    blurred.width = 1;
  }
  const pix = p.getImageData(0, 0, W, H),
    bytes = pix.data;
  if (quality) {
    const brightness = rand(12 * k),
      darkening = rng(0.115 * k),
      shade = rand(16 * k),
      noise = rng(7 * k),
      yellow = rand(6 * k);
    let state = seed | 0;
    for (let y = 0, n = 0; y < H; y++)
      for (let x = 0; x < W; x++, n += 4) {
        state = (Math.imul(state, 1664525) + 1013904223) | 0;
        const plus =
          brightness +
          shade * (x / W + y / H - 1) +
          (state / 2147483648) * noise;
        bytes[n] = bytes[n] * (1 - darkening) + plus + yellow;
        bytes[n + 1] = bytes[n + 1] * (1 - darkening) + plus;
        bytes[n + 2] = bytes[n + 2] * (1 - darkening) + plus - yellow;
      }
  }
  if (quality && rng() < 0.4) {
    p.putImageData(pix, 0, 0);
    const compressed = photo.toBuffer(
      "image/jpeg",
      Math.max(48, Math.floor(94 - rng(23 * k))),
    );
    p.drawImage(await loadImage(compressed), 0, 0);
    const bytes2 = p.getImageData(0, 0, W, H).data;
    photo.width = 1;
    return bytes2;
  }
  photo.width = 1;
  return bytes;
}
