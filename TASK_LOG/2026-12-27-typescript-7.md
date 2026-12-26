# Move match-point to TypeScript 7
Date: 2026-12-27
Status: done
What: `npm run typecheck` uses TypeScript 7.1.2 (main check 0.5 s, was 4.6 s). TypeScript 6 stays installed beside it because `typescript-eslint` and `eslint-config-next` don't accept 7 yet; from reading Next's code, `next build` uses 6 too. Use `npm run tsc`, as `npx tsc` can start either version. Typecheck and lint pass; no production build run with this setup yet; not committed when logged.
Files: match-point/package.json, match-point/package-lock.json, match-point/README.md, match-point/CLAUDE.md, match-point/DESIGN.md
