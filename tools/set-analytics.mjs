// Writes Google tag IDs into content/settings.json → analytics, after validating them.
// Usage: node tools/set-analytics.mjs [--ga4 G-XXXX] [--ads AW-123] [--label call=AbC123 ...]
// Unknown flags or invalid values stop with an error and leave the file untouched.
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "content", "settings.json");
const KEYS = ["call", "email", "directions", "catering", "meal_kits", "classes", "order"];
const s = JSON.parse(readFileSync(FILE, "utf8"));
const an = s.analytics ||= { ga4_id: "", ads_id: "", ads_labels: {} };
an.ads_labels ||= {};
const args = process.argv.slice(2);
const die = m => { console.error("error: " + m); process.exit(1); };
if (!args.length) die("nothing to set; see usage at the top of this file");
for (let i = 0; i < args.length; i += 2) {
  const [flag, val] = [args[i], (args[i + 1] ?? "").trim()];
  if (flag === "--ga4") { if (!/^G-[A-Z0-9]{4,20}$/.test(val)) die(`bad GA4 ID "${val}"`); an.ga4_id = val; }
  else if (flag === "--ads") { if (!/^AW-\d{6,15}$/.test(val)) die(`bad Ads ID "${val}"`); an.ads_id = val; }
  else if (flag === "--label") {
    const [k, v = ""] = val.split("=");
    if (!KEYS.includes(k)) die(`unknown label "${k}" (use ${KEYS.join(", ")})`);
    if (!/^[A-Za-z0-9_-]{4,40}$/.test(v)) die(`bad label value for ${k}`);
    an.ads_labels[k] = v;
  } else die(`unknown flag "${flag}"`);
}
writeFileSync(FILE, JSON.stringify(s, null, 2) + "\n");
console.log(JSON.stringify(an, null, 2));
