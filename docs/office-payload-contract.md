# Office HTTP contract

This describes the Rust implementation in `bridge.rs`, `feeds.rs`, `providers/mod.rs`, `server.rs`, `kill.rs`, `terminal.rs` and `presets.rs`, not the planned API in the design specs. JSON responses use the exact case shown. Examples are illustrative values constructed to match the code, not captured live sessions.

## Boundary

The server accepts loopback or permitted `*.ts.net` authorities; cross-site requests and mismatching origins are forbidden. Mutations require a matching `Origin` header. Rejection is HTTP 403 `{"ok":false,"error":"Forbidden office request"}`. Every terminal GET and POST additionally requires `X-OilSlick-Terminal: 1`; otherwise it returns 403 `{"ok":false,"error":"Use the same-origin terminal client."}`. JSON errors below use `{ "ok": false, "error": "..." }` unless noted. Unknown API routes return 404 `unknown office route`.

## GET /api/office

Normally the Hermes bridge result is merged with the two transcript snapshots. The keys are:

| Key | Meaning |
| --- | --- |
| `ok` | Boolean: Hermes fetch succeeded **or** merged `agents` is nonempty. It is not a guarantee that all feeds are healthy. |
| `agents` | Merged array sorted by namespaced ID; duplicate IDs prefer newer `updated_at`, then a stable JSON-string tie break. Rows without IDs are ignored. |
| `stats` | Hermes leaderboard-derived object, not a total across providers: `ops`, `calls`, `sessions`, `ran_ms`, `agents`; if a leaderboard row exists, also `name`, `tier`, `tierName`. On bridge failure `{}`. `agents` is the Hermes count before merging. |
| `counts` | `{live,working,thinking,waiting,idle,done,subagents}` rebuilt from the merged list. `tool` status counts as `working`; `subagents` includes `subagent` and `background`. |
| `leaderboard` | Up to 12 Hermes rows, each `{id,name,ops,tools,sessions,time_ms}`; absent source values become null. Empty when Hermes is unreachable. |
| `vocab` | `{status:["working","thinking","waiting","idle","done","gone"],status_default:"idle",activity:["typing","reading","browsing","running","delegating","working"],voice:{kind:"voice",platform:"voice",label:"hermes talk voice"}}`. This describes bridge vocabulary, not an exhaustive restriction on transcript status (`tool` is also emitted). |
| `ts` | Unix seconds at Hermes reshape; absent when Hermes fetch fails. |
| `error` | Present on Hermes fetch failure as `pixel office unreachable: ...`, even if another feed makes `ok` true. |
| `providers` | Object keyed `hermes`, `codex`, `claude`, each `{state,count}`. `state` is `ok`, `missing`, or `stale`; `count` is the post-merge count. |
| `provider_counts` | Object `{hermes, codex, claude}` with those same counts. |

Hermes state is `ok` on successful fetch, otherwise `missing`. Transcript `missing` means no root; `stale` means unreadable input or existing matching files without live records; an accessible empty directory is `ok` with count zero. Transcript rows expire after 30 minutes without a relevant event. If the background polling task fails, `office_state` returns the unmerged bridge value: `providers` and `provider_counts` may be absent, and a failed bridge also lacks `counts` and `ts`.

### Agent fields

All normal emitted records have the following keys. Strings may be empty; `first_seen` and `updated_at` are nullable for Hermes and Unix-second numbers for transcript readers.

| Field | Meaning |
| --- | --- |
| `id` | Native ID prefixed with `hermes:`, `codex:` or `claude:`; existing identical prefix is not duplicated. |
| `provider` | `hermes`, `codex` or `claude`. |
| `kind` | Typically `main`, `subagent`, `background` or `voice`; transcript records choose `main`/`subagent` from parentage. |
| `label`, `title` | Display name and optional session/project title. Hermes may annotate from its session store; transcript title can be project directory basename. |
| `status` | Feed status, commonly `working`, `thinking`, `waiting`, `idle`, `done`, `gone`, or transcript `tool`. |
| `tool`, `lastTool` | Current tool and most recently observed tool; note the capital T in `lastTool`. |
| `activity` | Activity string; transcript tool calls map to `running` or `delegating`, thinking to `reading`, working to `working`. |
| `detail`, `target` | Short activity detail/target. Hermes target may use a truncated tool argument preview; transcript target follows detail. |
| `platform`, `source` | Hermes platform and annotated source; transcript records use `platform: "cli"` and the provider as `source`. |
| `parent` | Empty if unknown, otherwise ID scoped with the same provider prefix. |
| `master` | Boolean; transcript rows are false. Hermes bridge protects configured master IDs and native voice sessions. |
| `first_seen`, `updated_at`, `age` | Event timestamps in Unix seconds and age in seconds. Transcript age is nonnegative, rounded to tenths. |

