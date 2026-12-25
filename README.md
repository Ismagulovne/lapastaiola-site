# La Pastaiola website

Static, multilingual (English / Italian / Spanish) website for La Pastaiola, Basalt, Colorado, live at **https://lapastaiola.co**, with a bilingual (English / Russian) admin panel at **https://lapastaiola.co/admin/**.

Rebuilt from the archived Shopify store (Wayback Machine, 2024-12 to 2026-08) after the Shopify store was closed. Cost: $0 (GitHub Pages, free HTTPS). No server, database or paid form service.

## How it works

```
content/*.json  ──┐
static/ (css, js, images, admin) ──┤  node tools/build.mjs  →  dist/  →  GitHub Pages
                                    │  (runs in GitHub Actions on every push to main)
admin panel ──(GitHub API, commits to content/ and static/img/p/)──┘
```

- **English** lives at the site root and keeps the old Shopify URLs (`/products/<handle>/`, `/collections/<handle>/`, `/pages/<handle>/`). **Italian** and **Spanish** are under `/it/` and `/es/`. A globe button in the header switches language and keeps the current page. Empty translations fall back to English.
- **Ordering**: online checkout is replaced by "Order by email" / "Call" buttons; catering and meal-kit forms open the visitor's email app pre-filled to `info@lapastaiola.co`.

## Layout

| Path | What |
|---|---|
| `content/settings.json` | Business info, opening hours, announcement bar, site languages |
| `content/catalog.json` | Products (title, description, price, options, photo, hidden) and collections (order, shown on Shop page) |
| `content/pages.json` | Texts of every page. `holiday`: banner text, last day (`until`) and `special_hours` (the same dates for search engines) |
| `content/strings.json` | Buttons, menu and small labels |
| `static/` | CSS, JS, photos (`static/img/p/` = product photos) and the admin panel (`static/admin/`) |
| `tools/build.mjs` | Generates every page in every language into `dist/` |
| `tools/check-links.mjs` | Fails if any internal link or image is missing |
| `tools/serve.mjs` | Local preview of `dist/`, `node tools/serve.mjs 8130` |
| `tools/extract.mjs`, `tools/fetch-images.mjs` | One-off tools used to recover the catalog and photos from the archive |
| `reference-data/` | Archive extract and the original machine translations, kept for reference |
| `.github/workflows/pages.yml` | Builds and deploys on push to `main` |

All tools use Node's standard library only (no `npm install`).

## Admin panel

- Open `https://lapastaiola.co/admin/`, choose the interface language with the globe (EN / RU), and sign in with a GitHub personal access token of an account that has **write access** to this repository (instructions are on the sign-in page).
- Sections: Overview (translation status, recent changes), Business info and hours, Products (add, edit, hide, delete, photos with automatic resize, options with prices), Collections (order of products), Page texts, Interface texts, Help.
- Every content form has EN / IT / ES tabs; the English original is shown under Italian and Spanish fields, with a "copy English text" shortcut.
- **Save and publish** commits the changed files in one commit (`Admin: update … (by <login>)`) and shows the build status until the site is live (about a minute). If someone else published content in the meantime, the save is refused instead of overwriting their work.
- Security: the page talks only to `api.github.com` (enforced by its Content-Security-Policy), loads no third-party scripts, is excluded from search engines, and keeps the token only in the browser.

**Giving someone access:** add their GitHub account as a collaborator with write access (repository Settings → Collaborators). Remove them there to revoke access.

## Edit without the admin

1. Edit `content/*.json` (or `static/`).
2. Optional local check: `node tools/build.mjs && node tools/check-links.mjs && node tools/serve.mjs 8130`.
3. Commit and push to `main`; GitHub Actions publishes it.

## Analytics (Google tag)

- IDs live in `content/settings.json` → `analytics`: `ga4_id` (`G-…`), `ads_id` (`AW-…`) and `ads_labels` (Google Ads conversion labels for `call`, `email`, `directions`, `catering`, `meal_kits`, `classes`).
- While both IDs are empty the site loads no tracking at all, and the privacy page says so. Invalid IDs are ignored with a warning at build time.
- When an ID is set, every public page gets `static/assets/tag.js` (deferred). It loads Google's `gtag.js` only after the page has loaded and sends these events:
  - `click_call`, `click_email` and `click_directions` for phone, email and Google Maps links;
  - `generate_lead` for valid submits of the catering and meal-kit forms, and for the class booking email links (`data-lead="classes"`).

  Each event also fires the matching Ads conversion when its label is set. Browsers with Global Privacy Control get no ad cookies. The admin panel never loads the tag.
