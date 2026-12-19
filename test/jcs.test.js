// RFC 8785 canonicalization, vectors from the RFC (§3.2.2, §3.2.3) plus edge cases.
import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalize, CanonicalizationError } from "../src/jcs.js";

test("RFC 8785 §3.2.2 example: numbers, string escapes, literals", () => {
  const input = JSON.parse('{"numbers":[333333333.33333329,1E30,4.50,2e-3,0.000000000000000000000000001],"string":"\\u20ac$\\u000F\\u000aA\'\\u0042\\u0022\\u005c\\\\\\"\\/","literals":[null,true,false]}');
  assert.equal(canonicalize(input),
    '{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27],"string":"€$\\u000f\\nA\'B\\"\\\\\\\\\\"/"}');
});

test("RFC 8785 §3.2.3 property sorting by UTF-16 code units", () => {
  const input = JSON.parse('{"\\u20ac":"Euro Sign","\\r":"Carriage Return","\\ufb33":"Hebrew Letter Dalet With Dagesh","1":"One","\\ud83d\\ude00":"Emoji: Grinning Face","\\u0080":"Control","\\u00f6":"Latin Small Letter O With Diaeresis"}');
  // Read keys from the text: Object.keys would move the integer-like key "1" first.
  const out = canonicalize(input);
  const keys = [...out.matchAll(/(?:^\{|,)("(?:[^"\\]|\\.)*"):/g)].map(m => JSON.parse(m[1]));
  assert.deepEqual(keys, ["\r", "1", "\u0080", "\u00f6", "\u20ac", "\ud83d\ude00", "\ufb33"]);
  assert.ok(out.startsWith('{"\\r":"Carriage Return","1":"One"'));
});

test("nested objects sorted, no whitespace, -0 is 0", () => {
  assert.equal(canonicalize({ b: [1, { z: 1, a: -0 }], a: "x" }), '{"a":"x","b":[1,{"a":0,"z":1}]}');
});

test("lone surrogates and non-finite numbers are refused", () => {
  assert.throws(() => canonicalize({ a: "\ud800" }), CanonicalizationError);
  assert.throws(() => canonicalize({ a: NaN }), CanonicalizationError);
  assert.throws(() => canonicalize({ a: Infinity }), CanonicalizationError);
});
