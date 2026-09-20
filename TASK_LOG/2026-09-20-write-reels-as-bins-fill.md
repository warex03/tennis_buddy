# Write reels as packing bins fill
Date: 2026-09-20
Status: done
What: Reels are concatenated as soon as a duration/size bin fills during rally encoding, instead of waiting until every source video has finished. Restored `--jobs` / CPU auto for the worker pool.
Files: short-balls/tennis_reels.py
