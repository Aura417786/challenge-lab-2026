import { at } from "./curves.mjs";
const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
export const fmt = (x) =>
  x === null
    ? "Missing"
    : Math.abs(x) > 1e8 || (Math.abs(x) > 0 && Math.abs(x) < 0.001)
      ? x.toExponential(3)
      : format.format(x);
export const xfmt = (x) =>
  Number.isInteger(x) ? String(x) : String(Number(x.toPrecision(8)));
const node = (name, attrs = {}, text) => {
  const el = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text !== undefined) el.textContent = text;
  return el;
};
function ordinate(a) {
  const base = a.hi - a.lo || Math.max(1, Math.abs(a.hi) * 0.1);
  const power = 10 ** Math.floor(Math.log10(base / 4));
  const c = [1, 2, 2.5, 5, 10].find((v) => v * power >= base / 5) || 10;
  const step = c * power;
  const lo = Math.floor(a.lo / step) * step,
    hi = Math.ceil(a.hi / step) * step;
  return {
    lo: lo === hi ? lo - step : lo,
    hi: hi === lo ? hi + step : hi,
    step,
  };
}
export function graph(container, a, ev, seek) {
  const box = container.getBoundingClientRect();
  const w = Math.max(245, box.width),
    h = Math.max(184, box.height);
  const svg = node("svg", {
    viewBox: [0, 0, w, h].join(" "),
    width: "100%",
    height: "100%",
    "aria-hidden": "true",
    focusable: "false",
  });
  const { lo, hi, step } = ordinate(a);
  const digits = Math.max(...[lo, hi, lo + step].map((n) => fmt(n).length));
  const x0 = Math.min(w * 0.29, Math.max(42, 14 + 8 * digits)),
    x1 = w - 22,
    y0 = 18,
    y1 = h - 35;
  const x = (v) => x0 + ((v - a.start) / (a.end - a.start)) * (x1 - x0);
  const y = (q) => y1 - ((q - lo) / (hi - lo)) * (y1 - y0);
  const colors = ["#c4acff", "#81e4c9"];
  const defs = node("defs");
  colors.forEach((color, j) => {
    const g = node("linearGradient", {
      id: "area" + j,
      x1: 0,
      x2: 0,
      y1: 0,
      y2: 1,
    });
    for (const [off, opacity] of [
      [0, 0.15],
      [1, 0.006],
    ])
      g.append(
        node("stop", {
          offset: off,
          "stop-color": color,
          "stop-opacity": opacity,
        }),
      );
    defs.append(g);
  });
  svg.append(defs);
  for (let i = 0; i <= Math.min(9, Math.round((hi - lo) / step)); i++) {
    const value = lo + i * step,
      Y = y(value);
    svg.append(
      node("path", {
        d: "M" + x0 + " " + Y + "H" + x1,
        stroke: "#373948",
        "stroke-dasharray": i ? "3 5" : "none",
      }),
      node("text", { x: x0 - 10, y: Y + 4, "text-anchor": "end" }, fmt(value)),
    );
  }
  const ticks = Math.min(a.rows.length - 1, w > 600 ? 5 : w > 390 ? 3 : 2);
  for (let i = 0; i <= ticks; i++) {
    const value = a.rows[Math.round((i * (a.rows.length - 1)) / ticks)][0];
    const X = x(value),
      txt = xfmt(value);
    const previous = svg.querySelector("text.x:last-child");
    if (
      previous &&
      X - Number(previous.getAttribute("x")) < Math.max(55, txt.length * 8)
    ) {
      if (i === ticks) previous.remove();
      else continue;
    }
    svg.append(
      node(
        "text",
        {
          x: X,
          y: y1 + 24,
          "text-anchor": i === 0 ? "start" : i === ticks ? "end" : "middle",
          class: "x",
        },
        txt,
      ),
    );
  }
  for (let j = 0; j < 2; j++) {
    const layer = node("g", { id: "layer" + j }),
      color = colors[j];
    let points = [];
    const flush = () => {
      if (points.length > 1) {
        const line = "M" + points.map((q) => q.join(",")).join(" L");
        layer.append(
          node("path", {
            d: line + "V" + y1 + "H" + points[0][0] + "Z",
            fill: "url(#area" + j + ")",
          }),
          node("path", {
            d: line,
            stroke: color,
            "stroke-width": 3.1,
            fill: "none",
            "stroke-linejoin": "round",
            "stroke-linecap": "round",
            "stroke-dasharray": j ? "8 5" : "none",
          }),
        );
      } else if (points.length)
        layer.append(
          node("circle", {
            cx: points[0][0],
            cy: points[0][1],
            r: 3,
            fill: color,
          }),
        );
      points = [];
    };
    for (const row of a.rows) {
      if (row[j + 1] === null) {
        flush();
        continue;
      }
      points.push([x(row[0]).toFixed(2), y(row[j + 1]).toFixed(2)]);
    }
    flush();
    svg.append(layer);
  }
  for (const e of ev.slice(0, 140)) {
    const X = x(e.x),
      Y = y(at(a, e.x)[0]);
    svg.append(
      node("circle", {
        cx: X,
        cy: Y,
        r: ev.length < 20 ? 11 : 4,
        fill: "#ffce7a",
        "fill-opacity": 0.14,
        stroke: "#f9c987",
        "stroke-width": 1.3,
      }),
      node("circle", { cx: X, cy: Y, r: 3.1, fill: "#ffdea3" }),
    );
  }
  const needle = node("line", {
    stroke: "#fff6e0",
    "stroke-width": 1.5,
    y1: y0 - 6,
    y2: y1,
  });
  const dots = colors.map((c) =>
    node("circle", { r: 5.2, fill: c, stroke: "#191b26", "stroke-width": 2.1 }),
  );
  svg.append(needle, ...dots);
  const pin = node("path", { fill: "#fff6e0" });
  svg.append(pin);
  const pick = (e) => {
    const u =
      ((e.clientX - svg.getBoundingClientRect().left) /
        svg.getBoundingClientRect().width) *
      w;
    const value =
      a.start +
      (a.end - a.start) * Math.max(0, Math.min(1, (u - x0) / (x1 - x0)));
    seek(value);
  };
  svg.onpointerdown = (e) => {
    svg.setPointerCapture(e.pointerId);
    pick(e);
  };
  svg.onpointermove = (e) => {
    if (svg.hasPointerCapture(e.pointerId)) pick(e);
  };
  container.replaceChildren(svg);
  return (value, channels) => {
    const X = x(value);
    needle.setAttribute("x1", X);
    needle.setAttribute("x2", X);
    pin.setAttribute("d", "M" + (X - 5) + " " + (y0 - 7) + " h10 l-5 7 z");
    at(a, value).forEach((n, i) => {
      const p = dots[i];
      p.setAttribute("cx", X);
      p.setAttribute("cy", n === null ? 0 : y(n));
      p.style.display = n === null || !channels[i] ? "none" : "";
      svg.querySelector("#layer" + i).style.opacity = channels[i] ? "1" : ".14";
    });
  };
}
