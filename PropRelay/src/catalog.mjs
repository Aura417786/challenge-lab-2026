import {
  $,
  el,
  field,
  button,
  openPanel,
  closePanel,
  icon,
  symbols,
  decideKit,
  text,
  save,
} from "./dom.mjs";
import { vehicles, roles, eras, goals, notes, home } from "./stock.mjs";
import "./travel.css";
import { conflict, payload, trips } from "./planner.mjs";
import { art } from "./art.mjs";
import { palette, floorSVG, placement, pickText } from "./floor.mjs";
import { verifyReceipt } from "./desk.mjs";
const date = (d, long = false) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    year: long ? "numeric" : undefined,
    timeZone: "UTC",
  });
function amountControl(name, value, type = "date") {
  const edit = el("input");
  edit.name = name;
  edit.type = type;
  edit.value = value;
  edit.required = true;
  if (type === "number") {
    edit.min = "0";
    edit.max = "3996";
  }
  return edit;
}
const status = (msg) => text("#toast", msg);
const inventoryName = (i) =>
  ({ house: "House", loft: "Loft", local: "Local" })[i.origin];
function propImage(item) {
  const frame = el("div", undefined, "art " + item.role);
  frame.innerHTML = art(item);
  return frame;
}
export function setupDesk({ desk, link, log, isBusy, onReset }) {
  const qSelectors = { scene: eras, van: vehicles, goal: goals };
  for (const [id, options] of Object.entries(qSelectors)) {
    const select = $("#" + id);
    for (const [key, label] of Object.entries(options))
      select.add(new Option(label.name || label, key));
    select.onchange = () => adjust({ [id]: select.value });
  }
  const broadcast =
    typeof BroadcastChannel !== "undefined"
      ? new BroadcastChannel("prop-relay-local-v1")
      : null;
  let conflicts = false;
  const sync = async () => {
    try {
      await desk.refresh();
      conflicts = false;
    } catch {
      conflicts = true;
      status("Local ledger unavailable. Read-only planning still works.");
      $("#hold").disabled = true;
    }
  };
  if (broadcast)
    broadcast.onmessage = () => {
      sync().then(() => {
        if (
          $("#overlay").open &&
          $("#panelTitle").textContent === "Local holds"
        )
          showLedger();
      });
    };
  function wrote(value) {
    if (!value.ok) {
      status(value.reason);
      return;
    }
    broadcast?.postMessage("changed");
    status(
      value.receipt
        ? "Held locally · " +
            value.receipt +
            ". The next kit excludes those four items."
        : "Released from this browser.",
    );
  }
  function adjust(patch) {
    try {
      desk.adjust(patch);
      status("");
    } catch (e) {
      status(e.message);
      render();
    }
  }
  $("#limit").onchange = (e) => adjust({ cap: e.target.valueAsNumber });
  $("#limit").onkeydown = (e) => {
    if (e.key === "Enter") e.target.blur();
  };
  function pickup() {
    const { stock, q, holds, rev } = desk.view;
    if (!stock.some((x) => x.origin === "loft")) return;
    const { ranges, points } = trips(stock, q, holds);
    const box = openPanel(
      "Is another stop worth it?",
      goals[q.goal] + " / $" + q.cap + " limit",
    );
    const intro = el(
      "p",
      "Count the extra trip once when a kit uses both rooms. Estimate the cost of the detour, including time and fuel. A one-room kit pays nothing extra.",
    );
    const slider = el("input");
    slider.type = "range";
    slider.id = "miles";
    slider.min = 0;
    slider.max = 30;
    slider.step = 1;
    slider.value = q.extra;
    const rate = el("output");
    rate.setAttribute("for", "miles");
    const stage = el("div", undefined, "tripPanel");
    const result = el("div");
    result.setAttribute("role", "status");
    const caps = el("div", undefined, "rates");
    const lbl = el("label", "Extra stop estimate", "stepCost");
    lbl.htmlFor = slider.id;
    lbl.append(rate);
    stage.append(lbl, slider, result);
    const rows = ranges.map(({ start, end, best }) => {
      const b = button(
        "",
        () => {
          slider.value = start;
          update();
        },
        "stopRow",
      );
      b.append(
        el("strong", start === end ? "$" + start : "$" + start + "–$" + end),
        el(
          "span",
          best
            ? best.match +
                "/4 period · " +
                best.stops +
                " room" +
                (best.stops === 1 ? "" : "s")
            : "No feasible kit",
        ),
        el(
          "span",
          best ? "$" + best.base + (best.stops === 2 ? " + trip" : "") : "—",
          "mono",
        ),
      );
      caps.append(b);
      return b;
    });
    const apply = button(
      "Use this estimate",
      () => {
        if (desk.view.rev !== rev) {
          apply.disabled = true;
          result.textContent =
            "The run changed. Close and reopen this comparison.";
          return;
        }
        adjust({ extra: slider.valueAsNumber });
        closePanel();
      },
      "mainBtn",
    );
    function update() {
      const extra = slider.valueAsNumber;
      const best = points[extra];
      rate.textContent = "$" + extra;
      slider.setAttribute("aria-valuetext", extra + " US dollars");
      rows.forEach((b, i) =>
        b.setAttribute(
          "aria-pressed",
          String(extra >= ranges[i].start && extra <= ranges[i].end),
        ),
      );
      result.replaceChildren();
      if (best) {
        const items = best.codes.split(".");
        result.append(
          el(
            "strong",
            "$" + best.cost + " total · " + best.match + "/4 period matches",
          ),
          el(
            "p",
            "$" +
              best.base +
              " hire + $" +
              best.travel +
              " travel · " +
              best.mass +
              " kg",
          ),
          el("div", items.join("  ·  "), "mono"),
        );
      } else
        result.append(
          el("strong", "No complete kit under this cap."),
          el(
            "p",
            "Try a smaller detour estimate or change the run constraints.",
          ),
        );
      apply.textContent = "Apply $" + extra + " estimate";
    }
    slider.oninput = update;
    update();
    box.append(
      intro,
      stage,
      el("h3", "Where the choice changes"),
      caps,
      el(
        "p",
        "Each row groups whole-dollar estimates that yield the same winning kit. Dates, vehicle and locks stay fixed. Applying changes the brief only.",
      ),
      apply,
    );
  }
  $("#trip").onclick = pickup;
  function edit() {
    const { q } = desk.view;
    const form = el("form"),
      box = openPanel("Edit the run", "Planning constraints");
    const grid = el("div", undefined, "formRows"),
      warning = el("p", undefined, "alert");
    warning.setAttribute("role", "alert");
    grid.append(
      field("First day", amountControl("from", q.from)),
      field("Return day", amountControl("to", q.to)),
      field("Fee limit in USD", amountControl("cap", q.cap, "number")),
    );
    form.append(
      el("p", notes[q.scene]),
      grid,
      el(
        "p",
        "The run includes both dates and can span up to fourteen days. Fees apply once per prop. The vehicle floor is an empty rectangle with no stacking.",
      ),
      warning,
    );
    const submit = el("button", "Recalculate", "mainBtn");
    submit.type = "submit";
    form.append(submit);
    form.onsubmit = (e) => {
      e.preventDefault();
      try {
        const { from, to, cap } = Object.fromEntries(new FormData(form));
        desk.adjust({ from, to, cap: Number(cap) });
        closePanel();
        status("");
      } catch (err) {
        warning.textContent = err.message;
      }
    };
    box.append(form);
  }
  $("#dates").onclick = $("#edit").onclick = edit;
  function room(filter = "all") {
    const { stock, q, holds } = desk.view;
    const box = openPanel(
      filter === "all"
        ? "Prop room"
        : "Choose a " + roles[filter].toLowerCase(),
      "Catalog / " + stock.length + " pieces",
      true,
    );
    const filters = el("div", undefined, "filtersRow");
    for (const [k, v] of Object.entries({ all: "All props", ...roles })) {
      const b = button(v, () => room(k), "chip");
      b.setAttribute("aria-pressed", String(k === filter));
      filters.append(b);
    }
    const grid = el("div", undefined, "gallery");
    for (const item of stock.filter(
      (i) => filter === "all" || i.role === filter,
    )) {
      const unavailable = conflict(item, q, holds);
      const locked = q.pins[item.role] === item.id;
      const card = el("article");
      const pic = propImage(item);
      pic.append(el("span", item.id, "sku"));
      const label = el("div", undefined, "icopy");
      label.append(
        el("p", inventoryName(item) + " · " + eras[item.look], "mono"),
        el("h3", item.name),
        el(
          "p",
          "$" +
            item.fee +
            " · " +
            item.kg +
            " kg · " +
            item.w +
            "×" +
            item.d +
            "×" +
            item.h +
            " cm",
        ),
      );
      const action = button(
        locked
          ? "Unlock"
          : unavailable
            ? (unavailable.kind === "held" ? "Held" : "Away") +
              " to " +
              date(unavailable.until)
            : "Lock for run",
        () => {
          desk.pin(item.role, item.id);
          closePanel();
          status("");
        },
        locked ? "mainBtn" : "border",
      );
      action.disabled = !!unavailable && !locked;
      action.setAttribute("aria-label", action.textContent + " · " + item.name);
      label.append(action);
      card.append(pic, label);
      grid.append(card);
    }
    box.append(filters, grid);
    if (filter === "all") {
      const data = el("div", undefined, "controls");
      data.append(
        button("Download import example", () => {
          const sample = home.map((i) => ({
            ...i,
            origin: "local",
            id: String.fromCharCode(i.id.charCodeAt(0) + 8) + i.id.slice(1),
          }));
          save("prop-room.json", sample);
        }),
      );
      const chooser = el("input");
      chooser.type = "file";
      chooser.accept = ".json";
      chooser.hidden = true;
      const warn = el("p", "", "alert");
      chooser.onchange = async () => {
        try {
          const f = chooser.files[0];
          if (!f || f.size > 100000)
            throw Error("Choose a JSON file under 100 KB.");
          const data = JSON.parse(await f.text());
          if (isBusy()) throw Error("Finish the active turn first.");
          desk.replace(data);
          onReset();
          closePanel();
          status(
            "Local catalog loaded for this tab. External model and partner access are unavailable with a private catalog.",
          );
        } catch (e) {
          warn.textContent =
            e instanceof SyntaxError
              ? "Choose a valid catalog file."
              : e.message;
        }
        chooser.value = "";
      };
      data.append(
        button("Use a private catalog", () => chooser.click()),
        chooser,
      );
      box.append(
        el("h3", "Try your own inventory"),
        el(
          "p",
          "Edit the JSON example, keeping its schema and unique item IDs. Import replaces this tab’s selection and clears the conversation. The ledger persists. Keep names public and avoid personal details. See README for the format.",
        ),
        data,
        warn,
      );
    }
  }
  $("#room").onclick = () => room();
  function floorDetails(data, stats) {
    const content = openPanel(
      data.ref ? "Held load " + data.ref : "Floor layout",
      data.from + " — " + data.to,
      true,
    );
    const drawing = el("div", undefined, "drawing");
    drawing.innerHTML = floorSVG(data);
    const grid = el("div", undefined, "layoutGrid");
    const list = el("div", undefined, "coordinateList");
    for (const i of data.items) {
      const t = placement(data, i);
      const p = el("div");
      p.append(
        el("strong", i.id + " · " + i.name),
        el(
          "p",
          t.fromCab +
            " cm from cab, " +
            t.fromSide +
            " cm from top. Turn " +
            t.turn +
            ". Footprint " +
            t.w +
            " × " +
            t.d +
            " cm.",
        ),
      );
      list.append(p);
    }
    grid.append(drawing, list);
    content.append(grid);
    if (stats) {
      content.append(el("h3", "Why this layout?"));
      content.append(
        el(
          "p",
          stats.checked +
            " available combinations. The first reason to reject a kit is counted once.",
        ),
      );
      const breakdown = el("div", undefined, "tallies");
      for (const [k, name] of Object.entries({
        height: "Height",
        payload: "Weight",
        area: "Floor area",
        shape: "Shape",
        budget: "Fee cap",
        feasible: "Fit",
      })) {
        const b = el("div");
        b.append(el("strong", stats[k]), el("span", name));
        breakdown.append(b);
      }
      content.append(
        breakdown,
        el(
          "p",
          "Period match prioritizes the era, then fee, pickup count and mass. Lowest fee minimizes cost first. Lightest load prioritizes mass. Each search tests the four roles together.",
        ),
      );
    }
    content.append(
      el(
        "p",
        "Top-down, with no stacking. Allow real-world margins before any trip. Door openings, loading order, obstructions, load securing and vehicle limits need a separate physical check.",
      ),
    );
    const saveRow = el("div", undefined, "controls");
    saveRow.append(
      button(
        "Save pick list",
        () => save("pick-list.txt", pickText(data)),
        "mainBtn",
      ),
      button("Download placement JSON", () => save("placement.json", data)),
    );
    content.append(saveRow);
  }
  async function showLedger() {
    await sync();
    const { holds, unknown } = desk.view;
    const box = openPanel("Local holds", "This browser profile only");
    box.append(
      el(
        "p",
        unknown || conflicts
          ? "Storage is unavailable or a record is inconsistent. Inspect your original receipts."
          : holds.length
            ? "These run dates block a second local request. Select a receipt to inspect its layout."
            : "No saved kits here. Holds do not contact a supplier.",
      ),
    );
    for (const r of holds
      .slice()
      .sort((a, b) => b.when.localeCompare(a.when))) {
      const line = el("article", undefined, "record");
      line.append(
        el("p", r.ref + " · $" + r.cost, "mono"),
        el(
          "h3",
          eras[r.scene] + " · " + date(r.from) + " – " + date(r.to, true),
        ),
        el("p", r.items.map((x) => x.id + " " + x.name).join(" · ")),
      );
      const actions = el("div", undefined, "controls");
      actions.append(
        button("View load", () => floorDetails(r)),
        button("Receipt", () => save(r.ref + ".json", r)),
        button(
          "Release",
          async () => {
            const v = await desk.release(r.ref, (card) =>
              decideKit(card, null, true),
            );
            wrote(v);
            log(v.status, "Release " + r.ref);
            await showLedger();
          },
          "link",
        ),
      );
      line.append(actions);
      box.append(line);
    }
    const verify = el("input");
    verify.type = "file";
    verify.hidden = true;
    verify.accept = ".json";
    const result = el("p");
    result.setAttribute("role", "status");
    verify.onchange = async () => {
      try {
        const f = verify.files[0];
        if (
          !f ||
          f.size > 48000 ||
          !(await verifyReceipt(JSON.parse(await f.text())))
        )
          throw Error();
        result.textContent =
          "The digest and layout are internally consistent. This does not authenticate an owner or a live booking.";
      } catch {
        result.textContent =
          "The receipt is invalid or the dimensions have changed.";
      }
      verify.value = "";
    };
    box.append(
      verify,
      button("Check a receipt file", () => verify.click()),
      result,
    );
  }
  $("#ledger").onclick = showLedger;
  $("#reset").onclick = () => {
    desk.reset();
    onReset();
    status("Sample reset. Existing holds remain in the ledger.");
  };
  $("#join").onclick = link;
  $("#hold").onclick = async () => {
    if (isBusy() || conflicts) return;
    const v = await desk.propose(decideKit);
    log(v.status, "Hold this kit · " + (v.receipt || v.reason));
    wrote(v);
  };
  function render() {
    const { stock, q, holds, plan, unknown } = desk.view;
    const attached = stock.some((s) => s.origin === "loft");
    const own = stock[0].origin === "local";
    const vehicle = vehicles[q.van];
    $("#trip").hidden = !attached;
    $("#trip").disabled = isBusy();
    const due =
      plan.ok && plan.best.stops === 1
        ? " · one room, waived"
        : plan.ok && plan.best.travel
          ? " · included"
          : "";
    $("#trip").replaceChildren(
      el("span", "2nd stop · $" + q.extra + due),
      el("span", "Compare pickup costs ↗"),
    );
    text("#stockCount", stock.length);
    text("#holdCount", holds.length);
    text(
      "#label",
      own
        ? "LOCAL PRODUCTION"
        : attached
          ? "DEMO / TWO ROOMS"
          : "DEMO PRODUCTION",
    );
    text("#title", eras[q.scene]);
    text("#run", date(q.from) + " – " + date(q.to, true));
    for (const key of Object.keys(qSelectors)) $("#" + key).value = q[key];
    $("#limit").value = q.cap;
    $("#join").replaceChildren(
      icon(attached ? "link-2-off" : "link-2"),
      el("span", attached ? "Unlink Loft" : "Link Lantern Loft"),
    );
    $("#join").classList.toggle("joined", attached);
    $("#join").disabled = own || isBusy();
    $("#reset").disabled = isBusy();
    $("#proposal").hidden = $("#packing").hidden = !plan.ok;
    $("#noMatch").hidden = plan.ok;
    $("#hold").disabled = !!(unknown || conflicts || isBusy());
    text(
      "#local",
      own
        ? "Private catalog · Browser only."
        : "Sample inventory · Holds stay on this device.",
    );
    if (unknown) status("Outcome unknown. Open Holds before trying again.");
    if (plan.ok) {
      const best = plan.best;
      $("#picks").replaceChildren(
        ...best.items.map((item, index) => {
          const card = button("", () => room(item.role), "prop");
          const locked = q.pins[item.role] === item.id;
          const photo = propImage(item);
          photo.append(el("span", item.id, "sku"));
          if (locked) {
            const tag = el("span", undefined, "pin");
            tag.append(icon("lock-keyhole"));
            photo.append(tag);
          }
          const desc = el("div", undefined, "data");
          const mini = el("div", undefined, "short");
          mini.append(
            el("span", inventoryName(item) + " · " + item.kg + " kg"),
            el("strong", "$" + item.fee),
          );
          desc.append(el("div", item.name, "itemName"), mini);
          card.append(photo, desc);
          card.setAttribute(
            "aria-description",
            (locked ? "Locked. " : "") +
              "Choose a " +
              roles[item.role].toLowerCase(),
          );
          const highlight = (on) => {
            for (const g of document.querySelectorAll("#plan .crate"))
              g.classList.toggle("dim", on && g.dataset.code !== item.id);
          };
          card.onmouseenter = card.onfocus = () => highlight(true);
          card.onmouseleave = card.onblur = () => highlight(false);
          return card;
        }),
      );
      text("#bill", "$" + best.cost);
      text("#balance", "$" + (q.cap - best.cost) + " under limit");
      text("#period", best.match + "/4 period matches");
      const data = payload(best, q);
      $("#plan").innerHTML = floorSVG(data);
      text("#orientation", "· " + vehicle.w + " × " + vehicle.d + " cm");
      text("#proofHeading", vehicle.name + " fit");
      text(
        "#proof",
        plan.stats.feasible +
          " of " +
          plan.stats.checked +
          " kits fit. " +
          (best.stops === 1 ? "One pickup room." : "Two pickup rooms."),
      );
      const fraction = best.area / (vehicle.w * vehicle.d);
      text("#weight", best.mass + " / " + vehicle.kg + " kg");
      text("#area", Math.round(fraction * 100) + "% of floor");
      $(".bar div").style.width = 100 * fraction + "%";
      $("#details").onclick = () => floorDetails(data, plan.stats);
      $("#sheet").onclick = () => save("prop-pick-list.txt", pickText(data));
    } else {
      $("#picks").replaceChildren();
      $("#plan").replaceChildren();
      const copy =
        plan.reason === "budget"
          ? [
              "The run is $" + (plan.floor - q.cap) + " over.",
              "The cheapest kit that fits costs $" +
                plan.floor +
                ". Your limit is $" +
                q.cap +
                ".",
            ]
          : plan.reason === "availability"
            ? [
                "No complete kit.",
                "No available choice for " +
                  plan.empty.map((k) => roles[k]).join(", ") +
                  ". Check locked items or adjust the dates.",
              ]
            : [
                "The cases don’t fit.",
                "The available combinations exceed a size, shape or payload limit. Try a larger floor or different items.",
              ];
      text("#problem", copy[0]);
      text("#explain", copy[1]);
      const options = desk
        .choices()
        .map((c) => button(c.title, () => adjust(c.patch)));
      if (!attached && !own)
        options.push(button("Ask Lantern Loft", link, "mainBtn"));
      options.push(button("See stock", () => room()));
      $("#fixes").replaceChildren(...options);
    }
    symbols();
  }
  return { render, sync, wrote, adjust, showLedger };
}
