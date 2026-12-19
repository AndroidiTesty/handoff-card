// HC-2: sha256 of UTF-8 text; prev chain over RFC 8785 canonical JSON; append-only; deletion keeps the hash.
import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyCard, appendRow, deleteRow, setLock, chainView, rowLink, HandoffError } from "../src/card.js";
import { canonicalize } from "../src/jcs.js";
import { sha256Hex } from "../src/hash.js";
import { exampleCard, nodeSha } from "./helpers.js";

test("HC-2 sha256 is lowercase hex SHA-256 of the UTF-8 bytes of text (cross-checked with OpenSSL)", async () => {
  for (const s of ["Acme Phone 7", "", "Příliš žluťoučký kůň 🐴", "a\u0000b"]) assert.equal(await sha256Hex(s), nodeSha(s));
  const c = await exampleCard();
  for (const r of c.rows) assert.equal(r.sha256, nodeSha(r.text));
});

test("HC-2 known vector: sha256('abc')", async () => {
  assert.equal(await sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("HC-2 prev: null for the first row, then sha256 of the canonical JSON of the previous row's chain view", async () => {
  const c = await exampleCard();
  assert.equal(c.rows[0].prev, null);
  for (let i = 1; i < c.rows.length; i++)
    assert.equal(c.rows[i].prev, nodeSha(canonicalize(chainView(c.rows[i - 1]))), c.rows[i].id);
});

test("HC-2 tampering with text is detected as hash_mismatch on that row", async () => {
  const c = await exampleCard();
  c.rows[2].text = "Touch works fine.";
  const v = await verifyCard(c);
  assert.equal(v.ok, false);
  assert.deepEqual(v.failingRows.map(r => r.id), ["r3"]);
  assert.ok(v.errors.some(e => e.code === "hash_mismatch"));
});

test("HC-2 rewriting text and its sha256 together breaks the chain at the next row", async () => {
  const c = await exampleCard();
  c.rows[2].text = "Touch works fine.";
  c.rows[2].sha256 = nodeSha(c.rows[2].text);
  const v = await verifyCard(c);
  assert.deepEqual(v.failingRows.map(r => r.id), ["r5"]);
  assert.ok(v.errors.some(e => e.code === "chain_broken"));
});

test("HC-2 forging a site row's issuer origin breaks the chain", async () => {
  const c = await exampleCard();
  c.rows[2].issuer = { kind: "site", origin: "https://official-repair.example" };
  assert.deepEqual((await verifyCard(c)).failingRows.map(r => r.id), ["r5"]);
});

test("HC-2 removing or reordering a row is detected", async () => {
  const c = await exampleCard();
  const cut = structuredClone(c); cut.rows.splice(1, 1);
  assert.equal((await verifyCard(cut)).ok, false);
  const swapped = structuredClone(c); [swapped.rows[1], swapped.rows[2]] = [swapped.rows[2], swapped.rows[1]];
  assert.equal((await verifyCard(swapped)).ok, false);
});

test("HC-2 append-only: appendRow never changes earlier rows and refuses a duplicate id", async () => {
  const c = await exampleCard();
  const before = structuredClone(c.rows);
  const n = await appendRow(c, { field: "tried", text: "Restart; safe mode." });
  assert.deepEqual(n.rows.slice(0, before.length), before);
  assert.deepEqual(c.rows, before, "input card untouched");
  assert.equal(n.rows.at(-1).prev, await rowLink(before.at(-1)));
  await assert.rejects(appendRow(c, { id: "r1", field: "note", text: "x" }), e => e instanceof HandoffError && e.code === "duplicate_id");
});

test("HC-2 deletion empties text, sets deleted:true, keeps sha256, and the card still verifies", async () => {
  const c = await exampleCard();
  const d = await deleteRow(c, "r2");
  const r = d.rows.find(x => x.id === "r2");
  assert.equal(r.text, ""); assert.equal(r.deleted, true);
  assert.equal(r.sha256, nodeSha("Jan, +420 CANARY-0001"));
  assert.ok(!JSON.stringify(d).includes("CANARY-0001"), "content is gone");
  assert.equal((await verifyCard(d)).ok, true);
  const more = await appendRow(d, { field: "note", text: "after delete" });
  assert.equal((await verifyCard(more)).ok, true);
});

test("HC-2 locking and unlocking (card UI) keep the chain valid", async () => {
  const c = await exampleCard();
  const l = await setLock(c, "r1", true);
  assert.equal((await verifyCard(l)).ok, true);
});

test("HC-2 a deleted row with text left in it is malformed", async () => {
  const c = await exampleCard();
  c.rows[1].deleted = true;
  assert.equal((await verifyCard(c)).ok, false);
});

test("HC-13 helper: site answers over 4096 bytes are capped on a code point boundary and marked truncated; holder text is refused", async () => {
  const c = await exampleCard();
  const long = "a".repeat(4095) + "€€";
  const n = await appendRow(c, { field: "answer", text: long, issuer: { kind: "site", origin: "https://repair.example" } });
  const r = n.rows.at(-1);
  assert.equal(r.truncated, true);
  assert.equal(r.text, "a".repeat(4095));
  assert.equal(r.sha256, nodeSha(r.text));
  assert.equal((await verifyCard(n)).ok, true);
  await assert.rejects(appendRow(c, { field: "note", text: long }), e => e.code === "too_long");
});
