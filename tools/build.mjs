// Builds the multilingual La Pastaiola website into website/dist/ from website/content/*.json + website/static/.
// Usage: node tools/build.mjs        (Node 18+, standard library only)
//
// Content is edited in the admin panel (/admin/) or directly in content/*.json:
//   settings.json  business info, hours, announcement, languages
//   catalog.json   products and collections (localized fields: { en, it, es })
//   pages.json     page texts
//   strings.json   interface labels
// English lives at the site root with the old Shopify URLs (/products/x/, /collections/x/, /pages/x/);
// other languages are under /it/ and /es/. Empty translations fall back to English.
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { selfHostFonts, minifyCss, optimizeImages } from "./perf.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "dist");
const SITE_URL = "https://lapastaiola.co";
const load = f => JSON.parse(readFileSync(join(ROOT, "content", f), "utf8"));
const settings = load("settings.json"), pagesTxt = load("pages.json"), strings = load("strings.json"), catalog = load("catalog.json");

const LANGS = settings.languages?.length ? settings.languages : ["en"];
const DEFAULT = "en";
const LANG_NAMES = { en: "English", it: "Italiano", es: "Español" };
const LOCALES = { en: "en_US", it: "it_IT", es: "es_US" };
const BUILD = Date.now().toString(36);
// Holiday notice (content/pages.json → holiday): shown on every page until the "until" date (YYYY-MM-DD, shop time);
// site.js also hides it in the browser after that date, so an old build never shows stale hours.
const TODAY = new Date().toISOString().slice(0, 10);

// Analytics: Google tag only when valid IDs are set in settings.json → analytics (empty = no tracking at all).
const AN = settings.analytics || {};
const validId = (v, re, name) => { v = String(v ?? "").trim(); if (v && !re.test(v)) console.warn(`analytics: ignoring invalid ${name} "${v}"`); return re.test(v) ? v : ""; };
const GA4_ID = validId(AN.ga4_id, /^G-[A-Z0-9]{4,20}$/, "ga4_id");
const ADS_ID = validId(AN.ads_id, /^AW-\d{6,15}$/, "ads_id");
const ADS_LABELS = Object.fromEntries(Object.entries(AN.ads_labels || {})
  .filter(([k, v]) => /^[a-z_]{1,20}$/.test(k) && /^[A-Za-z0-9_-]{4,40}$/.test(String(v ?? "").trim()))
  .map(([k, v]) => [k, String(v).trim()]));
const TRACKING = Boolean(GA4_ID || ADS_ID);

// Forms: with a Web3Forms access key (settings.json → forms.web3forms_key) request and order forms are emailed
// to the shop directly; without one they open the visitor's email app with the message filled in, as before.
const KEY_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FORM_KEY = (() => {
  const v = String(settings.forms?.web3forms_key ?? "").trim();
  if (v && !KEY_RE.test(v)) console.warn("forms: ignoring invalid web3forms_key");
  return KEY_RE.test(v) ? v : "";
})();
// hCaptcha (free with Web3Forms, no own keys): on by default whenever a key is set; "hcaptcha": false turns it off.
const CAPTCHA = Boolean(FORM_KEY) && settings.forms?.hcaptcha !== false;

// Content Security Policy for public pages: scripts only from this site, Google tag/Ads and (with a form key)
// Web3Forms/hCaptcha; no plugins, no <base> hijacking. Images and network calls stay open to https so ad
// measurement keeps working. Framing by other sites is blocked in site.js (a meta CSP cannot do that).
const CSP = [
  "default-src 'self'",
  `script-src 'self'${TRACKING ? " https://*.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://www.google.com" : ""}${CAPTCHA ? " https://web3forms.com https://hcaptcha.com https://*.hcaptcha.com" : ""}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com" + (CAPTCHA ? " https://hcaptcha.com https://*.hcaptcha.com" : ""),
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: https:",
  "connect-src 'self' https:",
  `frame-src ${TRACKING || CAPTCHA ? [TRACKING ? "https://td.doubleclick.net https://www.googletagmanager.com" : "", CAPTCHA ? "https://hcaptcha.com https://*.hcaptcha.com" : ""].filter(Boolean).join(" ") : "'none'"}`,
  "object-src 'none'", "base-uri 'self'", "form-action 'self'"
].join("; ");

// ---------- helpers ----------
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const tr = (v, lang) => (v && typeof v === "object") ? (v[lang] || v[DEFAULT] || "") : (v ?? "");
const S = (key, lang) => tr(strings[key], lang) || key;
const P = (page, field, lang) => tr(pagesTxt[page]?.[field], lang);
const money = n => "$" + Number(n).toFixed(2);
// Valid positive price or null (bad or empty values from the admin are hidden instead of showing "$NaN").
const num = v => { if (v === "" || v === null || v === undefined) return null; const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
const pricesOf = p => (p.variants?.length ? p.variants.map(v => num(v.price)) : [num(p.price)]).filter(n => n !== null);
const plain = html => String(html).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const prefix = lang => (lang === DEFAULT ? "" : `/${lang}`);
const L = (lang, path) => prefix(lang) + path;

const tel = "+" + settings.phone.replace(/\D/g, "");
const cityLine = `${settings.city}, ${settings.state} ${settings.zip}`;
const products = catalog.products.filter(p => !p.hidden);
const HOLIDAY = /^\d{4}-\d{2}-\d{2}$/.test(pagesTxt.holiday?.until || "") && pagesTxt.holiday.until >= TODAY && P("holiday", "text", DEFAULT) ? pagesTxt.holiday.until : "";
const prod = h => products.find(p => p.handle === h);
const col = h => catalog.collections.find(c => c.handle === h);
const shopCols = catalog.collections.filter(c => c.show_in_shop);
const imgOf = p => (p.image ? `/img/p/${p.image}` : "/img/logo.png");
// Products sold by weight carry "unit": "lb"; their prices read "$16.98 / lb" and the order form takes pounds.
const byLb = p => p.unit === "lb";
const per = (p, lang) => (byLb(p) ? ` ${S("per_lb", lang)}` : "");
const priceLabel = (p, lang) => {
  const prices = pricesOf(p);
  if (!prices.length) return "";
  const lo = Math.min(...prices), hi = Math.max(...prices);
  return (lo === hi ? money(lo) : `${S("price_from", lang)} ${money(lo)}`) + per(p, lang);
};
// Search snippet: trimmed at a word boundary to about 155 characters.
const clip = (text, max = 155) => {
  const t = plain(text);
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return cut.slice(0, cut.lastIndexOf(" ") > 80 ? cut.lastIndexOf(" ") : cut.length).replace(/[,.;:\s–-]+$/, "") + "…";
};
// Product/collection snippets lead with the name and the local context, then the product's own text.
const seoDesc = (name, text, lang, key = "seo_product") => clip(`${name}: ${S(key, lang)} ${plain(text)}`);
const mailto = (subject, body = "") =>
  `mailto:${settings.email}?subject=${encodeURIComponent(subject)}${body ? "&body=" + encodeURIComponent(body) : ""}`;

const validTime = t => /^([01]?\d|2[0-3]):[0-5]\d$/.test(String(t || ""));
function fmtTime(hhmm, lang) {
  if (!validTime(hhmm)) return "";
  const [h, m] = hhmm.split(":").map(Number);
  if (lang !== "en") return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  const ap = h < 12 ? "am" : "pm", h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, "0")} ${ap}` : `${h12} ${ap}`;
}
const hoursTable = lang => `<table class="hours">${settings.hours.map(d =>
  `<tr><th scope="row">${esc(S("day_" + d.day, lang))}</th><td>${d.closed ? esc(S("closed", lang)) : (validTime(d.open) && validTime(d.close) ? `${fmtTime(d.open, lang)} – ${fmtTime(d.close, lang)}` : "–")}</td></tr>`).join("")}</table>`;

