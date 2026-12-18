import { button, el, openPanel } from "./dom.mjs";
import { examine } from "./postmortem.mjs";
import { art } from "./art.mjs";
import { roles } from "./stock.mjs";
import "./replay.css";

export function replay() {
  const box = openPanel(
    "Can a phone replace a lamp?",
    "Model replay / archived evidence",
    true,
  );
  const panel = el("div", undefined, "caseReplay");
  panel.append(
    el(
      "p",
      "Qwen3.5-4B priced the kit correctly, then proposed two swaps. Check the math for this 1934 set. It needs a seat, lamp, telephone and luggage.",
    ),
  );
  const switcher = el("div", undefined, "caseOptions");
  switcher.setAttribute("role", "group");
  switcher.setAttribute("aria-label", "Choose a recorded proposal");
  const choices = [
    ["B-01", "Original kit"],
    ["F-01", "Try the copper lamp"],
    ["G-02", "Try the second phone"],
  ];
  const items = el("div", undefined, "caseItems");
  const audit = el("div", undefined, "caseAudit");
  audit.setAttribute("aria-live", "polite");
  audit.setAttribute("aria-atomic", "true");
  const buttons = choices.map(([id, label]) =>
    button(label, () => draw(id), "casePick"),
  );
  function draw(code) {
    const { kit, claim, total, matches, missing } = examine(code);
    const valid = missing.length === 0;
    const eq = claim === total;
    buttons.forEach((b, i) =>
      b.setAttribute("aria-pressed", choices[i][0] === code ? "true" : "false"),
    );
    items.replaceChildren();
    kit.forEach((x, i) => {
      const li = el("div", undefined, "caseProp");
      const img = el("div");
      img.innerHTML = art(x);
      if (i === 1) li.classList.add("tested");
      li.append(
        img,
        el("b", roles[x.role]),
        el("span", x.id + " · $" + x.fee, "mono"),
      );
      items.append(li);
    });
    const findings = el("div", undefined, "caseCheck");
    for (const [caption, label] of [
      ["Model claimed", "$" + claim],
      ["Item sum", "$" + total],
      ["Coverage", valid ? "4 roles" : "No lamp"],
    ]) {
      const cell = el("div");
      cell.append(el("span", caption), el("b", label));
      findings.append(cell);
    }
    const math = kit.map((x) => "$" + x.fee).join(" + ") + " = $" + total;
    const verdict = !valid
      ? "Reject. The set has two telephones and no light. It fails the brief at any price."
      : !eq
        ? "The lamp fits, but the proposed price is $" +
          (claim - total) +
          " too high. It also loses one period match."
        : "The original set is within the $50 cap and matches all four period cues.";
    audit.classList.toggle("diff", !eq);
    audit.replaceChildren(
      findings,
      el("div", math, "mono equate"),
      el("strong", verdict),
    );
    if (valid)
      audit.append(el("span", matches + " of 4 period matches.", "detail"));
  }
  switcher.append(...buttons);
  panel.append(
    switcher,
    items,
    audit,
    el(
      "p",
      "This reconstruction uses six recorded stock rows from the pilot. It never contacts the other room or changes your desk. Live answers now show checked records.",
      "caseFoot",
    ),
  );
  box.append(panel);
  draw("G-02");
  buttons[2].focus({ preventScroll: true });
}
