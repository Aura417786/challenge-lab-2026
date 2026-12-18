import {
  createElement,
  FolderOpen,
  BookOpenCheck,
  ShieldCheck,
  Scan,
  Shuffle,
  RotateCcw,
  Layers2,
  Maximize2,
  ScanSearch,
  Minus,
  Plus,
  LocateFixed,
  ArrowUp,
  Undo2,
  CopyCheck,
  Keyboard,
  X,
  ChevronLeft,
  ChevronRight,
  ChartNoAxesCombined,
  ArrowRight,
  Check,
  CircleCheck,
  Download,
  TriangleAlert,
  FileImage,
  Eye,
  EyeOff,
  Timer,
  FileText,
  ArrowUpRight,
  RefreshCw,
  ZoomIn,
  ChevronDown,
  Image,
  FileDown,
  ShieldAlert,
  MessageCircle,
  Play,
  ChevronUp,
  Search,
  Clock3,
  Target,
  Lock,
  BookOpen,
  Info,
  UserRoundCheck,
} from "lucide";
const icons = {
  FolderOpen,
  BookOpenCheck,
  ShieldCheck,
  Scan,
  Shuffle,
  RotateCcw,
  Layers2,
  Maximize2,
  ScanSearch,
  Minus,
  Plus,
  LocateFixed,
  ArrowUp,
  Undo2,
  CopyCheck,
  Keyboard,
  X,
  ChevronLeft,
  ChevronRight,
  ChartNoAxesCombined,
  ArrowRight,
  Check,
  CircleCheck,
  Download,
  TriangleAlert,
  FileImage,
  Eye,
  EyeOff,
  Timer,
  FileText,
  ArrowUpRight,
  RefreshCw,
  ZoomIn,
  ChevronDown,
  Image,
  FileDown,
  ShieldAlert,
  MessageCircle,
  Play,
  ChevronUp,
  Search,
  Clock3,
  Target,
  Lock,
  BookOpen,
  Info,
  UserRoundCheck,
};
export const $ = (query, root = document) => root.querySelector(query);
export const all = (query, root = document) => [
  ...root.querySelectorAll(query),
];
export const fmt = (n) => String(n).padStart(2, "0");
export function icon(n) {
  return createElement(icons[n], {
    "aria-hidden": "true",
    "stroke-width": "1.85",
  }).outerHTML;
}
export function esc(t) {
  const s = document.createElement("span");
  s.textContent = String(t);
  return s.innerHTML;
}
export function bind(root = document) {
  for (const n of all("[data-icon]", root)) n.outerHTML = icon(n.dataset.icon);
}
let notice;
export function tell(message) {
  const el = $("#toast");
  clearTimeout(notice);
  el.textContent = message;
  el.hidden = false;
  notice = setTimeout(() => {
    el.hidden = true;
  }, 3800);
}
export function modal(title, content = "", name = "") {
  $("#dialog-title").textContent = title;
  const el = $("#dialog-body");
  el.innerHTML = content;
  const m = $("#modal");
  m.className = name;
  bind(m);
  if (!m.open) m.showModal();
  el.scrollTop = 0;
  return el;
}
export const close = () => $("#modal").close();
export function bot(id = "mini", hue = "#e94622") {
  return `<svg class="bot" viewBox="0 0 212 190" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" fill="none" stroke="#182f50" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round">
 <ellipse cx="107" cy="167" rx="93" ry="13" fill="#152d4b" opacity=".09" stroke="none"/>
 <path d="M157 72C199 62 211 99 192 119S174 160 190 161" stroke-dasharray="7 8" stroke-width="3"/>
 <g transform="rotate(-9 100 110)">
 <path d="M40 127L31 148L63 154L77 131M121 135L120 157L153 157L149 131" fill="#182f50"/>
 <path d="M20 117V76Q20 57 38 53L55 49L155 53Q180 54 181 72L184 107Q185 129 162 138L42 138Q20 137 20 117" fill="#d1e4e2"/>
 <path d="M20 83Q20 63 37 63H145Q160 63 160 84V117Q160 138 142 138H38Q20 138 20 120Z" fill="#fffaf0"/>
 <path d="M39 59V49Q39 44 44 44H62Q67 44 67 49V59" fill="${hue}"/>
 <path d="M135 54L138 36Q140 30 145 25"/><circle cx="148" cy="22" r="7.3" fill="${hue}"/>
 <path d="M165 78L174 74M165 88L174 84M165 98L174 94" stroke-width="3.5"/>
 <rect x="113" y="78" width="34" height="16" rx="6" fill="#182f50"/>
 <circle cx="122" cy="86" r="3.6" fill="#fda531" stroke="none"/>
 <circle cx="135" cy="86" r="3.6" fill="#7ddab6" stroke="none"/>
 <path d="M124 114L133 100L142 114Z" fill="${hue}" stroke-width="3"/>
 <path d="M65 104L111 158Q117 165 125 161Q135 156 129 146L82 93Z" fill="#182f50"/>
 <ellipse cx="80" cy="89" rx="41" ry="42" fill="#f6aa66"/>
 <circle cx="70" cy="95" r="44" fill="${hue}"/>
 <circle cx="70" cy="95" r="34" fill="#f8ffff"/>
 <circle cx="70" cy="95" r="29" fill="#97d2d5" stroke-width="2.2"/>
 <path d="M53 92Q56 80 68 79" stroke="#fff" stroke-width="6"/>
 <path d="M76 105L82 99" stroke="#578d9c" stroke-width="3"/>
 </g><path d="M8 44H25M17 35V53M26 20H35M30.5 15V25" stroke-width="3" stroke="${hue}"/></svg>`;
}