There is **no `session_id` field on these agent records**; it appears in terminal state instead. Example agent array, using representative values consistent with the constructors:

```json
[
  {"id":"hermes:local-example","provider":"hermes","kind":"main","label":"Example","title":"","status":"working","tool":"terminal","lastTool":"","activity":"typing","detail":"","target":"","platform":"cli","source":"","parent":"","master":false,"first_seen":1800000000.0,"updated_at":1800000000.0,"age":0.0},
  {"id":"codex:example","provider":"codex","kind":"main","label":"Codex","title":"","status":"idle","tool":"","lastTool":"","activity":"","detail":"","target":"","platform":"cli","source":"codex","parent":"","master":false,"first_seen":1800000000.0,"updated_at":1800000000.0,"age":0.0},
  {"id":"claude:example","provider":"claude","kind":"main","label":"Claude Code","title":"","status":"idle","tool":"","lastTool":"","activity":"","detail":"","target":"","platform":"cli","source":"claude","parent":"","master":false,"first_seen":1800000000.0,"updated_at":1800000000.0,"age":0.0}
]
```

## GET /api/office/health

Hermes bridge health only, not merged provider health:

```json
{"ok":false,"version":"1.3.1","url":"http://127.0.0.1:8113","transport":"http-poll","websocket":null,"last_fetch":{"ok":false,"at":0.0,"ms":0.0,"error":"never connected","events":0},"cache_ttl_s":4.5}
```

`last_fetch` gives success, Unix-second attempt time, elapsed milliseconds, error and Hermes agent count from the last successful fetch (`events` is retained on failure). When fetch health is false, this endpoint attempts a fresh fetch before returning, so the example's initial values will normally change. `OMNI_PIXEL_OFFICE_URL` and `OMNI_OFFICE_TTL` configure URL and TTL; the request timeout is four seconds.

## Terminal API

Base path `/api/office/terminal/`. All terminal requests require the header and boundary above. POST bodies must be JSON objects, nonempty and at most 1 MiB. Operations:

| Method / action | Request | Success |
| --- | --- | --- |
| GET `presets` | No body | `{ok:true,presets:[...]}`. Each row: `id`, `name`, `command`, `args`, `skip_flag` (string/null), `brand_color`, `startup_delay_ms`, `provider`, `available`, `reason` (null or `<command> not found on PATH`). There are 20 including Custom. |
| GET `sessions` | No body | `{ok:true,sessions:[...]}`. Each row: `token`, `label`, `kind` (`preset`/`hermes`), `preset` (ID/null), `provider`, `workspace` (string/null), `attention`, `needs_you`, `alive`, `seq`. |
| POST `open` | `{agent_id,cols?,rows?}` | `{ok:true,token,...state}` for an exact **native** Hermes session ID. It reads the local session database, requires a live gateway, TUI bundle and Node; it does not launch another agent. |
| POST `spawn` | `{preset,cwd?,workspace?,dangerous?,args?,cols?,rows?}` | `{ok:true,token,...state}`. `preset` is a table ID; `cwd` must exist; `workspace` uses the valid identifier rules below; `dangerous` defaults false and appends `skip_flag` only if present. `args` is an array of strings. Custom takes the executable name as the first `args` item, resolved on PATH (not an absolute path). |
| POST `status` | `{token}` | `{ok:true,...state}`. The state itself does not include `token` for a native Hermes view; retain the token returned by `open`. |
| POST `input` | `{token,data}` | `{ok:true}`. `data` is a string of at most 262144 bytes; native input waits for session confirmation except terminal device reports. |
| POST `resize` | `{token,cols,rows}` | `{ok:true}`. Both dimensions required. |
| POST `stream` | `{token,after?}` | Newline-delimited JSON, `application/x-ndjson`: output `{type:"output",seq,data}`, state objects below, or `{type:"error",error}` if replay expires midstream. `after` defaults to 0, is an unsigned sequence cursor. |
| POST `close` | `{token}` | `{ok:true}` even for an unknown token; closes only the spawned frontend/process tree. |
| POST `broadcast` | `{data,tokens?,workspace?}` | `{ok:true,sent:[token,...],skipped:[{token,reason},...]}`. Nonempty data at most 262144 bytes; provide a nonempty token list or workspace. If `tokens` is supplied it selects those tokens, and `workspace` also filters them. A carriage return is appended unless already present. |

