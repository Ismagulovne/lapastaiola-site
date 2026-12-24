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

// "How we make it" loops: play only while on screen, never with reduced motion or Save-Data;
// a visible button pauses them all (WCAG 2.2.2).
(() => {
  const vids = document.querySelectorAll("video[data-loop]");
  if (!vids.length || !("IntersectionObserver" in window)) return;
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (navigator.connection && navigator.connection.saveData) return;
  let paused = false;
  const seen = new Set();
  const play = v => { const p = v.play(); if (p && p.catch) p.catch(() => {}); };
  const io = new IntersectionObserver(es => es.forEach(e => {
    const v = e.target;
    if (e.isIntersecting) { seen.add(v); if (!paused) play(v); } else { seen.delete(v); v.pause(); }
  }), { threshold: 0.25 });
  vids.forEach(v => io.observe(v));
  const btn = document.querySelector(".make-toggle");
  if (!btn) return;
  btn.hidden = false;
  btn.setAttribute("aria-pressed", "false");
  btn.addEventListener("click", () => {
    paused = !paused;
    btn.textContent = paused ? btn.dataset.play : btn.dataset.pause;
    btn.setAttribute("aria-pressed", String(paused));
    vids.forEach(v => { if (paused) v.pause(); else if (seen.has(v)) play(v); });
  });
})();
