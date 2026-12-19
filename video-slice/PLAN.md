# Video Cutter — Build Prompts

A browser-based manual video cutting tool. Upload a video, mark in/out segments on a
waveform timeline, export a frame-accurate re-encode. Single user, local, Dockerized.

---

## How to run these

**P0 must finish first.** It writes the API contract and the shared type files that
everything else depends on.

After P0, three tracks run **fully in parallel** — they never edit the same files:

| Track | Prompts | Owns |
|---|---|---|
| Backend | B1 → B4 | `api/` |
| Frontend | F1 → F5 | `frontend/` |
| Infra | D1 → D3 | `docker/`, compose files, `Makefile`, `README.md` |

Within a track, run prompts in order. Across tracks, run whenever.

Integration happens at D3 — that's the first point anything is tested end to end.

Give each agent this preamble:

> You are working in the `video-cutter` repo. Read `CONTRACT.md` at the repo root
> before writing any code — it is the source of truth for the API, the data model,
> and the frame-based time model. Do not modify files outside the directories this
> task names. Do not change `CONTRACT.md`, `api/app/schemas.py`, or
> `frontend/src/api/types.ts` — if you believe the contract is wrong, stop and report
> the problem instead of editing it.

---

## Core design decisions (already settled — don't relitigate)

- **All time is in frames.** Never floats, never seconds, except at the ffmpeg boundary.
  Frame rate is stored as a rational (`fps_num`/`fps_den`) so 29.97 is exactly 30000/1001.
- **Segments are keep-ranges.** `[start_frame, end_frame)` — end exclusive. The export
  is the concatenation of the segments in order. An empty segment list means nothing
  to export.
- **Editing is non-destructive.** Segments are rows in SQLite; the original file is
  never touched.
- **Preview plays the proxy. Export reads the original.** Never export from the proxy.
- **Export is always a full re-encode.** No keyframe snapping, no stream copy, no
  concat demuxer. One ffmpeg pass with `filter_complex`.
- **No auth, no users, no sessions.** Bind to localhost.
- **No Redis, no Celery.** Background work is an in-process asyncio queue with
  concurrency 1.

---

# P0 — Contract and skeleton

**Run alone. Everything else waits on this.**

