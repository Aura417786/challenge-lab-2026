import { stamp } from "./captions.mjs";
export const clock = (ms) => stamp(Math.max(0, Math.round(ms))).slice(3, -1);
export const signed = (ms) =>
  Math.abs(ms) < 5
    ? "0.00 s"
    : (ms > 0 ? "+" : "−") + (Math.abs(ms) / 1000).toFixed(2) + " s";
export function paint(canvas, project, edits, selected) {
  if (!project || !edits) return;
  const { duration, wave, prob, cues, kind, split } = project;
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  const rail = parseFloat(
    getComputedStyle(canvas.parentElement).getPropertyValue("--rail"),
  );
  if (w < rail || h < 36) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const width = w - rail;
  const mobile = w < 500;
  const pos = (ms) => rail + (ms * width) / duration;
  const text = (str, x, y, fill = "#aab2b9", size = 11, align = "left") => {
    ctx.fillStyle = fill;
    ctx.textAlign = align;
    ctx.font = size + "px Code, monospace";
    ctx.textBaseline = "middle";
    ctx.fillText(str, x, y);
  };
  const line = (x, y, X, Y, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(X, Y);
    ctx.stroke();
  };
  const bh = 31,
    pad = 6;
  const bottom = h - bh - 1,
    top = bottom - bh - pad;
  const hWave = top - 46;
  const baseline = 24 + hWave / 2;
  const target = (duration * 65) / width;
  const spacing =
    [
      100, 200, 500, 1000, 2000, 3000, 5000, 10000, 15000, 20000, 30000, 60000,
      120000, 180000, 300000,
    ].find((d) => d >= target) || 600000;
  for (let t = 0; t < duration; t += spacing / 5) {
    const k = Math.round((t * 5) / spacing),
      x = Math.round(pos(t)) + 0.5;
    if (k % 5 === 0) {
      line(x, 19, x, h, "#30363a");
      if (x < w - 37)
        text(
          clock(t).slice(0, spacing < 1000 ? 7 : 5),
          x,
          7,
          "#a6adb4",
          10,
          k ? "center" : "left",
        );
    } else line(x, 18, x, 22, "#565d64");
  }
  const font = mobile ? 10 : 11;
  text(mobile ? "Wav" : "Audio", 0, baseline, "#b9c1c3", font);
  text(mobile ? "VAD" : "Speech", 0, top - 13, "#b9c1c3", font);
  const peak = Math.max(...wave, 1e-4);
  const prev = ctx.createLinearGradient(0, 24, 0, top - 23);
  prev.addColorStop(0, "#deffa9");
  prev.addColorStop(0.48, "#b5eb7e");
  prev.addColorStop(1, "#65ad83");
  line(rail, baseline, w, baseline, "#4a5752");
  const gap = mobile ? 2 : 2.55;
  for (let x = 0; x < width; x += gap) {
    const span = (feature, method) => {
      const a = Math.floor((x / width) * feature.length),
        b = Math.min(
          feature.length,
          Math.ceil(((x + gap) / width) * feature.length),
        );
      let s = 0;
      for (let j = a; j < b; j++)
        s = method === 1 ? Math.max(feature[j], s) : s + feature[j];
      return method === 1 ? s : s / Math.max(1, b - a);
    };
    const v = span(wave, 1),
      p = span(prob);
    const height = Math.max(1.25, Math.pow(v / peak, 0.66) * (hWave - 3));
    ctx.fillStyle = p > 0.42 ? prev : "#768282";
    ctx.fillRect(rail + x, baseline - height / 2, gap - 0.79, height);
    ctx.fillStyle = "rgba(175,211,247," + (0.08 + p * 0.8) + ")";
    ctx.fillRect(rail + x, top - 16, gap + 0.1, 6);
  }
  function lane(rows, y, original) {
    const tint = original ? "#f5a594" : "#c3f88a";
    text(
      original ? (mobile ? "A" : "A · In") : mobile ? "B" : "B · Out",
      0,
      y + bh / 2,
      tint,
      font,
    );
    ctx.save();
    ctx.beginPath();
    ctx.rect(rail, y, width, bh);
    ctx.clip();
    for (const [i, cue] of rows.entries()) {
      const x = pos(cue.start),
        len = Math.max(0.9, pos(cue.end) - x - 1.6);
      const hot = selected === i;
      ctx.fillStyle = hot ? tint : original ? "#503835" : "#34492c";
      ctx.beginPath();
      ctx.roundRect(x, y, len, bh, Math.min(4, len * 0.45));
      ctx.fill();
      if (!hot) {
        ctx.strokeStyle = original ? "#84574e" : "#4e6541";
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
      if (len > 17)
        text(
          String(i + 1).padStart(2, "0"),
          x + len * 0.5,
          y + bh / 2,
          hot ? "#1a201a" : tint,
          10,
          "center",
        );
    }
    ctx.restore();
  }
  lane(cues, top, true);
  lane(edits, bottom, false);
  if (kind === "cut" && split && edits[split]) {
    const x = pos((edits[split].start + edits[split - 1].end) / 2);
    ctx.setLineDash([4, 4]);
    line(x, 22, x, h, "#fedb97");
    ctx.setLineDash([]);
    ctx.fillStyle = "#fedb97";
    ctx.beginPath();
    ctx.moveTo(x - 5, 21);
    ctx.lineTo(x + 5, 21);
    ctx.lineTo(x, 28);
    ctx.fill();
  }
}
