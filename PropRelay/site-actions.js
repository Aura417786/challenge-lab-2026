import { actionDefs } from "./src/publication.mjs";
import { validateArgs } from "./src/protocol.mjs";
// Only handlers explicitly registered by this page can run.
// A third-party network never receives this catalog or a reference to the desk.
let bound;
export function connectDesk(desk, decide) {
  bound = { desk, decide };
}
export function registerActions(actions, bindings = bound) {
  if (!bindings)
    throw Error("Attach this page’s local desk before registering actions.");
  const { desk, decide } = bindings;
  for (const def of actionDefs) {
    actions.register({
      ...def,
      async execute(values, context = {}) {
        try {
          const args = validateArgs(def.inputSchema, values);
          switch (def.name) {
            case "get_plan":
              return desk.preview();
            case "compare_run":
              return desk.preview(args);
            case "list_props":
              return { ok: true, items: desk.available(args.role) };
            case "hold_current":
              return await desk.propose(
                (card) => decide(card, context.signal),
                context,
              );
          }
        } catch (e) {
          return { ok: false, status: "failed", reason: e.message };
        }
      },
    });
  }
}
export function catalog(desk, decide) {
  const records = new Map();
  registerActions(
    {
      register(d) {
        records.set("website_" + d.name, d);
      },
    },
    { desk, decide },
  );
  return records;
}
