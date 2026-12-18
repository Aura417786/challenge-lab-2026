/**
 * Exact packing of at most four rectangular cases on an unobstructed floor.
 * For each legal orientation, build horizontal and vertical precedence graphs.
 * Their longest paths are the least coordinates compatible with all current
 * constraints. A collision requires one of four strict separations. Branch on
 * those four possibilities, pruning positive cycles and spilled coordinates.
 * No grid, floating tolerances, stacking, diagonal rotations or axle model.
 */
const int = (n) => Number.isSafeInteger(n) && n > 0 && n < 10000;
const collides = (u, v) =>
  u.x < v.x + v.w && v.x < u.x + u.w && u.y < v.y + v.d && v.y < u.y + u.d;
function compact(extent, limit, edges) {
  const n = extent.length,
    coord = Array(n).fill(0);
  for (let pass = 0; pass < n; pass++) {
    let progress = false;
    for (const [a, b] of edges) {
      const end = coord[a] + extent[a];
      if (end > coord[b]) {
        if (end + extent[b] > limit) return null;
        coord[b] = end;
        progress = true;
      }
    }
    if (!progress) return coord;
  }
  return null;
}
function separate(rects, floor, width, depth) {
  const left = [],
    above = [];
  function explore() {
    const xs = compact(width, floor.w, left);
    if (!xs) return null;
    const ys = compact(depth, floor.d, above);
    if (!ys) return null;
    const plan = rects.map((r, i) => ({ ...r, x: xs[i], y: ys[i] }));
    for (let i = 0; i < plan.length; i++)
      for (let j = i + 1; j < plan.length; j++) {
        if (!collides(plan[i], plan[j])) continue;
        // Mirrored solutions are interchangeable on an empty axis.
        const axes =
          width[i] + width[j] <= floor.w &&
          floor.w - width[i] - width[j] < floor.d - depth[i] - depth[j]
            ? [left, above]
            : [above, left];
        for (const axis of axes) {
          const orientations = axis.length
            ? [
                [i, j],
                [j, i],
              ]
            : [[i, j]];
          for (const pair of orientations) {
            axis.push(pair);
            const feasible = explore();
            axis.pop();
            if (feasible) return feasible;
          }
        }
        return null;
      }
    return plan;
  }
  return explore();
}
export function arrange(items, floor) {
  if (
    !Array.isArray(items) ||
    items.length > 4 ||
    !int(floor.w) ||
    !int(floor.d) ||
    new Set(items.map((b) => b.id)).size !== items.length
  )
    throw Error("Unsupported floor or case count");
  if (items.some((b) => !int(b.w) || !int(b.d) || typeof b.turn !== "boolean"))
    throw Error("Check the case dimensions");
  if (items.reduce((sum, r) => sum + r.w * r.d, 0) > floor.w * floor.d)
    return null;
  const sorted = items.slice().sort((a, b) => b.w * b.d - a.w * a.d);
  const shapes = [];
  function orient(i) {
    if (i === sorted.length)
      return separate(
        shapes,
        floor,
        shapes.map((r) => r.w),
        shapes.map((r) => r.d),
      );
    const box = sorted[i];
    for (const rotated of box.turn && box.w !== box.d
      ? [false, true]
      : [false]) {
      const [w, d] = rotated ? [box.d, box.w] : [box.w, box.d];
      if (
        w > floor.w ||
        d > floor.d ||
        shapes.some((o) => o.w + w > floor.w && o.d + d > floor.d)
      )
        continue;
      shapes.push({ id: box.id, w, d, rotated });
      const answer = orient(i + 1);
      shapes.pop();
      if (answer) return answer;
    }
    return null;
  }
  return orient(0);
}
// Check a returned certificate against the original dimensions, independently of search.
export function validate(items, floor, layout) {
  if (!Array.isArray(layout) || layout.length !== items.length) return false;
  const remaining = new Map(items.map((r) => [r.id, r]));
  for (const [i, r] of layout.entries()) {
    if (
      !r ||
      typeof r.rotated !== "boolean" ||
      !Number.isSafeInteger(r.x) ||
      !Number.isSafeInteger(r.y) ||
      r.x < 0 ||
      r.y < 0
    )
      return false;
    const b = remaining.get(r.id);
    if (!b || (r.rotated && !b.turn)) return false;
    remaining.delete(r.id);
    if (r.w !== (r.rotated ? b.d : b.w) || r.d !== (r.rotated ? b.w : b.d))
      return false;
    if (r.x + r.w > floor.w || r.y + r.d > floor.d) return false;
    for (let j = 0; j < i; j++)
      if (!(
        r.x >= layout[j].x + layout[j].w ||
        layout[j].x >= r.x + r.w ||
        r.y >= layout[j].y + layout[j].d ||
        layout[j].y >= r.y + r.d
      ))
        return false;
  }
  return remaining.size === 0;
}
