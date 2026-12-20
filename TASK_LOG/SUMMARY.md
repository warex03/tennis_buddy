# Task summary
Updated: 2026-12-20

- match-point: a player can be in several clubs (one card per club, linked by `person_id`), and finished results from all of them count in ratings and match-making. Add or link from clubs you run, or by player code; other clubs' names stay private. Migration `0003` not yet run on the real Supabase project; not committed.
- Added `--layout native`: full source frame at original resolution/fps, no crop/scale/blurred backdrop; reel concat no longer forces `-aspect` for it, so rotated phone footage stays upright. Tested on synthetic clips in the Docker image; not yet on real footage. README updated.
- `--jobs 0` sizes the ffmpeg pool by min(rallies, CPU affinity, RAM / estimated encode), respects cgroup memory limits, and splits encoder threads across workers; explicit `--jobs N` still wins (with a warning if it looks tight).
- Reels are concatenated as soon as a duration/size bin fills during rally encoding, instead of waiting until every source video has finished; `--jobs` / CPU auto restored for the worker pool.
- `extract_analysis` now skips ffmpeg when the workdir WAV and/or raw keyframe files already exist and are non-empty; only missing outputs are extracted.
- Cut-list CSV `start`/`end` (and dry-run console) now use `mm:ss`; `duration` remains seconds; README updated.
- Vectorized the `detect_onsets()` rolling median via `sliding_window_view` + `np.median` (every 8 frames); behavior unchanged vs the old list-comp; ~10× faster on synthetic flux; TODO #2 marked done.
- Combined audio + keyframe extract into one ffmpeg pass (`extract_analysis`); wrappers preserved; no-audio still samples keyframes; README pipeline/item 12 and TODO #4 updated.
- Removed hardware encoders and Docker GPU setup: encode is libx264 only (`--encoder` / HW probe gone); compose no longer requests a GPU; related docs and prior task logs deleted.
- Keyframes stay uint8 (no float32 blowup); invalid-range / action-region code promotes only temporary slices/diffs; threshold 28 unchanged; TODO #5 done.

## Next steps
```
Finish rolling out multi-club players in match-point. Read match-point/CLAUDE.md and DESIGN.md first. 1) Ask the owner to run match-point/supabase/migrations/0003_players_in_several_clubs.sql on the real Supabase project (after 0001 and 0002), before deploying the app version that uses it. 2) With two organizer accounts, check by hand: add a player from another club by list and by player code, link two existing cards, confirm their results change the ratings and Pair round, confirm an organizer outside the other club sees no names from it, and confirm Unlink takes the results out again. 3) Check that live updates still arrive on a second device, which the scratch test could not cover. Do not create automated tests, and do not commit without asking. Separately, in short-balls: run `make run INPUT=inputs/<a real clip> ARGS='--layout native'` and confirm resolution, fps and orientation; then consider a JSON sidecar that caches analysis results (onsets, duration, invalid ranges, crop box) per source video, invalidated by path, size and mtime.
```