// ---------- output ----------
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
cpSync(join(ROOT, "static"), OUT, { recursive: true });
// Speed: fonts served from the site itself (in CI), CSS inlined and minified into every page.
const FONTS = await selfHostFonts(OUT);
const CSS = minifyCss((FONTS ? FONTS.css : "") + readFileSync(join(ROOT, "static", "assets", "style.css"), "utf8"));
const HEAD_ASSETS = FONTS
  ? FONTS.preloads.map(u => `<link rel="preload" as="font" type="font/woff2" href="${u}" crossorigin>`).join("\n") + `
<style>${CSS}</style>`
  : `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@500;700&family=Questrial&display=swap" rel="stylesheet">
<style>${CSS}</style>`;
const written = [];

// Root-relative links become page-relative so the site also works under a sub-path.
function relativize(html, path) {
  const segs = path.split("/").filter(Boolean);
  const depth = path.endsWith("/") ? segs.length : segs.length - 1;
  const pre = depth ? "../".repeat(depth) : "./";
  return html
    .replace(/(href|src|poster)="\/(?!\/)/g, `$1="${pre}`)
    .replace(/url\('\/(?!\/)/g, `url('${pre}`)
    .replace(/(content="0; url=)\/(?!\/)/g, `$1${pre}`);
}
function write(path, html, { sitemap = true, base = null } = {}) {
  const file = /\.[a-z]+$/.test(path) ? join(OUT, path) : join(OUT, path, "index.html");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, relativize(html, path));
  if (sitemap) written.push({ path, base });
}
const redirect = (path, to) => write(path,
  `<!doctype html><meta charset="utf-8"><title>Redirecting…</title><meta name="robots" content="noindex"><link rel="canonical" href="${SITE_URL}${to}"><meta http-equiv="refresh" content="0; url=${to}"><a href="${to}">Continue</a>`,
  { sitemap: false });

const NAV = [
  ["/collections/all/", "nav_shop"], ["/pages/book-master-class-1/", "nav_classes"], ["/pages/caterings-1/", "nav_catering"],
  ["/pages/meal-kits/", "nav_meal_kits"], ["/pages/our-shop/", "nav_our_shop"], ["/pages/about-us/", "nav_about"], ["/pages/contact-us/", "nav_contact"]
];
const GLOBE = `<svg class="globe" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="9.2"/><path d="M2.8 12h18.4M12 2.8c2.6 2.6 3.9 5.6 3.9 9.2s-1.3 6.6-3.9 9.2M12 2.8C9.4 5.4 8.1 8.4 8.1 12s1.3 6.6 3.9 9.2"/></svg>`;

// Brand glyphs for the footer social links (simple single-path marks, drawn in currentColor).
const ICON_INSTAGRAM = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="3" width="18" height="18" rx="5.2"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.4" cy="6.6" r="1.1" fill="currentColor" stroke="none"/></svg>`;
const ICON_FACEBOOK = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="currentColor"><path d="M13.6 21v-7.4h2.5l.4-2.9h-2.9V8.9c0-.8.2-1.4 1.4-1.4h1.6V4.9c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.1H8v2.9h2.5V21h3.1z"/></svg>`;

function langSwitcher(lang, path) {
  if (path.endsWith(".html")) path = "/"; // 404 page: offer each language's home
  return `<details class="lang">
  <summary aria-label="${esc(S("language", lang))}" title="${esc(S("language", lang))}">${GLOBE}<span>${lang.toUpperCase()}</span></summary>
  <ul class="lang-panel">${LANGS.map(l => `<li><a href="${L(l, path)}" hreflang="${l}" lang="${l}"${l === lang ? ' aria-current="true"' : ""}><b>${l.toUpperCase()}</b> ${LANG_NAMES[l] || l}</a></li>`).join("")}</ul>
</details>`;
}

// "How we make it" on the home page: short silent loops (played by site.js only while visible) and a photo.
function makeBlock(lang) {
  const m = pagesTxt.home?.make;
  if (!m || !Array.isArray(m.steps) || !m.steps.length) return "";
  const steps = m.steps.map((st, i) => {
    const t = esc(tr(st.title, lang)), img = `/img/make/${st.media}.jpg`;
    const media = st.video
      ? `<video class="make-media" muted loop playsinline preload="none" poster="${img}" width="600" height="800" aria-label="${t}" data-loop><source src="/img/make/${st.media}.mp4" type="video/mp4"></video>`
      : `<img class="make-media" src="${img}" alt="${t}" loading="lazy" decoding="async" width="600" height="800" sizes="(max-width: 600px) 92vw, 280px">`;
    return `<li class="make-step">${media}<h3><span class="make-n">${i + 1}</span>${t}</h3><p>${esc(tr(st.text, lang))}</p></li>`;
  }).join("");
  return `<section class="section make" id="how-we-make-it"><div class="wrap">
  <h2 class="section-title">${esc(tr(m.title, lang))}</h2>
  <p class="lead center">${esc(tr(m.lead, lang))}</p>
  <p class="center"><button type="button" class="pill pill-outline pill-sm make-toggle" data-pause="${esc(tr(m.pause, lang))}" data-play="${esc(tr(m.play, lang))}" hidden>${esc(tr(m.pause, lang))}</button></p>
  <ol class="make-steps">${steps}</ol>
</div></section>`;
}

function layout({ lang, path, title, description, body, image = "/img/og.jpg", jsonld, home = false, ogType = "website", preload = null, noindex = false }) {
  const full = home ? `${settings.name} · ${title}` : `${title} · ${settings.name}`;
  const desc = clip(description || P("home", "description", lang));
  const ld = [].concat(jsonld || []);
  const nav = NAV.map(([h, k]) => `<a href="${L(lang, h)}"${path.startsWith(h) ? ' aria-current="page"' : ""}>${esc(S(k, lang))}</a>`).join("");
  const alternates = LANGS.map(l => `<link rel="alternate" hreflang="${l}" href="${SITE_URL}${L(l, path)}">`).join("\n") +
    `\n<link rel="alternate" hreflang="x-default" href="${SITE_URL}${path}">`;
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>${esc(full)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE_URL}${L(lang, path)}">
${alternates}
<meta property="og:site_name" content="${esc(settings.name)}">
<meta property="og:locale" content="${LOCALES[lang] || lang}">
${LANGS.filter(l => l !== lang).map(l => `<meta property="og:locale:alternate" content="${LOCALES[l] || l}">`).join("\n")}
<meta property="og:title" content="${esc(full)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE_URL}${L(lang, path)}">
<meta property="og:image" content="${SITE_URL}${image}">
<meta property="og:image:alt" content="${esc(title)}">
<meta property="og:type" content="${ogType}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0e1b4d">
${noindex ? `<meta name="robots" content="noindex">` : `<meta name="robots" content="index, follow, max-image-preview:large">`}
<link rel="icon" href="/img/logo.png">
<link rel="apple-touch-icon" href="/img/logo.png">
${preload ? `<link rel="preload" as="image" href="${preload}" fetchpriority="high">` : ""}
${HEAD_ASSETS}
<script src="/assets/site.js?v=${BUILD}" defer></script>
${TRACKING ? `<script src="/assets/tag.js?v=${BUILD}" defer data-ga4="${GA4_ID}" data-ads="${ADS_ID}" data-labels="${esc(JSON.stringify(ADS_LABELS))}"></script>` : ""}
${ld.map(j => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, "\\u003c")}</script>`).join("\n")}
</head>
<body>
<a class="skip" href="#main">${esc(S("skip", lang))}</a>
<div class="announce">${esc(tr(settings.announcement, lang))} · <a href="tel:${tel}">${esc(settings.phone)}</a></div>
${HOLIDAY ? `<div class="holiday" data-until="${esc(HOLIDAY)}"><div class="wrap"><p>${esc(P("holiday", "text", lang))}</p><a class="pill pill-sm" href="${L(lang, "/pages/order/")}">${esc(P("holiday", "button", lang))}</a></div></div>` : ""}
<header class="site-header">
  <div class="wrap header-row">
    <details class="menu">
      <summary aria-label="${esc(S("menu", lang))}"><span></span><span></span><span></span></summary>
      <nav class="menu-panel" aria-label="${esc(S("menu", lang))}">${nav}</nav>
    </details>
    <a class="brand" href="${L(lang, "/")}"><img src="/img/logo.png" alt="${esc(settings.name)}" width="180" height="90" sizes="180px"></a>
    <div class="header-actions">
      ${langSwitcher(lang, path)}
      <a class="pill pill-sm header-cta" href="${L(lang, "/pages/order/")}">${esc(S("order", lang))}</a>
    </div>
  </div>
  <nav class="wrap desktop-nav" aria-label="${esc(S("menu", lang))}">${nav}</nav>
</header>
<main id="main">
${body}
</main>
<footer class="site-footer">
  <div class="wrap footer-grid">
    <div>
      <h2>${esc(S("footer_visit", lang))}</h2>
      <p>${esc(settings.street)}<br>${esc(cityLine)}</p>
      <p><a href="tel:${tel}">${esc(settings.phone)}</a><br><a href="mailto:${settings.email}">${esc(settings.email)}</a></p>
    </div>
    <div><h2>${esc(S("footer_hours", lang))}</h2>${hoursTable(lang)}</div>
    <div><h2>${esc(S("footer_explore", lang))}</h2><ul class="plain">${NAV.map(([h, k]) => `<li><a href="${L(lang, h)}">${esc(S(k, lang))}</a></li>`).join("")}</ul></div>
    <div><h2>${esc(S("footer_follow", lang))}</h2><ul class="social">
      ${settings.instagram ? `<li><a href="${esc(settings.instagram)}" rel="noopener" target="_blank" aria-label="Instagram" title="Instagram">${ICON_INSTAGRAM}</a></li>` : ""}
      ${settings.facebook ? `<li><a href="${esc(settings.facebook)}" rel="noopener" target="_blank" aria-label="Facebook" title="Facebook">${ICON_FACEBOOK}</a></li>` : ""}
    </ul></div>
  </div>
  <div class="wrap legal">© ${new Date().getFullYear()} ${esc(settings.name)} · ${esc(settings.legal_name)} · <a href="${L(lang, "/pages/privacy-policy/")}">${esc(S("privacy", lang))}</a></div>
</footer>
</body>
</html>
`;
}

// h: heading level of the card names (h2 where the cards follow the page title directly).
const card = (p, lang, h = "h3") => `<a class="card" href="${L(lang, `/products/${p.handle}/`)}">
  <div class="card-media"><img src="${imgOf(p)}" alt="${esc(tr(p.title, lang))}" loading="lazy" decoding="async" width="450" height="450" sizes="(max-width: 719px) 46vw, (max-width: 1039px) 31vw, 280px"></div>
  <div class="card-body"><${h}>${esc(tr(p.title, lang))}</${h}><p class="price">${priceLabel(p, lang)}</p></div>
</a>`;
const grid = (list, lang, h) => `<div class="grid">${list.map(p => card(p, lang, h)).join("")}</div>`;
const colProducts = c => c.products.map(prod).filter(Boolean);

const orderBox = (what, lang, handle = "") => `<div class="order-box">
  <p><strong>${esc(S("how_to_order_title", lang))}</strong> ${esc(S("how_to_order_text", lang))}</p>
  <div class="actions">
    <a class="pill" href="${L(lang, "/pages/order/")}${handle ? `?item=${encodeURIComponent(handle)}` : ""}">${esc(S("order_online", lang))}</a>
    <a class="pill pill-outline" href="${mailto(`${S("order_subject", lang)}: ${what}`, S("order_body", lang).replace("{item}", what))}">${esc(S("order_by_email", lang))}</a>
    <a class="pill pill-outline" href="tel:${tel}">${esc(S("call", lang))} ${esc(settings.phone)}</a>
  </div>
</div>`;

// Shared form attributes: labels for the email text and the status messages, in the page language.
const formAttrs = (lang, kind, topic, dateLabel) => `class="request" data-kind="${esc(kind)}" data-topic="${esc(topic)}" data-to="${esc(settings.email)}" data-from="${esc(S("form_from", lang))}"${FORM_KEY ? ` data-key="${FORM_KEY}"` : ""} data-site="${esc(settings.name)}"
  data-l-name="${esc(S("form_name", lang))}" data-l-email="${esc(S("form_email", lang))}" data-l-phone="${esc(S("form_phone", lang))}" data-l-date="${esc(dateLabel || S("form_date", lang))}" data-l-guests="${esc(S("form_guests", lang))}"
  data-l-sending="${esc(S("form_sending", lang))}" data-l-sent="${esc(S("form_sent", lang))}" data-l-failed="${esc(S("form_failed", lang))}" data-l-fallback="${esc(S("form_fallback", lang))}" data-l-cards="${esc(S("form_cards_found", lang))}" data-l-captcha="${esc(S("form_captcha", lang))}" data-l-limit="${esc(S("form_limit", lang))}"`;
const formTail = (lang, sendKey = "form_send") => `<input type="checkbox" name="botcheck" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
  <p class="hint field-wide">${esc(S("form_no_cards", lang))}</p>
  ${CAPTCHA ? `<div class="h-captcha field-wide" data-captcha="true"></div>` : ""}
  <button class="pill" type="submit">${esc(S(sendKey, lang))}</button>
  <p class="form-status" role="status" aria-live="polite" hidden></p>
  <p class="hint">${esc(S(FORM_KEY ? "form_hint_direct" : "form_hint", lang))} <a href="mailto:${settings.email}">${esc(settings.email)}</a> · <a href="tel:${tel}">${esc(settings.phone)}</a></p>`;
const SCRIPT_FORMS = `<script src="/assets/request.js?v=${BUILD}" defer></script>`;
const requestForm = (topic, lang, kind = "request") => `<form ${formAttrs(lang, kind, topic)}>
  <div class="field"><label for="f-name">${esc(S("form_name", lang))}</label><input id="f-name" name="name" autocomplete="name" maxlength="120" required></div>
  <div class="field"><label for="f-email">${esc(S("form_email", lang))}</label><input id="f-email" name="email" type="email" autocomplete="email" maxlength="160" required></div>
  <div class="field"><label for="f-phone">${esc(S("form_phone", lang))}</label><input id="f-phone" name="phone" type="tel" autocomplete="tel" maxlength="40"></div>
  <div class="field"><label for="f-date">${esc(S("form_date", lang))}</label><input id="f-date" name="date" type="date"></div>
  <div class="field"><label for="f-guests">${esc(S("form_guests", lang))}</label><input id="f-guests" name="guests" type="number" min="1" max="10000" inputmode="numeric"></div>
  <div class="field field-wide"><label for="f-msg">${esc(S("form_message", lang))}</label><textarea id="f-msg" name="message" rows="5" maxlength="4000"></textarea></div>
  ${formTail(lang)}
</form>
${SCRIPT_FORMS}`;

// Order form: every product with a price (one row per option), quantities, pick-up date and contact details.
const orderRows = (p, lang) => {
  const title = tr(p.title, lang);
  const opts = p.variants?.length > 1
    ? p.variants.map(v => ({ name: `${title} (${tr(v.name, lang)})`, price: num(v.price) }))
    : [{ name: title, price: pricesOf(p)[0] ?? null }];
  return opts.filter(o => o.price !== null).map((o, i) => {
    const id = `q-${p.handle}-${i}`;
    return `<div class="order-row"><label for="${id}"><span>${esc(o.name)}</span> <span class="price">${money(o.price)}${per(p, lang)}</span></label><input id="${id}" class="qty" name="qty" type="number" min="0" max="99" value="0" data-handle="${esc(p.handle)}" data-item="${esc(o.name)}" data-price="${o.price}"${byLb(p) ? ` step="0.5" inputmode="decimal" data-unit="lb"` : ` step="1" inputmode="numeric"`}>${byLb(p) ? `<span class="unit">lb</span>` : ""}</div>`;
  }).join("");
};
const orderForm = (lang, groups) => `<form ${formAttrs(lang, "order", P("order", "form_subject", lang), P("order", "pickup_date", lang))} data-l-total="${esc(P("order", "total", lang))}" data-l-none="${esc(P("order", "none_selected", lang))}">
  <fieldset class="order-items field-wide"><legend>${esc(P("order", "items_title", lang))}</legend>
  ${groups.map(([name, list]) => { const rows = list.map(p => orderRows(p, lang)).join(""); return rows ? `<h3>${esc(name)}</h3>${rows}` : ""; }).join("\n  ")}
  <p class="order-total">${esc(P("order", "total", lang))}: <output>$0.00</output></p>
  <p class="hint">${esc(P("order", "total_note", lang))}</p>
  </fieldset>
  <div class="field"><label for="f-name">${esc(S("form_name", lang))}</label><input id="f-name" name="name" autocomplete="name" maxlength="120" required></div>
  <div class="field"><label for="f-email">${esc(S("form_email", lang))}</label><input id="f-email" name="email" type="email" autocomplete="email" maxlength="160" required></div>
  <div class="field"><label for="f-phone">${esc(S("form_phone", lang))}</label><input id="f-phone" name="phone" type="tel" autocomplete="tel" maxlength="40" required></div>
  <div class="field"><label for="f-date">${esc(P("order", "pickup_date", lang))}</label><input id="f-date" name="date" type="date"></div>
  <div class="field field-wide"><label for="f-msg">${esc(S("form_message", lang))}</label><textarea id="f-msg" name="message" rows="4" maxlength="4000"></textarea></div>
  ${formTail(lang, "order_send")}
</form>
${SCRIPT_FORMS}`;

const contactBlock = lang => `<div class="contact-grid">
  <div class="panel"><h2>${esc(S("contact_call", lang))}</h2><p><a class="big" href="tel:${tel}">${esc(settings.phone)}</a></p></div>
  <div class="panel"><h2>${esc(S("contact_email", lang))}</h2><p><a class="big" href="mailto:${settings.email}">${esc(settings.email)}</a></p></div>
  <div class="panel"><h2>${esc(S("contact_visit", lang))}</h2><p>${esc(settings.street)}<br>${esc(cityLine)}</p><p><a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(settings.street + ", " + cityLine)}" target="_blank" rel="noopener">${esc(S("open_maps", lang))}</a></p></div>
  <div class="panel"><h2>${esc(S("contact_hours", lang))}</h2>${hoursTable(lang)}</div>
