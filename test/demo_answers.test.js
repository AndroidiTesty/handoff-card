// The demo desks speak only about the card lines they were given: every combination of ticked
// lines, on four cards, two of them with a "screen" or a "battery" among the steps tried, one
// that has nothing to do with a phone. Runs the published scripts and site actions themselves.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { scriptedCompletion } from "../host/runtime/llm.js";
import { composePeerRequest } from "../src/consent.js";

globalThis.location ??= { pathname: "/" };
const read = p => readFile(new URL(`../demo/${p}`, import.meta.url), "utf8");
const actionsOf = async p => { const m = {}; await (await import(`../demo/${p}/site-actions.js`)).registerActions({ register: a => { m[a.name] = a; } }); return m; };

const CARDS = {
  touch: { device: "Acme Phone 7", fault: "Touch does not respond in the bottom third of the screen.", tried: "Restart; safe mode; screen protector removed.", goal: "Repair if it costs less than a new phone." },
  battery: { device: "Acme Phone 7", fault: "The battery is empty after one hour.", tried: "Restart; safe mode; screen protector removed.", goal: "Repair if it costs less than a new phone." },
  cracked: { device: "Acme Phone 6", fault: "The display is cracked.", tried: "A new battery and another charger.", goal: "Sell it afterwards." },
  drums: { device: "Drum kit", fault: "The pedal squeaks.", tried: "Oil on every joint; checked the touch pad and its screen.", goal: "Ready for the concert on Friday." },
};
const subsets = fields => Array.from({ length: 2 ** fields.length - 1 }, (_, i) => fields.filter((_, k) => (i + 1) >> k & 1));
const words = s => new Set(String(s).toLowerCase().match(/[a-z]{4,}/g) || []);
// Words that say something about a line, and the desks' own fixed vocabulary.
const TRIED = /\b(already|tried|outlasted|skip\w*)\b/i;
const KIND = { touch: /touch/i, screen: /touch|screen|display|digiti/i, digitizer: /touch|screen|display|digiti/i, display: /display|screen/i, battery: /battery|charg/i };
const OWN = words("second opinion repair advice demo typical cost costs shop parts labour worth usually fixes fixed diagnosis next before line lines fault card share from phone");

/** Everything in `answer` that points to a line of `card` outside `shared`. */
function unsent(answer, card, shared) {
  const given = shared.map(f => card[f]).join(" ");
  const bad = [];
  if (!shared.includes("tried") && TRIED.test(answer)) bad.push("says something was tried");
  for (const [w, re] of Object.entries(KIND)) if (new RegExp(w, "i").test(answer) && !(shared.includes("fault") && re.test(card.fault))) bad.push(`names a ${w}`);
  const said = words(answer), ok = words(given);
  for (const f of Object.keys(card)) if (!shared.includes(f)) for (const w of words(card[f])) if (said.has(w) && !ok.has(w) && !OWN.has(w) && !(w in KIND)) bad.push(`${f}: ${w}`);
  return bad;
}

async function adviceDesk() {
  const net = JSON.parse(await read("poradna/repair_advice.network.json"));
  const costs = (await actionsOf("poradna")).repair_costs;
  const run = async (agent, request) => { // the front agent and triage, as the runtime runs them
    const def = net.tools.find(t => t.name === agent);
    const tools = def.tools.filter(t => !t.includes("://")).map(name => ({ type: "function", function: { name } }));
    const messages = [{ role: "user", content: request }];
    for (;;) {
      const r = scriptedCompletion(def["x-scripted"], messages, tools);
      if (!r.toolCalls.length) return r.content;
      const { name, arguments: args } = r.toolCalls[0].function;
      const content = name === "triage" ? await run("triage", JSON.parse(args).request) : JSON.stringify({ result: await costs.execute(JSON.parse(args)) });
      messages.push({ role: "assistant", tool_calls: r.toolCalls }, { role: "tool", name, content });
    }
  };
  return run;
}
const ask = (card, shared) => composePeerRequest({ request: "req_1", purpose: "Advise whether a phone repair is worth it", rows: shared.map(field => ({ field, text: card[field] })) });

test("Second Opinion: no combination of ticked lines gives an answer about a line it did not get", async () => {
  const run = await adviceDesk(), bad = [];
  for (const [name, card] of Object.entries(CARDS)) for (const shared of subsets(Object.keys(card))) {
    const a = await run("repair_advice", ask(card, shared));
    const found = unsent(a, card, shared);
    if (found.length) bad.push(`${name}, only ${shared.join(" + ")}: ${found.join(", ")} | ${a}`);
    if (!shared.includes("fault") && !/need the fault line/.test(a)) bad.push(`${name}, only ${shared.join(" + ")}: does not ask for the fault | ${a}`);
  }
  assert.deepEqual(bad, []);
});