> Create the repository skeleton and the API contract for a web-based video cutting tool.
>
> ### Repo layout to create (empty dirs with `.gitkeep` where there's no file yet)
>
> ```
> video-cutter/
> ├─ CONTRACT.md
> ├─ .gitignore
> ├─ api/
> │  ├─ app/
> │  │  ├─ __init__.py
> │  │  ├─ schemas.py        # you write this
> │  │  ├─ routers/
> │  │  └─ services/
> │  └─ requirements.txt     # you write this
> ├─ frontend/
> │  └─ src/
> │     └─ api/
> │        └─ types.ts       # you write this
> └─ docker/
> ```
>
> ### Time model — document this prominently in CONTRACT.md
>
> - Frame rate is a rational: `fps_num`, `fps_den` (integers). 29.97 fps is 30000/1001.
> - `frame_to_seconds(f) = f * fps_den / fps_num`
> - `seconds_to_frame(s) = round(s * fps_num / fps_den)`
> - Segments are `[start_frame, end_frame)`, end exclusive, `end > start` always.
> - `duration_frames` is the total frame count of the source video.
>
> ### Data model
>
> **Project**: `id` (uuid str), `name` (str), `status` (`awaiting_upload` | `ingesting` |
> `ready` | `failed`), `error` (str | null), `created_at` (ISO 8601 UTC).
>
> **Media** (one per project, null until ingest completes): `original_filename`,
> `size_bytes`, `duration_frames`, `fps_num`, `fps_den`, `width`, `height`,
> `video_codec`, `audio_codec` (str | null), `has_audio` (bool), `sample_rate` (int | null).
>
> **Segment**: `id` (uuid str), `index` (int, 0-based, contiguous, defines export order),
> `start_frame`, `end_frame`, `label` (str, may be empty).
>
> **Export**: `id` (uuid str), `project_id`, `status` (`queued` | `running` | `done` |
> `failed` | `canceled`), `progress_frames`, `total_frames`, `settings` (ExportSettings),
> `error` (str | null), `output_filename` (str | null), `created_at`.
>
> **ExportSettings**: `crf` (int, 0–51, default 18), `preset` (str, default `medium`),
> `scale` (`original` | `1080p` | `720p`, default `original`), `audio_bitrate_kbps`
> (int, default 192), `container` (`mp4` | `mkv`, default `mp4`).
>
> ### Endpoints
>
> All under `/api`. All request/response bodies JSON except where noted.
>
> | Method | Path | Notes |
> |---|---|---|
> | POST | `/projects` | body `{name}` → Project |
> | GET | `/projects` | → Project[] (newest first) |
> | GET | `/projects/{id}` | → `{project, media, segments}` |
> | PATCH | `/projects/{id}` | body `{name}` → Project |
> | DELETE | `/projects/{id}` | deletes all derived files and exports too |
> | POST | `/projects/{id}/upload/init` | body `{filename, size_bytes, chunk_size}` → `{upload_id, received_chunks: int[]}` |
> | PUT | `/projects/{id}/upload/chunk` | `multipart/form-data`: `upload_id`, `chunk_index`, `chunk` (file) → `{received_chunks}` |
> | POST | `/projects/{id}/upload/complete` | body `{upload_id}` → Project (status becomes `ingesting`) |
> | GET | `/projects/{id}/events` | **SSE** — ingest status stream, see below |
> | GET | `/projects/{id}/proxy.mp4` | video/mp4, **must support HTTP Range** |
> | GET | `/projects/{id}/waveform.json` | → `{samples_per_second: int, peaks: number[]}` |
> | GET | `/projects/{id}/thumbs/{sheet}.jpg` | sprite sheet, see B2 |
> | PUT | `/projects/{id}/segments` | body `{segments: [{start_frame, end_frame, label}]}` — **replaces the whole list**, server assigns ids and indexes in array order → Segment[] |
> | POST | `/projects/{id}/exports` | body `{settings}` → Export |
> | GET | `/projects/{id}/exports` | → Export[] |
> | GET | `/exports/{id}` | → Export |
> | GET | `/exports/{id}/events` | **SSE** — progress stream |
> | POST | `/exports/{id}/cancel` | → Export |
> | GET | `/exports/{id}/download` | file download, `Content-Disposition: attachment` |
> | DELETE | `/exports/{id}` | deletes the output file |
> | GET | `/healthz` | → `{status: "ok", ffmpeg: "<version>"}` |
>
> `PUT /segments` replaces the entire list deliberately — the client owns undo/redo and
> just pushes its current state. Validate: `end_frame > start_frame`, both within
> `[0, duration_frames]`, and segments sorted and non-overlapping. Reject with 422 listing
> the offending indexes.
>
> ### SSE event shapes
>
> Ingest (`/projects/{id}/events`), event name `ingest`:
> ```json
> {"stage": "probing|transcoding|waveform|thumbnails|done|failed",
>  "percent": 0-100, "message": "string", "error": null}
> ```
>
> Export (`/exports/{id}/events`), event name `progress`:
> ```json
> {"status": "queued|running|done|failed|canceled",
>  "progress_frames": 0, "total_frames": 0, "error": null}
> ```
>
> Both streams send a `: keepalive` comment every 15s and close when terminal.
>
> ### Errors
>
> Every non-2xx returns `{"error": {"code": "snake_case_code", "message": "human text",
> "detail": {}}}`. Define these codes in the contract: `not_found`,
> `invalid_state`, `validation_failed`, `upload_incomplete`, `unsupported_media`,
> `ffmpeg_failed`, `internal_error`.
>
> ### Deliverables
>
> 1. `CONTRACT.md` — everything above, written out properly, with a worked example of
>    the frame math and a sample request/response for each endpoint.
> 2. `api/app/schemas.py` — Pydantic v2 models for every type above. This is the
>    canonical Python definition.
> 3. `frontend/src/api/types.ts` — TypeScript interfaces mirroring the Pydantic models
>    exactly, plus the frame-math helpers `frameToSeconds`, `secondsToFrame`,
>    `frameToTimecode(frame, fpsNum, fpsDen): "HH:MM:SS:FF"`, and `timecodeToFrame`.
>    Export a `FrameRate` type. Write unit-testable pure functions — no React here.
> 4. `api/requirements.txt` — fastapi, uvicorn[standard], pydantic, python-multipart,
>    aiosqlite or sqlalchemy, sse-starlette. Pin major versions.
> 5. `.gitignore` covering Python, Node, and `/data`.
>
> Write no other code. Do not scaffold the FastAPI app or the Vite app — later tasks do that.

---

# Backend track

## B1 — API skeleton, database, project CRUD

