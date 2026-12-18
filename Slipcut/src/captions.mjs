const pad = (v, n = 2) => String(v).padStart(n, "0");
export function stamp(ms, mark = ".") {
  if (!Number.isSafeInteger(ms) || ms < 0) throw Error("Invalid caption time.");
  return (
    [
      Math.floor(ms / 3600000),
      Math.floor(ms / 60000) % 60,
      Math.floor(ms / 1000) % 60,
    ]
      .map((v) => pad(v))
      .join(":") +
    mark +
    pad(ms % 1000, 3)
  );
}
export function readTime(value) {
  const m = /^(?:(\d{2,3}):)?([0-5]\d):([0-5]\d)[.,](\d{3})$/.exec(value);
  if (!m) throw Error("Use hh:mm:ss.mmm or mm:ss.mmm.");
  return (
    ((Number(m[1] || 0) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 +
    Number(m[4])
  );
}
export function validate(cues, duration, source) {
  const issues = [];
  if (!Number.isFinite(duration) || duration <= 0)
    issues.push("The recording has no duration.");
  if (!cues.length || cues.length > 600)
    issues.push("Choose a file with 1 to 600 cues.");
  if (source && cues.length !== source.length)
    issues.push("Cue count changed.");
  let end = 0;
  for (const [i, c] of cues.entries()) {
    const label = "Cue " + (i + 1) + ". ";
    if (
      !Number.isSafeInteger(c.start) ||
      !Number.isSafeInteger(c.end) ||
      c.start < 0 ||
      c.end - c.start < 100
    )
      issues.push(
        label + "Times must span at least 100 ms and begin at or after zero.",
      );
    if (i && end > c.start) issues.push(label + "Overlaps the preceding cue.");
    if (c.end > duration) issues.push(label + "Ends past the recording.");
    if (
      !c.text.trim() ||
      c.text.length > 2000 ||
      c.text.includes("\0") ||
      /\n[ \t]*\n/.test(c.text)
    )
      issues.push(label + "Missing or unsupported cue text.");
    if (source && c.text !== source[i]?.text)
      issues.push(label + "Text changed.");
    end = c.end;
  }
  return { ok: !issues.length, issues };
}
export function parse(input) {
  if (
    typeof input !== "string" ||
    input.length > 1024 * 1024 ||
    input.includes("\0") ||
    input.includes("\ufffd")
  )
    throw Error("Choose plain UTF-8 subtitles under 1 MB.");
  let data = input
    .replace(/^\ufeff/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/^\n+|\n+$/g, "");
  if (data.startsWith("WEBVTT\n\n")) data = data.slice(8);
  const parts = data.split(/\n[ \t]*\n+/);
  const rows = parts.map((block, i) => {
    const parts = block.split("\n");
    if (/^\d+$/.test(parts[0].trim())) parts.shift();
    const m = /^([\d:,.]+)\s+-->\s+([\d:,.]+)$/.exec(
      (parts.shift() || "").trim(),
    );
    if (!m)
      throw Error(
        "Block " +
          (i + 1) +
          ". Use plain SRT or WebVTT without styling directives or named identifiers.",
      );
    return {
      start: readTime(m[1]),
      end: readTime(m[2]),
      text: parts.join("\n"),
    };
  });
  const check = validate(rows, 360000000);
  if (!check.ok) throw Error(check.issues[0]);
  return rows;
}
export function serialize(cues, format = "srt") {
  if (!["srt", "vtt"].includes(format)) throw Error("Select SRT or VTT.");
  const check = validate(cues, 360000000);
  if (!check.ok) throw Error(check.issues[0]);
  const vtt = format === "vtt",
    time = (n) => stamp(n, vtt ? "." : ",");
  return (
    (vtt ? "WEBVTT\n\n" : "") +
    cues
      .map(
        ({ start, end, text }, i) =>
          (vtt ? "" : i + 1 + "\n") +
          time(start) +
          " --> " +
          time(end) +
          "\n" +
          text +
          "\n",
      )
      .join("\n")
  );
}
