import {
  createIcons,
  BookOpen,
  Layers,
  Plus,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  PencilLine,
  TriangleAlert,
  ScanEye,
  Download,
  FileUp,
  ScrollText,
  ArrowUpRight,
  AlignLeft,
  Repeat,
  Mails,
  CalendarDays,
  Clock3,
  MapPin,
  Ticket,
  ClipboardPenLine,
  CircleCheck,
  Eye,
  Film,
  ArrowRight,
  FileQuestion,
  ShieldCheck,
  MessageCircleQuestion,
  Play,
  Ellipsis,
} from "lucide";
export const $ = (s) => document.querySelector(s);
export const text = (sel, value) => {
  $(sel).textContent = value;
};
export function el(tag, content, cls) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  if (cls) node.className = cls;
  return node;
}
export function icon(name) {
  const i = el("i");
  i.dataset.lucide = name;
  return i;
}
export function icons() {
  createIcons({
    icons: {
      BookOpen,
      Layers,
      Plus,
      ChevronLeft,
      ChevronRight,
      ChevronDown,
      PencilLine,
      TriangleAlert,
      ScanEye,
      Download,
      FileUp,
      ScrollText,
      ArrowUpRight,
      AlignLeft,
      Repeat,
      Mails,
      CalendarDays,
      Clock3,
      MapPin,
      Ticket,
      ClipboardPenLine,
      CircleCheck,
      Eye,
      Film,
      ArrowRight,
      FileQuestion,
      ShieldCheck,
      MessageCircleQuestion,
      Play,
      Ellipsis,
    },
    attrs: { "aria-hidden": "true" },
  });
}
export function download(name, blob) {
  const file = URL.createObjectURL(blob);
  const a = el("a");
  a.download = name;
  a.href = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(file), 12000);
}
export function save(name, object) {
  download(
    name + ".json",
    new Blob([JSON.stringify(object, null, 2)], { type: "application/json" }),
  );
}
export function showLog(elm, record) {
  const rows = record?.trace || [];
  elm.replaceChildren(
    ...rows.map((r, i) => {
      const stage = String(i + 1).padStart(2, "0") + " " + r.stage;
      const result = [
        r.http,
        r.status,
        r.error,
        r.model,
        r.seconds != null ? r.seconds + " s billed" : "",
        r.bytes ? r.bytes + " B" : "",
        r.elapsed + " ms",
      ].filter(Boolean);
      return el("p", stage + " · " + result.join(" · "));
    }),
  );
}