> In `api/` only. `CONTRACT.md` and `api/app/schemas.py` already exist — read both first.
>
> Build the FastAPI application skeleton.
>
> - `app/config.py` — settings from env with defaults: `DATA_DIR=/data`,
>   `MAX_UPLOAD_BYTES=21474836480` (20 GB), `PROXY_HEIGHT=720`, `FFMPEG_BIN=ffmpeg`,
>   `FFPROBE_BIN=ffprobe`, `CORS_ORIGINS` (comma list, default empty).
> - Storage layout under `DATA_DIR`, created on startup if missing:
>   ```
>   /data/db.sqlite3
>   /data/uploads/{project_id}/original{ext}
>   /data/uploads/{project_id}/.chunks/{upload_id}/{index}
>   /data/derived/{project_id}/proxy.mp4
>   /data/derived/{project_id}/waveform.json
>   /data/derived/{project_id}/thumbs/sheet_000.jpg
>   /data/exports/{export_id}/{output_filename}
>   ```
> - `app/db.py` — SQLite via SQLAlchemy 2.0 (sync engine is fine, run blocking calls in a
>   threadpool). Tables for project, media, segment, export per the contract. Enable
>   `PRAGMA journal_mode=WAL` and `foreign_keys=ON`. Create tables on startup; no Alembic.
> - `app/errors.py` — an `AppError` exception carrying the contract's error codes, plus an
>   exception handler that renders the contract's error envelope. Map `RequestValidationError`
>   onto `validation_failed`.
> - `app/routers/projects.py` — POST/GET/GET one/PATCH/DELETE per the contract. DELETE
>   removes the project's upload, derived, and export directories from disk.
> - `app/main.py` — app factory, routers mounted under `/api`, CORS from config,
>   `/api/healthz` that shells out to `ffmpeg -version` and returns the first line.
> - Structured logging to stdout, one line per request.
>
> Acceptance: `uvicorn app.main:app` starts, `/api/healthz` returns ok, project CRUD
> round-trips, `GET /api/projects/{id}` on an unknown id returns 404 in the contract's
> error shape. Include `api/tests/test_projects.py` using `TestClient` and a tmpdir
> `DATA_DIR`.

## B2 — Chunked upload and the ingest pipeline

> In `api/` only. Builds on B1.
>
> ### Upload
>
> `app/routers/uploads.py` implementing the three upload endpoints.
>
> - `init` records an upload session (filename, size, chunk_size, total chunks) and returns
>   any chunk indexes already on disk, so an interrupted upload resumes rather than restarts.
> - `chunk` writes the part to `.chunks/{upload_id}/{index}`. Idempotent — re-uploading an
>   index overwrites it. Reject if the project isn't `awaiting_upload`.
> - `complete` verifies every index 0..n-1 is present (else `upload_incomplete`),
>   concatenates in order to `original{ext}`, deletes the chunk dir, sets status
>   `ingesting`, and enqueues the ingest job.
>
> ### Job queue
>
> `app/jobs.py` — a module-level `asyncio.Queue` with a single worker task started in the
> app lifespan, concurrency 1. Jobs are coroutines. Expose `enqueue(job)` and a per-resource
> `asyncio.Event`-based pubsub so SSE endpoints can await updates instead of polling.
>
> ### Ingest (`app/services/ingest.py`)
>
> Four stages, each publishing an `ingest` SSE event on entry with a rough percent:
>
> 1. **probe** — `ffprobe -v error -print_format json -show_streams -show_format`. Pull
>    `r_frame_rate` and split on `/` into `fps_num`/`fps_den` (use `avg_frame_rate` only if
>    `r_frame_rate` is `0/0`). Derive `duration_frames` from `nb_frames` when present and
>    trustworthy, otherwise `round(duration * fps_num / fps_den)`. Fail with
>    `unsupported_media` if there's no video stream. Persist the Media row.
> 2. **transcode** — build the proxy:
>    `ffmpeg -i IN -vf scale=-2:720 -c:v libx264 -preset veryfast -crf 23 -g 15 -keyint_min 15 -sc_threshold 0 -pix_fmt yuv420p -c:a aac -b:a 128k -movflags +faststart OUT`
>    The short GOP is deliberate — it makes scrubbing responsive. Skip scaling if the
>    source is already ≤720p. Parse `-progress pipe:1 -nostats` for percent.
> 3. **waveform** — decode audio to mono 16-bit PCM
>    (`-ac 1 -ar 8000 -f s16le -`), bucket into peaks at **200 samples per second** of
>    media, store each bucket's max absolute amplitude normalized to 0..1 rounded to 3
>    decimals. Write `waveform.json` as `{samples_per_second: 200, peaks: [...]}`. If the
>    source has no audio, write an all-zero array of the right length and set
>    `has_audio=false`.
> 4. **thumbnails** — one frame per second, scaled to 160px wide, tiled 10×10 into
>    `sheet_000.jpg`, `sheet_001.jpg`, … via `-vf fps=1,scale=160:-2,tile=10x10`. Record
>    the tile geometry so the frontend can compute offsets — put `thumb_width`,
>    `thumb_height`, `cols`, `rows`, `interval_seconds`, `sheet_count` in a
>    `thumbs/index.json`.
>
> On success set status `ready` and emit `done`. On any failure set status `failed`, store
> the ffmpeg stderr tail (last 2000 chars) in `error`, emit `failed`. Never leave a project
> stuck in `ingesting`.
>
> `app/routers/media.py` — `GET /projects/{id}/events` as SSE, replaying the current state
> as the first event so a late subscriber isn't left blank.
>
> Acceptance: a test that generates a 5-second clip with
> `ffmpeg -f lavfi -i testsrc2=size=640x480:rate=30 -f lavfi -i sine=frequency=440` and runs
> the pipeline end to end, asserting the Media row, a playable proxy, a peaks array of
> length ~1000, and at least one sprite sheet.

