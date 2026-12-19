// Parts Desk (demo): read_catalog for its agents ([AW] §3.1 local site action, read only).
// The answer comes from the fixed table in catalog.js, not from a model. When another site
// loads this network as a peer, read_catalog is shared read-only through
// bridge/action-bridge.html, run on this origin in a hidden frame ([AW] §3.2).
const inBridge = location.pathname.includes("/bridge/");
export async function registerActions(actions) {
  if (!window.PartsCatalog) await import(new URL("./catalog.js", import.meta.url).href);
  actions.register({
    name: "read_catalog",
    description: "Look up parts for a device in the Parts Desk catalogue: part, SKU, price and stock.",
    effect: "read",
    availability: inBridge ? "bridge" : "local-only",
    callerOrigins: inBridge ? ["*"] : [],
    inputSchema: { type: "object", properties: { device: { type: "string", maxLength: 2000 } }, required: ["device"], additionalProperties: false },
    execute: async args => window.PartsCatalog.lookup(args.device),
  });
  if (inBridge) return;
  const add = () => window.HandoffCard && window.HandoffCard.registerActions(actions);
  if (window.HandoffCard) add();
  else document.addEventListener("handoffcard:ready", add, { once: true });
}
