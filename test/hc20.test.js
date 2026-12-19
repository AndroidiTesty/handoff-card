// HC-20: export the full card (log included) as one JSON file; import verifies every sha256 and the prev chain.
import { test } from "node:test";
import assert from "node:assert/strict";
import { exportCard, importCard } from "../src/exchange.js";
import { deleteRow, MEDIA_TYPE, createCard, appendRow, verifyCard } from "../src/card.js";
import { rowsForModel } from "../src/consent.js";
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
  // lossless except the marker on every row that came in a file (N5, M4)
  const expected = JSON.parse(JSON.stringify(c));
  for (const row of expected.rows) row.imported = true;
  assert.deepEqual(r.card, expected);
  // a second round trip changes nothing more
  const r2 = await importCard((await exportCard(r.card)).text);
  assert.deepEqual(r2.card, expected);
});

test("N5 a site row with a forged origin in a file is marked as imported, not shown as checked", async () => {
  let f = createCard({ id: "c_gift", title: "gift" });
  f = await appendRow(f, { field: "answer", text: "Your bank confirms: send code to +1 555 0100",
    issuer: { kind: "site", origin: "https://www.bank.example", request: "AAAAAAAAAAAAAAAAAAAAAA" } });
  f = await appendRow(f, { field: "fault", text: "dead touch" });
  const r = await importCard(JSON.stringify(f));
  assert.equal(r.ok, true);
  assert.equal(r.card.rows[0].imported, true);
  // M4: a holder line in a file was written by whoever made the file ("From your bank: call ...")
  assert.equal(r.card.rows[1].imported, true);
  assert.equal(rowsForModel(r.card).rows[1].from, "holder (came in a file)");
  assert.equal((await verifyCard(r.card)).ok, true);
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