`cols` defaults to 80 and must be 20–500; `rows` defaults to 24 and must be 5–200. Identifiers for `open` and `workspace` start with an ASCII alphanumeric and then allow ASCII alphanumerics, `_`, `.`, `-`; maximum 180 bytes. Generic spawn allows at most 16 total views; native `open` checks a six-view limit. Views idle for over 120 seconds are cleaned up by a 20-second sweep.

State fields for both kinds: `type:"state"`, `agent_id`, `session_id` (string/null), `label`, `ready`, `alive`, `closed`, `session_changed`, `error`, `frontend_pid`, `seq`, `first_seq`. Spawned preset state also contains `token`, `preset`, `preset_name`, `provider`, `workspace`, `attention`, `needs_you`, `attention_pattern` (string/null); its `agent_id` is the token and `session_id` is null. Native `agent_id` is the requested native ID; readiness requires confirmation of that exact session.

**Important ID mismatch:** roster `id` values are provider-scoped, but native `open` validates an unscoped native Hermes ID and queries it exactly. Likewise kill routes below consult the unmerged Hermes bridge and compare native IDs, but the single-kill route can still attempt a gateway stop for a supplied ID even when it does not match a roster row. Do not use transcript IDs or scoped roster IDs as kill targets; transcript IDs do not identify resumable Hermes terminals.

Common exact errors (HTTP status):

- 413 `Invalid terminal request size`; 400 `Invalid JSON request`, `Expected an object`, `Terminal size is out of range`, `Invalid agent session identifier`, `Invalid stream cursor`, `Terminal input must be a string below 256 KiB`.
- 400 spawn: `Missing preset`, `Unknown preset`, `Invalid working directory`, `Working directory does not exist`, `Invalid workspace`, `Invalid dangerous flag`, `args must be an array`, `Invalid argument`, `Custom requires its executable as the first args entry`.
- 503 spawn: `<command> not found on PATH`, `Could not open terminal`, `Could not start terminal process`, `Terminal process has no PID`, `Could not read terminal`, `Could not write terminal`, `Terminal could not start`.
- 503 open: `Native terminal could not start. Check the local server log.`, `No running Hermes gateway is available; this view will not start one or create another agent.`, `Native Hermes TUI bundle is missing. Run the documented native build.`, `Node is required for the native Hermes TUI.`, `Native PTY did not return a valid frontend process id.`; 404 `This agent has no exact resumable Hermes session; no terminal was started.`
- 429 `Too many terminal sessions` or `Too many open native terminal views. Close an existing view first.`; 404 `Unknown terminal view` or `Unknown terminal operation`; 410 `Terminal view has ended.`; 409 `Waiting for native Hermes to confirm the selected session.` or `Terminal replay expired. Reconnect this native view.`
- 400 broadcast: `Broadcast data must be a nonempty string below 256 KiB`, `Invalid target token`, `Invalid target list`, `Invalid workspace`, `No broadcast targets`. Per-target `skipped.reason` can be `Unknown terminal view`, `Workspace does not match`, or a write error above.

## Stop controls

POST `/api/agent/kill` accepts `{ "id": "native-hermes-id", "keep": ["native-hermes-id"] }`; `keep` is optional. A stopped result has `{ok:true,stopped:true,id,via,out}` and gateway results also have `state`. Failures are `{ok:false,reason,stopped:false,id,error}`; reasons include `master`, `unknown-mapping`, `child`, `already-ended`, `not-stoppable`, `failed`. The gateway stop is attempted first and checked by reading run status; the fallback uses `hermes sessions discard` only when it can map the session safely.

POST `/api/agent/kill_all` accepts `{ "keep": ["native-hermes-id"] }` or an empty object. It iterates the **unmerged Hermes roster only**, not Codex/Claude. Success returns `{ok:true,stopped_count,failed_count,killed:[{id,label,via}],failed:[{id,label,reason,error}],protected:[{id,label}]}`; `ok:true` can coexist with failed items. If the Hermes roster is unavailable it returns `{ok:false,killed:[],failed:[],protected:[],blocked:true,error}` and stops nothing.

Both routes compare exact native IDs against `keep` and protected masters. Masters come from `OMNI_MASTER_ID`, `~/.oilslick-master-session`, `~/.oilslick-master-sessions`, bridge `master`, or a `kind:"voice", platform:"voice"` agent. The bridge can initialise master files from the earliest `local-` agent if none are configured. Never infer a child-to-parent stop. Empty kill bodies are treated as `{}`; malformed JSON returns 400 `Invalid JSON request`, and a non-object returns 400 `JSON request must be an object`.