## B3 — Media serving and segments

> In `api/` only. Builds on B2.
>
> ### Range-capable proxy streaming
>
> `GET /projects/{id}/proxy.mp4` must handle HTTP Range properly or scrubbing will be
> unusable. Requirements:
>
> - Parse `Range: bytes=start-end`, including open-ended `bytes=start-`.
> - 206 with `Content-Range`, `Content-Length`, `Accept-Ranges: bytes` when ranged;
>   200 with `Accept-Ranges: bytes` when not.
> - 416 with `Content-Range: bytes */size` for an unsatisfiable range.
> - Stream in 64 KB chunks from a thread — never read the file into memory.
> - Send `ETag` (inode+mtime+size is fine) and honour `If-Range`.
> - 409 `invalid_state` if the project isn't `ready`.
>
> Serve `waveform.json`, `thumbs/index.json`, and the sprite sheets with long-lived
> `Cache-Control: public, max-age=31536000, immutable` — they never change once written.
>
> ### Segments
>
> `app/routers/segments.py` — `PUT /projects/{id}/segments`, full-list replace.
>
> Validation, all violations reported together in the error `detail` with offending
> indexes: `end_frame > start_frame`; `0 <= start_frame`; `end_frame <= duration_frames`;
> the list sorted ascending by `start_frame`; no two segments overlapping. Empty list is
> valid (it just means nothing to export yet).
>
> Replace inside one transaction — delete all existing rows for the project and insert the
> new ones with `index` set to array position. Return the stored Segment[] with their new ids.
>
> Acceptance: tests covering each validation rule in isolation, a Range request returning
> the correct bytes for a mid-file range, and a segments replace that reindexes correctly.

## B4 — Export engine

> In `api/` only. Builds on B3. This is the heart of the product — be exact.
>
> `app/services/export.py`.
>
> ### Command construction
>
> Export reads the **original** file, never the proxy. One ffmpeg invocation, all segments
> handled with `filter_complex`. For N segments:
>
> ```
> [0:v]trim=start_frame=S0:end_frame=E0,setpts=PTS-STARTPTS[v0];
> [0:a]atrim=start=s0:end=e0,asetpts=PTS-STARTPTS[a0];
> ... repeated per segment ...
> [v0][a0][v1][a1]...concat=n=N:v=1:a=1[outv][outa]
> ```
>
> - Video uses **frame** bounds (`start_frame`/`end_frame`) — exact by construction.
> - Audio uses **second** bounds derived with the contract's `frame_to_seconds`, formatted
>   to 6 decimal places.
> - If `has_audio` is false, drop every `atrim`, use `concat=n=N:v=1:a=0`, map only `[outv]`.
> - `scale` setting appends `,scale=-2:1080` or `,scale=-2:720` to each video trim chain;
>   `original` appends nothing.
> - Output flags: `-map "[outv]" -map "[outa]" -c:v libx264 -crf {crf} -preset {preset}
>   -pix_fmt yuv420p -c:a aac -b:a {audio_bitrate_kbps}k -movflags +faststart` (drop
>   faststart for mkv).
> - Always `-y`, `-hide_banner`, `-loglevel error`, `-progress pipe:1 -nostats`.
>
> Build the command as a list of args — never a shell string, never string interpolation of
> user values into a shell.
>
> ### Progress
>
> `total_frames` = sum of `(end_frame - start_frame)` across segments, computed at enqueue
> time. Read `-progress` output line by line; on each `frame=N` update `progress_frames` and
> publish a `progress` event. Throttle publishes to at most 4/second.
>
> ### Lifecycle
>
> - `POST /projects/{id}/exports` → 409 `invalid_state` if the project isn't `ready` or has
>   zero segments. Otherwise create the Export row `queued` and enqueue.
> - `output_filename` is `{slugified project name}_{YYYYMMDD-HHMMSS}.{container}`.
> - `POST /exports/{id}/cancel` → terminate the subprocess (SIGTERM, SIGKILL after 5s),
>   delete the partial output, set `canceled`. Cancelling a `queued` export removes it from
>   the queue without ever starting ffmpeg.
> - On non-zero exit: status `failed`, last 2000 chars of stderr in `error`, partial output
>   deleted.
> - `GET /exports/{id}/download` — `FileResponse` with `Content-Disposition: attachment`,
>   404 if not `done`.
> - `DELETE /exports/{id}` — remove the row and the output directory; cancel first if running.
> - On app startup, mark any export left in `running` or `queued` as `failed` with
>   "interrupted by restart" — nothing survives a restart.
>
> ### Tests
>
> Generate a 10-second 30fps test source. Export segments `[30,60)` and `[150,210)`.
> Assert: exit 0; ffprobe reports the output is exactly 90 frames; `progress_frames` reaches
> `total_frames`; the export row ends `done`. Add a test that cancel mid-run leaves status
> `canceled` and no output file. Add a test that a command is built correctly for a
> no-audio source.

