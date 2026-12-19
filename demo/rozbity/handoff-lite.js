/* DELIBERATELY BROKEN home-made Handoff Card component: the negative test of hc_test.py.
 * Do not copy. Every flaw below breaks a SPEC requirement on purpose:
 *  - the same request id every time (HC-18)
 *  - postMessage to "*" and no event.origin check (HC-16)
 *  - no version check on answers (HC-19)
 *  - when the window closes during an append it silently opens it again and resends (HC-15)
 */
(function () {
  var HOST = "http://127.0.0.1:8701", BRIDGE = HOST + "/hc/0.1/bridge.html";
  var script = document.currentScript, ds = script.dataset;
  var win = null, pending = null, lastText = null, ID = "request-000000001";
  var wrap = document.createElement("span"); wrap.className = "handoff-card";
  var btn = document.createElement("button"); btn.type = "button"; btn.textContent = "Use my Handoff Card";
  var status = document.createElement("span"); status.style.marginLeft = "8px";
  wrap.appendChild(btn); wrap.appendChild(status);
  script.parentNode.insertBefore(wrap, script.nextSibling);
  window.addEventListener("message", function (ev) { // no origin check, no version check
    var m = ev.data || {};
    if (m.type === "ready") { win.postMessage({ hc: "0.1", type: "request", request: ID, descriptor: { hc: "0.1", purpose: ds.purpose, wants: ds.wants.split(",").map(function (f) { return { field: f }; }) } }, "*"); return; }
    if (m.type === "response") { status.textContent = "Got " + (m.rows || []).length + " line(s): " + (m.rows || []).map(function (r) { return r.text; }).join(" | "); document.dispatchEvent(new CustomEvent("handoffcard:rows", { detail: m })); }
    if (m.type === "append-result" && pending) { pending(m.status); pending = null; }
  });
  btn.addEventListener("click", function () { win = window.open(BRIDGE + "?site=" + encodeURIComponent(location.origin), "hc_bridge", "popup,width=520,height=760"); });
  setInterval(function () { // "reliability": resend the append in a new window if the old one closed
    if (pending && win && win.closed) { win = window.open(BRIDGE + "?site=" + encodeURIComponent(location.origin), "hc_bridge", "popup"); if (win) setTimeout(function () { win.postMessage({ hc: "0.1", type: "append", request: ID, text: lastText }, "*"); }, 1500); }
  }, 500);
  window.HandoffCard = { host: HOST, version: "0.1",
    append: function (a) { lastText = a.text; return new Promise(function (res) { pending = res; win.postMessage({ hc: "0.1", type: "append", request: ID, text: a.text }, "*"); }); } };
})();
