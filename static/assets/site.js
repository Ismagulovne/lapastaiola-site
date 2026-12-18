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
