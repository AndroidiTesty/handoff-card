// Scripted demo model (host/runtime/llm.js, HANDOFF_PATCH.md): steps in order, skip tools the
// agent does not have, reply templates, CRUSE text unwrapped, no script -> plain mock.
import test from "node:test";
import assert from "node:assert/strict";
import { scriptedCompletion } from "../host/runtime/llm.js";

const tool = name => ({ type: "function", function: { name, parameters: { type: "object" } } });
const script = {
  steps: [
    { call: "website_x", args: { q: "{request}" } },
    { call: "helper", args: { request: "lines: {website_x.rows|lines}" } },
  ],
  reply: [
    { needs: "helper", if: "phone", say: "Done: {helper} ({website_x.status})" },
    { say: "Fallback for {request}" },
  ],
};

test("steps run in order with filled arguments", () => {
  const r = scriptedCompletion(script, [{ role: "user", content: "my phone" }], [tool("website_x"), tool("helper")]);
  assert.equal(r.toolCalls[0].function.name, "website_x");
  assert.deepEqual(JSON.parse(r.toolCalls[0].function.arguments), { q: "my phone" });
  const msgs = [
    { role: "user", content: "my phone" },
    { role: "assistant", tool_calls: r.toolCalls },
    { role: "tool", name: "website_x", content: JSON.stringify({ result: { status: "ok", rows: [{ field: "device", text: "Acme Phone 7" }] } }) },
  ];
  const r2 = scriptedCompletion(script, msgs, [tool("website_x"), tool("helper")]);
  assert.deepEqual(JSON.parse(r2.toolCalls[0].function.arguments), { request: "lines: device: Acme Phone 7" });
  msgs.push({ role: "assistant", tool_calls: r2.toolCalls }, { role: "tool", name: "helper", content: JSON.stringify({ cruse: 1, text: "Booked." }) });
  const r3 = scriptedCompletion(script, msgs, [tool("website_x"), tool("helper")]);
  assert.equal(r3.toolCalls.length, 0);
  assert.equal(r3.content, "Done: Booked. (ok)");
});

test("a step whose tool the agent lacks is skipped; reply needs falls through", () => {
  const msgs = [{ role: "user", content: "a laptop" }];
  const r = scriptedCompletion(script, msgs, [tool("helper")]);
  assert.equal(r.toolCalls[0].function.name, "helper");
  msgs.push({ role: "assistant", tool_calls: r.toolCalls }, { role: "tool", name: "helper", content: "x" });
  assert.equal(scriptedCompletion(script, msgs, [tool("helper")]).content, "Fallback for a laptop");
});

test("no script gives null (the plain mock runs)", () => {
  assert.equal(scriptedCompletion(undefined, [{ role: "user", content: "x" }], []), null);
});
