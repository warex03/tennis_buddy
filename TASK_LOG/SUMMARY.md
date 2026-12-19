# Task summary
Updated: 2026-10-26

- Added `--layout native`: full source frame at original resolution/fps, no crop/scale/blurred backdrop; reel concat no longer forces `-aspect` for it, so rotated phone footage stays upright. Tested on synthetic clips in the Docker image; not yet on real footage. README updated.
- `--jobs 0` sizes the ffmpeg pool by min(rallies, CPU affinity, RAM / estimated encode), respects cgroup memory limits, and splits encoder threads across workers; explicit `--jobs N` still wins (with a warning if it looks tight).
- Reels are concatenated as soon as a duration/size bin fills during rally encoding, instead of waiting until every source video has finished; `--jobs` / CPU auto restored for the worker pool.
- `extract_analysis` now skips ffmpeg when the workdir WAV and/or raw keyframe files already exist and are non-empty; only missing outputs are extracted.
- Cut-list CSV `start`/`end` (and dry-run console) now use `mm:ss`; `duration` remains seconds; README updated.
- Vectorized the `detect_onsets()` rolling median via `sliding_window_view` + `np.median` (every 8 frames); behavior unchanged vs the old list-comp; ~10× faster on synthetic flux; TODO #2 marked done.
- Combined audio + keyframe extract into one ffmpeg pass (`extract_analysis`); wrappers preserved; no-audio still samples keyframes; README pipeline/item 12 and TODO #4 updated.
- Removed hardware encoders and Docker GPU setup: encode is libx264 only (`--encoder` / HW probe gone); compose no longer requests a GPU; related docs and prior task logs deleted.
- Keyframes stay uint8 (no float32 blowup); invalid-range / action-region code promotes only temporary slices/diffs; threshold 28 unchanged; TODO #5 done.
- Parallelized rally encoding in `short-balls/tennis_reels.py` with a CPU-sized `multiprocessing.Pool`; deterministic segment naming/order preserved; README updated.

## Next steps
```
In short-balls/tennis_reels.py, cache deterministic analysis results per input video so re-runs with different --keep / packing options can skip audio extraction, onset detection, keyframe sampling, invalid-range detection, and crop detection. Write a JSON sidecar (e.g. next to the source or under workdir/outdir) containing: onsets, audio duration, invalid ranges, crop box, and enough metadata to invalidate the cache (source path, size, mtime, and/or a content fingerprint). On subsequent runs, load the cache when valid; still recompute segments_for_target from cached onsets+invalid when --keep changes. Add --no-cache / --force-analyze if useful. Document the sidecar in short-balls/README.md. Stdlib + numpy + ffmpeg only. Minimal, robust invalidation. Audio/keyframe files that already exist are now skipped at extract time — keep that behavior and layer the JSON cache on top rather than replacing it. Separately, run `make run INPUT=inputs/<a real clip> ARGS='--layout native'` and confirm the reels keep source resolution/fps and correct orientation; note that native output is large, so the default 100 MB `--max-size-mb` cap may split reels into many short parts.
```