- Privacy policy: `/pages/privacy-policy/`, texts in `content/pages.json` → `privacy`. The cookies section switches automatically with the tag. The old Shopify `/policies/privacy-policy` URL redirects there.
- Set IDs: `node tools/set-analytics.mjs --ga4 G-… --ads AW-… --label call=… --label catering=…` (validates, then writes settings.json). It only sets values and cannot clear them: to turn tracking off, empty `ga4_id`/`ads_id` in `content/settings.json` (or in the admin panel) and push.
- Tests: `node tools/test-analytics.mjs` (also runs in CI before every deploy).

## Order and request forms

- `/pages/order/` (EN/IT/ES): every product with a price (one row per option), quantities, estimated total, pick-up date and contact details. The header "Order" button and each product page link to it; `?item=<handle>` preselects one item.
- The catering and meal-kit forms and the order form share `static/assets/request.js`.
- Sold by the pound: a product with `"unit": "lb"` in `content/catalog.json` (admin: "Price is per pound") shows "$16.98 / lb" everywhere, and the order form takes pounds in half-pound steps (the email reads "1.5 lb × Spaghetti"). Pasta prices follow the store PLU list of 18 Dec 2026; shapes not on that list are hidden (`hidden: true`), not deleted.
- Vegan note: shown only on products with `"vegan_option": true` in `content/catalog.json` (plain pasta). Never set it on filled pasta or gnocchi unless the client confirms a vegan recipe (allergies).
- Sending: set a Web3Forms access key in `content/settings.json` → `forms.web3forms_key` (a UUID). The key is created at web3forms.com for `info@lapastaiola.co` and arrives in that inbox; it is public by design (it can only send to that address). With a key, forms post to Web3Forms and the shop gets an email with the visitor's address as Reply-To; if sending fails, the form offers the visitor's email app instead. Without a key (or with an invalid one) forms open the visitor's email app, as before. The privacy page switches its forms paragraph automatically.
- Free Web3Forms plan: 250 submissions a month.
- Spam and fraud protection in `request.js`: hCaptcha via Web3Forms (free, no own keys; loads only when a visitor starts filling a form; `forms.hcaptcha: false` turns it off; it must also be enabled in the Web3Forms dashboard to be enforced on the server), hidden honeypot `botcheck`, submits faster than 3 s after page load are dropped as bots, at most 5 messages per hour per browser, and messages containing a payment card number (Luhn check) are blocked with a warning. Every form says the shop never asks for card numbers or passwords.
- Web3Forms also runs its own server-side spam check. Restricting the key to lapastaiola.co is a paid (Pro) feature.

## Security

- Every public page has a Content-Security-Policy meta tag (`CSP` in `tools/build.mjs`): scripts only from this site, the Google tag/Ads (while analytics is on) and Web3Forms/hCaptcha (while a form key is set); no inline scripts, plugins or `<base>` changes. Add any new third-party script host there, or it will be blocked.
- `site.js` stops other sites from showing lapastaiola.co inside a frame (clickjacking); GitHub Pages cannot send the `frame-ancestors` header.
- HTTPS is enforced by GitHub Pages. HSTS needs a CDN in front (e.g. Cloudflare), which is optional.
- Email spoofing protection (SPF/DKIM/DMARC) lives in DNS at GoDaddy and is changed only by the owner.
- Analytics: valid submits count as `generate_lead` with `form` = `catering`, `meal_kits` or `order` (an empty order is not valid and is not counted).
- Tests: `node tools/test-forms.mjs` (also runs in CI before every deploy).

## Domains and DNS

See `../reference/godaddy/dns-plan.md` in the project folder. `lapastaiola.co` points to GitHub Pages (`A @` 185.199.108–111.153, `CNAME www` → `ismagulovne.github.io`); `lapastaiola.com` forwards (301) to `https://lapastaiola.co`. Rollback to Shopify: `A @` → 23.227.38.32, `CNAME www` → `@`.

## To confirm with the owner

- Address (355 Gold Rivers Court, Ste 2, Basalt, CO 81621) and hours (Mon–Sat 10 am–7 pm, Sunday closed) were set by the owner in Nov 2026. Still to confirm with the client: prices, and whether catering and meal kits are still offered.
- Italian and Spanish texts were machine-assisted; a native speaker should review them. Open questions about product texts are listed in `reference-data/content-issues.md`.
