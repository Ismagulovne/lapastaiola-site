# Server handoff: lapastaiola-site (2026-11-27)

Main docs: README.md. Laptop session archived; final handoff: ~/projects/handoffs/LaPastaiola-laptop-final-2026-12-02.md (Hub is led by session la-pastaiola-hub-79; site items are this session's).

- Live: https://lapastaiola.co (GitHub Pages, Actions build on push to main). Content edits only (texts, images) need no stress test (vault rule 11); code changes do.
- 2026-11-26: typo fixes in product texts (cbcb2b6). Remaining items in reference-data/content-issues.md need the client.
- IT/ES are machine translations; a native speaker should review.
- Owner's first /admin/ login with a real token is NOT confirmed yet (last try failed at token creation: "You signed in with another tab"); retry.
- Client owners as collaborators (admin access): only after the owner's explicit OK.
- lapastaiola.com: GoDaddy Forwarding 301 to https://lapastaiola.co; the path is NOT kept (inner .com URLs land on the home page).
- Keep google0a5f954fc0ccb57a.html (Search Console). Do not touch MX/TXT mail records at GoDaddy. DNS at GoDaddy is edited only by the owner in his Chrome; browser steps go through My Projects.
- Optional: Cloudflare Pages for long cache/Brotli (DNS change, owner's OK).
- 2026-11-27: fixed opening hours blank on every page since 24.11 (time regex in tools/build.mjs lost backslashes); crash + gentle stress tests passed.
- Gotcha: "Re-run" of a failed Pages deploy fails (no github-pages artifact); push a commit or use workflow_dispatch.
