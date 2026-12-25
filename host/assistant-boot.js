// Case assistant on the card host, shared by the card page (/) and /assistant.html: the [AW]
// runtime (host/runtime, patched, see runtime/HANDOFF_PATCH.md) with the Handoff Card peer
// hooks attached (src/peer.js). One dialog per hand-off: first "load the network from this
// origin?" (contact consent, nothing from the card yet), then, in the same dialog, the card
// lines to share. The page calls refuseFramed() itself before it starts this (HC-17).
import { PeerHandoff } from "/lib/peer.js";
import { store, notifyChanged, el, renderConsent, renderConfirm } from "/ui.js";

const session = {
  get: k => { try { return JSON.parse(sessionStorage.getItem("hc." + k)); } catch { return null; } },
  set: (k, v) => { try { sessionStorage.setItem("hc." + k, JSON.stringify(v)); } catch {} },
};

/**
 * Boot the assistant into `#agent-app`. `cardId` is the card it hands off from; the card page
 * changes it later with the returned `setCard(id)` (new card, import, delete).
 * Needs on the page: #hc-dialog with #hc-box, #errors, #mode and #assistant-status.
 */
export async function startAssistant({ cardId, statusText }) {
  const $ = s => document.querySelector(s);
  const dialog = $("#hc-dialog"), box = $("#hc-box"), errors = $("#errors");
  const showError = (code, msg) => { errors.textContent = (errors.textContent ? errors.textContent + "\n" : "") + `${code}: ${msg}`; };
  const open = () => { if (!dialog.open) dialog.showModal(); };
  const close = () => { if (dialog.open) dialog.close(); };
  dialog.addEventListener("cancel", e => e.preventDefault()); // Esc does not answer for the holder

  const peer = new PeerHandoff({
    store, cardId, session,
    ui: {
      consentPeer: async (view, info) => {
        open();
        const r = await renderConsent(box, view, info);
        box.replaceChildren(el("p", { id: "hc-progress" }, r ? `Sending the lines you chose to ${info.origin}…` : "Nothing was shared."));
        if (!r) setTimeout(close, 600);
        return r;
      },
      confirmAnswer: async info => {
        open();
        const r = await renderConfirm(box, info);
        close();
        return r;
      },
      changed: notifyChanged, // after the card is stored, so whoever reads it sees the new line or log entry
      error: showError,
    },
  });
  globalThis.__hcPeer = peer;
  const { boot } = await import("/runtime/index.js");
  const booted = await boot("#agent-app", { originUrl: location.origin, sandboxWorkerUrl: "/runtime/sandbox-worker.js" });
  const engine = booted.engine;
  engine.handoff = peer;
  const runtimeConsent = engine.onConsent;
  // Contact consent for a hand-off opens the Handoff dialog; other consents (a partner's
  // own further hop, MCP) keep the runtime's card ([AW] per-hop consent).
  engine.onConsent = async info => {
    if (!info.handoff) {
      close(); // that card is in the chat; the open hand-off window would cover it
      return runtimeConsent(info);
    }
    open();
    const decision = await new Promise(resolve => {
      const allow = el("button", { class: "primary", id: "hc-contact-allow", onclick: () => resolve("allow") }, "Continue");
      const no = el("button", { id: "hc-contact-decline", onclick: () => resolve("decline") }, "Don't contact");
      box.replaceChildren(el("div", { class: "consent" },
        el("h2", {}, "Hand your case to another site?"),
        el("p", {}, "Your assistant wants to load the agents of"),
        el("div", { class: "who", id: "hc-origin" }, new URL(info.peerUrl).origin),
        el("p", { class: "hint" }, "Network: ", el("span", { class: "mono" }, info.peerUrl)),
        el("p", {}, "Next you will see exactly which lines of your card it asks for, and pick them. Nothing from your card is sent at this step; your browser only reads the site's public files."),
        el("div", { class: "actions" }, allow, no)));
    });
    box.replaceChildren(el("p", { id: "hc-progress" }, decision === "allow" ? "Reading what the site asks for…" : "Not contacted."));
    if (decision !== "allow") setTimeout(close, 600);
    return decision;
  };
  $("#mode").textContent = engine.mockLLM ? "scripted demo, no model" : "live model (your key)";
  $("#assistant-status").textContent = statusText(engine);
  const api = { engine, peer, setCard: id => { peer.cardId = id; } };
  window.__hcAssistant = api;
  return api;
}
