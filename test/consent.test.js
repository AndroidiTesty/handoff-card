// HC-4, HC-5, HC-8, HC-10, HC-11, HC-21: consent view, grants, composed text, "what each site saw".
import { test } from "node:test";
import assert from "node:assert/strict";
import { setLock, deleteRow, appendLog, HandoffError } from "../src/card.js";
import { consentView, makeGrant, decisionOf, releasedRows, composePeerRequest, sentText, makeLogEntry,
         whatEachSiteSaw, rowsForModel, parseProposal, looksLikeContact, embedPayload } from "../src/consent.js";
import { demoCard } from "../src/demo.js";
import { nodeSha } from "./helpers.js";

const CANARY = "CANARY-7Q2X";
const D = { hc: "0.1", purpose: "Estimate labour cost", wants: [{ field: "device" }, { field: "fault" }, { field: "contact" }], optional: [{ field: "tried" }] };
const RID = "q7Hc2mX0bR4tLw9eKpZ1aQ";
const SITE = "https://repair.example";

test("HC-8 nothing starts selected, wants and optional are only labelled, locked shown greyed and not selectable", async () => {
  const c = await demoCard({ canary: CANARY });
  const v = consentView(c, D);
  const by = Object.fromEntries(v.rows.map(r => [r.field, r]));
  assert.deepEqual(Object.keys(by).sort(), ["contact", "device", "fault", "tried"]);
  assert.equal(v.rows.some(r => r.selected), false, "the view gives the dialog nothing to tick in advance (SPEC 0.1.6)");
  assert.equal(by.device.inWants, true); assert.equal(by.fault.inWants, true); assert.equal(by.device.selectable, true);
  assert.equal(by.tried.inWants, false); assert.equal(by.tried.inOptional, true); assert.equal(by.tried.selectable, true);
  assert.equal(by.contact.lock, true); assert.equal(by.contact.selectable, false);
  assert.equal(v.rows.some(r => r.field === "goal" || r.field === "place"), false, "rows outside the descriptor are not shown");
});

test("fields the site asks for that the card has no line for are listed for the holder, with the site's why", async () => {
  const c = await demoCard();
  const v = consentView(c, { hc: "0.1", purpose: "p", wants: [{ field: "item", why: "to find the part" }, { field: "fault" }], optional: [{ field: "note" }, { field: "time" }] });
  assert.deepEqual(v.missing, [{ field: "item", inWants: true, why: "to find the part" }, { field: "note", inWants: false, why: "" }]);
  assert.deepEqual(v.rows.map(r => r.field), ["fault", "time"]);
});

test("HC-4 a locked row cannot be granted, even by asking for its id", async () => {
  const c = await demoCard({ canary: CANARY });
  const v = consentView(c, D);
  const contact = c.rows.find(r => r.field === "contact").id;
  assert.throws(() => makeGrant(v, [contact], { request: RID, origin: SITE }), e => e.code === "not_selectable");
  assert.throws(() => makeGrant(v, ["r99"], { request: RID, origin: SITE }), e => e.code === "not_selectable");
});

test("HC-4 a row locked after the grant fails closed at send time", async () => {
  let c = await demoCard();
  const v = consentView(c, D);
  const g = makeGrant(v, ["r1", "r2"], { request: RID, origin: SITE });
  c = await setLock(c, "r2", true);
  assert.throws(() => releasedRows(c, g), e => e instanceof HandoffError && e.code === "locked");
  c = await deleteRow(c, "r1");
  assert.throws(() => releasedRows(c, { ...g, rows: ["r1"] }), e => e.code === "no_grant");
});

test("HC-11 model proposals: locked, unknown and deleted ids dropped and listed; others only marked", async () => {
  let c = await demoCard({ canary: CANARY });
  c = await deleteRow(c, "r4");
  const contact = c.rows.find(r => r.field === "contact").id;
  const v = consentView(c, D, { proposed: [contact, "r42", "r4", "r3"] });
  assert.deepEqual(v.dropped.map(d => d.reason).sort(), ["deleted", "locked", "unknown"]);
  const r3 = v.rows.find(r => r.id === "r3");
  assert.equal(r3.proposed, true); assert.ok(!r3.selected, "a proposal does not select a row");
  assert.deepEqual(parseProposal("please send r1, r3 and also the contact line r5"), ["r1", "r3", "r5"]);
  assert.deepEqual(parseProposal(["r2", "r2", "x"]), ["r2"]);
});

test("HC-10 peer request text = template + granted rows verbatim, nothing else", async () => {
  const c = await demoCard({ canary: CANARY });
  const v = consentView(c, D);
  const g = makeGrant(v, ["r1", "r2"], { request: RID, origin: SITE });
  const rows = releasedRows(c, g);
  const text = composePeerRequest({ request: RID, purpose: "Estimate\nlabour   cost", rows });
  assert.equal(text, `[Handoff Card 0.1 · request ${RID} · purpose: Estimate labour cost]\ndevice: Acme Phone 7\nfault: Touch does not respond in the bottom third of the screen.`);
  assert.equal(text.includes(CANARY), false);
  assert.deepEqual(embedPayload(rows), [{ field: "device", text: "Acme Phone 7" }, { field: "fault", text: "Touch does not respond in the bottom third of the screen." }]);
});

test("decision values allow / partial / decline (§3.4, N8)", async () => {
  const c = await demoCard();
  const v = consentView(c, D);
  assert.equal(decisionOf(v, { rows: ["r1", "r2", "r3"] }), "allow");
  assert.equal(decisionOf(v, { rows: ["r1"] }), "partial");
  assert.equal(decisionOf(v, { rows: [] }), "decline");
});