</div>`;
// Hero photo is a real <img> (not a CSS background) so it gets responsive WebP sizes and loads first.
const hero = (img, inner, small = false) =>
  `<section class="hero${small ? " hero-sm" : ""}"><img class="hero-img" src="${img}" alt="" width="1600" height="1067" fetchpriority="high" sizes="100vw"><div class="hero-inner">${inner}</div></section>`;

// ---------- structured data (schema.org) ----------
const DAY_NAMES = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
const BIZ_ID = `${SITE_URL}/#business`;
const allPrices = products.flatMap(pricesOf);
// Holiday dates for search engines (content/pages.json → holiday.special_hours); keep them in step with holiday.text.
// A closed day is written as 00:00-00:00, as Google's structured data guide asks.
const specialHours = (HOLIDAY && Array.isArray(pagesTxt.holiday.special_hours) ? pagesTxt.holiday.special_hours : [])
  .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d?.date || "") && (d.closed || (validTime(d.open) && validTime(d.close))))
  .map(d => ({ "@type": "OpeningHoursSpecification", validFrom: d.date, validThrough: d.date,
    opens: d.closed ? "00:00" : fmtTime(d.open, "24h"), closes: d.closed ? "00:00" : fmtTime(d.close, "24h") }));
const orgLd = lang => ({
  "@context": "https://schema.org", "@type": ["Store", "FoodEstablishment"], "@id": BIZ_ID,
  name: settings.name, legalName: settings.legal_name, url: SITE_URL + L(lang, "/"), description: P("home", "description", lang),
  image: [SITE_URL + "/img/og.jpg", SITE_URL + "/img/hero.jpg", SITE_URL + "/img/shop-1.jpg"], logo: SITE_URL + "/img/logo.png",
  telephone: tel, email: settings.email, servesCuisine: "Italian", priceRange: "$$", currenciesAccepted: "USD",
  address: { "@type": "PostalAddress", streetAddress: settings.street, addressLocality: settings.city, addressRegion: settings.state, postalCode: settings.zip, addressCountry: "US" },
  hasMap: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${settings.street}, ${cityLine}`)}`,
  areaServed: ["Basalt, CO", "Aspen, CO", "Carbondale, CO", "Glenwood Springs, CO", "Snowmass Village, CO", "Roaring Fork Valley"],
  openingHoursSpecification: settings.hours.filter(d => !d.closed && validTime(d.open) && validTime(d.close)).map(d => ({ "@type": "OpeningHoursSpecification", dayOfWeek: `https://schema.org/${DAY_NAMES[d.day]}`, opens: fmtTime(d.open, "24h"), closes: fmtTime(d.close, "24h") })).concat(specialHours),
  sameAs: [settings.instagram, settings.facebook].filter(Boolean),
  ...(allPrices.length ? { makesOffer: { "@type": "AggregateOffer", priceCurrency: "USD", lowPrice: Math.min(...allPrices).toFixed(2), highPrice: Math.max(...allPrices).toFixed(2) } } : {})
});
const siteLd = lang => ({ "@context": "https://schema.org", "@type": "WebSite", "@id": `${SITE_URL}/#website`, name: settings.name, url: SITE_URL + L(lang, "/"), inLanguage: lang, publisher: { "@id": BIZ_ID } });
const crumbsLd = (lang, items) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList",
  itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE_URL + L(lang, path) })) });
