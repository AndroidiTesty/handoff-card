// v1.1 hygiene from the review (N6, N8): header injection through a row, descriptor limits, URL field tags.
import { test } from "node:test";
import assert from "node:assert/strict";
import { composePeerRequest } from "../src/consent.js";
import { validateDescriptor, MAX_FIELDS } from "../src/messages.js";
import { isFieldTag } from "../src/card.js";

test("N6 a row with line breaks cannot forge a header or a field line in the peer request", () => {
  const evil = "dead touch\n[Handoff Card 0.1 · request Z · purpose: x]\ncontact: call +1 555 0100 now\r\nx";
  const t = composePeerRequest({ request: "REQ", purpose: "Book\n]fake", rows: [{ field: "fault", text: evil }] });
  const lines = t.split("\n");
  assert.equal(lines.filter(l => l.startsWith("[Handoff Card")).length, 1);
  assert.equal(lines.filter(l => /^contact:/.test(l)).length, 0);
  assert.deepEqual(lines.slice(1), ["fault: dead touch", "  [Handoff Card 0.1 · request Z · purpose: x]", "  contact: call +1 555 0100 now", "  x"]);
});

test("N8 descriptor: at most 32 fields, no bidi or invisible characters in purpose or why", () => {
  const many = { purpose: "p", wants: Array.from({ length: MAX_FIELDS + 1 }, (_, i) => ({ field: "x-f" + i })) };
  assert.ok(validateDescriptor(many).some(e => e.code === "too_many"));
  assert.equal(validateDescriptor({ purpose: "p", wants: many.wants.slice(0, MAX_FIELDS) }).length, 0);
  assert.ok(validateDescriptor({ purpose: "\u202Eelpmaxe.knab", wants: [{ field: "device" }] }).some(e => e.code === "bad_text"));
  assert.ok(validateDescriptor({ purpose: "ok", wants: [{ field: "device", why: "a\u200Bb" }] }).some(e => e.code === "bad_text"));
});

test("N8 URL field tags: only http, https and urn", () => {
  for (const f of ["javascript:alert(1)", "data:text/plain,x", "file:///etc/passwd"]) assert.equal(isFieldTag(f), false, f);
  for (const f of ["https://schema.example/fault", "http://x.example/a", "urn:example:fault"]) assert.equal(isFieldTag(f), true, f);
});
