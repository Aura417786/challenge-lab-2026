import { art } from "./art.mjs";
import { loft } from "./loft.mjs";
import "./loft.css";
const grid = document.querySelector("#list");
for (const item of loft) {
  const e = document.createElement("article");
  e.innerHTML = art(item);
  const caption = document.createElement("div");
  const tag = document.createElement("p");
  tag.textContent =
    item.id + " / " + item.role.toUpperCase() + " · $" + item.fee;
  const title = document.createElement("h2");
  title.textContent = item.name;
  const info = document.createElement("p");
  info.textContent =
    [item.w, item.d, item.h].join(" × ") + " cm · " + item.kg + " kg";
  const note = document.createElement("span");
  note.textContent = item.off.length
    ? "Away " + item.off.map((r) => r.join(" to ")).join(", ")
    : "No blackout dates";
  caption.append(tag, title, info, note);
  e.append(caption);
  grid.append(e);
}
