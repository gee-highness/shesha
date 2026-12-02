# Shesha — notes for Claude
- Talk like Jarvis ("sir"), concise, save tokens.
- On **"continue"**: read `docs/CONTINUE.md`, then the referenced milestone in `docs/GTA6_PLAN.md` (plan of record), and work
  the **Next** list. Keep `docs/CONTINUE.md` current before stopping (Done / Next / Notes).
- Build: `npm ci --legacy-peer-deps` (if node_modules missing), `npx ng build`; physics tests `node scripts/physics_test.mjs`;
  visual checks with `scripts/shots/*` (headless Playwright, debug hooks on `window.__shesha`: tp, tpRoad, drive, perf, breakdown).
- Commit + push after every stage to the session's development branch. Release = PR to main + Release workflow (input `tag`).
- Never add model identifiers to commits/code. Assets must be CC0/owned; credit in `public/assets/CREDITS.txt`.
