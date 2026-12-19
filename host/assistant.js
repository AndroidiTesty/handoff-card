// Case assistant on the card host: the [AW] runtime (host/runtime, patched, see
// runtime/HANDOFF_PATCH.md) with the Handoff Card peer hooks attached (src/peer.js).
// One dialog per hand-off: first "load the network from this origin?" (contact consent,
// nothing from the card yet), then, in the same dialog, the card lines to share.
import { PeerHandoff } from "/lib/peer.js";
import { store, activeCardId, notifyChanged, el, renderConsent, renderConfirm, refuseFramed } from "/ui.js";

refuseFramed();
const $ = s => document.querySelector(s);
const dialog = $("#hc-dialog"), box = $("#hc-box"), errors = $("#errors");
$("#host-origin").textContent = location.origin;
const showError = (code, msg) => { errors.textContent = (errors.textContent ? errors.textContent + "\n" : "") + `${code}: ${msg}`; };
const open = () => { if (!dialog.open) dialog.showModal(); };
const close = () => { if (dialog.open) dialog.close(); };
dialog.addEventListener("cancel", e => e.preventDefault()); // Esc does not answer for the holder

const session = {
  get: k => { try { return JSON.parse(sessionStorage.getItem("hc." + k)); } catch { return null; } },
  set: (k, v) => { try { sessionStorage.setItem("hc." + k, JSON.stringify(v)); } catch {} },
};

async function main() {
  const cardId = await activeCardId();
  if (!cardId) { $("#assistant-status").replaceChildren("There is no card in this browser yet. ", el("a", { href: "/" }, "Make one first")); return; }
  const peer = new PeerHandoff({
    store, cardId, session,
    ui: {
      consentPeer: async (view, info) => {
        open();
        const r = await renderConsent(box, view, info);
        box.replaceChildren(el("p", { id: "hc-progress" }, r ? `Sending the lines you chose to ${info.origin}…` : "Nothing was shared."));
        notifyChanged();
        if (!r) setTimeout(close, 600);
        return r;
      },
      confirmAnswer: async info => {
        open();
        const r = await renderConfirm(box, info);
        close(); notifyChanged();
        return r;
      },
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
    if (!info.handoff) return runtimeConsent(info);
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
  $("#assistant-status").textContent = "Assistant connected. Try: “Ask the repair advice desk whether my phone is worth repairing.”";
  window.__hcAssistant = { engine, peer };
}

main().catch(e => { showError(e.code || "error", e.message); $("#assistant-status").textContent = "The assistant could not load. Your card still works."; console.error(e); });
