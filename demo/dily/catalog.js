// Parts Desk (demo): a fixed parts table. Shared by the page (site.js) and the agents' action.
(function (g) {
  var PARTS = [
    { match: /acme phone 7/i, part: "Acme Phone 7 screen and digitizer assembly", sku: "AP7-SCR-01", price_usd: 64, stock: 3 },
    { match: /acme phone 7/i, part: "Acme Phone 7 battery", sku: "AP7-BAT-02", price_usd: 29, stock: 0 },
    { match: /acme phone 6/i, part: "Acme Phone 6 screen assembly", sku: "AP6-SCR-01", price_usd: 52, stock: 1 },
  ];
  function lookup(text) {
    var t = String(text || "");
    var hits = PARTS.filter(function (p) { return p.match.test(t); });
    if (!hits.length) return { found: false, parts: [], summary: "Parts Desk: we have no parts listed for that device." };
    var lines = hits.map(function (p) { return p.part + " (" + p.sku + "): " + (p.stock ? p.stock + " in stock" : "out of stock") + ", " + p.price_usd + " USD"; });
    return { found: true, parts: hits.map(function (p) { return { part: p.part, sku: p.sku, price_usd: p.price_usd, stock: p.stock }; }),
             summary: "Parts Desk availability: " + lines.join("; ") + ". Prices are for the part only." };
  }
  g.PartsCatalog = { lookup: lookup };
})(typeof window !== "undefined" ? window : globalThis);
