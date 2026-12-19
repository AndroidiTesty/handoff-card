// HC-1: every row has id, field, text, issuer, issued, lock, sha256; prev optional.
import { test } from "node:test";
import assert from "node:assert/strict";
import { validateRow, validateCard, verifyCard, appendRow, isFieldTag } from "../src/card.js";
import { exampleCard, nodeSha, T0 } from "./helpers.js";

const goodRow = () => ({ id: "r1", field: "device", text: "Acme Phone 7", issuer: { kind: "holder" },
  issued: T0, lock: false, sha256: nodeSha("Acme Phone 7"), prev: null });

test("HC-1 a complete row is valid; prev may be absent", () => {
  assert.deepEqual(validateRow(goodRow()), []);
  const r = goodRow(); delete r.prev;
  assert.deepEqual(validateRow(r), []);
});

for (const k of ["id", "field", "text", "issuer", "issued", "lock", "sha256"]) {
  test(`HC-1 missing "${k}" is reported`, () => {
    const r = goodRow(); delete r[k];
    const errs = validateRow(r);
    assert.ok(errs.some(e => e.code === "missing" && e.path.endsWith("." + k)), JSON.stringify(errs));
  });
}

test("HC-1 row ids are unique within a card", async () => {
  const c = await exampleCard();
  c.rows[1].id = "r1";
  assert.ok(validateCard(c).some(e => e.code === "duplicate_id"));
});

test("HC-1 types: issued is RFC 3339 UTC, lock is boolean, sha256 is lowercase hex", () => {
  const r = { ...goodRow(), issued: "2026-12-19 20:41:07", lock: "no", sha256: nodeSha("x").toUpperCase() };
  const codes = validateRow(r).map(e => e.code).sort();
  assert.deepEqual(codes, ["bad_hash", "bad_time", "bad_type"]);
  assert.ok(validateRow({ ...goodRow(), issued: "2026-12-19T21:41:07+01:00" }).some(e => e.code === "bad_time"));
});

test("§3.1 field tags: 0.1 vocabulary, x- tags and absolute URLs only", () => {
  for (const f of ["device", "answer", "x-imei", "https://schema.example/serial"]) assert.ok(isFieldTag(f), f);
  for (const f of ["Device", "imei", "", "x-", "/relative"]) assert.ok(!isFieldTag(f), f);
});

test("§3.1 text is at most 4096 UTF-8 bytes (bytes, not characters)", () => {
  const ok = "é".repeat(2048); // 4096 bytes
  assert.deepEqual(validateRow({ ...goodRow(), text: ok, sha256: nodeSha(ok) }), []);
  const long = ok + "a";
  assert.ok(validateRow({ ...goodRow(), text: long, sha256: nodeSha(long) }).some(e => e.code === "too_long"));
});

test("HC-1/HC-3 site issuer needs a real origin; opaque 'null' refused", () => {
  const site = o => validateRow({ ...goodRow(), issuer: { kind: "site", origin: o } });
  assert.deepEqual(site("https://repair.example"), []);
  for (const o of ["null", "https://repair.example/", "repair.example", undefined])
    assert.ok(site(o).some(e => e.code === "bad_origin"), String(o));
  assert.ok(validateRow({ ...goodRow(), issuer: { kind: "agent" } }).some(e => e.code === "bad_value"));
});

test("HC-1 rows created by appendRow carry every required member", async () => {
  const c = await exampleCard();
  for (const r of c.rows) for (const k of ["id", "field", "text", "issuer", "issued", "lock", "sha256"]) assert.ok(k in r, `${r.id}.${k}`);
  assert.equal((await verifyCard(c)).ok, true);
});

test("§3.3 contact and place rows default to locked; others to unlocked", async () => {
  const c = await exampleCard();
  assert.equal(c.rows.find(r => r.id === "r2").lock, true);
  assert.equal(c.rows.find(r => r.id === "r1").lock, false);
  const p = await appendRow(c, { field: "place", text: "Pune" });
  assert.equal(p.rows.at(-1).lock, true);
});
