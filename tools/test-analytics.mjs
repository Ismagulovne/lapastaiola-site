// Tests for the Google tag: build output with and without IDs, bad and hostile IDs,
// and the browser script (tag.js) run against a minimal fake DOM. Node stdlib only.
// Usage: node tools/test-analytics.mjs
import { readFileSync, writeFileSync, mkdtempSync, cpSync, rmSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0, passed = 0;
const ok = (cond, name) => { if (cond) passed++; else { failed++; console.log("FAIL " + name); } };

// ---------- build tests ----------
function buildWith(analytics) {
  const dir = mkdtempSync(join(tmpdir(), "lp-an-"));
  for (const d of ["content", "static", "tools"]) cpSync(join(ROOT, d), join(dir, d), { recursive: true });
  const sp = join(dir, "content", "settings.json");
  const s = JSON.parse(readFileSync(sp, "utf8"));
  if (analytics === undefined) delete s.analytics; else s.analytics = analytics;
  writeFileSync(sp, JSON.stringify(s));
  const r = spawnSync("node", ["tools/build.mjs"], { cwd: dir, encoding: "utf8" });
  if (r.status !== 0) throw new Error("build failed: " + r.stderr);
  const out = r.stdout + r.stderr;
  const walk = d => readdirSync(d).flatMap(f => statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]);
  const pages = walk(join(dir, "dist")).filter(f => f.endsWith(".html"));
  const read = p => readFileSync(join(dir, "dist", p), "utf8");
  return { dir, out, pages, read, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}
const withTag = b => b.pages.filter(f => readFileSync(f, "utf8").includes("/tag.js")).length;

{ // 1. no analytics key at all, and empty IDs: no tag anywhere, privacy says no cookies
  for (const an of [undefined, { ga4_id: "", ads_id: "", ads_labels: {} }]) {
    const b = buildWith(an);
    ok(withTag(b) === 0, "no tag when IDs are empty");
    ok(b.read("pages/privacy-policy/index.html").includes("does not use analytics"), "privacy says no analytics");
    ok(!b.read("pages/privacy-policy/index.html").includes("Google Analytics"), "privacy has no GA text when off");
    b.cleanup();
  }
}
{ // 2. valid IDs: tag on every real page (not on redirects), privacy shows analytics section
  const b = buildWith({ ga4_id: "G-ABC123XYZ9", ads_id: "AW-1234567890", ads_labels: { call: "AbC-123_x", catering: "Zz9_zz9z" } });
  const real = b.pages.filter(f => !readFileSync(f, "utf8").includes('http-equiv="refresh"') && !f.includes("/admin/") && !/\/google[0-9a-f]+\.html$/.test(f));
  ok(withTag(b) === real.length && real.length > 100, `tag on all ${real.length} real pages (got ${withTag(b)})`);
  const home = b.read("index.html");
  ok(home.includes('data-ga4="G-ABC123XYZ9"') && home.includes('data-ads="AW-1234567890"'), "IDs in data attributes");
  ok(home.includes("data-labels=\"{&quot;call&quot;:&quot;AbC-123_x&quot;,&quot;catering&quot;:&quot;Zz9_zz9z&quot;}\""), "labels JSON escaped");
  ok(/<script src="[^"]*tag\.js\?v=[a-z0-9]+" defer/.test(home), "tag.js is deferred");
  ok(!/<(script|link)[^>]+googletagmanager\.com/.test(home), "gtag.js is not in the HTML (loaded after page load)");
  const pv = b.read("pages/privacy-policy/index.html");
  ok(pv.includes("Google Analytics") && pv.includes("Global Privacy Control"), "privacy shows analytics section");
  ok(pv.includes('href="mailto:info@lapastaiola.co"') && !pv.includes("{email}") && !pv.includes("{phone}"), "contact placeholders filled");
  ok(b.read("it/pages/privacy-policy/index.html").includes("Google Analytics"), "IT privacy falls back to English text");
  ok(b.read("policies/privacy-policy/index.html").includes("pages/privacy-policy/"), "old Shopify privacy URL redirects");
  ok(!b.read("admin/index.html").includes("tag.js"), "admin page has no tag");
  ok((b.read("pages/book-master-class-1/index.html").match(/data-lead="classes"/g) || []).length === 2, "class booking links marked");
  b.cleanup();
}
{ // 3. hostile / malformed IDs are dropped, never reach the HTML
  const evil = '"><script>alert(1)</script>';
  const b = buildWith({ ga4_id: "G-abc" + evil, ads_id: "AW-12" + evil, ads_labels: { call: evil, "x\"y": "goodlabel1", email: 12345678, directions: null } });
  ok(withTag(b) === 0, "invalid IDs: no tag");
  ok(!b.pages.some(f => readFileSync(f, "utf8").includes("alert(1)")), "no injected markup anywhere");
  ok(/ignoring invalid ga4_id/.test(b.out) && /ignoring invalid ads_id/.test(b.out), "warnings printed");
  b.cleanup();
  const c = buildWith({ ga4_id: "G-ABC123XYZ9", ads_labels: { call: evil, "x\"y": "goodlabel1", email: 12345678, directions: null } });
  const h = c.read("index.html");
  ok(h.includes('data-labels="{&quot;email&quot;:&quot;12345678&quot;}"'), "only valid labels kept");
  ok(!h.includes("alert(1)"), "hostile label dropped");
  c.cleanup();
  const d = buildWith({ ga4_id: 42, ads_id: ["AW-1"], ads_labels: "nonsense" });
  ok(withTag(d) === 0, "wrong types: build survives, no tag");
  d.cleanup();
}

// ---------- tag.js in a fake browser ----------
const TAG = readFileSync(join(ROOT, "static", "assets", "tag.js"), "utf8");
function runTag({ dataset, gpc = false, readyState = "loading" }) {
  const listeners = {}, winListeners = {}, appended = [];
  const document = {
    currentScript: dataset === null ? null : { dataset },
    readyState,
    head: { appendChild: el => appended.push(el) },
    createElement: () => ({}),
    addEventListener: (t, fn) => { (listeners[t] ||= []).push(fn); }
  };
  const window = { addEventListener: (t, fn) => { (winListeners[t] ||= []).push(fn); }, requestIdleCallback: fn => fn() };
  const ctx = { document, navigator: { globalPrivacyControl: gpc }, location: { pathname: "/pages/caterings-1/" }, setTimeout: fn => fn(), console };
  ctx.window = window; Object.assign(window, ctx);
  vm.runInNewContext(TAG, window);
  const calls = () => (window.dataLayer || []).map(a => Array.from(a));
  const fire = (t, target) => (listeners[t] || []).forEach(fn => fn({ target }));
  const link = (href, lead = null) => ({ closest: () => ({ getAttribute: n => (n === "href" ? href : n === "data-lead" ? lead : null) }) });
  const form = (valid, kind) => ({ matches: s => s === "form.request", checkValidity: () => valid, dataset: kind ? { kind } : {} });
  return { window, calls, fire, link, form, appended, winListeners };
}
{ // no IDs / no currentScript: does nothing, defines nothing
  for (const ds of [{}, null, { ga4: "", ads: "" }]) {
    const t = runTag({ dataset: ds });
    ok(!t.window.dataLayer && t.appended.length === 0, "tag.js idle without IDs");
  }
}
{ // events and conversions
  const t = runTag({ dataset: { ga4: "G-ABC123XYZ9", ads: "AW-1234567890", labels: '{"call":"CALL1","catering":"CAT1","classes":"CLS1"}' } });
  ok(t.appended.length === 0 && t.winListeners.load?.length === 1, "gtag.js waits for page load");
  t.winListeners.load[0]();
  ok(t.appended.length === 1 && t.appended[0].src.includes("id=G-ABC123XYZ9") && t.appended[0].async, "gtag.js loaded async after load");
  const consent = t.calls().find(c => c[0] === "consent");
  ok(consent && consent[2].ad_storage === "granted", "ad storage granted without GPC");
  const base = t.calls().length;
  t.fire("click", t.link("tel:+19709750858"));
  t.fire("click", t.link("mailto:info@lapastaiola.co?subject=x"));
  t.fire("click", t.link("https://www.google.com/maps/search/?api=1&query=x"));
  t.fire("click", t.link("/collections/all/"));
  t.fire("click", t.link("mailto:info@lapastaiola.co?subject=class", "classes"));
  t.fire("click", t.link("/pages/book-master-class-1/", "classes"));
  t.fire("click", { closest: () => null });
  t.fire("click", {});
  t.fire("submit", t.form(true, "catering"));
  t.fire("submit", t.form(false, "catering"));
  t.fire("submit", t.form(true, "meal_kits"));
  t.fire("submit", { matches: () => false });
  t.fire("submit", null);
  const ev = t.calls().slice(base);
  const names = ev.map(c => c[1] === "conversion" ? "conv:" + c[2].send_to : c[1]);
  ok(JSON.stringify(names) === JSON.stringify(["click_call", "conv:AW-1234567890/CALL1", "click_email", "click_directions", "generate_lead", "conv:AW-1234567890/CLS1", "generate_lead", "conv:AW-1234567890/CAT1", "generate_lead"]),
    "event sequence " + JSON.stringify(names));
  ok(ev.filter(c => c[1] === "generate_lead").map(c => c[2].form).join() === "classes,catering,meal_kits", "leads carry their kind");
}
{ // order form: valid submit -> generate_lead(form=order) + Ads conversion; invalid/empty -> nothing
  const t = runTag({ dataset: { ga4: "G-ABC123XYZ9", ads: "AW-1234567890", labels: '{"order":"ORD1"}' }, readyState: "complete" });
  const base = t.calls().length;
  t.fire("submit", t.form(false, "order"));
  ok(t.calls().slice(base).length === 0, "invalid order form not counted");
  t.fire("submit", t.form(true, "order"));
  const ev = t.calls().slice(base);
  ok(ev.length === 2 && ev[0][1] === "generate_lead" && ev[0][2].form === "order" && ev[1][1] === "conversion" && ev[1][2].send_to === "AW-1234567890/ORD1", "order submit fires lead + order conversion");
}
{ // GPC denies ad storage; malformed labels don't crash; Ads-only setup
  const t = runTag({ dataset: { ads: "AW-1234567890", labels: "{broken" }, gpc: true, readyState: "complete" });
  const consent = t.calls().find(c => c[0] === "consent")[2];
  ok(consent.ad_storage === "denied" && consent.ad_user_data === "denied" && consent.ad_personalization === "denied", "GPC denies ad cookies");
  ok(t.appended.length === 1 && t.appended[0].src.includes("id=AW-1234567890"), "Ads-only loads gtag with AW id");
  const base = t.calls().length;
  t.fire("click", t.link("tel:1"));
  ok(t.calls().slice(base).length === 1, "no conversion without label");
}
{ // stress: 10,000 clicks and submits, dataLayer grows linearly, no exceptions
  const t = runTag({ dataset: { ga4: "G-ABC123XYZ9", ads: "AW-1234567890", labels: '{"call":"C1"}' } });
  const t0 = performance.now();
  for (let i = 0; i < 10000; i++) { t.fire("click", t.link(i % 2 ? "tel:1" : "/x/")); t.fire("submit", t.form(i % 3 === 0, "catering")); }
  const ms = performance.now() - t0;
  ok(ms < 2000, `10k events in ${ms.toFixed(0)} ms`);
  ok(t.calls().filter(c => c[1] === "click_call").length === 5000, "5000 call events counted");
}

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
