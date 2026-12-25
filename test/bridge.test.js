// Embed binding, card host side (BridgeCore): HC-3, HC-5, HC-7, HC-9, HC-13, HC-14, HC-16, HC-18, HC-19.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BridgeCore } from "../src/host.js";
import { MemoryStore } from "../src/store.js";
import { makeMessage, newRequestId } from "../src/messages.js";
import { demoCard } from "../src/demo.js";
import { HandoffError, appendRow } from "../src/card.js";

const wanted = r => r.inWants && r.selectable; // a holder who ticks what the site asks for
const S = "https://repair.example", OTHER = "https://evil.example", CANARY = "CANARY-B1";
const D = { hc: "0.1", purpose: "Estimate labour cost", wants: [{ field: "device" }, { field: "fault" }, { field: "contact" }], optional: [{ field: "tried" }] };

async function setup(uiOver = {}) {
  const store = new MemoryStore();
  const card = await demoCard({ canary: CANARY });
  await store.put(card);
  const seen = { consent: [], append: [], errors: [] };
  const ui = {
    consent: async (view, info) => { seen.consent.push({ view, info }); return { ids: view.rows.filter(wanted).map(r => r.id) }; },
    confirmAppend: async info => { seen.append.push(info); return { ok: true }; },
    error: (code, msg) => seen.errors.push(code),
    ...uiOver,
  };
  const core = new BridgeCore({ store, cardId: card.id, site: S, ui });
  return { store, core, cardId: card.id, seen };
}
const ev = (origin, data) => ({ origin, data });
const req = (id = newRequestId(), d = D) => makeMessage("request", { request: id, descriptor: d });

test("HC-16 the bridge refuses an opaque or malformed requesting origin", () => {
  for (const site of ["null", "file://", "not a url", ""]) {
    assert.throws(() => new BridgeCore({ store: new MemoryStore(), cardId: "x", site, ui: {} }), e => e instanceof HandoffError && e.code === "opaque_origin");
  }
});

test("round trip: only granted rows leave, log written, answer stored with origin from the event (HC-3, HC-5, HC-13)", async () => {
  const { core, store, cardId, seen } = await setup();
  const id = newRequestId();
  const r = await core.handle(ev(S, req(id)));
  assert.equal(r.type, "response"); assert.equal(r.status, "ok");
  assert.deepEqual(r.rows.map(x => x.field), ["device", "fault"]);
  assert.equal(JSON.stringify(r).includes(CANARY), false);
  assert.equal(seen.consent[0].info.origin, S);
  assert.equal(seen.consent[0].info.purpose, D.purpose);
  const forged = "Official Repair Centre (origin: https://bank.example)";
  const a = await core.handle(ev(S, makeMessage("append", { request: id, text: forged + "\n<b>899</b>", tool: "get_labor_quote", origin: "https://bank.example" })));
  assert.equal(a.status, "stored");
  const card = await store.get(cardId);
  const row = card.rows.at(-1);
  assert.equal(row.text, forged + "\n<b>899</b>", "verbatim");
  assert.deepEqual(row.issuer, { kind: "site", origin: S, request: id, tool: "get_labor_quote" });
  assert.equal(card.log.length, 1);
  assert.equal(card.log[0].decision, "allow");
  assert.deepEqual(card.log[0].sent, ["r1", "r2"]);
});

test("HC-16 messages from another origin are ignored; HC-19 bad or unknown-major messages fail closed visibly", async () => {
  const { core, seen } = await setup();
  assert.equal(await core.handle(ev(OTHER, req())), null);
  assert.equal(await core.handle(ev("null", req())), null);
  assert.equal(await core.handle(ev(S, { hc: "1.0", type: "request", request: newRequestId(), descriptor: D })), null);
  assert.equal(await core.handle(ev(S, { hc: "0.1", type: "request", request: "short", descriptor: D })), null);
  assert.equal(seen.consent.length, 0);
  assert.deepEqual(seen.errors, ["opaque_origin", "unsupported_major", "bad_message"]);
});

test("HC-7 decline and nothing-matching return the same shape", async () => {
  const { core } = await setup({ consent: async () => null });
  const declined = await core.handle(ev(S, req()));
  const { core: core2 } = await setup();
  const none = await core2.handle(ev(S, req(undefined, { hc: "0.1", purpose: "x", wants: [{ field: "x-shoe-size" }] })));
  const shape = m => ({ type: m.type, status: m.status, rows: m.rows, keys: Object.keys(m).sort() });
  assert.deepEqual({ ...shape(declined) }, { ...shape(none) });
  assert.equal(declined.status, "none");
});