test("HC-5 log hash covers the exact text; what each site saw rebuilds and verifies it", async () => {
  let c = await demoCard();
  const rows = [{ id: "r1", field: "device", text: "Acme Phone 7" }, { id: "r2", field: "fault", text: c.rows[1].text }];
  const e1 = await makeLogEntry({ at: "2026-12-19T20:43:58Z", request: RID, origin: SITE, binding: "embed", purpose: "p", decision: "partial", rows });
  assert.equal(e1.sent_sha256, nodeSha(sentText({ binding: "embed", rows })));
  const RID2 = "AAAAAAAAAAAAAAAAAAAAAA";
  const e2 = await makeLogEntry({ at: "2026-12-19T20:44:58Z", request: RID2, origin: "https://advice.example", network: "https://advice.example/advice", binding: "peer", purpose: "Advise", decision: "partial", rows: rows.slice(1) });
  assert.equal(e2.sent_sha256, nodeSha(composePeerRequest({ request: RID2, purpose: "Advise", rows: rows.slice(1) })));
  const e3 = await makeLogEntry({ at: "2026-12-19T20:45:58Z", request: "BBBBBBBBBBBBBBBBBBBBBB", origin: SITE, binding: "embed", purpose: "p", decision: "decline", rows: [] });
  assert.equal(e3.sent_sha256, undefined);
  c = await appendLog(c, e1); c = await appendLog(c, e2); c = await appendLog(c, e3);
  let saw = await whatEachSiteSaw(c);
  assert.deepEqual(saw.map(s => s.origin), [SITE, "https://advice.example"]);
  assert.equal(saw[0].entries[0].verified, true);
  assert.equal(saw[1].entries[0].text.startsWith("[Handoff Card 0.1 · request " + RID2), true);
  assert.equal(saw[1].entries[0].verified, true);
  assert.equal(saw[0].entries[1].decision, "decline");
  c = await deleteRow(c, "r2");
  saw = await whatEachSiteSaw(c);
  assert.equal(saw[0].entries[0].verified, false);
  assert.deepEqual(saw[0].entries[0].missing, ["r2"]);
  assert.equal(JSON.stringify(saw).includes("Touch does not respond"), false, "a deleted row's text is gone from the panel too");
});

test("HC-21 / HC-4 rows for a model: quoted with issuer origin, locked rows left out entirely", async () => {
  const c = await demoCard({ canary: CANARY });
  const m = rowsForModel(c);
  assert.equal(JSON.stringify(m).includes(CANARY), false);
  assert.equal(m.locked_rows_hidden, 2);
  assert.deepEqual(Object.keys(m.rows[0]).sort(), ["field", "from", "id", "quoted_data"]);
  assert.equal(m.rows[0].from, "holder");
});

test("contact warning (SPEC §9, SHOULD)", () => {
  assert.equal(looksLikeContact("call me on +420 777 123 456"), true);
  assert.equal(looksLikeContact("mail a@b.example"), true);
  assert.equal(looksLikeContact("I live at 12 Example Street"), true);
  assert.equal(looksLikeContact("Touch does not respond in the bottom third"), false);
});

test("contact warning: Czech and European addresses, no alarm on device and fault lines", () => {
  const warn = [
    "Display has a vertical line of dead pixels. I'm at Cejl 55, Brno, flat 12, during the day if the technician wants to look.",
    "Cejl 55, Brno, flat 12",
    "Lipová 14, 602 00 Brno, flat 3",
    "Hybešova 42, 602 00 Brno, 2nd floor",
    "Purkyňova 101, 612 00 Brno",
    "Na Příkopě 12/3, Praha 1",
    "Veveří 88a, Brno",
    "send it to 602 00 Brno",
    "Hauptstraße 5, 10115 Berlin",
    "Hauptstraße 5",
    "ul. Marszałkowska 10, Warszawa",
    "12 rue de Rivoli, 75001 Paris",
    "Rue de Rivoli 10",
    "PSČ 60200",
    "Wrote to support from sara.kolarova@mail.example, no reply",
    "call 777 310 269 after five",
    "+44 20 7946 0958",
    "I live at 12 Example Street",
  ];
  const quiet = [
    "Acme Phone 7",
    "Acme Phone 7, blue",
    "Acme Phone 7, 128 GB, black",
    "Acme Phone 7 (model AP7-2025), bought March 2026",
    "Acme Phone 7, Android 15",
    "Battery drains from 100 % to 20 % in four hours.",
    "Phone restarts by itself 3 to 5 times a day, mostly while charging.",
    "Screen flickers green and goes black after about 10 minutes.",
    "Part AP7-SCR-B in stock, 2 450 CZK.",
    "Labour estimate for a vibration motor replacement: 690 CZK.",
    "Battery AP7-BAT reserved for you until 23 Dec, order 6EJS5N; pick up in person with an ID card.",
    "Restart; safe mode; removed the screen protector.",
    "Ran a pixel-fixing video for 20 minutes.",
    "Available on weekdays after 17:00.",
    "Ask before spending over 1 500 CZK.",
    "Labour estimate for screen replacement: 899 INR, about 45 minutes, Monday 10:00.",
    "Touch layer replaced last month, now some letters on the keyboard do not respond.",
  ];
  for (const t of warn) assert.equal(looksLikeContact(t), true, `should warn: ${t}`);
  for (const t of quiet) assert.equal(looksLikeContact(t), false, `should not warn: ${t}`);
});