---

# Frontend track

## F1 — Scaffold, API client, project list, upload

> In `frontend/` only. `frontend/src/api/types.ts` already exists — read it and
> `CONTRACT.md` first. Do not modify `types.ts`.
>
> - Vite + React 18 + TypeScript, Tailwind, React Router, TanStack Query. Strict TS.
> - `src/api/client.ts` — a typed fetch wrapper over every endpoint in the contract.
>   Parse the error envelope into a thrown `ApiError` with `code`, `message`, `detail`.
>   Base URL from `import.meta.env.VITE_API_BASE`, defaulting to `/api`.
> - `src/api/mock.ts` + a `VITE_USE_MOCK=1` switch that swaps in an in-memory
>   implementation with a fake 90-second 30fps project, a synthetic peaks array, fake
>   thumbnails, and simulated SSE. **This matters** — it lets the rest of the frontend
>   track proceed before the backend exists. Make the mock complete enough to build
>   the whole editor against.
> - `src/hooks/useSSE.ts` — subscribe to an SSE endpoint, typed by event name, with
>   automatic reconnect and cleanup on unmount.
> - **Projects page** (`/`): grid of project cards showing name, status, duration, a
>   thumbnail, and relative created time. New project button. Rename inline. Delete with
>   a confirm dialog.
> - **Upload**: drag-and-drop or file picker. Slice the file into 8 MB chunks, call
>   `upload/init`, skip chunk indexes the server already has, PUT chunks with up to 3
>   concurrent requests, retry a failed chunk 3× with backoff, then `complete`. Show a
>   real progress bar with bytes and an ETA, and a cancel button. Persist `upload_id` and
>   the file handle reference in memory so an in-tab navigation doesn't kill it.
> - After `complete`, subscribe to the project SSE and show ingest stage progress
>   ("Analyzing", "Building preview", "Reading audio", "Making thumbnails"), then route
>   to the editor when `ready`. Show the error and a retry option on `failed`.
>
> ### Visual direction (applies to the whole frontend track)
>
> Dark by default — this is a tool people stare at for hours. Near-black surfaces
> (`#0d0e11` background, `#16181d` panels), one accent hue used sparingly for the playhead
> and selected segment, generous hit targets, no decorative animation. Density over
> whitespace: the timeline is the star and should get the vertical room. System font stack
> or Inter. Tabular numerals everywhere a timecode appears.
>
> Acceptance: `npm run dev` with `VITE_USE_MOCK=1` shows a working project list and a
> simulated upload → ingest → ready flow.

## F2 — Editor shell and the frame-accurate player

> In `frontend/` only. Builds on F1.
>
> **Layout** (`/projects/:id`), CSS grid, resizable via a drag handle between preview and
> timeline, sizes persisted to localStorage:
>
> ```
> ┌──────────────────────────────────────────┬───────────────┐
> │                                          │               │
> │            video preview                 │   segment     │
> │                                          │   list        │
> ├──────────────────────────────────────────┤   panel       │
> │  transport bar (timecode, buttons)       │               │
> ├──────────────────────────────────────────┴───────────────┤
> │                  timeline (F3)                           │
> └──────────────────────────────────────────────────────────┘
> ```
>
> **`src/hooks/usePlayer.ts`** — wraps the `<video>` element and owns playback state.
> This hook is the single source of truth for the current frame; the timeline and transport
> both read from it. Requirements:
>
> - Expose `currentFrame`, `isPlaying`, `rate`, and `seekToFrame`, `play`, `pause`,
>   `stepFrames(n)`, `setRate(r)`.
> - Track the current frame with `requestVideoFrameCallback` where available, reading
>   `mediaTime` and converting with `secondsToFrame`. Fall back to `requestAnimationFrame`
>   on `currentTime` where it isn't.
> - `seekToFrame(f)` sets `currentTime = frameToSeconds(f) + halfFrame` where
>   `halfFrame = 0.5 * fps_den / fps_num`. Seeking to the exact boundary lands on the wrong
>   frame often enough to matter; the half-frame nudge fixes it.
> - Clamp every seek to `[0, duration_frames - 1]`.
> - Frame stepping pauses first, then seeks.
>
> **Transport bar**: play/pause, step back/forward one frame, jump to start/end, current
> timecode as an editable `HH:MM:SS:FF` field (typing a timecode and pressing Enter seeks
> there), total duration, a shuttle-rate indicator that appears only when rate ≠ 1, and a
> volume slider with a mute toggle.
>
> **Shuttle**: rates -8, -4, -2, -1, 1, 2, 4, 8. Reverse rates aren't supported natively by
> `<video>` — implement them by pausing and running a `requestAnimationFrame` loop that
> seeks backwards by `rate/fps` each tick. Accept that reverse is choppy; it's a scrubbing
> aid, not playback.
>
> Acceptance: with the mock, the playhead timecode matches the video frame, stepping
> forward then back returns to the same frame, and typing a timecode seeks exactly.