function productLd(p, lang, title, desc) {
  const url = `${SITE_URL}${L(lang, `/products/${p.handle}/`)}`;
  const prices = pricesOf(p);
  const base = { priceCurrency: "USD", availability: "https://schema.org/InStoreOnly", url, seller: { "@id": BIZ_ID } };
  const offers = !prices.length ? undefined : prices.length > 1
    ? { "@type": "AggregateOffer", lowPrice: Math.min(...prices).toFixed(2), highPrice: Math.max(...prices).toFixed(2), offerCount: prices.length, ...base }
    : { "@type": "Offer", price: prices[0].toFixed(2), itemCondition: "https://schema.org/NewCondition", ...base,
        ...(byLb(p) ? { priceSpecification: { "@type": "UnitPriceSpecification", price: prices[0].toFixed(2), priceCurrency: "USD", referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitCode: "LBR" } } } : {}) };
  return { "@context": "https://schema.org", "@type": "Product", name: title, image: SITE_URL + imgOf(p), description: plain(desc) || title, url, inLanguage: lang,
    brand: { "@type": "Brand", name: settings.name }, offers };
}

// ---------- pages per language ----------
for (const lang of LANGS) {
  const add = (path, opts) => write(L(lang, path), layout({ lang, path, ...opts }), { base: path });

  // Home
  const tiles = shopCols.slice(0, 3).map(c => {
    const first = colProducts(c)[0];
    return `<a class="tile" href="${L(lang, `/collections/${c.handle}/`)}"><img src="${first ? imgOf(first) : "/img/logo.png"}" alt="${esc(tr(c.title, lang))}" loading="lazy" decoding="async" width="450" height="450" sizes="(max-width: 600px) 92vw, 380px"><span>${esc(tr(c.title, lang))}</span></a>`;
  }).join("");
  const reviews = [1, 2, 3].map(i => P("home", `review_${i}`, lang) ? `<blockquote>“${esc(P("home", `review_${i}`, lang))}”<cite>${esc(pagesTxt.home[`review_${i}_author`] || "")}</cite></blockquote>` : "").join("");
  add("/", {
    home: true, title: P("home", "title", lang), jsonld: [orgLd(lang), siteLd(lang)],
    body: `${hero("/img/hero.jpg", `<h1>${esc(P("home", "hero_title", lang))}</h1>
    <div class="actions"><a class="pill pill-light" href="${L(lang, "/collections/all/")}">${esc(P("home", "hero_button", lang))}</a><a class="pill pill-ghost" href="${L(lang, "/pages/contact-us/")}">${esc(P("home", "hero_button_2", lang))}</a></div>`)}
<section class="section"><div class="wrap">
  <h2 class="section-title">${esc(P("home", "products_title", lang))}</h2>
  <div class="tiles">${tiles}</div>
  <p class="center"><a class="pill" href="${L(lang, "/collections/all/")}">${esc(P("home", "shop_all", lang))}</a></p>
</div></section>
<section class="section band"><div class="wrap split">
  <img src="/img/pasta-hands.jpg" alt="${esc(P("home", "story_title", lang))}" loading="lazy" decoding="async" width="1200" height="900" sizes="(max-width: 819px) 92vw, 560px">
  <div><h2>${esc(P("home", "story_title", lang))}</h2><div class="rte">${P("home", "story_html", lang)}</div>
  <a class="pill pill-light" href="${L(lang, "/pages/about-us/")}">${esc(P("home", "story_button", lang))}</a></div>
</div></section>
${makeBlock(lang)}
<section class="section"><div class="wrap three">
  <a class="feature" href="${L(lang, "/pages/book-master-class-1/")}"><img src="/img/pasta-room.jpg" alt="${esc(P("home", "classes_title", lang))}" loading="lazy" decoding="async" width="1200" height="900" sizes="(max-width: 600px) 92vw, 380px"><h3>${esc(P("home", "classes_title", lang))}</h3><p>${esc(P("home", "classes_text", lang))}</p></a>
  <a class="feature" href="${L(lang, "/pages/caterings-1/")}"><img src="/img/marco.jpg" alt="${esc(P("home", "catering_title", lang))}" loading="lazy" decoding="async" width="1200" height="900" sizes="(max-width: 600px) 92vw, 380px"><h3>${esc(P("home", "catering_title", lang))}</h3><p>${esc(P("home", "catering_text", lang))}</p></a>
  <a class="feature" href="${L(lang, "/pages/meal-kits/")}"><img src="/img/shop-counter.jpg" alt="${esc(P("home", "mealkits_title", lang))}" loading="lazy" decoding="async" width="1200" height="900" sizes="(max-width: 600px) 92vw, 380px"><h3>${esc(P("home", "mealkits_title", lang))}</h3><p>${esc(P("home", "mealkits_text", lang))}</p></a>
</div></section>
<section class="section band-light"><div class="wrap split">
  <div><h2>${esc(P("home", "visit_title", lang))}</h2><p>${esc(settings.street)}, ${esc(cityLine)}<br><a href="tel:${tel}">${esc(settings.phone)}</a></p>${hoursTable(lang)}</div>
  <div class="quotes">${reviews}</div>
</div></section>`
  });

  // Shop
  const inShop = new Set(shopCols.flatMap(c => c.products));
  const rest = products.filter(p => !inShop.has(p.handle) && p.handle !== "fresh-pasta-making-class");
  add("/collections/all/", {
    title: P("shop", "title", lang), description: P("shop", "description", lang), jsonld: crumbsLd(lang, [[settings.name, "/"], [P("shop", "title", lang), "/collections/all/"]]),
    body: `<section class="section"><div class="wrap">
  <h1 class="page-title">${esc(P("shop", "title", lang))}</h1>
  ${orderBox(S("order_list_placeholder", lang), lang)}
  <nav class="chips" aria-label="${esc(P("shop", "title", lang))}">${shopCols.map(c => `<a href="#${c.handle}">${esc(tr(c.title, lang))}</a>`).join("")}</nav>
  ${shopCols.map(c => `<section id="${c.handle}" class="shop-group"><h2><a href="${L(lang, `/collections/${c.handle}/`)}">${esc(tr(c.title, lang))}</a></h2>${grid(colProducts(c), lang)}</section>`).join("")}
  ${rest.length ? `<section class="shop-group"><h2>${esc(S("more", lang))}</h2>${grid(rest, lang)}</section>` : ""}
</div></section>`
  });

  // Collections
  for (const c of catalog.collections) {
    if (!colProducts(c).length) { redirect(L(lang, `/collections/${c.handle}/`), L(lang, "/collections/all/")); continue; }
    add(`/collections/${c.handle}/`, {
      title: `${tr(c.title, lang)} · ${S("seo_place", lang)}`, description: seoDesc(tr(c.title, lang), tr(c.description_html, lang), lang, "seo_collection"),
      jsonld: crumbsLd(lang, [[settings.name, "/"], [P("shop", "title", lang), "/collections/all/"], [tr(c.title, lang), `/collections/${c.handle}/`]]),
      body: `<section class="section"><div class="wrap">
  <p class="crumbs"><a href="${L(lang, "/collections/all/")}">${esc(P("shop", "title", lang))}</a> / ${esc(tr(c.title, lang))}</p>
  <h1 class="page-title">${esc(tr(c.title, lang))}</h1>
  ${tr(c.description_html, lang) ? `<div class="rte lead">${tr(c.description_html, lang)}</div>` : ""}
  ${grid(colProducts(c), lang, "h2")}
</div></section>`
    });
  }

  // Products
  const PASTA = new Set(["raviolis-short-pasta", "string-pastas", "short-pastas"]);
  for (const p of products) {
    const cols = catalog.collections.filter(c => c.products.includes(p.handle));
    const firstCol = cols.find(c => c.show_in_shop) || cols[0];
    const related = products.filter(x => x !== p && x.handle !== "fresh-pasta-making-class" && cols.some(c => c.products.includes(x.handle))).slice(0, 4);
    const title = tr(p.title, lang), desc = tr(p.description_html, lang);
    const variants = p.variants?.length > 1 ? `<table class="variants"><caption>${esc(S("options", lang))}</caption>${p.variants.map(v => `<tr><th scope="row">${esc(tr(v.name, lang))}</th><td>${num(v.price) === null ? "" : money(v.price) + per(p, lang)}</td></tr>`).join("")}</table>` : "";
    const isClass = p.handle === "fresh-pasta-making-class";
    add(`/products/${p.handle}/`, {
      title: firstCol && (title + tr(firstCol.title, lang)).length < 46 ? `${title} · ${tr(firstCol.title, lang)}` : title,
      image: imgOf(p), ogType: "product", description: seoDesc(title, desc, lang, isClass ? "seo_class" : "seo_product"),
      jsonld: [productLd(p, lang, title, desc), crumbsLd(lang, [[settings.name, "/"], [P("shop", "title", lang), "/collections/all/"],
        ...(firstCol ? [[tr(firstCol.title, lang), `/collections/${firstCol.handle}/`]] : []), [title, `/products/${p.handle}/`]])],
      body: `<section class="section"><div class="wrap">
  <p class="crumbs"><a href="${L(lang, "/collections/all/")}">${esc(P("shop", "title", lang))}</a>${firstCol ? ` / <a href="${L(lang, `/collections/${firstCol.handle}/`)}">${esc(tr(firstCol.title, lang))}</a>` : ""}</p>
  <div class="product">
    <div class="product-media"><img src="${imgOf(p)}" alt="${esc(title)}" width="700" height="700" sizes="(max-width: 859px) 92vw, 600px"></div>
    <div class="product-info">
      <h1>${esc(title)}</h1>
      <p class="price price-lg">${priceLabel(p, lang)}</p>
      ${variants}
      <div class="rte">${desc}</div>
      ${cols.some(c => PASTA.has(c.handle)) ? `<p class="note">${esc(S("vegan_note", lang))}</p>` : ""}
      ${isClass ? `<div class="actions"><a class="pill" href="${L(lang, "/pages/book-master-class-1/")}">${esc(S("class_details", lang))}</a></div>` : orderBox(title, lang, p.handle)}
    </div>
  </div>
  ${related.length ? `<h2 class="section-title small">${esc(S("related", lang))}</h2>${grid(related, lang)}` : ""}
</div></section>`
    });
  }

  // Contact
  add("/pages/contact-us/", {
    title: P("contact", "title", lang), description: P("contact", "description", lang), jsonld: orgLd(lang),
    body: `<section class="section"><div class="wrap narrow">
  <h1 class="page-title">${esc(P("contact", "title", lang))}</h1>
  <p class="lead">${esc(P("contact", "lead", lang))}</p>
  ${contactBlock(lang)}
</div></section>`
  });

  // About
  add("/pages/about-us/", {
    title: P("about", "title", lang), description: P("about", "description", lang), image: "/img/about-1.jpg",
    body: `<section class="section"><div class="wrap narrow">
  <h1 class="page-title">${esc(P("about", "heading", lang))}</h1>
  <p class="lead">${esc(P("about", "lead", lang))}</p>
  <div class="gallery">${["about-1", "about-2", "about-3", "about-4"].filter(n => existsSync(join(OUT, "img", n + ".jpg"))).map(n => `<img src="/img/${n}.jpg" alt="" loading="lazy" decoding="async" width="900" height="900" sizes="(max-width: 719px) 46vw, 200px">`).join("")}</div>
  <div class="rte">${P("about", "body_html", lang)}</div>
</div></section>`
  });

  // Our shop
  add("/pages/our-shop/", {
    title: P("our_shop", "title", lang), description: P("our_shop", "description", lang), image: "/img/shop-1.jpg",
    body: `<section class="section"><div class="wrap split">
  <img src="/img/shop-1.jpg" alt="" loading="lazy" decoding="async" width="1200" height="900" sizes="(max-width: 819px) 92vw, 560px">
  <div><h1 class="page-title">${esc(P("our_shop", "heading", lang))}</h1><p class="lead">${esc(P("our_shop", "lead", lang))}</p><div class="rte">${P("our_shop", "body_html", lang)}</div></div>
</div></section>
<section class="section band-light"><div class="wrap">${contactBlock(lang)}<p class="center"><a class="pill" href="${L(lang, "/collections/all/")}">${esc(P("our_shop", "button", lang))}</a></p></div></section>`
  });

  // Classes
  const classProduct = prod("fresh-pasta-making-class");
  add("/pages/book-master-class-1/", {
    title: P("classes", "title", lang), description: P("classes", "description", lang), image: "/img/pasta-room.jpg",
    body: `${hero("/img/pasta-room.jpg", `<h1>${esc(P("classes", "heading", lang))}</h1>`, true)}
<section class="section"><div class="wrap narrow">
  <p class="lead">${esc(P("classes", "lead", lang))}</p>
  <div class="order-box">
    <p><strong>${esc(classProduct ? tr(classProduct.title, lang) : P("classes", "title", lang))}</strong> · ${classProduct ? priceLabel(classProduct, lang) : ""} ${esc(P("classes", "price_line", lang))}</p>
    <div class="actions"><a class="pill" data-lead="classes" href="${mailto(P("classes", "email_subject", lang), P("classes", "email_body", lang))}">${esc(P("classes", "button", lang))}</a><a class="pill pill-outline" href="tel:${tel}">${esc(S("call", lang))} ${esc(settings.phone)}</a></div>
  </div>
  <div class="rte">${P("classes", "body_html", lang)}</div>
  <div class="split split-tight">
    <img src="/img/kids-class.jpg" alt="" loading="lazy" decoding="async" width="1000" height="750" sizes="(max-width: 819px) 92vw, 380px">
    <div><h2>${esc(P("classes", "kids_title", lang))}</h2><div class="rte">${P("classes", "kids_html", lang)}</div><p><a data-lead="classes" href="mailto:${settings.email}">${esc(settings.email)}</a></p></div>
  </div>
</div></section>`
  });

  // Catering
  add("/pages/caterings-1/", {
    title: P("catering", "title", lang), description: P("catering", "description", lang), image: "/img/marco.jpg",
    body: `<section class="section"><div class="wrap split">
  <img src="/img/marco.jpg" alt="" loading="lazy" decoding="async" width="1000" height="750" sizes="(max-width: 819px) 92vw, 560px">
  <div><h1 class="page-title">${esc(P("catering", "heading", lang))}</h1><p class="lead">${esc(P("catering", "lead", lang))}</p><p>${esc(P("catering", "text", lang))}</p></div>
</div></section>
<section class="section band-light"><div class="wrap narrow"><h2>${esc(P("catering", "form_title", lang))}</h2>${requestForm(P("catering", "form_subject", lang), lang, "catering")}</div></section>`
  });

  // Meal kits
  add("/pages/meal-kits/", {
    title: P("meal_kits", "title", lang), description: P("meal_kits", "description", lang),
    body: `<section class="section"><div class="wrap narrow">
  <h1 class="page-title">${esc(P("meal_kits", "heading", lang))}</h1>
  <p class="lead">${esc(P("meal_kits", "lead", lang))}</p>
  <p>${esc(P("meal_kits", "text", lang))}</p>
  <h2>${esc(P("meal_kits", "form_title", lang))}</h2>
  ${requestForm(P("meal_kits", "form_subject", lang), lang, "meal_kits")}
</div></section>`
  });

  // Online order form (pick-up at the shop)
  add("/pages/order/", {
    title: P("order", "title", lang), description: P("order", "description", lang),
    body: `<section class="section"><div class="wrap narrow">
  <h1 class="page-title">${esc(P("order", "heading", lang))}</h1>
  <p class="lead">${esc(P("order", "lead", lang))}</p>
  ${orderForm(lang, [...shopCols.map(c => [tr(c.title, lang), colProducts(c).filter(p => p.handle !== "fresh-pasta-making-class")]), [P("order", "other_title", lang), rest]]
    .map(([n, list], i, all) => [n, list.filter(p => !all.slice(0, i).some(([, prev]) => prev.includes(p)))]))}
</div></section>`
  });

  // Mediterranean Delights (old Shopify page) mirrors its collection
  const med = col("mediterranean-delights");
  if (med && !colProducts(med).length) redirect(L(lang, "/pages/mediterranean-delights/"), L(lang, "/collections/all/"));
  else if (med) add("/pages/mediterranean-delights/", {
    title: tr(med.title, lang), description: plain(tr(med.description_html, lang)).slice(0, 160),
    body: `<section class="section"><div class="wrap"><h1 class="page-title">${esc(tr(med.title, lang))}</h1><div class="rte lead">${tr(med.description_html, lang)}</div>${grid(colProducts(med), lang, "h2")}</div></section>`
  });

  // Privacy policy: the analytics section appears only while the Google tag is switched on.
  add("/pages/privacy-policy/", {
    title: P("privacy", "title", lang), description: P("privacy", "description", lang),
    body: `<section class="section"><div class="wrap narrow">
  <h1 class="page-title">${esc(P("privacy", "heading", lang))}</h1>
  <p class="hint">${esc(P("privacy", "updated", lang))}</p>
  <div class="rte">${P("privacy", "intro_html", lang).replace("{forms}", P("privacy", FORM_KEY ? "forms_direct_html" : "forms_mailto_html", lang) + (CAPTCHA ? P("privacy", "captcha_html", lang) : ""))}${P("privacy", TRACKING ? "analytics_html" : "no_analytics_html", lang)}${P("privacy", "contact_html", lang).replace("{email}", `<a href="mailto:${settings.email}">${esc(settings.email)}</a>`).replace("{phone}", `<a href="tel:${tel}">${esc(settings.phone)}</a>`).replace("{address}", esc(`${settings.street}, ${cityLine}`))}</div>
</div></section>`
  });

  // Hidden products: old links (Google, ads, bookmarks) land on the shop instead of a 404.
  for (const p of catalog.products.filter(p => p.hidden)) redirect(L(lang, `/products/${p.handle}/`), L(lang, "/collections/all/"));

  // Redirects for retired Shopify URLs
  for (const [from, to] of [["/collections/", "/collections/all/"], ["/collections/frontpage/", "/collections/all/"], ["/products/", "/collections/all/"],
    ["/cart/", "/pages/contact-us/"], ["/pages/location/", "/pages/contact-us/"], ["/pages/contact/", "/pages/contact-us/"],
    ["/pages/book-master-class/", "/pages/book-master-class-1/"], ["/pages/caterings/", "/pages/caterings-1/"], ["/blogs/news/", "/"], ["/blogs/", "/"],
    ["/policies/privacy-policy/", "/pages/privacy-policy/"], ["/policies/", "/pages/privacy-policy/"]])
    redirect(L(lang, from), L(lang, to));
}

