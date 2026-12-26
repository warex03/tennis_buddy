# Add a pre-commit hook for typecheck and lint
Date: 2026-12-27
Status: done
What: Commits that change `match-point/` (other than only `.md` files) run typecheck and lint first, about 5 s, and stop on errors; lint warnings don't stop them. It checks the files in the folder, not the staged versions; `git commit --no-verify` skips it. `npm install` in match-point turns it on through `core.hooksPath`. Tried with passing and failing checks; not committed when logged.
Files: .githooks/pre-commit, match-point/package.json, match-point/README.md, match-point/CLAUDE.md