## F3 — The timeline

> In `frontend/` only. Builds on F2. This is the most important component in the app —
> spend the effort here.
>
> `src/components/Timeline/` — a canvas-rendered timeline. Not DOM elements per sample;
> a single `<canvas>` (plus a thin DOM overlay for the playhead and drag handles if that's
> easier to make accessible). Must stay at 60fps while dragging on a 2-hour source.
>
> **Layers, top to bottom:**
>
> 1. **Ruler** — timecode labels at an interval chosen from the current zoom so labels never
>    collide: pick from 1f, 5f, 1s, 5s, 10s, 30s, 1m, 5m, 10m, 30m, 1h. Major ticks labelled,
>    minor ticks not.
> 2. **Filmstrip** — thumbnails from the sprite sheets, drawn only when zoom is loose enough
>    that they don't overlap. Load sheets lazily as they scroll into view.
> 3. **Waveform** — from the peaks array. Downsample by taking the max over the peaks that
>    fall in each pixel column. Draw mirrored around a centre line.
> 4. **Segments** (F4 wires up interaction; render them here) — translucent accent fill with
>    solid edge handles.
> 5. **Playhead** — 1px vertical line, full height, with a grabbable head in the ruler.
>
> **Zoom and pan:**
>
> - Zoom is frames-per-pixel, from `duration_frames / canvasWidth` (whole clip) down to 0.2
>   (5 pixels per frame).
> - `Ctrl/Cmd + wheel` zooms around the cursor position — the frame under the pointer stays
>   under the pointer. Plain wheel pans horizontally. Shift+wheel also pans.
> - Trackpad pinch (`wheel` with `ctrlKey`) maps to zoom.
> - Middle-drag or space-drag pans.
> - Clicking the ruler or the waveform seeks. Dragging scrubs continuously.
> - Auto-follow: while playing, pan to keep the playhead in view; scrolling manually during
>   playback disables follow until playback restarts or the user presses the follow toggle.
>
> **Rendering:** redraw on `requestAnimationFrame`, only when something changed. Handle
> `devicePixelRatio` so it isn't blurry on retina. Use `ResizeObserver` for width. Keep the
> draw function pure over `(viewStartFrame, framesPerPixel, peaks, segments, playhead)` so
> it's testable.
>
> Acceptance: with the mock's 90-second project, zoom from whole-clip to frame level stays
> smooth, the frame under the cursor is invariant under zoom, and the waveform stays aligned
> with the ruler at every zoom level.

## F4 — Segments, undo/redo, autosave

> In `frontend/` only. Builds on F3.
>
> **State** — `src/state/editorStore.ts`, a Zustand store holding `segments: Segment[]`,
> `selectedSegmentIds: string[]`, and undo/redo stacks.
>
> Every mutation goes through a single `commit(nextSegments, label)` function that pushes the
> previous state onto the undo stack. Cap the stack at 100 entries. `label` is used for a
> toast ("Undo split"). Coalesce rapid same-label commits within 300 ms so dragging a handle
> is one undo step rather than forty.
>
> **Operations:**
>
> - **Mark in / mark out** — build a segment from the in and out points. If only in is set,
>   out defaults to the end of the media.
> - **Split at playhead** — the segment containing the playhead becomes two, `[start, f)` and
>   `[f, end)`. No-op if the playhead is inside no segment or sits on an edge.
> - **Drag edges** — grab a segment's left or right handle and drag. Cannot cross the other
>   edge (enforce a 1-frame minimum) and cannot cross a neighbouring segment.
> - **Drag whole segment** — move it, clamped so it can't overlap neighbours or leave the media.
> - **Delete** — remove selected segments.
> - **Select all / deselect** — with shift-click for range and cmd/ctrl-click for toggle.
> - **Snapping** — while dragging, snap to segment edges, the playhead, and 0/duration when
>   within 6 pixels. Hold `Alt` to disable snapping. Show a snap indicator line.
>
> Maintain the invariant that segments are always sorted and non-overlapping — sort and
> validate inside `commit`, and throw loudly in dev if an operation produced an invalid state.
>
> **Segment list panel** — rows showing index, thumbnail, in/out timecodes, duration, and an
> editable label. Clicking a row selects and seeks to its in point. Double-clicking loops
> playback over just that segment. Drag to reorder is **not** supported — order follows time,
> and that's a deliberate constraint worth a tooltip.
>
> Show total output duration and segment count in the panel header.
>
> **Autosave** — debounce 800 ms after the last commit, `PUT /segments`, with a small saved /
> saving / error indicator. On error, keep local state, surface a retry, and never silently
> drop the user's edits. Warn on `beforeunload` if there are unsaved changes.
>
> Acceptance: with the mock, marking, splitting, dragging, and deleting all work; undo/redo
> walks back and forward correctly across a 20-operation sequence; and dragging a handle for
> two seconds produces one undo entry.

