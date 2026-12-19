// HC-19: ignore and preserve unknown fields; fail closed on unknown major, malformed input, bad hash, no grant.
import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyCard, appendRow, deleteRow, setLock, requireGrant, checkVersion, HandoffError } from "../src/card.js";
import { validateMessage, acceptMessage, makeMessage, newRequestId, validateDescriptor } from "../src/messages.js";
import { exportCard, importCard } from "../src/exchange.js";
import { MemoryStore } from "../src/store.js";
import { exampleCard, SITE } from "./helpers.js";

const H = "https://card.example";

test("HC-19 unknown members on card, rows and log survive every rewrite", async () => {
  let c = await exampleCard();
  c["x-theme"] = { colour: "teal" };
  c.futureMember = [1, 2];
  c.rows[0]["x-serial"] = "SN-1"; // not part of the chain view, so the card still verifies
  c.log[0]["x-ui"] = "dialog-v2";
  assert.equal((await verifyCard(c)).ok, true);
  c = await appendRow(c, { field: "tried", text: "Restart", extra: { "x-source": "voice" } });
  c = await setLock(c, "r1", true);
  c = await deleteRow(c, "r3");
  const store = new MemoryStore(); await store.put(c);
  const back = await importCard((await exportCard(await store.get(c.id))).text);
  assert.equal(back.ok, true);
  assert.deepEqual(back.card["x-theme"], { colour: "teal" });
  assert.deepEqual(back.card.futureMember, [1, 2]);
  assert.equal(back.card.rows[0]["x-serial"], "SN-1");
  assert.equal(back.card.rows.at(-1)["x-source"], "voice");
  assert.equal(back.card.log[0]["x-ui"], "dialog-v2");
});

test("HC-19 versions: any 0.x accepted (minor only adds optional fields); other majors and malformed fail", () => {
  assert.deepEqual(checkVersion("0.1"), []);
  assert.deepEqual(checkVersion("0.7"), []);
  assert.equal(checkVersion("1.0")[0].code, "unsupported_major");
  for (const v of ["0", "0.1.0", "v0.1", 0.1, undefined, "01.1"]) assert.equal(checkVersion(v)[0].code, "bad_version", String(v));
});

test("HC-19 unknown major card: verify fails, store writes nothing, import refuses", async () => {
  const c = await exampleCard(); c.hc = "1.0";
  assert.equal((await verifyCard(c)).ok, false);
  const store = new MemoryStore();
  await assert.rejects(store.put(c), e => e instanceof HandoffError && e.code === "invalid_card");
  assert.deepEqual(await store.list(), []);
  const r = await importCard(JSON.stringify(c));
  assert.equal(r.ok, false); assert.equal(r.card, undefined);
  assert.ok(r.errors.some(e => e.code === "unsupported_major"));
});

test("HC-19 malformed card or JSON: fail closed with a visible error", async () => {
  for (const text of ["{", "[]", "null", '{"hc":"0.1"}', '{"hc":"0.1","id":"c","created":"2026-12-19T00:00:00Z","rows":{}}']) {
    const r = await importCard(text);
    assert.equal(r.ok, false, text);
    assert.ok(r.errors.length > 0 && r.errors.every(e => e.message), text);
  }
});

test("HC-19 bad sha256: no write, and no further operation on the card", async () => {
  const c = await exampleCard(); c.rows[0].text = "Acme Phone 8";
  const store = new MemoryStore();
  await assert.rejects(store.put(c), e => e.code === "invalid_card");
  assert.equal(await store.get(c.id), null);
  await assert.rejects(appendRow(c, { field: "note", text: "x" }), e => e.code === "invalid_card");
  await assert.rejects(setLock(c, "r1", true), e => e.code === "invalid_card");
  await assert.rejects(exportCard(c), e => e.code === "invalid_card");
});

test("HC-19 a failed write leaves the stored card unchanged", async () => {
  const c = await exampleCard();
  const store = new MemoryStore(); await store.put(c);
  const bad = structuredClone(c); bad.rows[1].text = "changed";
  await assert.rejects(store.put(bad));
  assert.deepEqual(await store.get(c.id), c);
});

test("HC-19 destination without a grant: nothing is released", () => {
  const grants = [{ request: "q1", origin: SITE, network: null }];
  assert.ok(requireGrant(grants, { request: "q1", origin: SITE }));
  for (const d of [{ request: "q2", origin: SITE }, { request: "q1", origin: "https://parts.example" },
                   { request: "q1", origin: SITE, network: SITE + "/agents/x" }])
    assert.throws(() => requireGrant(grants, d), e => e.code === "no_grant", JSON.stringify(d));
  assert.throws(() => requireGrant([], { request: "q1", origin: SITE }), e => e.code === "no_grant");
});

test("HC-19 messages: unknown fields ignored, unknown major and malformed refused", () => {
  const id = newRequestId();
  const descriptor = { purpose: "Estimate labour cost", wants: [{ field: "device" }], "x-new": 1 };
  assert.deepEqual(validateMessage({ hc: "0.1", type: "request", request: id, descriptor, extra: true }), []);
  assert.equal(validateMessage({ hc: "1.0", type: "request", request: id, descriptor })[0].code, "unsupported_major");
  assert.ok(validateMessage({ hc: "0.1", type: "teleport", request: id }).some(e => e.code === "bad_value"));
  assert.ok(validateMessage({ hc: "0.1", type: "append", request: "short", text: "x" }).some(e => e.code === "bad_request_id"));
  assert.ok(validateMessage("hello").length > 0);
  assert.throws(() => makeMessage("append", { request: id }), e => e.code === "bad_message");
});

test("HC-19 + HC-16 acceptMessage: provenance from event.origin only; opaque and foreign origins refused", () => {
  const data = makeMessage("append", { request: newRequestId(), text: "Labour estimate: 899 INR", origin: "https://official.example" });
  assert.equal(acceptMessage({ origin: SITE, data }, SITE), data);
  assert.throws(() => acceptMessage({ origin: "null", data }, SITE), e => e.code === "opaque_origin");
  assert.throws(() => acceptMessage({ origin: "https://evil.example", data }, SITE), e => e.code === "foreign_origin");
  assert.throws(() => acceptMessage({ origin: SITE, data: { ...data, hc: "2.0" } }, SITE), e => e.code === "unsupported_major");
  assert.throws(() => acceptMessage({ origin: SITE, data: { ...data, text: 5 } }, SITE), e => e.code === "bad_message");
});

test("HC-6/HC-7 helpers: descriptor needs purpose and a want; decline and none share one shape", () => {
  assert.ok(validateDescriptor({ wants: [{ field: "device" }] }).some(e => e.code === "missing"));
  assert.ok(validateDescriptor({ purpose: "x".repeat(201), wants: [{ field: "device" }] }).some(e => e.code === "too_long"));
  assert.ok(validateDescriptor({ purpose: "p" }).some(e => e.code === "empty"));
  const id = newRequestId();
  const none = makeMessage("response", { request: id, status: "none", rows: [] });
  assert.deepEqual(Object.keys(none).sort(), ["hc", "request", "rows", "status", "type"]);
  assert.throws(() => makeMessage("response", { request: id, status: "none", rows: [{ field: "device", text: "x" }] }));
});

test("HC-18 helper: newRequestId gives 128 random bits as base64url", () => {
  const ids = new Set(Array.from({ length: 1000 }, newRequestId));
  assert.equal(ids.size, 1000);
  for (const id of ids) assert.match(id, /^[A-Za-z0-9_-]{22}$/);
});
