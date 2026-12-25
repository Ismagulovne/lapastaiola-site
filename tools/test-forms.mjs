// Tests for the request and order forms: build output with and without a Web3Forms key, bad and hostile
// keys and prices, and the browser script (request.js) against a minimal fake DOM. Node stdlib only.
// Usage: node tools/test-forms.mjs
import { readFileSync, writeFileSync, mkdtempSync, cpSync, rmSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0, passed = 0;
const ok = (cond, name) => { if (cond) passed++; else { failed++; console.log("FAIL " + name); } };
const KEY = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

// ---------- build tests ----------
function buildWith(forms, editCatalog) {
  const dir = mkdtempSync(join(tmpdir(), "lp-forms-"));
  for (const d of ["content", "static", "tools"]) cpSync(join(ROOT, d), join(dir, d), { recursive: true });
  const sp = join(dir, "content", "settings.json");
  const s = JSON.parse(readFileSync(sp, "utf8"));
  if (forms === undefined) delete s.forms; else s.forms = forms;
  writeFileSync(sp, JSON.stringify(s));
  if (editCatalog) {
    const cp = join(dir, "content", "catalog.json");
    const c = JSON.parse(readFileSync(cp, "utf8")); editCatalog(c); writeFileSync(cp, JSON.stringify(c));
  }
  const r = spawnSync("node", ["tools/build.mjs"], { cwd: dir, encoding: "utf8" });
  if (r.status !== 0) throw new Error("build failed: " + r.stderr);
  const walk = d => readdirSync(d).flatMap(f => statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]);
  const pages = walk(join(dir, "dist")).filter(f => f.endsWith(".html"));
  const read = p => readFileSync(join(dir, "dist", p), "utf8");
  const exists = p => existsSync(join(dir, "dist", p));
  return { out: r.stdout + r.stderr, pages, read, exists, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}
const FORM_PAGES = ["pages/order/", "pages/caterings-1/", "pages/meal-kits/"].flatMap(p => ["", "it/", "es/"].map(l => `${l}${p}index.html`));
const rows = html => (html.match(/class="qty"/g) || []).length;
const catalog = JSON.parse(readFileSync(join(ROOT, "content", "catalog.json"), "utf8"));
const num = v => { if (v === "" || v === null || v === undefined) return null; const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
const expectedRows = catalog.products.filter(p => !p.hidden && p.handle !== "fresh-pasta-making-class")
  .reduce((t, p) => t + (p.variants?.length > 1 ? p.variants.filter(v => num(v.price) !== null).length : ((p.variants?.length ? num(p.variants[0].price) : num(p.price)) !== null ? 1 : 0)), 0);

{ // 1. no forms section: email-app mode, privacy says forms open the email app
  const b = buildWith(undefined);
  try {
    ok(FORM_PAGES.every(p => !b.read(p).includes("data-key=")), "no key attribute without a key");
    ok(FORM_PAGES.every(p => b.read(p).includes('class="request"') && b.read(p).includes("/assets/request.js")), "form and script on every form page");
    ok(b.read("pages/privacy-policy/index.html").includes("open your own email app"), "privacy: email-app text");
    ok(!b.read("pages/privacy-policy/index.html").includes("Web3Forms"), "privacy: no Web3Forms text without a key");
    ok(!b.read("pages/privacy-policy/index.html").includes("{forms}"), "privacy: placeholder replaced");
    ok(rows(b.read("pages/order/index.html")) === expectedRows, `order page lists every priced option (${rows(b.read("pages/order/index.html"))}/${expectedRows})`);
    ok(b.read("pages/order/index.html").includes('data-kind="order"'), "order form has kind=order");
    ok(b.pages.every(f => !/\bNaN\b|>undefined<|\$undefined/.test(readFileSync(f, "utf8"))), "no NaN/undefined anywhere");
    ok(b.read("index.html").includes('header-cta" href="pages/order/"') || /header-cta" href="[./]*pages\/order\/"/.test(b.read("index.html")), "header Order button goes to the order page");
    ok(/pages\/order\/\?item=arrabbiata-spicy/.test(b.read("products/arrabbiata-spicy/index.html")), "product page links to the order form with the item");
    // Sold by the pound: price labels, half-pound steps on the order form, unit price in structured data.
    const order = b.read("pages/order/index.html"), cat = JSON.parse(readFileSync(join(ROOT, "content", "catalog.json"), "utf8"));
    const lbRows = (order.match(/data-unit="lb"/g) || []).length;
    const lbExpected = cat.products.filter(p => !p.hidden && p.unit === "lb").reduce((n, p) => n + (p.variants?.length > 1 ? p.variants.length : 1), 0);
    ok(lbExpected > 0 && lbRows === lbExpected, `every per-pound row takes pounds (${lbRows}/${lbExpected})`);
    ok((order.match(/data-unit="lb"[^>]*>/g) || []).every(t => /step="0\.5"/.test(t)) || /step="0\.5"[^>]*data-unit="lb"/.test(order), "per-pound rows step by half a pound");
    ok(/\$16\.98 \/ lb/.test(b.read("products/spaghetti/index.html")), "pasta page shows price per pound");
    ok(/\$16\.98 \/ lb/.test(b.read("it/products/spaghetti/index.html")) && /\$16\.98 \/ lb/.test(b.read("es/products/spaghetti/index.html")), "per pound in IT/ES");
    ok(b.read("products/spaghetti/index.html").includes('"unitCode":"LBR"'), "unit price in structured data");
    ok(!/\/ lb/.test(b.read("products/pesto-alla-genovese/index.html").replace(/<a[^>]*class="card"[\s\S]*?<\/a>/g, "")), "jar products keep a plain price");
    const isRedirect = p => b.exists(p) && /http-equiv="refresh" content="0; url=[^"]*collections\/all\//.test(b.read(p));
    ok(isRedirect("products/linguine/index.html") && !order.includes('data-handle="linguine"'), "hidden shapes: off the order form, old link goes to the shop");
    // Aina 20.12: only La Pastaiola's own products; holiday notice; pasta ingredients.
    ok(["giusti-italian-handmade-panettone-fruit-cake-w-balsamic", "peranzana-olives-6-34-oz", "mushroom-tapenade-7-oz"].every(h => isRedirect(`products/${h}/index.html`) && !order.includes(`data-handle="${h}"`)), "third-party products removed");
    ok(isRedirect("collections/mediterranean-delights/index.html") && isRedirect("pages/mediterranean-delights/index.html") && isRedirect("it/pages/mediterranean-delights/index.html"), "Mediterranean pages redirect to the shop");
    ok(!/Giusti|Peranzana|Tapenade|balsamic/i.test(b.read("collections/all/index.html") + b.read("index.html")), "no third-party names on shop and home");
    const hol = cat && JSON.parse(readFileSync(join(ROOT, "content", "pages.json"), "utf8")).holiday;
    const holOn = hol && hol.until >= new Date().toISOString().slice(0, 10);
    ok(holOn ? ["index.html", "it/index.html", "es/pages/order/index.html"].every(p => b.read(p).includes('class="holiday" data-until=')) : !b.read("index.html").includes('class="holiday"'), `holiday notice ${holOn ? "on every page" : "gone after its date"}`);
    ok(b.read("products/spaghetti/index.html").includes("bronze-die extruded") && b.read("it/products/spaghetti/index.html").includes("trafilata al bronzo"), "pasta ingredients: bronze-die (EN/IT)");
    // Allergies: the vegan note may appear only on plain pasta marked vegan_option, never on filled pasta or gnocchi.
    const FILLED = ["butternut-squash-ricotta-ravioli", "meat-agnolotti", "cappelletti", "cappellacci", "tortellini", "triangoli", "potato-gnocchi"];
    ok(["", "it/", "es/"].every(l => FILLED.every(h => !/vegan/i.test(b.read(`${l}products/${h}/index.html`)))), "no vegan promise on filled pasta and gnocchi (EN/IT/ES)");
    ok(["", "it/", "es/"].every(l => /class="note">[^<]*vegan/i.test(b.read(`${l}products/spaghetti/index.html`))), "plain pasta keeps the vegan note (EN/IT/ES)");
    const orgOf = p => [...b.read(p).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1])).find(j => j.openingHoursSpecification);
    const special = p => orgOf(p).openingHoursSpecification.filter(h => h.validFrom);
    ok(["index.html", "it/index.html", "es/pages/contact-us/index.html"].every(p => {
      const l = special(p), jan = l.find(h => h.validFrom === "2027-01-01");
      return !holOn ? l.length === 0 : !hol.special_hours || (l.length === hol.special_hours.length && (!jan || (jan.validThrough === "2027-01-01" && jan.opens === "00:00" && jan.closes === "00:00")));
    }), "holiday dates in structured data, closed days as 00:00-00:00");
    ok(!/<h3/.test(b.read("collections/sauces/index.html").split("<main")[1]) && /class="card-body"><h2>/.test(b.read("collections/sauces/index.html")), "collection page: product names follow h1 as h2");
    const homes = ["index.html", "it/index.html", "es/index.html"].map(p => b.read(p));
    ok(homes.every(h => (h.match(/class="make-step"/g) || []).length === 4 && (h.match(/<video [^>]*muted loop playsinline preload="none"/g) || []).length === 3), "how-we-make-it: 4 steps, 3 muted lazy loops (EN/IT/ES)");
    ok(["flour", "extrude", "nest"].every(n => b.exists(`img/make/${n}.mp4`) && b.exists(`img/make/${n}.jpg`)) && b.exists("img/make/die.jpg"), "how-we-make-it: media files shipped");
    ok(homes[1].includes("Come la facciamo") && homes[2].includes("Cómo la hacemos"), "how-we-make-it translated (IT/ES)");
    ok(homes.every(h => /<button type="button" class="pill pill-outline pill-sm make-toggle" data-pause="[^"]+" data-play="[^"]+" hidden>/.test(h)), "how-we-make-it: pause button for the loops");
  } finally { b.cleanup(); }
}
{ // 2. valid key: direct sending on every form page, privacy names Web3Forms in all languages
  const b = buildWith({ web3forms_key: KEY });
  try {
    ok(FORM_PAGES.every(p => b.read(p).includes(`data-key="${KEY}"`)), "key on every form page");
    ok(["", "it/", "es/"].every(l => b.read(`${l}pages/privacy-policy/index.html`).includes("Web3Forms")), "privacy names Web3Forms (EN/IT/ES)");
    ok(!b.read("pages/privacy-policy/index.html").includes("open your own email app with a pre-filled"), "privacy: email-app text replaced");
    ok(b.read("pages/order/index.html").includes("We get your message by email"), "direct-send hint shown");
  } finally { b.cleanup(); }
}
{ // 3. bad and hostile keys are ignored with a warning, never written into pages
  for (const bad of ["abc", `${KEY}"><script>alert(1)</script>`, " ", 42, null, { x: 1 }]) {
    const b = buildWith({ web3forms_key: bad });
    try {
      ok(FORM_PAGES.every(p => !b.read(p).includes("data-key=")), `bad key ignored: ${JSON.stringify(bad)}`);
      ok(b.pages.every(f => !readFileSync(f, "utf8").includes("<script>alert")), `no injection: ${JSON.stringify(bad)}`);
    } finally { b.cleanup(); }
  }
  const w = buildWith({ web3forms_key: "abc" }); ok(/ignoring invalid web3forms_key/.test(w.out), "warning for invalid key"); w.cleanup();
  const n = buildWith({ web3forms_key: ` ${KEY.toUpperCase()} ` });
  ok(n.read("pages/order/index.html").includes(`data-key="${KEY.toUpperCase()}"`), "key with spaces/upper case accepted"); n.cleanup();
  const s = buildWith("not-an-object"); ok(!s.read("pages/order/index.html").includes("data-key="), "forms as a string: no crash"); s.cleanup();
}
{ // 4. broken prices: bad rows are skipped, the build never shows $NaN
  const b = buildWith({ web3forms_key: KEY }, c => {
    const [a, x, y] = c.products.filter(p => !p.hidden && !p.variants.length && p.handle !== "fresh-pasta-making-class");
    a.price = "abc"; x.price = -5; y.price = "";
    const v = c.products.find(p => p.variants.length > 1); v.variants[0].price = null; v.variants[1].price = "12.5";
    v.title = { en: `Bad "<b>title</b>` };
  });
  try {
    const html = b.read("pages/order/index.html");
    ok(rows(html) === expectedRows - 4, `broken prices skipped (${rows(html)}/${expectedRows - 4})`);
    ok(html.includes("$12.50"), "string price formatted");
    ok(!html.includes("<b>title</b>") && html.includes("&lt;b&gt;title&lt;/b&gt;"), "titles escaped");
    ok(!/NaN|undefined/.test(html), "no NaN/undefined with broken prices");
  } finally { b.cleanup(); }
}

