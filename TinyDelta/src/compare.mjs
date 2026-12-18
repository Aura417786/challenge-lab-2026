import { register } from "./align.mjs";
import { describe } from "./measure.mjs";
import { mass } from "./mass.mjs";
import { judge } from "./judge.mjs";
import model from "./model.json" with { type: "json" };

export function measurePair(a, b, metadata = {}) {
  const map = register(a, b);
  const { features, heat, hot } = describe(a, b, map);
  const extra = mass(a, b, map);
  Object.assign(features, extra.features);
  // Keep the stroke marker first. The net ink check supplies additional places to look.
  for (const h of extra.hot) {
    if (
      hot.every((k) => Math.hypot(h.x - k.x, h.y - k.y) > 26) &&
      h.power > 290
    )
      hot.push({ x: h.x, y: h.y, power: Math.round(h.power) });
  }
  const verdict = judge(features, model, metadata);
  const sharpA = a.sharp,
    sharpB = b.sharp;
  const sharper =
    Math.max(sharpA, sharpB) < 0.04 ||
    Math.abs(sharpA - sharpB) < 0.12 * Math.max(sharpA, sharpB)
      ? null
      : sharpA > sharpB
        ? "A"
        : "B";
  return { ...verdict, features, map, hot, sharper };
}
