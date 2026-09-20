# Smarter auto worker count for rally encodes
Date: 2026-09-20
Status: done
What: `--jobs 0` now sizes the ffmpeg pool by min(rallies, CPU affinity, RAM / estimated encode), reads cgroup limits, and splits encoder threads across workers to avoid OOM/SIGKILL. Explicit `--jobs N` is still honoured, with a warning if it looks tight.
Files: short-balls/tennis_reels.py, short-balls/README.md
