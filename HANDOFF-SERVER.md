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
- Analytics: orders count as generate_lead form=order; no Ads label for "order" yet (set-analytics.mjs KEYS has no "order").