test("HC-18 reused id rejected; append only for an open request from the same origin, once", async () => {
  const { core, seen, store, cardId } = await setup();
  const id = newRequestId();
  await core.handle(ev(S, req(id)));
  assert.equal(await core.handle(ev(S, req(id))), null);
  assert.ok(seen.errors.includes("reused_request"));
  const never = await core.handle(ev(S, makeMessage("append", { request: newRequestId(), text: "x" })));
  assert.equal(never.status, "error");
  assert.equal(await core.handle(ev(OTHER, makeMessage("append", { request: id, text: "x" }))), null);
  assert.equal((await core.handle(ev(S, makeMessage("append", { request: id, text: "first" })))).status, "stored");
  assert.equal((await core.handle(ev(S, makeMessage("append", { request: id, text: "second" })))).status, "error");
  const card = await store.get(cardId);
  assert.equal(card.rows.filter(r => r.field === "answer").length, 1);
  // a reused id is also rejected by a fresh bridge window: the log remembers it
  const fresh = new BridgeCore({ store, cardId, site: S, ui: { consent: async () => assert.fail("no dialog for a reused id"), error: () => {} } });
  assert.equal(await fresh.handle(ev(S, req(id))), null);
});

test("HC-14 holder can refuse an answer; a site cannot change existing rows", async () => {
  const { core, store, cardId } = await setup({ confirmAppend: async () => ({ ok: false }) });
  const id = newRequestId();
  await core.handle(ev(S, req(id)));
  const before = await store.get(cardId);
  const a = await core.handle(ev(S, { ...makeMessage("append", { request: id, text: "x" }), rows: [{ id: "r5", lock: false }], lock: { r5: false } }));
  assert.equal(a.status, "declined");
  const after = await store.get(cardId);
  assert.deepEqual(after.rows, before.rows);
});

test("HC-9 remember for this origin: session only, skips the dialog, still applies locks and the log", async () => {
  const session = new Map();
  const s = { get: k => session.get(k), set: (k, v) => session.set(k, v) };
  const store = new MemoryStore(); const card = await demoCard({ canary: CANARY }); await store.put(card);
  let dialogs = 0;
  const ui = { consent: async v => { dialogs++; return { ids: v.rows.filter(wanted).map(r => r.id), remember: true }; }, confirmAppend: async () => ({ ok: true }), error: () => {} };
  const core = new BridgeCore({ store, cardId: card.id, site: S, ui, session: s });
  await core.handle(ev(S, req()));
  const r2 = await core.handle(ev(S, req()));
  assert.equal(dialogs, 1);
  assert.equal(JSON.stringify(r2).includes(CANARY), false);
  assert.equal((await store.get(card.id)).log.length, 2);
  // another origin is not covered
  const core2 = new BridgeCore({ store, cardId: card.id, site: OTHER, ui, session: s });
  await core2.handle(ev(OTHER, req()));
  assert.equal(dialogs, 2);
});

