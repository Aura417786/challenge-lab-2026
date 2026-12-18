import {
  createIcons,
  PackageOpen,
  Bookmark,
  Workflow,
  CircleHelp,
  ChevronDown,
  CalendarDays,
  SlidersHorizontal,
  Truck,
  Target,
  Link2,
  Clapperboard,
  BookmarkPlus,
  PackageSearch,
  ArrowUpRight,
  Download,
  MessagesSquare,
  RotateCcw,
  ArrowUp,
  Square,
  Settings2,
  X,
  LockKeyhole,
  ArrowLeftRight,
  Check,
  CheckCheck,
  Layers,
  BookOpen,
  LockKeyholeOpen,
  ChevronRight,
  CircleCheck,
  AlertCircle,
  Link2Off,
  Clock3,
  FileDown,
  Plus,
  DoorOpen,
  Info,
} from "lucide";
export const $ = (s) => document.querySelector(s);
export const text = (selector, value) => {
  $(selector).textContent = value;
};
export function el(tag, label, css) {
  const e = document.createElement(tag);
  if (label !== undefined) e.textContent = label;
  if (css) e.className = css;
  return e;
}
export function button(label, fn, cls = "border") {
  const b = el("button", label, cls);
  b.type = "button";
  b.onclick = fn;
  return b;
}
export function icon(name) {
  const e = el("i");
  e.dataset.lucide = name;
  return e;
}
export const symbols = () =>
  createIcons({
    icons: {
      PackageOpen,
      Bookmark,
      Workflow,
      CircleHelp,
      ChevronDown,
      CalendarDays,
      SlidersHorizontal,
      Truck,
      Target,
      Link2,
      Clapperboard,
      BookmarkPlus,
      PackageSearch,
      ArrowUpRight,
      Download,
      MessagesSquare,
      RotateCcw,
      ArrowUp,
      Square,
      Settings2,
      X,
      LockKeyhole,
      ArrowLeftRight,
      Check,
      CheckCheck,
      Layers,
      BookOpen,
      LockKeyholeOpen,
      ChevronRight,
      CircleCheck,
      AlertCircle,
      Link2Off,
      Clock3,
      FileDown,
      Plus,
      DoorOpen,
      Info,
    },
    attrs: { "aria-hidden": "true" },
  });
export function save(file, data) {
  const loc = URL.createObjectURL(
    new Blob(
      [typeof data === "string" ? data : JSON.stringify(data, null, 2)],
      {
        type:
          typeof data === "string"
            ? "text/plain;charset=utf-8"
            : "application/json",
      },
    ),
  );
  const a = el("a");
  a.href = loc;
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(loc), 9000);
}
export function openPanel(title, kicker, wide = false) {
  const dialog = $("#overlay");
  text("#panelTitle", title);
  text("#panelKicker", kicker);
  const box = $("#content");
  dialog.classList.toggle("wide", wide);
  box.replaceChildren();
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  return box;
}
export function closePanel() {
  $("#overlay").close();
}
$("#close").onclick = closePanel;
$("#overlay").onclose = () => $("#content").replaceChildren();
export function makeSelect(options, value) {
  const sel = el("select");
  for (const [id, title] of Object.entries(options))
    sel.add(new Option(typeof title === "object" ? title.name : title, id));
  sel.value = value;
  return sel;
}
export function field(label, element) {
  const box = el("label", label, "inputLabel");
  box.append(element);
  return box;
}
export function decide({
  type,
  title,
  copy,
  details,
  signal,
  peer = false,
  confirm = "Approve local hold",
}) {
  if ($("#decision").open || signal?.aborted) return Promise.resolve(false);
  const d = $("#decision");
  text("#dType", type);
  text("#decisionTitle", title);
  text("#dCopy", copy);
  $("#batch").checked = false;
  $("#grant").hidden = !peer;
  text("#approve", confirm);
  $("#dDetails").replaceChildren(
    ...details.map(([k, v]) => {
      const line = el("div");
      line.append(el("strong", k), el("span", String(v)));
      return line;
    }),
  );
  return new Promise((resolve) => {
    const finish = (answer) => {
      signal?.removeEventListener("abort", stop);
      d.close();
      resolve(answer);
    };
    const stop = () => finish(false);
    $("#approve").onclick = () =>
      finish(peer && $("#batch").checked ? "batch" : true);
    $("#decline").onclick = stop;
    d.oncancel = (e) => {
      e.preventDefault();
      stop();
    };
    signal?.addEventListener("abort", stop, { once: true });
    d.showModal();
    $("#decline").focus({ preventScroll: true });
    d.scrollTop = 0;
  });
}
export function decidePartner({ origin, path, purpose, signal, method }) {
  return decide({
    type: "Third-party contact",
    title: "Read Lantern Loft?",
    copy: "This connects to a separate catalog. Your IP address is visible there. No chat, credentials, dates or private notes are sent.",
    details: [
      ["Destination", origin],
      ["Request", method + " " + path],
      ["Purpose", purpose],
      ["Scope", "Read-only. No booking."],
    ],
    signal,
    peer: true,
    confirm: "Allow this read",
  });
}
export function decideKit(r, signal, release = false) {
  return decide({
    type: release ? "release_local" : "website_hold_current",
    title: release ? "Release this local hold?" : "Hold these four props?",
    copy: "This changes only the ledger in this browser. No owner is contacted. No payment or external booking will occur.",
    details: [
      ["Destination", location.origin + " · IndexedDB"],
      ["Reference", r.ref],
      ["Dates", r.from + " — " + r.to],
      ...r.items.map((i) => [i.id, i.name + " · $" + i.fee]),
      ["Second stop estimate", "$" + r.travel],
      ["Total", "$" + r.cost + " · " + r.mass + " kg"],
      ["Transaction", r.request],
    ],
    signal,
    confirm: release ? "Release hold" : "Approve local hold",
  });
}
