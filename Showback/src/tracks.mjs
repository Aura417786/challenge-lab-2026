/** Limited ISO media box inventory. A track list is never a privacy guarantee. */
export function inspectTracks(input) {
  const view = ArrayBuffer.isView(input)
    ? new DataView(input.buffer, input.byteOffset, input.byteLength)
    : new DataView(input);
  const result = {
    video: 0,
    audio: 0,
    text: 0,
    other: 0,
    metadata: false,
    complete: false,
    review: true,
  };
  let remaining = 2000;
  const code = (p) =>
    String.fromCharCode(
      view.getUint8(p),
      view.getUint8(p + 1),
      view.getUint8(p + 2),
      view.getUint8(p + 3),
    );
  const demand = (ok) => {
    if (!ok) throw Error("Unsupported clip structure.");
  };
  /** Never enter the media payload. Walk at most four levels. */
  function boxes(start, end) {
    const out = [];
    for (let i = start; i < end;) {
      demand(--remaining >= 0 && end - i >= 8);
      let len = view.getUint32(i),
        header = 8;
      const name = code(i + 4);
      if (len === 1) {
        demand(end - i >= 16);
        len = Number(view.getBigUint64(i + 8));
        header = 16;
      } else if (!len) len = end - i;
      demand(Number.isSafeInteger(len) && len >= header && len <= end - i);
      if (["udta", "meta", "uuid"].includes(name)) result.metadata = true;
      out.push({ name, start: i + header, end: i + len });
      i += len;
    }
    return out;
  }
  function one(list, name) {
    const found = list.filter((b) => b.name === name);
    demand(found.length === 1);
    return found[0];
  }
  const children = (node) => boxes(node.start, node.end);
  try {
    const moov = one(boxes(0, view.byteLength), "moov");
    for (const track of children(moov).filter((b) => b.name === "trak")) {
      const drop = one(children(track), "mdia");
      const type = one(children(drop), "hdlr");
      demand(type.end - type.start >= 12);
      switch (code(type.start + 8)) {
        case "vide":
          result.video++;
          break;
        case "soun":
          result.audio++;
          break;
        case "text":
        case "clcp":
        case "subt":
        case "sbtl":
          result.text++;
          break;
        default:
          result.other++;
      }
    }
    demand(result.video > 0);
    result.complete = true;
    result.review =
      result.video !== 1 || result.audio + result.text + result.other !== 0;
  } catch {
    result.complete = false;
    result.review = true;
  }
  return result;
}
export function trackSummary(t) {
  if (!t.complete)
    return "We cannot determine every track. Check this file in a media inspector before sharing.";
  const list = [
    t.video + " video",
    t.audio + " audio",
    t.text + " text/caption",
    t.other + " other",
  ];
  return (
    "Tracks found · " +
    list.join(" · ") +
    ". " +
    (t.metadata ? "A metadata container is present. " : "") +
    "Check private details, visible answers and location data yourself. Muting does not remove audio."
  );
}