// ---------- request.js: pure message builder ----------
const src = readFileSync(join(ROOT, "static", "assets", "request.js"), "utf8");
const mod = { exports: {} };
vm.runInNewContext(src, { module: mod, URLSearchParams });
const { buildMessage, qtyOf, priceOf, hasCard } = mod.exports;
const D = { topic: "Order", from: "from", lName: "Name", lEmail: "Email", lPhone: "Phone", lDate: "Pick-up date", lGuests: "Guests", lTotal: "Estimated total" };
{
  const m = buildMessage(D, { name: "Ann", email: "a@b.co", date: "2026-12-24", message: "Thanks" },
    [{ item: "Tagliatelle", price: "12", qty: "2" }, { item: "Pesto", price: "16", qty: "0" }, { item: "Ravioli (Cacio e Pepe)", price: "25", qty: "1" }]);
  ok(m.subject === "Order from Ann", "subject");
  ok(m.body.includes("2 × Tagliatelle - $24.00") && m.body.includes("1 × Ravioli (Cacio e Pepe) - $25.00"), "item lines");
  ok(!m.body.includes("Pesto"), "zero quantity left out");
  ok(m.body.includes("Estimated total: $49.00") && m.total === 49 && m.count === 2, "total");
  ok(m.body.includes("Pick-up date: 2026-12-24") && !m.body.includes("Phone:"), "only filled fields");
  ok(m.body.trim().endsWith("Thanks"), "message last");
}
{ // crash cases: nothing throws, nothing prints NaN/undefined
  const weird = [undefined, null, {}, [], [null, undefined, 5, "x"], [{ item: "A", price: "abc", qty: "1e9" }, { item: "", qty: 3 }, { item: "B", price: -1, qty: -2 }, { item: "C", price: Infinity, qty: NaN }]];
  for (const items of weird) {
    let m; try { m = buildMessage(undefined, undefined, items); } catch (e) { m = null; }
    ok(m && !/NaN|undefined/.test(m.subject + m.body), `no crash/NaN: ${JSON.stringify(items)}`);
  }
  const m = buildMessage(D, { name: "x".repeat(500), message: "y".repeat(9000) }, [{ item: "A", price: "abc", qty: "1e9" }]);
  ok(m.body.includes("99 × A") && !m.body.includes("A -"), "huge qty capped, bad price hidden");
  ok(m.subject.length < 120 && m.body.length < 4400, "long input trimmed");
  ok(qtyOf("2.7") === 2 && qtyOf("-1") === 0 && qtyOf("abc") === 0 && qtyOf(1e9) === 99, "qtyOf");
  ok(priceOf("12.5") === 12.5 && priceOf("x") === 0 && priceOf(-3) === 0, "priceOf");
  ok(qtyOf("1.5", true) === 1.5 && qtyOf("1.3", true) === 1.5 && qtyOf("0.2", true) === 0 && qtyOf("500", true) === 99, "qtyOf by the pound");
  const lb = buildMessage(D, {}, [{ item: "Spaghetti", price: "16.98", qty: "1.5", unit: "lb" }, { item: "Pesto", price: "16", qty: "1.5" }]);
  ok(lb.body.includes("1.5 lb × Spaghetti - $25.47") && lb.body.includes("1 × Pesto - $16.00") && Math.abs(lb.total - 41.47) < 1e-9, "pound lines and total");
}

