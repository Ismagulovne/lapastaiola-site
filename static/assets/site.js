// Closes the menu and language dropdowns on outside click or Escape.
(() => {
  const close = except => document.querySelectorAll("details.lang[open], details.menu[open]").forEach(d => { if (d !== except) d.open = false; });
  document.addEventListener("click", e => close(e.target.closest("details")));
  document.addEventListener("keydown", e => { if (e.key === "Escape") close(null); });
})();
// Anti-clickjacking: the site must not run inside another site's frame (a meta CSP cannot forbid framing).
(() => {
  if (window.top === window.self) return;
  try { window.top.location.replace(window.location.href); } catch { document.documentElement.style.display = "none"; }
})();
// Holiday notice: hidden once its last day (data-until, YYYY-MM-DD) has passed, even if the site was not rebuilt.
(() => {
  const n = document.querySelector(".holiday[data-until]");
  if (!n) return;
  const t = new Date(); t.setMinutes(t.getMinutes() - t.getTimezoneOffset());
  if (t.toISOString().slice(0, 10) > n.dataset.until) n.hidden = true;
})();
