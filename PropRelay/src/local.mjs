import model from "./intent.json" with { type: "json" };
import { classify } from "./features.mjs";
import { goals, vehicles, roles } from "./stock.mjs";

const reply = (content) => ({ role: "assistant", content });
export const help =
  "I can inspect this plan, compare fees or weight, list props, check Lantern Loft, or propose a local hold. Try “What fits for $50?”";
function tool(tools, name, args = {}) {
  if (!tools.some((t) => t.function.name === name))
    return reply("That capability is unavailable on this network.");
  return {
    role: "assistant",
    content: null,
    tool_calls: [
      {
        id: "r_" + crypto.randomUUID(),
        type: "function",
        function: { name, arguments: JSON.stringify(args) },
      },
    ],
  };
}
export function route(input) {
  const s = input.toLowerCase().replaceAll("’", "'").trim();
  const { intent } = classify(s, model);
  const refuse =
    /\b(?:don'?t|do not|never|stop|cancel|remove|discard|forget|delete|refund|charge (?:my|the)|email|send|pay |purchase|order a|buy |reserve a (?:hotel|flight)|hotel|taxi|flight|call a|what is the weather|who built)\b/.test(
      s,
    );
  if (refuse || /\b(?:help|how to use)\b/.test(s)) return { kind: "other" };
  const capText = s.match(
    /(?:\$|budget (?:is |of )?|up to |under |at most |no more than |less than )\s*(\d{1,4})(?:\b|$)/,
  );
  const cap = capText
    ? Number(capText[1]) - Number(/\b(?:under|less than)\b/.test(s))
    : undefined;
  if (cap !== undefined && (cap < 0 || cap > 3996 || /\d\.\d/.test(s)))
    return { kind: "other" };
  const otherRoom =
    /\b(?:loft|lantern|other (?:stage|company|room|prop|theat\w+)|partner|second (?:room|source|library|catalog)|both (?:rooms|sources|prop|libraries|theat\w+)|neighbor\w*|next door)\b/;
  if (otherRoom.test(s) && !/\bwithout\b/.test(s)) return { kind: "partner" };
  const changes = { ...(cap === undefined ? {} : { cap }) };
  if (/\b(?:hand )?cart\b/.test(s)) changes.van = "cart";
  if (/\bhatch(?:back)?\b/.test(s)) changes.van = "hatch";
  if (/\bstudio van\b/.test(s)) changes.van = "van";
  if (
    /\b(?:heavy|kg|lighter|kilograms?|lightest|least weight|mass matters)\b/.test(
      s,
    ) ||
    intent === "light"
  )
    changes.goal = "light";
  else if (
    /\b(?:cheapest|least costly|less expensive|cheaper|lower the fee|drop our cost)\b/.test(
      s,
    ) ||
    (intent === "cheap" && !/price of (?:this|the current)/.test(s))
  )
    changes.goal = "cost";
  else if (/\b(?:best match|period|era)\b/.test(s)) changes.goal = "style";
  const hold =
    /^(?:(?:please|could you|can you|go ahead and)\s+)?(?:(?:hold|book|reserve)\b.{0,40}|(?:make|create|place|save|put|keep)\b.{0,35}(?:hold|reservation))[\s.!?]*$/;
  if (
    intent === "hold" &&
    hold.test(s) &&
    !Object.keys(changes).length &&
    !/\b(?:real|not|instead|external|different|if|tomorrow|today|after|without|unless|week|all dates|how)\b/.test(
      s,
    ) &&
    !/\d/.test(s)
  )
    return { kind: "hold" };
  if (Object.keys(changes).length) return { kind: "preview", args: changes };
  if (intent === "stock") {
    const matches = [
      ["seat", /\b(?:seats?|chairs?|stools?)\b/],
      ["light", /\b(?:lamps?|lights?)\b/],
      ["phone", /\b(?:phones?|telephones?)\b/],
      ["case", /\b(?:suitcases?|luggage|cases?)\b/],
    ].filter(([, re]) => re.test(s));
    return {
      kind: "stock",
      args: matches.length === 1 ? { role: matches[0][0] } : {},
    };
  }
  if (intent === "plan" || /price of (?:this|the current)/.test(s))
    return { kind: "plan" };
  return { kind: "other" };
}
export function describe(v) {
  if (v.status === "denied") return "You declined the hold. No kit was saved.";
  if (v.receipt)
    return (
      "Local hold " +
      v.receipt +
      " for " +
      v.ids.join(", ") +
      " at $" +
      v.cost +
      " (" +
      v.from +
      " to " +
      v.to +
      "). The ledger is on this browser only."
    );
  if (v.reason === "budget")
    return (
      "No kit fits the $" +
      v.run.cap +
      " limit. The lowest feasible fee is $" +
      v.floor +
      " with the current dates, locks and vehicle."
    );
  if (v.reason === "availability")
    return (
      "No available item for " +
      v.empty.join(", ") +
      ". Change the dates or unlock a prop."
    );
  if (v.reason === "vehicle")
    return "No layout fits this vehicle. Try a larger floor or remove a lock.";
  if (v.reason) return v.reason;
  if (v.stock) return "Read " + v.stock.length + " checked partner props.";
  if (v.items && !v.run) {
    const available = v.items.filter((i) => !i.unavailable);
    return (
      available.length +
      " of " +
      v.items.length +
      " available. " +
      available
        .slice(0, 6)
        .map((x) => x.id + " " + x.name + " $" + x.fee)
        .join(" · ") +
      (available.length > 6 ? " · See the catalog for the rest." : "")
    );
  }
  if (v.run && v.ok) {
    return (
      (v.temporary ? "Preview only. " : "") +
      goals[v.run.goal] +
      " in the " +
      vehicles[v.run.van].name.toLowerCase() +
      ". $" +
      v.cost +
      " for " +
      v.mass +
      " kg at a $" +
      v.run.cap +
      " cap. " +
      (v.travel ? "Includes $" + v.travel + " for a second stop. " : "") +
      v.match +
      " of 4 period matches. " +
      v.items
        .map((i) => roles[i.role] + " " + i.id + " $" + i.fee)
        .join(" · ") +
      ". " +
      v.stats.feasible +
      " of " +
      v.stats.checked +
      " combinations work." +
      (v.temporary ? " Apply the change on the desk to use it." : "")
    );
  }
  return v.answer || help;
}
// A local intent classifier and a bounded tool policy. Only the optional BYOK adapter is an LLM.
export async function local({ agent, messages, tools }) {
  const last = messages.at(-1);
  const ask = (str) => tool(tools, str.name, str.args);
  if (last.role === "tool") {
    const value = JSON.parse(last.content);
    if (value.agent === "loft_keeper") return ask({ name: "website_get_plan" });
    return reply(describe(value));
  }
  if (agent === "loft_keeper") return tool(tools, "list_stock");
  const chosen = route(last.content);
  if (agent === "packing_desk")
    return chosen.kind === "stock"
      ? tool(tools, "website_list_props", chosen.args)
      : tool(tools, "website_compare_run", chosen.args || {});
  if (chosen.kind === "partner")
    return tool(tools, "loft_inventory", {
      request: "Read the public prop catalog.",
    });
  if (chosen.kind === "hold") return tool(tools, "website_hold_current");
  if (["preview", "stock"].includes(chosen.kind))
    return tool(tools, "packing_desk", { request: last.content });
  if (chosen.kind === "plan") return tool(tools, "website_get_plan");
  return reply(help);
}
