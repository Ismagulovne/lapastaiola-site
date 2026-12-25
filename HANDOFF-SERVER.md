# Server handoff: lapastaiola-site (2026-11-27)

Main docs: README.md. Laptop session archived; final handoff: ~/projects/handoffs/LaPastaiola-laptop-final-2026-12-02.md (Hub is led by session la-pastaiola-hub-79; site items are this session's).

- Live: https://lapastaiola.co (GitHub Pages, Actions build on push to main). Content edits only (texts, images) need no stress test (vault rule 11); code changes do.
- 2026-11-26: typo fixes in product texts (cbcb2b6). Remaining items in reference-data/content-issues.md need the client.
- IT/ES are machine translations; a native speaker should review.
- Owner's first /admin/ login with a real token is NOT confirmed yet (last try failed at token creation: "You signed in with another tab"); retry.
- Client owners as collaborators (admin access): only after the owner's explicit OK.
- lapastaiola.com: GoDaddy Forwarding 301 to https://lapastaiola.co; the path is NOT kept.
- Keep google0a5f954fc0ccb57a.html (Search Console). Do not touch MX/TXT mail records at GoDaddy. DNS at GoDaddy is edited only by the owner in the owner's own Chrome; browser steps go through My Projects.
- Optional: Cloudflare Pages for long cache/Brotli (DNS change, owner's OK).
- 2026-11-27: fixed opening hours blank on every page since 24.11 (time regex in tools/build.mjs lost backslashes); crash + gentle stress tests passed.
- Gotcha: "Re-run" of a failed Pages deploy fails (no github-pages artifact); push a commit or use workflow_dispatch.
- 2026-12-17: new production footage (14.12, iPhone, vertical) in ~/projects/la-pastaiola-media/ (not git; INVENTORY.md, previews/). Photos IMG_3025/3028/3042 fit a "How we make it" block; clips -> 3-5 s silent loops (compress in Actions, not on main). IMG_2968/2969 show a woman's face: owner allowed publishing them on 2026-12-17 (relayed by the La Pastaiola server session). Nothing from it goes on the site without the owner's OK; Drive originals stay untouched. 2026-12-17: all footage now on the server (raw-drive-2026-12/, 38 files, ~2 GB; previews/videos-large-contact-sheet.jpg). Woman's face clearly visible also in 2963, 2965, 2966, 2967, 2970, 2974, 2983, 2984: owner cleared these too on 2026-12-17 (relayed by the La Pastaiola server session), so any clip may be used. No face: 2971, 2980, 3019, 3029, 3030, 3034 (horizontal), 3035, 3040, 3045, 3046.
- 2026-12-18: online order form /pages/order/ (EN/IT/ES) and direct sending of all forms via Web3Forms, merged by owner's OK (ce7e134). Until content/settings.json -> forms.web3forms_key is set, forms open the visitor's email app as before. Key: created at web3forms.com for info@lapastaiola.co (owner or client, browser step). Tests: tools/test-forms.mjs in CI. Lighthouse not run (PageSpeed API daily quota exceeded); retry.
- Analytics: orders count as generate_lead form=order. Ads conversion "Order request" ($40) is being created on the laptop; the analytics session adds the "order" key to set-analytics.mjs in its branch order-conversion (worktree ../lapastaiola-site-analytics) and tells this session before merging (as of 20.12).
- CSP: the analytics session reviewed it (OK); a real-browser check (console without CSP errors, collect/ccm/pagead hits) is in the laptop Ads brief.

## 2026-12-18 evening: security + prices LIVE (owner OK, merges 80dc082, d780c6a, deploy 50342695439)
- Live check: order pages EN/IT/ES 200, 32 per-pound rows, $16.98 / lb, CSP present, /products/linguine/ 404 (hidden). Stress 200 req: all 200, avg 0.39 s, p95 0.46 s. Tests 93/93 + 36/36, 0 broken links.
- Still open: browser check of GA4/Ads/hCaptcha under CSP (Tag Assistant, browser session); Web3Forms key; owner's DNS: DMARC on .co, SPF -all + DMARC reject on .com.
- Waiting for Aina (asked 18.12): photos for the 10 new products; GF Maccheroni still sold? (hidden now); fillings for Summer Squash & Lemon, Prosciutto & Mascarpone, Cappelletti, Cappellacci, Tortellini, Triangoli.
- 2026-12-21: aina-answers LIVE (c6e4399, owner OK via coordinator, deploy 50746310374): 17 third-party products hidden + redirects, holiday banner until 2027-01-02, bronze-die ingredients, meal kits from $75. Question to Aina: are sauces and desserts their own?

## 2026-12-23: owner's answers (via coordinator, questions-2026-12-23)
- "How we make it" home block: owner said build and show. Branch how-we-make-it (NOT live). 4 steps: flour (IMG_2968 loop), bronze die (IMG_3028 photo), extrusion (IMG_3027 loop), nests (IMG_3032 loop); 600x800, muted, preload none, played by site.js only while visible, never with reduced motion/Save-Data. ~1 MB total. Preview artifact (owner only): https://claude.ai/artifact/FDtj3g3c7pTcBA4sK8Sxyc . Publish only after owner's "yes".
- DNS mail protection: owner does it himself at GoDaddy this week. Records (TXT):
  lapastaiola.co   _dmarc  "v=DMARC1; p=none; rua=mailto:info@lapastaiola.co"
  lapastaiola.com  @       "v=spf1 -all"
  lapastaiola.com  _dmarc  "v=DMARC1; p=reject; adkim=s; aspf=s"
  Do not touch existing MX/TXT of lapastaiola.co (.com has no MX and no TXT as of 23.12). After he is done: verify with dig.
- Admin first login: owner will retry himself (steps in the admin login screen: fine-grained token, only lapastaiola-site, Contents read/write, Actions read-only; one tab only).
- Web3Forms key: ask Aina (she already has the email with steps); reminder goes via coordinator/owner.

## 2026-12-24
- Owner's rule (relayed by coordinator via the Hub session): prices, invoices and payment for La Pastaiola are decided by the owner himself; do the work without waiting for payment; never ask him about the price of work and never write to the client about money. Paid services still only after his "yes".
- holiday-text LIVE (2edd6fe, deploy 51520485057, owner OK via coordinator): past Christmas pre-order line removed, hours kept. Rollback point before it: 8b8c161.
- how-we-make-it LIVE: main c0dbe3c (merge e6f66c4), deploy 51521807957 success. Pushed by the Hub session after the owner's direct "yes" in its chat (my push was blocked by auto mode). Verified live: EN/IT/ES 4 steps + 3 videos, 7 files in img/make 200, order form + Ads label in place, 200 requests avg 0.31 s (before 0.34 s). Rollback: git revert -m 1 e6f66c4.
- Google shows Jan 1 10:00-17:00, the site says closed: the site is right (Aina 20.12); Google hours are Aina's task.
- 2026-12-24, re-check after session restart: live main c0dbe3c; home EN/IT/ES 200 with 4 steps each; 7 img/make files identical to the repo; order (EN/IT/ES), catering and meal-kits pages 200 with form, request.js and Ads label (markup check only, no test order sent); 100 requests all 200, avg 0.29 s, max 0.35 s.

## 2026-12-25: site audit LIVE (7e2e037, deploy 51754962206, owner's "yes" in this chat)
Verified live: EN/IT/ES pages, 7 menu links each, 4 holiday dates in structured data, order form 40 rows + Ads label (no test order sent). Rollback: git revert 7e2e037, push main. Backup: ~/projects/handoffs/backup-lapastaiola-2026-12-25/. Draft of the questions for Aina: ~/projects/handoffs/lapastaiola-aina-questions-2026-12-25.md (owner reads first).
Done in the branch:
- Structured data: Dec 24, 25, 31 and Jan 1 hours are now sent to search engines (before, only the regular Friday 10-19 was there, so Jan 1 looked open). Source: pages.json -> holiday.special_hours; keep in step with holiday.text. Dropped automatically with the banner after holiday.until.
- Accessibility: product names on collection pages are h2 (was h1 -> h3); both menus have a translated label; the loop button no longer has aria-pressed together with a changing name.
- Texts EN/IT/ES: online ordering is mentioned in the top bar, contact page and search snippets; class price and "on request" added to IT/ES snippets; IT/ES product snippets no longer have a gender mismatch; small EN/IT/ES corrections.
- Admin: nested fields ("How we make it", holiday dates) are edited one by one. Before, such a block was one text box and an edit there would have replaced the whole block.
Checked, no change needed: 144 pages, titles, canonical, hreflang, sitemap, robots, links, image alt and sizes, contrast of the main text and background colours (at least 4.5:1, computed).
Questions for Aina (NOT sent; ask only with the owner's OK):
1. Vegan: the site says ALL pasta can be made vegan, also next to the ravioli, whose listed fillings contain cheese. Is there a vegan filled pasta? (allergies)
2. Tagliatelle: the text says "Only In-store purchases", but it can be ordered in the form. Which is right?
3. Sauces: "best local ingredients", while the recipes list Italian tomatoes and Pecorino. Keep "local"?
4. Classes: "everyone needs their own paid spot" and "children under 6 join for free". Is a child counted in the 6 places?
5. Sunday: the site says closed; a web search summary of the Toast listing (355 Gold Rivers Ct) says open daily 10:00-18:45. Which is right? (Toast page itself not opened)
Not checked: Google Business hours for Jan 1 (needs a browser), Lighthouse, real screen reader, visual check in a browser.

## 2026-12-25: vegan note (branch vegan-note, NOT live, needs the owner's "yes")
- Before: "All pastas can be made vegan" showed on every pasta page, including ravioli with cheese and meat agnolotti. Now only plain pasta with `vegan_option: true`; the note is removed from the 6 filled products and potato gnocchi (ingredients unknown).
- The letter with 5 questions went to Aina on Dec 25 (sent by the coordinator, owner's OK). Adjust the note when she answers question 1.
