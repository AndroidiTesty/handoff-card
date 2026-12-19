// HC-20: export the full card (log included) as one JSON file; import verifies every sha256 and the prev chain.
import { test } from "node:test";
import assert from "node:assert/strict";
import { exportCard, importCard } from "../src/exchange.js";
import { deleteRow, MEDIA_TYPE } from "../src/card.js";
import { exampleCard, nodeSha } from "./helpers.js";

test("HC-20 export is one JSON file with every row and the whole log", async () => {
  const c = await exampleCard();
  const out = await exportCard(c);
  assert.equal(out.mediaType, MEDIA_TYPE);
  assert.match(out.filename, /\.handoff-card\.json$/);
  const parsed = JSON.parse(out.text);
  assert.deepEqual(parsed, c);
  assert.equal(parsed.log.length, 1);
  assert.equal(parsed.rows.length, 4);
});

test("HC-20 export -> import round trip is lossless", async () => {
  const c = await deleteRow(await exampleCard(), "r2");
  const r = await importCard((await exportCard(c)).text);
  assert.equal(r.ok, true);
  assert.deepEqual(r.card, c);
});

test("HC-20 import reports each failing row by id and accepts nothing", async () => {
  const c = await exampleCard();
  c.rows[0].text = "Acme Phone 8";                       // hash mismatch on r1
  c.rows[3].prev = nodeSha("not the previous row");      // chain break on r5
  const r = await importCard(JSON.stringify(c));
  assert.equal(r.ok, false);
  assert.equal(r.card, undefined);
  assert.deepEqual(r.failingRows.map(x => x.id), ["r1", "r5"]);
  assert.deepEqual(r.errors.map(e => e.code).sort(), ["chain_broken", "hash_mismatch"]);
});

test("HC-20 a file whose rows were all re-hashed but re-chained by hand still fails where the chain was not rebuilt", async () => {
  const c = await exampleCard();
  c.rows[0].text = "Acme Phone 8"; c.rows[0].sha256 = nodeSha("Acme Phone 8");
  const r = await importCard(JSON.stringify(c));
  assert.deepEqual(r.failingRows.map(x => x.id), ["r2"]);
});

test("HC-20 import of an exported card from another host keeps the log", async () => {
  const c = await exampleCard();
  const r = await importCard((await exportCard(c)).text);
  assert.deepEqual(r.card.log, c.log);
});
