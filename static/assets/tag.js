// Google tag (GA4 + Google Ads) and lead events. The build adds this script only when IDs are set
// in content/settings.json → "analytics". gtag.js is loaded after the page has finished loading,
// so it never slows the first paint. Browsers that send Global Privacy Control get no ad cookies.
(() => {
  const d = (document.currentScript || {}).dataset || {};
  const ga4 = d.ga4 || "", ads = d.ads || "";
  if (!ga4 && !ads) return;
  let labels = {};
  try { labels = JSON.parse(d.labels || "{}") || {}; } catch { labels = {}; }

  const w = window;
  w.dataLayer = w.dataLayer || [];
  function gtag() { w.dataLayer.push(arguments); }
  w.gtag = gtag;
  const optOut = navigator.globalPrivacyControl === true;
  const ad = optOut ? "denied" : "granted";
  gtag("consent", "default", { analytics_storage: "granted", ad_storage: ad, ad_user_data: ad, ad_personalization: ad });
  gtag("js", new Date());
  if (ga4) gtag("config", ga4);
  if (ads) gtag("config", ads);

  const load = () => {
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(ga4 || ads);
    document.head.appendChild(s);
  };
  const idle = fn => ("requestIdleCallback" in w ? w.requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 1));
  if (document.readyState === "complete") idle(load);
  else w.addEventListener("load", () => idle(load), { once: true });

  // One event per lead action; the Ads conversion fires only when its label is configured.
  const track = (name, params, key) => {
    gtag("event", name, params);
    if (ads && typeof labels[key] === "string" && labels[key]) gtag("event", "conversion", { send_to: ads + "/" + labels[key] });
  };
  const MAPS = /^https?:\/\/(www\.)?(google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|maps\.app\.goo\.gl)/i;

  document.addEventListener("click", e => {
    const a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a) return;
    const href = a.getAttribute("href") || "";
    const params = { link_page: location.pathname };
    const lead = a.getAttribute("data-lead");
    if (/^tel:/i.test(href)) track("click_call", params, "call");
    else if (lead && /^mailto:/i.test(href)) track("generate_lead", { form: lead, link_page: location.pathname }, lead);
    else if (/^mailto:/i.test(href)) track("click_email", params, "email");
    else if (MAPS.test(href)) track("click_directions", params, "directions");
  }, true);

  // Booking links with data-lead (pasta classes) count as leads, not plain email clicks.
  // Request forms (catering, meal kits) open the visitor's email app; count only valid submits.
  document.addEventListener("submit", e => {
    const f = e.target;
    if (!f || !f.matches || !f.matches("form.request") || !f.checkValidity()) return;
    const kind = f.dataset.kind || "request";
    track("generate_lead", { form: kind, link_page: location.pathname }, kind);
  }, true);
})();