// ---------- security: CSP, captcha, framing ----------
{
  const off = buildWith(undefined), on = buildWith({ web3forms_key: KEY }), noCap = buildWith({ web3forms_key: KEY, hcaptcha: false });
  try {
    const csp = h => (h.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/) || [])[1] || "";
    const pub = b => b.pages.filter(f => !f.includes("/admin/") && /<html/i.test(readFileSync(f, "utf8")) && !readFileSync(f, "utf8").includes('http-equiv="refresh"'));
    ok(pub(on).every(f => csp(readFileSync(f, "utf8")).includes("object-src 'none'")), "CSP on every public page");
    ok(!csp(on.read("admin/index.html")).includes("googletagmanager") && csp(on.read("admin/index.html")).includes("connect-src https://api.github.com"), "admin keeps its own strict CSP");
    const c1 = csp(on.read("pages/order/index.html")), c0 = csp(off.read("pages/order/index.html"));
    ok(!/unsafe-eval/.test(c1) && !/script-src[^;]*unsafe-inline/.test(c1), "no unsafe-eval / inline scripts allowed");
    ok(c1.includes("https://web3forms.com") && c1.includes("hcaptcha.com") && !c0.includes("web3forms") && !c0.includes("hcaptcha"), "captcha hosts only with a key");
    ok(/script-src[^;]*googletagmanager/.test(c0), "Google tag allowed while analytics is on");
    ok(on.read("pages/order/index.html").includes('class="h-captcha') && !off.read("pages/order/index.html").includes("h-captcha") && !noCap.read("pages/order/index.html").includes("h-captcha"), "captcha box only with key and hcaptcha on");
    ok(!csp(noCap.read("pages/order/index.html")).includes("hcaptcha"), "hcaptcha:false drops captcha hosts");
    ok(on.read("es/pages/privacy-policy/index.html").includes("hCaptcha") && !noCap.read("pages/privacy-policy/index.html").includes("hCaptcha") && !off.read("pages/privacy-policy/index.html").includes("hCaptcha"), "privacy mentions hCaptcha only when it is on");
    ok(on.pages.every(f => !/<script(?![^>]*\bsrc=)(?![^>]*application\/ld\+json)[^>]*>/.test(readFileSync(f, "utf8").replace(/<script[^>]*http-equiv/g, ""))), "no inline executable scripts");
    ok(FORM_PAGES.every(p => on.read(p).includes("card numbers") || /tarjeta|carta/.test(on.read(p))), "card warning on every form");
  } finally { off.cleanup(); on.cleanup(); noCap.cleanup(); }
}
{
  const site = readFileSync(join(ROOT, "static", "assets", "site.js"), "utf8");
  const run1 = (framed, crossOrigin) => {
    const top = { location: { replaced: "", replace(u) { if (crossOrigin === "blocked") throw new Error("x"); this.replaced = u; } } };
    const html = { style: { display: "" } };
    const w = { location: { href: "https://lapastaiola.co/" } }; w.self = w; w.top = framed ? top : w;
    vm.runInNewContext(site, { window: w, document: { addEventListener() {}, querySelectorAll: () => [], querySelector: () => null, documentElement: html } });
    return { top, html };
  };
  ok(run1(false).html.style.display === "", "not framed: page untouched");
  const holiday = until => { const n = { dataset: { until }, hidden: false }; const w = {}; w.self = w; w.top = w;
    vm.runInNewContext(site, { window: w, Date, document: { addEventListener() {}, querySelectorAll: () => [], querySelector: () => n, documentElement: {} } }); return n.hidden; };
  const loops = reduced => { const seen = []; const w = { matchMedia: () => ({ matches: reduced }), IntersectionObserver: class { observe(v) { seen.push(v); } } }; w.self = w; w.top = w;
    vm.runInNewContext(site, { window: w, IntersectionObserver: w.IntersectionObserver, matchMedia: w.matchMedia, navigator: {}, Date, document: { addEventListener() {}, querySelectorAll: s => s === "video[data-loop]" ? [{}, {}, {}] : [], querySelector: () => null, documentElement: {} } }); return seen.length; };
  ok(loops(false) === 3 && loops(true) === 0, "make loops: observed, but not with reduced motion");
  ok(holiday("2000-01-01") === true && holiday("2999-01-01") === false, "holiday notice hides itself after its date");
  ok(run1(true).top.location.replaced === "https://lapastaiola.co/", "framed: breaks out of the frame");
  ok(run1(true, "blocked").html.style.display === "none", "framed and blocked: page hidden");
}
{
  ok(hasCard("4111 1111 1111 1111") && hasCard("my card 5500-0000-0000-0004 thanks") && hasCard("378282246310005"), "card numbers found");
  ok(!hasCard("+1 (970) 975-0858") && !hasCard("4111 1111 1111 1112") && !hasCard("0000000000000000") && !hasCard("2026-12-24 for 12 guests") && !hasCard(null), "no false alarms");
}

