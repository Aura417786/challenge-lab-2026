export const cap = 24;
export function rangeNumbers(raw, total) {
  if (!Number.isSafeInteger(total) || total < 1)
    throw Error("No pages were found in the PDF.");
  const set = new Set();
  const s = raw.trim() || "1-" + total;
  if (s.length > 170) throw Error("Use a shorter list of page numbers.");
  for (const phrase of s.split(",")) {
    const item = phrase.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
    if (!item) throw Error("Enter page numbers like 1–6, 9, 14.");
    const a = Number(item[1]),
      b = Number(item[2] || item[1]);
    if (a < 1 || b < a || b > total)
      throw Error("Choose pages in the range 1–" + total + ".");
    for (let i = a; i <= b; i++) {
      set.add(i);
      if (set.size > cap)
        throw Error(
          "Choose a range of at most " +
            cap +
            " pages. This file has " +
            total +
            ".",
        );
    }
  }
  if (set.size < 2)
    throw Error("Please include at least two different page numbers.");
  return [...set].sort((a, b) => a - b);
}