test("Second Opinion: the answer to fault and tried keeps its words; a battery gets a battery answer", async () => {
  const run = await adviceDesk();
  assert.equal(await run("repair_advice", ask(CARDS.touch, ["fault", "tried"])), "Second Opinion Repair Advice (demo): The touch fault outlasted the steps already tried, so it is most likely the digitizer, and a screen and digitizer replacement usually fixes it: a repair is worth it. Typical cost: screen and digitizer replacement: 120 to 160 USD in a typical shop, parts and labour.");
  assert.match(await run("repair_advice", ask(CARDS.battery, ["fault", "tried"])), /battery fault.*battery replacement: 50 to 80 USD/);
  const own = await run("repair_advice", "Is a phone whose touch screen stopped working worth repairing?");
  assert.match(own, /touch fault.*120 to 160 USD/); assert.doesNotMatch(own, TRIED);
});

/** The answer a demo page's own code (site.js) shows for the rows it received. */
async function pageAnswer(files, rows) {
  const el = {}, on = {};
  const node = () => ({ textContent: "", hidden: true, disabled: false, replaceChildren() {}, append() {}, addEventListener() {} });
  const document = { getElementById: id => (el[id] ??= node()), createElement: node, addEventListener: (k, f) => { on[k] = f; } };
  const ctx = vm.createContext({ document, window: {} });
  for (const f of files) vm.runInContext(await read(f), ctx);
  on["handoffcard:rows"]({ detail: { status: "ok", request: "req_1", rows } });
  return el.answer.textContent;
}

test("Quickfix Repair and Parts Desk: the page and the agents' booking judge by the lines they got, the job by the fault alone", async () => {
  const { jobFor } = await import("../demo/servis/site-actions.js");
  const JOB = { touch: /Screen and digitizer/, battery: /Battery/, cracked: /Screen and digitizer/, drums: /Diagnosis/ };
  for (const [name, card] of Object.entries(CARDS)) {
    for (const shared of subsets(["device", "fault", "tried"])) {
      const rows = shared.map(field => ({ field, text: card[field] })), what = `${name}, only ${shared.join(" + ")}`;
      const want = shared.includes("fault") ? JOB[name] : /Diagnosis/;
      const page = await pageAnswer(["servis/site.js"], rows);
      assert.match(page, want, what);
      if (!shared.includes("tried")) assert.doesNotMatch(page, TRIED, what);
      if (!shared.includes("device")) assert.ok(!page.includes(card.device), what);
      assert.match(jobFor("Book a technician, first free slot. Case lines from the visitor's card: " + rows.map(r => `${r.field}: ${r.text}`).join("; ")).job, want, what);
      assert.match(jobFor("Case: " + JSON.stringify(rows)).job, want, what + " (JSON)");
    }
    const parts = await pageAnswer(["dily/catalog.js", "dily/site.js"], [{ field: "device", text: card.device }]);
    assert.ok(name === "drums" ? /no parts listed/.test(parts) : parts.includes(card.device), parts);
  }
  assert.equal(jobFor("My touch screen is dead").job, "Screen and digitizer replacement");
});

test("The case assistant does not say that the desk answered when nothing was shared or it was not contacted", async () => {
  const net = JSON.parse(await readFile(new URL("../host/case.network.json", import.meta.url), "utf8"));
  const say = content => scriptedCompletion(net.tools[0]["x-scripted"], [{ role: "user", content: "x" }, { role: "assistant", tool_calls: ["card_keeper", "repair_advice"].map(name => ({ function: { name } })) }, { role: "tool", name: "repair_advice", content }], []).content;
  assert.equal(say("The holder shared no card lines with https://p.example; nothing was sent. Continue without it."), "You shared nothing, so the repair advice desk was not asked.");
  for (const x of ["The user declined to contact https://p.example. Proceed without it and note that to the user.", "Nothing was sent to https://p.example: its Handoff Card request is invalid.", "Error from tool 'repair_advice': network"]) assert.doesNotMatch(say(x), /desk answered/);
  assert.match(say("A repair is worth it."), /^The repair advice desk answered \(its claim, not a fact\): A repair is worth it\.$/);
});