## F5 — Keyboard layer, export UI, polish

> In `frontend/` only. Builds on F4.
>
> **`src/lib/shortcuts.ts`** — a central keymap. One place to register, so the help dialog
> is generated from the same data structure that binds the keys. Disable all shortcuts when
> focus is in a text input.
>
> | Key | Action |
> |---|---|
> | `Space` | play / pause |
> | `K` | pause |
> | `J` / `L` | shuttle back / forward (repeat presses step through the rate list) |
> | `←` / `→` | step 1 frame |
> | `Shift` + `←` / `→` | step 10 frames |
> | `Home` / `End` | go to start / end |
> | `I` / `O` | mark in / mark out |
> | `S` | split at playhead |
> | `Delete` / `Backspace` | delete selected segments |
> | `Cmd/Ctrl` + `Z` / `Shift+Z` | undo / redo |
> | `Cmd/Ctrl` + `A` | select all segments |
> | `+` / `-` | zoom in / out |
> | `Shift` + `Z` | zoom to fit |
> | `F` | toggle playhead follow |
> | `Cmd/Ctrl` + `E` | open export dialog |
> | `?` | shortcut help overlay |
>
> **Export dialog** — settings from the contract's `ExportSettings` with sane labels
> ("Quality" for CRF shown as a slider from 28 to 14 with "smaller file" / "better quality"
> at the ends, not the raw number alone). Show the computed output duration and segment count
> before starting. Warn if zero segments.
>
> **Export progress** — subscribe to the export SSE. Show a progress bar with frames done /
> total and a derived ETA from the rate over the last 10 seconds. Cancel button. On completion,
> a download button. Keep a list of past exports for the project with status, size, and delete.
> Progress should survive navigating back to the project list — put the active export in a
> store and show a compact global indicator.
>
> **Polish pass:**
> - Empty states for no projects, no segments, and no audio track.
> - Loading skeletons rather than spinners for the editor shell.
> - An error boundary around the editor that offers a reload rather than a white screen.
> - Toasts for save errors, export completion, and undo/redo labels.
> - Focus rings everywhere, `aria-label` on every icon button, and the timeline reachable by
>   keyboard (tab to it, arrows move the playhead).
> - `prefers-reduced-motion` respected.
>
> Acceptance: every shortcut in the table works and appears in the `?` overlay, an export runs
> to completion against the mock with live progress, and the app has no console errors.

---

# Infra track

## D1 — Dockerfiles and nginx

> In `docker/`, `api/Dockerfile`, `frontend/Dockerfile` only. Do not modify application code.
>
> **`api/Dockerfile`** — multi-stage. Base `python:3.12-slim`. Install ffmpeg and ffprobe from
> Debian (`apt-get install -y --no-install-recommends ffmpeg`), clean apt lists in the same
> layer. Install requirements into a venv in the build stage and copy it forward. Run as a
> non-root user `app` (uid 1000) that owns `/data`. `CMD ["uvicorn", "app.main:app",
> "--host", "0.0.0.0", "--port", "8000"]`. Add a `HEALTHCHECK` hitting `/api/healthz`.
>
> **`frontend/Dockerfile`** — stage 1 `node:20-alpine`, `npm ci`, `npm run build`. Stage 2
> `nginx:alpine` serving `/usr/share/nginx/html`. No node in the final image.
>
> **`docker/nginx.conf`:**
> - `location /api/` proxies to `http://api:8000/api/`.
> - SSE endpoints need `proxy_buffering off`, `proxy_cache off`, `proxy_read_timeout 3600s`,
>   and `X-Accel-Buffering: no` honoured — without this the progress streams stall in buffers.
>   Get this right; it's the single most common way this kind of setup breaks.
> - `client_max_body_size 0` so large chunk uploads aren't rejected.
> - `proxy_request_buffering off` for the upload endpoint.
> - Range requests pass through untouched to the proxy endpoint.
> - SPA fallback: `try_files $uri $uri/ /index.html`.
> - `gzip` on for js/css/json, off for video and images.
> - Long cache headers for hashed assets, `no-cache` for `index.html`.
>
> Acceptance: both images build clean, and `docker run` on the api image reports an ffmpeg
> version from `/api/healthz`.