// ---------- 404 (served for any missing path, so links stay absolute) ----------
const nf = layout({ lang: DEFAULT, path: "/404.html", title: P("not_found", "title", DEFAULT), noindex: true,
  body: `<section class="section"><div class="wrap narrow center"><h1 class="page-title">${esc(P("not_found", "title", DEFAULT))}</h1><p class="lead">${esc(P("not_found", "lead", DEFAULT))}</p><div class="actions center">${LANGS.map(l => `<a class="pill${l === DEFAULT ? "" : " pill-outline"}" href="${L(l, "/")}">${esc(S("home", l))} · ${l.toUpperCase()}</a>`).join("")}</div></div></section>` });
writeFileSync(join(OUT, "404.html"), nf);

await optimizeImages(OUT);
writeFileSync(join(OUT, "robots.txt"), `User-agent: *\nAllow: /\nDisallow: /admin/\nSitemap: ${SITE_URL}/sitemap.xml\n`);
// Sitemap with hreflang alternates for every language version of each page.
const smEntry = ({ path, base }) => {
  const alts = base ? LANGS.map(l => `<xhtml:link rel="alternate" hreflang="${l}" href="${SITE_URL}${L(l, base)}"/>`).join("") +
    `<xhtml:link rel="alternate" hreflang="x-default" href="${SITE_URL}${base}"/>` : "";
  return `  <url><loc>${SITE_URL}${path}</loc>${alts}</url>`;
};
writeFileSync(join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${written.map(smEntry).join("\n")}\n</urlset>\n`);
writeFileSync(join(OUT, "CNAME"), "lapastaiola.co\n");
writeFileSync(join(OUT, ".nojekyll"), "");
console.log(`built ${written.length} pages in ${LANGS.length} languages into ${OUT}`);
