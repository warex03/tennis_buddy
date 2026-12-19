# Add `--layout native` to short-balls
Date: 2026-10-26
Status: done
What: New layout keeps the full source frame at original resolution/fps (no crop, scale, or blurred backdrop); concat skips forcing `-aspect` so rotated phone footage stays correct. Verified in the tennis-reels image on synthetic 1080p60, odd-size, and rotated clips; not yet run on real footage.
Files: short-balls/tennis_reels.py, short-balls/README.md
