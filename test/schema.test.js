// The JSON schemas parse and agree with the code on required members.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateRow } from "../src/card.js";

const load = f => JSON.parse(readFileSync(new URL("../schema/" + f, import.meta.url), "utf8"));

test("card schema lists the HC-1 required row members", () => {
  const s = load("card.schema.json");
  assert.deepEqual(s.$defs.row.required.sort(), ["field", "id", "issued", "issuer", "lock", "sha256", "text"]);
  const codeRequired = validateRow({}).filter(e => e.code === "missing").map(e => e.path.split(".").pop()).sort();
  assert.deepEqual(s.$defs.row.required.sort(), codeRequired);
  assert.deepEqual(s.$defs.field.anyOf[0].enum.length, 10);
});

test("messages schema covers every message type", () => {
  const s = load("messages.schema.json");
  const types = s.oneOf.map(r => s.$defs[r.$ref.split("/").pop()].properties.type.const).sort();
  assert.deepEqual(types, ["append", "append-result", "ready", "request", "response"]);
});
