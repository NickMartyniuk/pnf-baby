(function () {
  var cfg = window.PNF_AB;
  if (!cfg || !cfg.count || !cfg.variant) return;

  function sendClick() {
    var payload = JSON.stringify({ variant: cfg.variant, event: "cta_click" });
    if (navigator.sendBeacon) {
      navigator.sendBeacon("/api/ab-event", new Blob([payload], { type: "application/json" }));
      return;
    }
    fetch("/api/ab-event", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: payload,
      keepalive: true
    }).catch(function () {});
  }

  document.querySelectorAll("a[data-ab-cta]").forEach(function (link) {
    link.addEventListener("click", sendClick);
  });
})();