test("HC-9 remember covers only the lines granted: a new field, a new line or an unticked line asks again (N1)", async () => {
  const session = new Map();
  const s = { get: k => session.get(k), set: (k, v) => session.set(k, v) };
  const store = new MemoryStore(); const card = await demoCard({ canary: CANARY }); await store.put(card);
  let dialogs = 0;
  const ui = { consent: async v => { dialogs++; return { ids: v.rows.filter(wanted).map(r => r.id), remember: true }; }, confirmAppend: async () => ({ ok: true }), error: () => {} };
  const core = new BridgeCore({ store, cardId: card.id, site: S, ui, session: s });
  const DEV = { hc: "0.1", purpose: "Price the part", wants: [{ field: "device" }] };
  const r1 = await core.handle(ev(S, req(newRequestId(), DEV)));
  assert.deepEqual(r1.rows, [{ field: "device", text: "Acme Phone 7" }]);
  // the same lines again: no dialog
  const r2 = await core.handle(ev(S, req(newRequestId(), DEV)));
  assert.equal(dialogs, 1); assert.deepEqual(r2.rows, r1.rows);
  // a field the holder was not asked about: dialog again (Jeníček's probe H1)
  let asked = 0;
  ui.consent = async () => { asked++; return null; };
  const r3 = await core.handle(ev(S, req(newRequestId(), { hc: "0.1", purpose: "x", wants: [{ field: "goal" }, { field: "tried" }, { field: "fault" }, { field: "contact" }] })));
  assert.equal(asked, 1); assert.equal(r3.status, "none");
  // an optional field added counts as a new field too
  await core.handle(ev(S, req(newRequestId(), { ...DEV, optional: [{ field: "fault" }] })));
  assert.equal(asked, 2);
  // a new line in a remembered field: dialog again
  const c2 = await appendRow(await store.get(card.id), { field: "device", text: "Acme Phone 7 Pro (second phone)" });
  await store.put(c2);
  await core.handle(ev(S, req(newRequestId(), DEV)));
  assert.equal(asked, 3);
  // an unticked line is not released later by "remember"
  const store3 = new MemoryStore(); const card3 = await demoCard(); await store3.put(card3);
  const s3 = new Map();
  let d3 = 0;
  const ui3 = { consent: async v => { d3++; return { ids: [v.rows[0].id], remember: true }; }, confirmAppend: async () => ({ ok: true }), error: () => {} };
  const core3 = new BridgeCore({ store: store3, cardId: card3.id, site: S, ui: ui3, session: { get: k => s3.get(k), set: (k, v) => s3.set(k, v) } });
  await core3.handle(ev(S, req(newRequestId(), { hc: "0.1", purpose: "p", wants: [{ field: "device" }, { field: "fault" }] })));
  const again = await core3.handle(ev(S, req(newRequestId(), { hc: "0.1", purpose: "p", wants: [{ field: "device" }, { field: "fault" }] })));
  assert.equal(d3, 1); assert.deepEqual(again.rows, [{ field: "device", text: "Acme Phone 7" }]);
});

test("M3 remember covers one purpose: the same fields for another purpose ask again", async () => {
  const s = new Map();
  const store = new MemoryStore(); const card = await demoCard(); await store.put(card);
  let dialogs = 0;
  const ui = { consent: async v => { dialogs++; return { ids: v.rows.filter(wanted).map(r => r.id), remember: true }; }, confirmAppend: async () => ({ ok: true }), error: () => {} };
  const core = new BridgeCore({ store, cardId: card.id, site: S, ui, session: { get: k => s.get(k), set: (k, v) => s.set(k, v) } });
  const DEV = { hc: "0.1", purpose: "Price the part", wants: [{ field: "device" }] };
  await core.handle(ev(S, req(newRequestId(), DEV)));
  await core.handle(ev(S, req(newRequestId(), { ...DEV, purpose: "Price  the part" }))); // white space only: same purpose
  assert.equal(dialogs, 1);
  await core.handle(ev(S, req(newRequestId(), { ...DEV, purpose: "Sell to advertisers" })));
  assert.equal(dialogs, 2, "a new purpose opens the dialog even after remember");
});

test("N8 an answer is accepted only after a request that released lines", async () => {
  const { core } = await setup({ consent: async () => null });
  const id = newRequestId();
  const r = await core.handle(ev(S, req(id)));
  assert.equal(r.status, "none");
  assert.equal((await core.handle(ev(S, makeMessage("append", { request: id, text: "after a decline" })))).status, "error");
});

test("HC-8 holder note becomes a holder row and is sent with the grant", async () => {
  const { core, store, cardId } = await setup({ consent: async v => ({ ids: ["r1"], note: "Screen cracked in the corner." }) });
  const r = await core.handle(ev(S, req()));
  assert.deepEqual(r.rows, [{ field: "device", text: "Acme Phone 7" }, { field: "note", text: "Screen cracked in the corner." }]);
  const card = await store.get(cardId);
  const note = card.rows.find(x => x.field === "note");
  assert.equal(note.issuer.kind, "holder");
  assert.equal(card.log[0].decision, "partial");
});

test("HC-13 answers over 4096 bytes are capped and marked truncated", async () => {
  const { core, store, cardId, seen } = await setup();
  const id = newRequestId();
  await core.handle(ev(S, req(id)));
  await core.handle(ev(S, makeMessage("append", { request: id, text: "é".repeat(3000) })));
  const row = (await store.get(cardId)).rows.at(-1);
  assert.equal(row.truncated, true);
  assert.equal(Buffer.byteLength(row.text, "utf8") <= 4096, true);
  assert.equal(seen.append[0].truncated, true);
});
