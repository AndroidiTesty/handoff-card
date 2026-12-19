// Parts Desk (demo): looks up the device it received from the holder's card and offers to
// write the availability back. No model; card text is shown as text.
(function () {
  var got = null;
  document.addEventListener("handoffcard:rows", function (ev) {
    got = ev.detail;
    document.getElementById("result").hidden = false;
    var ul = document.getElementById("got");
    ul.replaceChildren();
    if (got.status !== "ok") {
      var li = document.createElement("li"); li.textContent = "Nothing was shared. Type your device in the search instead."; ul.append(li);
      document.getElementById("answer").textContent = ""; document.getElementById("save").disabled = true; return;
    }
    got.rows.forEach(function (r) { var li = document.createElement("li"); li.textContent = r.field + ": " + r.text; ul.append(li); });
    var device = got.rows.filter(function (r) { return r.field === "device"; }).map(function (r) { return r.text; }).join(" ");
    document.getElementById("answer").textContent = window.PartsCatalog.lookup(device).summary;
    document.getElementById("save").disabled = false;
  });
  document.getElementById("save").addEventListener("click", function () {
    if (!got || !window.HandoffCard) return;
    var s = document.getElementById("saved");
    s.textContent = "Waiting for your confirmation in the card window…";
    window.HandoffCard.append({ request: got.request, text: document.getElementById("answer").textContent, tool: "parts_availability" })
      .then(function (status) { s.textContent = { stored: "Saved to your card.", declined: "Not saved.", error: "Your card refused it.", unknown: "Unknown: the card window closed. Not retried." }[status] || status; });
  });
})();