## D2 — Compose, volumes, Makefile

> In the repo root only. Builds on D1.
>
> **`docker-compose.yml`** — two services:
>
> - `api`: built from `api/`, `DATA_DIR=/data`, named volume `video-data:/data`, no published
>   port (only nginx talks to it), `restart: unless-stopped`.
> - `web`: built from `frontend/`, depends on `api` with `condition: service_healthy`, ports
>   `127.0.0.1:8080:80`. **Bind to loopback explicitly** — this is a single-user local tool and
>   should not be reachable from the LAN by default.
>
> Named volume `video-data` for everything under `/data`. Document in the compose file how to
> swap it for a bind mount if the user wants exports landing in a host folder.
>
> **`docker-compose.dev.yml`** — an override for development: bind-mount `api/` into the
> container with `--reload`, run Vite's dev server instead of nginx with HMR and a proxy to the
> api, and publish both ports.
>
> **`.env.example`** — `PORT=8080`, `DATA_DIR=/data`, `MAX_UPLOAD_BYTES`, `PROXY_HEIGHT`,
> with a comment for each.
>
> **`Makefile`** — `up`, `down`, `dev`, `logs`, `build`, `test` (runs pytest in the api
> container and vitest in the frontend), `clean` (down with volumes, with a confirmation
> prompt since it destroys media), `shell-api`.
>
> Acceptance: `docker compose up --build` from a clean checkout reaches a healthy stack, and
> `http://localhost:8080` serves the app with `/api/healthz` reachable through nginx.

## D3 — Integration, README, smoke test

> Run this **after** all backend and frontend prompts are merged. Root and `scripts/` only.
>
> This is the first time the real frontend talks to the real backend — expect to find
> mismatches. Where behaviour diverges from `CONTRACT.md`, the contract wins; report the
> divergence rather than quietly patching around it.
>
> **`scripts/smoke.sh`** — an end-to-end check against a running stack:
>
> 1. Generate a 20-second test video with ffmpeg (`testsrc2` + `sine`).
> 2. `POST /api/projects`, run a chunked upload with 8 MB chunks, `complete`.
> 3. Poll the project until `ready`, failing after 180 seconds.
> 4. Assert the proxy responds 206 to a `Range: bytes=100-200` request.
> 5. Assert `waveform.json` has roughly `20 * 200` peaks.
> 6. `PUT` two segments, start an export, poll until `done`.
> 7. Download the output and ffprobe it — assert the frame count equals the sum of the
>    segment lengths exactly. **This is the assertion that proves the product works.**
> 8. Clean up the project and exit non-zero on any failure.
>
> **`README.md`:**
> - One-paragraph description and a screenshot placeholder.
> - Quick start: clone, `docker compose up --build`, open `http://localhost:8080`. Three
>   commands, nothing else.
> - The full keyboard shortcut table (pull it from `src/lib/shortcuts.ts` so it can't drift).
> - How storage works and where files live, plus how to point the volume at a host folder.
> - Export settings explained in plain language, including why export always re-encodes.
> - Troubleshooting: upload stalls (nginx `client_max_body_size`), progress bar frozen (SSE
>   buffering), out of disk (proxies and exports both cost space), ingest failed on an exotic
>   codec.
> - Development section pointing at `docker-compose.dev.yml`.
> - A short "what this doesn't do" list — no transitions, no multi-track, no effects, no
>   collaboration. Setting expectations is part of the product.
>
> Finally, run the smoke test, fix whatever it catches, and report anything that needed a
> contract change.

---

## Notes on running this in parallel

- **Merge order matters at the end.** Backend and frontend can be merged in any order, but
  D3 must be last.
- **If an agent wants to change the contract**, have it stop and tell you. Two agents
  independently "fixing" the contract in different directions is the main way a parallel run
  goes wrong.
- **The mock in F1 is load-bearing.** If the agent skimps on it, the rest of the frontend
  track will be blocked on the backend and you lose the parallelism.
- **B4 and F3 are the two prompts worth reviewing carefully.** Frame-accurate export and a
  timeline that doesn't stutter are what make this tool worth using; everything else is
  scaffolding.