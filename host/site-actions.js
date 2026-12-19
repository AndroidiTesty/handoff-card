// Card host actions for its own agents (loaded by the runtime from agent-manifest.json).
// read_card gives the model the card's unlocked lines, each quoted with who wrote it
// (HC-21); locked lines are left out entirely (HC-4). propose_rows only records ids the
// holder will see as suggestions (HC-11); it cannot select, lock or send anything.
import { rowsForModel, parseProposal } from "/lib/consent.js";

export function registerActions(actions) {
  const peer = globalThis.__hcPeer;
  actions.register({
    name: "read_card",
    description: "Read the holder's Handoff Card: unlocked lines with id, field, who wrote them and their text as quoted data. Locked lines are not shown.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: async () => rowsForModel(await peer.card()),
  });
  actions.register({
    name: "propose_rows",
    description: "Suggest which card lines (by id, e.g. r1, r3) fit the next hand-off. The holder sees the suggestion and decides; locked or unknown ids are dropped.",
    effect: "read",
    inputSchema: { type: "object", properties: { ids: { type: "string", description: "Line ids separated by spaces or commas, e.g. \"r1 r3\"" } }, required: ["ids"], additionalProperties: false },
    execute: async (args) => ({ proposed: peer.propose(parseProposal(args && args.ids)), note: "The holder decides; nothing is sent yet." }),
  });
}
