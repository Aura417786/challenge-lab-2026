import { W, H } from "./scan.mjs";
import { project } from "./align.mjs";
import { surface } from "./samples.mjs";
import { $, all, fmt, modal, icon } from "./ui.mjs";
const bound = (x, s) => Math.max(0, Math.min(s, x));
const neutral = [0, 0, 0, 0, 0, 0];
const clamp = (x, y) => [bound(x, W - 1), bound(y, H - 1)];
function inverse(m) {
  const [tx, ty] = project(m, 0, 0);
  return new DOMMatrix([
    1 + (m[2] * 2) / W,
    (m[4] * 2) / W,
    (m[3] * 2) / H,
    1 + (m[5] * 2) / H,
    tx,
    ty,
  ]).inverse();
}
export function thumb(p, width = 66) {
  const c = surface(
      width,
      Math.round((width * p.canvas.height) / p.canvas.width),
    ),
    g = c.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(p.canvas, 0, 0, c.width, c.height);
  return c;
}
function aligned(a, b, m) {
  const c = surface(a.canvas.width, a.canvas.height),
    g = c.getContext("2d");
  g.fillStyle = "#edebe3";
  g.fillRect(0, 0, c.width, c.height);
  g.scale(c.width / W, c.height / H);
  const k = inverse(m);
  g.transform(k.a, k.b, k.c, k.d, k.e, k.f);
  g.drawImage(b.canvas, 0, 0, W, H);
  return c;
}
export class Stage {
  constructor() {
    this.pos = [W / 2, H / 2];
    this.mag = 4;
    this.show = true;
    this.flipped = false;
    this.automatic = true;
    this.current = 0;
    this.big = false;
    this.step = -1;
    this.active = false;
    this.observer = new ResizeObserver(() => this.fit());
    this.observer.observe($("#spread"));
    this.observer.observe($("#crops"));
    $("#out").onclick = () => this.zoom(-1);
    $("#in").onclick = () => this.zoom(1);
    $("#mark").onclick = () => {
      this.show = !this.show;
      this.paint();
    };
    $("#blink").onclick = () => this.blink();
    $("#auto").onclick = () => this.detect();
    $("#larger").onclick = () => this.fullscreen();
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.stop();
    });
  }
  get map() {
    return this.result?.map || neutral;
  }
  render(pages, row) {
    this.stop();
    this.pages = row.ids.map((i) => pages[i]);
    this.result = row.result;
    this.aligned = null;
    this.step = 0;
    this.automatic = true;
    this.show = true;
    this.pos = [W / 2, H / 2];
    this.make();
    this.detect();
    const single = this.pages.length === 1;
    $("#blink").disabled = single || !row.result;
    $("#auto").disabled = single || !row.result;
  }
  make() {
    const box = $("#spread");
    box.replaceChildren();
    this.flipIndex = 0;
    for (const [i, p] of this.pages.entries()) {
      const e = document.createElement("button");
      e.className = "folio";
      e.setAttribute(
        "aria-label",
        "Page " +
          "AB"[i] +
          ", source " +
          p.slot +
          ". Select a spot or move with arrow keys.",
      );
      e.innerHTML =
        '<span class="pin">' + "AB"[i] + '</span><span class="locator"></span>';
      e.prepend(p.canvas);
      e.addEventListener("click", (ev) => {
        this.show = true;
        if (!ev.detail) {
          this.paint();
          return;
        }
        const rect = e.getBoundingClientRect();
        const x = ((ev.clientX - rect.x) * W) / rect.width,
          y = ((ev.clientY - rect.y) * H) / rect.height;
        const point =
          i && !this.flipped
            ? inverse(this.map).transformPoint({ x, y })
            : { x, y };
        this.point(point.x, point.y);
      });
      e.onkeydown = (ev) => {
        const delta = {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        }[ev.key];
        if (!delta) return;
        ev.preventDefault();
        ev.stopPropagation();
        const s = ev.shiftKey ? 24 : 4;
        this.point(this.pos[0] + delta[0] * s, this.pos[1] + delta[1] * s);
      };
      box.append(e);
    }
    $("#crops").replaceChildren();
    for (const [i, p] of this.pages.entries()) {
      const e = document.createElement("div");
      e.className = "closeup";
      e.innerHTML =
        '<span class="crop-id">' +
        "AB"[i] +
        '</span><canvas aria-label="Detail ' +
        "AB"[i] +
        '"></canvas><span class="ticks"></span>';
      $("#crops").append(e);
    }
    this.fit();
  }
  update(result) {
    this.result = result;
    this.aligned = null;
    if (this.automatic) this.detect();
    else this.paint();
    $("#blink").disabled = !result;
    $("#auto").disabled = !result;
  }
  detect(next = false) {
    const list = this.result?.hot || [];
    this.step = next && list.length ? (this.step + 1) % list.length : 0;
    const pick = list[this.step];
    this.pos = pick ? [pick.x, pick.y] : [W / 2, H / 2];
    this.automatic = true;
    this.show = true;
    this.paint();
    return list.length;
  }
  point(x, y) {
    this.pos = clamp(x, y);
    this.automatic = false;
    this.show = true;
    this.paint();
  }
  fit() {
    if (!this.pages) return;
    const box = $("#spread");
    if (!box.clientWidth || !box.clientHeight) return;
    const space = box.clientWidth < 480 ? 16 : 30;
    const gap = this.flipped ? 0 : space * (this.pages.length - 1);
    const width =
      (box.clientWidth - gap) / (this.flipped ? 1 : this.pages.length);
    const height = box.clientHeight;
    box.style.gap = space + "px";
    for (const [i, e] of all(".folio", box).entries()) {
      e.hidden = this.flipped && i === 1;
      const r = this.pages[i].width / this.pages[i].height;
      e.style.width = Math.floor(Math.min(width, height * r)) + "px";
      e.style.height = Math.floor(Math.min(height, width / r)) + "px";
    }
    this.paint();
  }
  paint() {
    if (!this.pages) return;
    const A = this.pos,
      B = project(this.map, ...A);
    const controls = [A, B];
    const pages = all(".folio", $("#spread"));
    const aWidth = pages[0]?.clientWidth;
    if (!aWidth) return;
    $("#mark").setAttribute("aria-pressed", String(this.show));
    $("#blink").setAttribute("aria-pressed", String(this.flipped));
    const qty = this.result?.hot.length || 0;
    const label =
      this.automatic && qty
        ? "SPOT " + fmt(this.step + 1) + " / " + fmt(qty)
        : this.automatic
          ? "CENTRE"
          : "YOUR SPOT";
    $("#lens-label").textContent = label;
    $("#zoom").textContent = this.mag + "×";
    $("#in").disabled = this.mag === 9;
    $("#out").disabled = this.mag === 2;
    for (const [i, e] of pages.entries()) {
      const spot = $(".locator", e);
      const [x, y] = controls[i];
      spot.hidden =
        !this.show ||
        (this.automatic && (!qty || this.result?.advice === "repeat")) ||
        x < 0 ||
        y < 0 ||
        x > W ||
        y > H;
      spot.style.left = (x / W) * 100 + "%";
      spot.style.top = (y / H) * 100 + "%";
      const parent = all(".closeup", $("#crops"))[i];
      const c = $("canvas", parent),
        src = this.pages[i].canvas;
      if (!parent.clientWidth) continue;
      const ratio = Math.max(devicePixelRatio || 1, 2);
      c.width = Math.round(parent.clientWidth * ratio);
      c.height = Math.round(parent.clientHeight * ratio);
      const g = c.getContext("2d");
      g.fillStyle = "#e8e6de";
      g.fillRect(0, 0, c.width, c.height);
      g.imageSmoothingQuality = "high";
      const outputWidth = aWidth * ratio * this.mag;
      const outputHeight = (outputWidth * src.height) / src.width;
      g.drawImage(
        src,
        c.width / 2 - (x / W) * outputWidth,
        c.height / 2 - (y / H) * outputHeight,
        outputWidth,
        outputHeight,
      );
    }
  }
  zoom(n) {
    this.mag = Math.max(2, Math.min(9, this.mag + n));
    this.paint();
  }
  flip() {
    this.flipIndex = 1 - this.flipIndex;
    const el = $(".folio");
    const canvas = this.flipIndex ? this.aligned : this.pages[0].canvas;
    $("canvas", el).replaceWith(canvas);
    $(".pin", el).textContent = "AB"[this.flipIndex];
    $("#instruction").textContent =
      "Aligned overlay · " + "AB"[this.flipIndex] + "  /  Select Blink to stop";
  }
  blink() {
    if (!this.result || this.pages.length < 2) return false;
    if (this.flipped) {
      this.stop();
      return false;
    }
    this.aligned ??= aligned(...this.pages, this.map);
    this.flipped = true;
    this.flipIndex = 0;
    this.fit();
    this.flip();
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      this.loop = setInterval(() => this.flip(), 1000);
    return true;
  }
  stop() {
    clearInterval(this.loop);
    if (!this.flipped) return;
    this.flipped = false;
    this.flipIndex = 1;
    this.flip();
    this.fit();
    $("#instruction").textContent = "Select a point on a page to move the lens";
  }
  fullscreen() {
    this.stop();
    const el = modal(
      "Compare closely",
      '<div class="fullpages"></div><p class="help">This view shows the rendered pages. Select one for a full-width view.</p>',
      "wide",
    );
    const wrap = $(".fullpages", el);
    const items = [];
    for (const [i, p] of this.pages.entries()) {
      const b = document.createElement("button");
      b.className = "plain full";
      b.setAttribute("aria-label", "Toggle full width of page " + "AB"[i]);
      b.innerHTML =
        "<span>" +
        "AB"[i] +
        " · Page " +
        p.slot +
        " " +
        icon("ZoomIn") +
        "</span>";
      b.append(thumb(p, p.canvas.width));
      b.onclick = () => {
        const only = items.some((n) => n.hidden);
        for (const n of items) n.hidden = !only && b !== n;
        el.scrollTop = 0;
      };
      wrap.append(b);
      items.push(b);
    }
  }
}