// ---------- request.js: submit flow against a fake DOM ----------
class FD { constructor(src) { this.m = new Map(Object.entries(src || {})); } append(k, v) { this.m.set(k, String(v)); } get(k) { return this.m.has(k) ? this.m.get(k) : null; } }
function fakeForm({ key = "", qty = [], values = {}, bot = false, captcha = false } = {}) {
  const listeners = {};
  const status = { hidden: true, className: "", textContent: "", kids: [], appendChild(a) { this.kids.push(a); } };
  const btn = { disabled: false };
  const qtys = qty.map(([item, price, v]) => ({ value: v, dataset: { item, price, handle: item }, msg: "", classList: { contains: c => c === "qty" }, setCustomValidity(m) { this.msg = m; }, closest: () => null }));
  const ta = { value: values.message || "", type: "textarea", msg: "", classList: { contains: () => false }, setCustomValidity(m) { this.msg = m; } };
  const nameEl = { value: values.name || "", type: "text", classList: { contains: () => false } };
  const form = {
    dataset: { ...D, to: "info@lapastaiola.co", key, lNone: "Choose", lSending: "Sending", lSent: "Sent", lFailed: "Failed", lFallback: "Email instead", lCards: "Cards", lCaptcha: "Captcha", lLimit: "Limit" },
    resetCount: 0,
    addEventListener: (t, fn) => { (listeners[t] ||= []).push(fn); },
    querySelector: s => s.startsWith("button") ? btn : s === ".form-status" ? status : s.startsWith(".order-total") ? { value: "" } : s === "textarea" ? ta : s === ".h-captcha" ? (captcha ? {} : null) : null,
    querySelectorAll: s => s === "input.qty" ? qtys : s === "input[name], textarea" ? [nameEl, ta, ...qtys] : [],
    reportValidity: () => (qtys.length ? qtys[0].msg === "" : true) && ta.msg === "",
    reset() { this.resetCount++; },
    submit: async () => { for (const fn of listeners.submit || []) await fn({ preventDefault() {} }); }
  };
  const fd = { ...values, ...(bot ? { botcheck: "on" } : {}) };
  return { form, status, btn, qtys, fd, ta, listeners };
}
async function run(opts, fetchImpl, { elapsed = 10000, sent = [], hcaptcha, token } = {}) {
  const t = fakeForm(opts), calls = [];
  const loc = { search: "", href: "" };
  let now = 1e12;
  const store = { "lp-form-sent": JSON.stringify(sent.map(ago => now + elapsed - ago)) };
  const added = [];
  const ctx = {
    module: undefined, URLSearchParams, location: loc, window: { location: loc, hcaptcha },
    Date: { now: () => now },
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    document: { querySelectorAll: () => [t.form], createElement: () => ({ href: "", textContent: "" }), head: { appendChild: s => added.push(s) } },
    FormData: function (form) { return form ? new FD({ ...t.fd, ...(token ? { "h-captcha-response": token } : {}) }) : new FD(); },
    fetch: async (url, init) => { calls.push({ url, body: init.body }); return fetchImpl(); },
    AbortController: class { constructor() { this.signal = {}; } abort() {} }, setTimeout: () => 0, clearTimeout: () => {}
  };
  vm.runInNewContext(src, ctx);
  now += elapsed;
  for (const fn of t.listeners.focusin || []) fn();
  await t.form.submit();
  return { ...t, calls, loc, store, added };
}
const okJson = () => ({ ok: true, json: async () => ({ success: true }) });
{
  const r = await run({ values: { name: "Ann", email: "a@b.co" } }, okJson);
  ok(r.calls.length === 0 && r.loc.href.startsWith("mailto:info@lapastaiola.co?subject=") && r.loc.href.includes("Ann"), "no key: opens email app");
}
{
  const r = await run({ key: KEY, values: { name: "Ann", email: "a@b.co" }, qty: [["Tagliatelle", "12", "2"]] }, okJson);
  ok(r.calls.length === 1 && r.calls[0].url === "https://api.web3forms.com/submit", "key: posts to Web3Forms");
  const b = r.calls[0].body;
  ok(b.get("access_key") === KEY && b.get("replyto") === "a@b.co" && b.get("message").includes("2 × Tagliatelle"), "payload");
  ok(r.status.textContent === "Sent" && r.status.className.includes("ok") && r.form.resetCount === 1 && !r.btn.disabled, "success: thanks + reset");
  ok(JSON.parse(r.store["lp-form-sent"]).length === 1, "successful send remembered for the rate limit");
}
for (const [name, impl] of [["network error", () => { throw new Error("offline"); }], ["HTTP 500", () => ({ ok: false, json: async () => ({}) })],
  ["success:false", () => ({ ok: true, json: async () => ({ success: false }) })], ["bad JSON", () => ({ ok: true, json: async () => { throw new Error("x"); } })]]) {
  const r = await run({ key: KEY, values: { name: "Ann", email: "a@b.co" } }, impl);
  ok(r.status.className.includes("err") && r.status.kids[0]?.href.startsWith("mailto:") && r.form.resetCount === 0 && !r.btn.disabled, `failure (${name}): error + email fallback, form kept`);
}
{
  const r = await run({ key: KEY, values: { name: "Bot", email: "b@b.co" }, bot: true }, okJson);
  ok(r.calls.length === 0 && r.status.textContent === "Sent", "honeypot: nothing sent");
  const fast = await run({ key: KEY, values: { name: "Bot", email: "b@b.co" } }, okJson, { elapsed: 800 });
  ok(fast.calls.length === 0 && fast.status.textContent === "Sent", "submitted within 3 s: treated as a bot");
}
{
  const r = await run({ key: KEY, values: { name: "Ann", email: "a@b.co" } }, okJson, { sent: [60e3, 120e3, 300e3, 600e3, 900e3] });
  ok(r.calls.length === 0 && r.status.textContent === "Limit", "6th message within an hour: limit");
  const old = await run({ key: KEY, values: { name: "Ann", email: "a@b.co" } }, okJson, { sent: [2 * 3600e3, 3 * 3600e3, 4 * 3600e3, 5 * 3600e3, 6 * 3600e3] });
  ok(old.calls.length === 1, "old messages do not count");
}
for (const key of [KEY, ""]) {
  const r = await run({ key, values: { name: "Ann", email: "a@b.co", message: "pay with 4111 1111 1111 1111" } }, okJson);
  ok(r.calls.length === 0 && r.loc.href === "" && r.ta.msg === "Cards", `card number blocked (${key ? "direct" : "email app"})`);
}
{
  const r = await run({ key: KEY, values: { name: "Ann", email: "a@b.co" }, captcha: true }, okJson, { hcaptcha: {} });
  ok(r.calls.length === 0 && r.status.textContent === "Captcha", "captcha not done: not sent");
  ok(r.added.length === 1 && r.added[0].src === "https://web3forms.com/client/script.js", "captcha script loaded on first focus");
  const t = await run({ key: KEY, values: { name: "Ann", email: "a@b.co" }, captcha: true }, okJson, { hcaptcha: { reset() {} }, token: "tok123" });
  ok(t.calls.length === 1 && t.calls[0].body.get("h-captcha-response") === "tok123", "captcha token sent");
  const blocked = await run({ key: KEY, values: { name: "Ann", email: "a@b.co" }, captcha: true }, okJson);
  ok(blocked.calls.length === 1, "captcha script blocked: still sends (server decides)");
}
{
  const r = await run({ key: KEY, values: { name: "Ann", email: "a@b.co" }, qty: [["Tagliatelle", "12", "0"]] }, okJson);
  ok(r.calls.length === 0 && r.qtys[0].msg === "Choose", "empty order blocked");
}

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
