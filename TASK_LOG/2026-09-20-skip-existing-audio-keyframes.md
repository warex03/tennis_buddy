# Skip existing audio + keyframe extracts
Date: 2026-09-20
Status: done
What: `extract_analysis` reuses non-empty WAV/raw files in the workdir and only runs ffmpeg for the missing outputs, so re-runs skip the one-pass extract when already done.
Files: short-balls/tennis_reels.py
