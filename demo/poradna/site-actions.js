// Second Opinion Repair Advice (demo): repair_costs for its agents on its own page ([AW] §3.1,
// read only, fixed table). On this site's own page it is a local action; when a card host
// loads this network as a peer, the same action is shared read-only through
// bridge/action-bridge.html, run on this origin in a hidden frame ([AW] §3.2).
const inBridge = location.pathname.includes("/bridge/");
const COSTS = [
  [/touch|screen|display|digiti/i, "screen and digitizer replacement: 120 to 160 USD in a typical shop, parts and labour"],
  [/battery|charg/i, "battery replacement: 50 to 80 USD, parts and labour"],
];
/** The fault to price: from a Handoff Card only its fault lines (never what was tried or the device), else the whole text. */
export function faultOf(text) {
  const t = String(text || "");
  return t.includes("[Handoff Card ") ? [...t.matchAll(/\nfault: ((?:[^\n]|\n {2})*)/g)].map(m => m[1]).join("\n") : t;
}
export function registerActions(actions) {
  actions.register({
    name: "repair_costs",
    description: "Typical repair cost ranges for a phone fault, from this site's own table.",
    effect: "read",
    availability: inBridge ? "bridge" : "local-only",
    callerOrigins: inBridge ? ["*"] : [],
    inputSchema: { type: "object", properties: { fault: { type: "string", maxLength: 4000 } }, required: ["fault"], additionalProperties: false },
    execute: async args => {
      const hit = COSTS.find(([re]) => re.test(faultOf(args.fault)));
      return { summary: hit ? hit[1] : "no typical range for this fault; a diagnosis comes first" };
    },
  });
}
