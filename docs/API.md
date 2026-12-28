# OSMBC Public API

This document describes the public, API-key-secured HTTP API exposed by
[routes/api.js](../routes/api.js). It is separate from the session/cookie-based
web UI. All endpoints below are mounted under:

```
<htmlroot>/api
```

`<htmlroot>` is the `htmlroot` value from `config.<env>.yaml` (often empty).
Examples in this document use `/api/...` directly.

For the full field-by-field meaning of an `ExportProfiles` entry itself
(`renderer`, `pathTemplate`, `noContentBehavior`, the `gui*` menu fields,
...), see [docs/export-profiles.md](export-profiles.md). This document only
covers what a *caller* of the routes below needs to know.

## Authentication

Every endpoint takes an `:apiKey` path segment. The `blogSync` endpoints
also accept the key in a request header instead (see "Key in the request
header" below). Either way it is checked in one of two ways (see
`verifyApiKey` in `routes/api.js`):

1. **Shared/label key** — configured under `apiKeys` in `config.<env>.yaml`:
   ```yaml
   apiKeys:
     testapikey: monitor
     testapikey.TBC: TBC Collections
   ```
   The value (`monitor`, `TBC Collections`, ...) is a human-readable label,
   not a secret — it identifies *what the key is for*, not *who* is calling.
   Requests authenticated this way do not carry a real OSM user identity —
   **except** for the blogSync `apply` endpoint, which
   attributes its writes using this same label as the OSMUser (see that
   endpoint's own section below) - give a key meant for that endpoint a
   name-shaped value rather than a free-text description.

2. **Personal key** — a key stored on a `usert` record (`data->>'apiKey'`).
   Existing keys stay valid, new ones are not created any more. Requests authenticated this way carry
   the calling user's identity (`OSMUser`). The key is valid only while its
   owner has `full` access; with any other access level (`guest`, `denied`)
   it is answered like an unknown key. This also applies while a full user
   has temporarily switched to guest.

An unknown key returns:

```
HTTP 401
Not Authorised
```

### Size of the request

A request body may have up to 1 MB, for the `blogSync` endpoints 10 MB;
a larger one is answered with `413`. New articles are also checked for
length (title 500 characters, collection 10,000, text per language
100,000): `400` with the field and the limit. `blogSync` copies texts of
any length.

### Key in the request header (`blogSync` only)

Each `blogSync` endpoint has a second variant without the `:apiKey`
segment, taking the key from the `Authorization` header instead:

```
GET  /api/blogSync/:blog_id                         Authorization: Bearer <key>
POST /api/blogSync/:blog_id/apply                   Authorization: Bearer <key>
GET  /api/blogSync/:articleId/:property/changelog   Authorization: Bearer <key>
```

A key in the path ends up in OSMBC's own access log (morgan) and in every
proxy's access log; a header doesn't.

> **Deprecated:** the `/api/blogSync/:apiKey/...` path variants. They
> still work for now, so existing clients keep running during the
> migration, but will be **removed** once the last client has switched.
> Use the header variant for every new or updated client. (The other
> endpoints in this document keep the `:apiKey` path segment for now.)

A missing, unknown or non-`Bearer` header returns `401`, checked before the
blog/article lookup (so no `404` without a valid key).

```sh
curl -H "Authorization: Bearer $OSMBC_BLOGSYNC_APIKEY" "https://<host>/api/blogSync/WN300"
```

### Passing the key to the CLI runners

With the key in the request path, it shows up in the target server's HTTP
access logs. Keep it out of the *caller's* shell history and
process list too: both `tools/dataAdminTemplate.py` and the migration
runner `wp-reconcile/blog-sync-merger/syncBlog.js` accept the key from
the `OSMBC_BLOGSYNC_APIKEY` environment variable instead of `--api-key`:

```sh
read -rs OSMBC_BLOGSYNC_APIKEY && export OSMBC_BLOGSYNC_APIKEY
python3 tools/dataAdminTemplate.py --remote-url https://<host><htmlroot> \
  --min-blog-number 300 --max-blog-number 320
```

An explicit `--api-key` still wins if both are set.

### Error response format

Handlers that set `err.type = "API"` (all endpoints below) get their error
returned as **plain text**, with the given HTTP status:

```
HTTP <status>
<err.message>
```

There is no JSON error envelope. Successful responses vary by endpoint (see
below) — most are plain text or a binary/file download; the `outstanding`
endpoint's dry-run mode is the one JSON response in this API.

---

## `GET /api/monitor/:apiKey`

Liveness check. Always responds `200 OK` with body `OK` if the process is up
and the API key is valid (any configured key works, shared or personal).

Used by uptime/monitoring tooling.

---

## `GET /api/monitorPostgres/:apiKey`

Liveness check including a Postgres round-trip (`SELECT` on the `usert`
table).

**Note:** this endpoint always answers with `HTTP 200`, even when Postgres is
unreachable — the *body* differentiates:

```
OK               → Postgres reachable
Postgres Error   → Postgres query failed
```

Monitoring integrations must check the response **body**, not just the HTTP
status.

---

## `POST /api/collectArticle/:apiKey`

Collects a new article into the `TBC` ("to be categorized") blog. Intended
for programmatic/bot submission (e.g. browser extensions, scripts) — compare
with `GET /api/collect/:apiKey` below, which is the lightweight GET variant
for bookmarklets.

### Body (`application/x-www-form-urlencoded` or JSON)

| Field | Required | Description |
|---|---|---|
| `collection` | yes | Free text / URL(s) to collect. If `title` is omitted, the first URL found inside `collection` is fetched to auto-derive a title. |
| `OSMUser` | one of `OSMUser`/`email` | Existing OSMBC user name to attribute the collection to. |
| `email` | one of `OSMUser`/`email` | Alternative to `OSMUser`; resolved to a user via `email`. |
| `title` | no | Article title. Auto-fetched from the first URL in `collection` if omitted (falls back to `"NOT GIVEN"` if no URL is found). |
| `categoryEN` | no | Defaults to `"-- no category yet --"`. Must be a category of the global category list (`categorytranslation`), else `400`. |
| `markdown{LANG}` | no | Per-language markdown body, e.g. `markdownDE`, `markdownEN` (one field per configured language). |
| `markdown` | no | Un-suffixed markdown; assigned to the resolved user's own language. |

### Responses

- `200` — plain text: `Article Collected in TBC.`
- `422` — missing `collection`, or neither `OSMUser` nor `email` resolves to
  an existing user (`Missing Collection`, `No OSMUser && EMail given`, `No
  OSMUser given, could not resolve email address`).

---

## `GET /api/collect/:apiKey`

Lightweight GET variant of article collection, meant for simple integrations
(bookmarklets, `<a href>` links) where a form POST isn't practical.

**Requires a personal API key** (must resolve to `req.user`). A shared/label
key passes `checkApiKey` (which doesn't distinguish per-route), but this
handler then rejects it — since there is no `OSMUser` to attribute the
collection to — with a generic **HTML** error page and `HTTP 500` (this
error isn't marked `type: "API"`, so it doesn't get the plain-text format
described above). Use a personal key here, not a shared one.

### Query parameters

| Param | Required | Description |
|---|---|---|
| `collection` | yes | Same semantics as in `collectArticle`. |
| `title` | no | Same as `collectArticle`. |

### Responses

- `200` — plain text: the full URL of the newly created article
  (`<config.url><htmlroot>/article/<id>`). Also sets
  `Access-Control-Allow-Origin: *` (safe to call cross-origin from a
  bookmarklet).
- `422` — `Missing Collection` if `collection` is absent.

---

## `GET /api/blogPreviewDownload/:apiKey/:blog_id`

Renders and downloads a **single** blog using a configured export profile.
This is the same rendering path the web UI's "Export" menu uses.

### Route parameter

`:blog_id` accepts (resolved by `findBlogByRouteId`, see `model/blog.js`):

| Value | Resolves to |
|---|---|
| a DB id (number) | that blog |
| a blog name, e.g. `WN1234` | that blog |
| `current` | the currently open (`status: edit`) WeeklyNote blog with the latest `startDate`. **Not** the same as the `outstanding` endpoint below — see note there. |
| `TBC` | the virtual "to be categorized" collection blog |

Unknown/unresolvable `blog_id` → `404 Blog not found`.

### Query parameters

| Param | Required | Description |
|---|---|---|
| `exportProfile` | yes | Name of an entry under `ExportProfiles` in `config.<env>.yaml` (e.g. `OsmbcDownload`, `HugoDownload`, `MarkdownDownload` — profile names/renderers are deployment-specific config, check your `config.<env>.yaml`). |
| `lang` | no | A configured language code (e.g. `DE`, `EN`, ...), or `ALL`. Defaults to `EN` if omitted or invalid. `ALL` with a Markdown/Hugo-style profile exports every configured language; `ALL` with an HTML profile exports only the languages currently marked `close{LANG}: true`. |

### Responses

- `200` — the rendered content, with `content-type` and filename set from
  the profile (`fileNameTemplate`). Single language + HTML profile ⇒ raw
  HTML body; multiple languages / zip `bundleMode` ⇒ a `.zip` stream.
- `422` — `Missing exportProfile`, or `Unknown export profile: <name>`.

---

## `GET /api/blogPreviewDownload/:apiKey/outstanding`

Bulk export: bundles **every** WeeklyNote blog that is closed for the
requested language(s) but not yet delivered under the given export profile,
into a single ZIP — intended for pipelines (e.g. a Hugo static-site build)
that pull "whatever is new since last time" rather than one blog at a time.

**Not the same as `current` above.** `current` (in the single-blog route)
always means "the one currently-open blog". `outstanding` means "every
closed-but-undelivered blog, of which there can be zero, one, or several".
They are deliberately different endpoints so existing `current` consumers
are unaffected.

### Query parameters

| Param | Required | Description |
|---|---|---|
| `exportProfile` | yes | Must be a profile with a `pathTemplate` configured (e.g. `HugoDownload`, `MarkdownDownload` in the test config) — profiles without one (plain HTML export profiles) can't produce a bundle and are rejected. |
| `lang` | no | A single language code, or `ALL` (default: all configured languages). Each blog is only included for languages where it is actually closed and not yet exported. |
| `minBlogNumber` | no | Inclusive lower bound on the WN number (e.g. `256` for `WN256`). Non-negative integer. |
| `maxBlogNumber` | no | Inclusive upper bound on the WN number. Non-negative integer; rejected with `422` if smaller than `minBlogNumber`. |
| `dryRun` | no | `true` → return a JSON preview instead of building/downloading/marking anything (see below). |

`minBlogNumber`/`maxBlogNumber` exist so a consumer can page through a large
backlog (there can be hundreds of outstanding blogs on a first run) instead
of getting everything in one response, e.g. `minBlogNumber=1&maxBlogNumber=100`,
then `minBlogNumber=101&maxBlogNumber=200`, and so on.

### What counts as "outstanding"

A blog+language is included if **all** of:
- the blog is a WeeklyNote blog (name matches `WN<number>`)
- its WN number is within `[minBlogNumber, maxBlogNumber]`, if given
- `blog.status` is `edit` or `closed` (not `open`, not archived states)
- `close{LANG}` is `true` for that language
- `blog.exportedBy[exportProfile][lang]` is **not** set

### Side effects on success

After the ZIP has been fully sent, each included blog+language is marked:

```json
"exportedBy": { "<exportProfile>": { "<LANG>": "<ISO timestamp>" } }
```

This goes through the normal `setAndSave` mutation path (same as every
other blog change), but does **not** appear in the blog's change history
shown to editors and does **not** trigger the mail/Slack "blog changed"
notifications a real editorial change would — see "Notifications" in
`CLAUDE.md` for why: the Postgres change-log receiver is wrapped to skip
purely operational fields like `exportedBy`, and the mail/Slack receivers
already only react to an actual `status` change, which this never sets.
Instead, it is recorded in a separate rotating text log file (see
`notification/exportLogWriter.js`, config keys `exportlog_directory` /
`exportlog_prefix` / `exportlog_dateformat`, same idea as the existing mail
delivery log: an admin-readable operational record, not editorial content),
as one JSON line per blog+lang:

```json
{"user": "apikey:hugoPipeline", "blog": "WN1234", "exportProfile": "HugoDownload", "lang": "DE", "timestamp": "2026-08-31T12:00:00.000Z"}
```

`user` is the calling user's `OSMUser` for a personal API key, or
`"apikey:<label>"` (the configured label, not the secret key) for a shared
API key.

If a blog's language is reopened later (`close{LANG}` → `false`), its marker
for that language is cleared and it becomes "outstanding" again. If a blog's
`status` changes back to `edit`/`open`, **all** of its export markers are
cleared.

A marker failing to save for one blog does not affect the others — each is
saved independently; a failure is only debug-logged server-side. That blog
simply stays "outstanding" and is offered again on the next call (safer to
re-deliver than to silently drop it).

### Partial rendering failures

If one blog fails to render (e.g. malformed content), it is **skipped**, not
fatal to the request — the rest of the batch still gets bundled, downloaded
and marked. Skipped items are listed in a response header:

```
X-Outstanding-Export-Warnings: WN1234:DE,WN1235:EN
```

(comma-separated `<blogName>:<lang>` pairs). Absent if nothing failed.

### Concurrency

Only one non-dry-run `outstanding` request per `exportProfile` may be in
flight at a time (prevents two overlapping requests from re-delivering and
double-marking the same blogs). A second concurrent request for the same
profile gets:

```
HTTP 409
Outstanding export for profile '<exportProfile>' is already in progress, please retry shortly
```

This is an **in-process** guard (kept in memory) — it does not coordinate
across multiple server instances/processes.

### Responses

- `200` (ZIP) — `application/zip`, filename from `fileNameTemplate` (with
  template placeholders resolved to `outstanding`) or `outstanding.zip`.
- `200` (dry run, `dryRun=true`) — `application/json`:
  ```json
  {
    "exportProfile": "HugoDownload",
    "minBlogNumber": null,
    "maxBlogNumber": null,
    "count": 2,
    "blogs": [
      { "name": "WN1234", "langs": ["DE"] },
      { "name": "WN1235", "langs": ["DE", "EN"] }
    ]
  }
  ```
  `minBlogNumber`/`maxBlogNumber` echo back the applied bounds (`null` if not
  given). No side effects — nothing is rendered, bundled, or marked.
- `200` (empty ZIP) — only if the profile sets `noContentBehavior:
  "emptyZip"` and nothing is outstanding.
- `404` — nothing outstanding and the profile's `noContentBehavior` is
  unset or `"404"` (the default): `No blogs available for outstanding
  export`.
- `409` — see Concurrency above.
- `422` — missing/unknown `exportProfile`, profile has no `pathTemplate`,
  `minBlogNumber`/`maxBlogNumber` isn't a non-negative integer, or
  `minBlogNumber` is greater than `maxBlogNumber`.

### Example

```bash
# See what would be exported, without downloading or marking anything
curl "https://<host>/api/blogPreviewDownload/<apiKey>/outstanding?exportProfile=HugoDownload&dryRun=true"

# Page through a large backlog in chunks of 100 WN numbers
curl -o outstanding-1.zip \
  "https://<host>/api/blogPreviewDownload/<apiKey>/outstanding?exportProfile=HugoDownload&minBlogNumber=1&maxBlogNumber=100"
curl -o outstanding-2.zip \
  "https://<host>/api/blogPreviewDownload/<apiKey>/outstanding?exportProfile=HugoDownload&minBlogNumber=101&maxBlogNumber=200"

# Actually pull it all (and mark everything included as delivered)
curl -o outstanding.zip \
  "https://<host>/api/blogPreviewDownload/<apiKey>/outstanding?exportProfile=HugoDownload"
```

---

## `GET /api/blogPreviewDownload/:apiKey/closedSince`

Bulk export, read-only variant of `outstanding`: bundles every WeeklyNote
blog+language that was closed (`close{LANG}` → `true`) on or after a given
date, regardless of `exportedBy`. Intended for re-exporting/backfilling a
date range (e.g. rebuilding a Hugo site from scratch, or recovering from a
pipeline outage) without touching the `outstanding` bookkeeping — running it
twice for the same (or an overlapping) range is safe and has no side effect.

### Query parameters

| Param | Required | Description |
|---|---|---|
| `exportProfile` | yes | Same requirement as `outstanding`: must be a profile with a `pathTemplate` configured. |
| `since` | yes | A parseable date (e.g. `2026-01-01`). Looks at the Postgres changes log for `close{LANG}` → `true` entries logged on or after this date. |
| `lang` | no | A single language code, or `ALL` (default: all configured languages). |
| `minBlogNumber` | no | Inclusive lower bound on the WN number. Non-negative integer. |
| `maxBlogNumber` | no | Inclusive upper bound on the WN number. Non-negative integer; rejected with `422` if smaller than `minBlogNumber`. |
| `dryRun` | no | `true` → return a JSON preview instead of building/downloading anything. |

### What counts as "closed since"

A blog+language is included if **all** of:
- the blog is a WeeklyNote blog, within `[minBlogNumber, maxBlogNumber]` if given
- the changes log has a `close{LANG}` → `true` entry for that blog on or after `since`
- `close{LANG}` is **still** `true` on the blog right now — a language that
  was closed after `since` but has since been reopened again is **not**
  included (this is "closed now, and has been closed at least once since
  `since`", not "closed at any point since `since` regardless of current
  state")

Unlike `outstanding`, `exportedBy` is never consulted or written — a blog
that was already delivered via `outstanding` (or a previous `closedSince`
call) is still included here if it matches the above.

### Partial rendering failures

Same behavior as `outstanding`: a failing blog/language is skipped, not
fatal, and listed in:

```
X-ClosedSince-Export-Warnings: WN1234:DE,WN1235:EN
```

### Responses

- `200` (ZIP) — `application/zip`, filename from `fileNameTemplate` (with
  template placeholders resolved to `closedsince`) or `closedSince.zip`.
- `200` (dry run, `dryRun=true`) — `application/json`:
  ```json
  {
    "exportProfile": "HugoDownload",
    "since": "2026-01-01",
    "minBlogNumber": null,
    "maxBlogNumber": null,
    "count": 2,
    "blogs": [
      { "name": "WN1234", "langs": ["DE"] },
      { "name": "WN1235", "langs": ["DE", "EN"] }
    ]
  }
  ```
- `200` (empty ZIP) — only if the profile sets `noContentBehavior:
  "emptyZip"` and nothing matches.
- `404` — nothing matches and the profile's `noContentBehavior` is unset or
  `"404"` (the default): `No blogs available for closedSince export`.
- `422` — missing/unknown `exportProfile`, profile has no `pathTemplate`,
  missing/unparseable `since`, `minBlogNumber`/`maxBlogNumber` isn't a
  non-negative integer, or `minBlogNumber` is greater than `maxBlogNumber`.

### Example

```bash
# See what has been closed since a given date, without downloading anything
curl "https://<host>/api/blogPreviewDownload/<apiKey>/closedSince?exportProfile=HugoDownload&since=2026-01-01&dryRun=true"

# Re-export everything closed since that date (safe to re-run)
curl -o closedSince.zip \
  "https://<host>/api/blogPreviewDownload/<apiKey>/closedSince?exportProfile=HugoDownload&since=2026-01-01"
```

## Bulk corrections through the API (data admin)

The three `blogSync` endpoints below let a script change article data of
**closed** issues from outside, e.g. "go through all issues and fix a
broken link syntax in every language". They were built for the
WordPress migration and are kept as a general tool.

How a correction run works:

1. `GET /api/blogSync/<blog>` — one call per issue returns every article
   with the raw markdown of every language.
2. The script decides which fields need a fix.
3. `POST /api/blogSync/<blog>/apply` with one patch per article: the new
   values (`changes`) and the values the script saw (`old`). With
   `dryRun: true` nothing is written, the answer only counts.

What protects the data:

* Only issues with `status: "closed"` are accepted. Issues editors are
  still working on are refused (`409`).
* Every patch carries `old`. If an editor changed the field in the
  meantime, that patch is reported under `conflicts` and not written; the
  rest of the batch goes on.
* Every change goes through `setAndSave`, so it is in the article's
  history under the **name of the API key** (see setup below). Mail and
  Mattermost/Slack notifications are suppressed for these names
  (`notification/migrationFilter.js`).
* A change can be reverted: `GET .../changelog` returns the history of one
  field, and a second `apply` writes the old value back.

Setup: the instance admin adds a key with a name-shaped value to
`apiKeys` in the config; that value becomes the author in the history:

```yaml
apiKeys:
  <a-fresh-random-key>: dataAdmin-Alice
```

Starting point for your own script: [`tools/dataAdminTemplate.py`](../tools/dataAdminTemplate.py)
(Python, needs `requests`). It walks a range of issues, fixes one example
markdown pattern (`](( url ))` → `](url)`), runs as a dry run unless
`--commit` is given, and contains `rollback_property()` for the revert
flow. Copy it and replace `compute_patches()` with your own check.

The server code is in `routes/api.js` (`getBlogSync`, `applyBlogSync`,
`getArticleChangelog`) and `model/blogSync/` (tracked fields, diff and
merge planning, reopening a closed blog for the write).

> Migration-only parts, to be removed after the final WordPress data
> reconciliation: `mode: "replace"` (with the `blogSyncReplaceMaxBlogNumber`
> config key) and the local-DB sync runner
> `wp-reconcile/blog-sync-merger/syncBlog.js` with its state file and
> `rollback.js`. Data admin scripts don't need them.

## `GET /api/blogSync/:apiKey/:blog_id`

**Deprecated path variant** — use `GET /api/blogSync/:blog_id` with `Authorization: Bearer <key>`
instead (see "Key in the request header"); this `:apiKey` form will be
removed. Both behave the same otherwise; the `apiKey` route parameter
below exists only in the old form.

Read endpoint for bulk corrections (see "Bulk corrections through the
API" above). Unlike every `blogPreviewDownload` route above, this does
**not** go through a renderer — it returns the raw, unrendered field
values for a blog and all of its articles, which a correction script (or
the migration's merge tool) needs to compute its changes.

### Route parameter

| Param | Description |
|---|---|
| `blog_id` | Internal id or `name` (e.g. `WN842`) of the blog, resolved the same way as `blogPreviewDownload/:blog_id`. |

### Responses

- `200` — `application/json`:
  ```json
  {
    "blog": { "id": 842, "name": "WN842", "status": "closed", "categories": ["Mapping", "..."] },
    "trackedFields": ["categoryEN", "predecessorId", "title", "markdownDE", "markdownEN", "..."],
    "articles": [
      { "id": 12345, "categoryEN": "Mapping", "predecessorId": "", "title": "...", "markdownDE": "...", "markdownEN": "..." }
    ]
  }
  ```
  An article field OSMBC has no value for is serialized as `""`, never
  omitted — `model/blogSync/blogSyncMerger.js`'s diff logic and `setAndSave`'s own
  optimistic-concurrency check both rely on this sentinel rather than a
  JSON-dropped key.
- `401` — invalid `apiKey`.
- `404` — no such blog.

## `POST /api/blogSync/:apiKey/:blog_id/apply`

**Deprecated path variant** — use `POST /api/blogSync/:blog_id/apply` with `Authorization: Bearer <key>`
instead (see "Key in the request header"); this `:apiKey` form will be
removed. Both behave the same otherwise; the `apiKey` route parameter
below exists only in the old form.

Blog-Sync-Merger write endpoint. Applies a merge plan (as computed by
`model/blogSync/blogSyncMerger.js` against a local copy and a prior `GET
/blogSync` download) to this blog. Every write is attributed to a
migration-style user: the calling API key's own `apiKeys` value
(`routes/api.js` `getBlogSyncUser`) - KISS, that value is the identity,
nothing else to configure. `notification/migrationFilter.js` recognizes
every configured `apiKeys` value and keeps it out of editor mail/Slack
notifications while it remains fully visible in the Postgres changes-log
audit trail. This is how a different data admin's own automated-change
script (see `tools/dataAdminTemplate.py` for a
starting point) gets its own name in that audit trail instead of
everything showing up as `wp-backport` - just give that admin their own
entry in `apiKeys` (needed for authentication anyway) with a name-shaped
value instead of a free-text description:
```yaml
apiKeys:
  <a-fresh-random-key>: dataAdmin-Alice
```
The existing Blog-Sync-Merger flow (`syncBlog.js`) keeps attributing to
the synthetic `wp-backport` user simply because ITS key
(`DevelopmentApiKey` in `config.development.yaml`) is configured with that
same value - not because of any special-casing here.

### Body (`application/json`)

| Field | Required | Description |
|---|---|---|
| `maxBlogNumber` | yes | Safety net: re-checked server-side against this blog's WN number — never trusted from a client-computed plan alone. |
| `dryRun` | no | `true` → only re-validates eligibility and reports counts (`wouldCreate`/`wouldPatch`); no write of any kind happens. |
| `creates` | no | `Array<{ localId, fields }>`. `fields.predecessorId`, if present, may reference another entry's `localId` in the same batch — resolved once real ids are known (two-phase create, see `model/blogSync/blogSyncMerger.js` `remapPredecessorIds`). |
| `patches` | no | `Array<{ id, changes, old }>`. `old` is passed straight through to `setAndSave`'s optimistic-concurrency check. |
| `mode` | no | `"replace"` → old-era wholesale replace instead of a merge (see `blogSyncMerger.js` `planReplace`): every current live article of this blog is moved to `Trash` first, then `creates` is applied as the full replacement set, and `categories` is replaced unconditionally (no subsequence check). Only accepted for a blog at or below the `blogSyncReplaceMaxBlogNumber` config value (default `271`, i.e. the old era `wp-oldimport` rebuilt from scratch with fresh article ids so there is nothing to merge against) — rejected with `409` otherwise, never trusted from the client's own choice. `patches` is expected empty in this mode. |

### Eligibility (safety net a)

Rejected with `409` unless the blog is a WeeklyNote blog, `status ===
"closed"`, and its WN number is `<= maxBlogNumber` — i.e. this endpoint
refuses to touch a blog that is still being worked on live, regardless of
what the request body asks for. `mode: "replace"` is rejected with `409`
above the separate `blogSyncReplaceMaxBlogNumber` ceiling, on top of that
check.

Because `categoryEN`/`predecessorId`/`title` are themselves locked by
`Article.prototype.isChangeAllowed` while the blog is closed, applying a
non-dry-run batch temporarily reopens the blog and restores it (including
`exported{LANG}`) once the batch finishes — see `model/blogSync/withReopenedBlog.js`.

### Responses

- `200` (dry run) — `application/json`: `{ "blog": "WN842", "mode": "merge", "wouldTrash": 0, "wouldCreate": 2, "wouldPatch": 5 }`. `wouldTrash` is the blog's current live article count, only non-zero for `mode: "replace"`.
- `200` (applied) — `application/json`:
  ```json
  {
    "trashed": [{ "id": 246 }],
    "created": [{ "localId": "local-1", "id": 99999 }],
    "patched": [{ "id": 12345 }],
    "conflicts": [{ "id": 12346, "error": "Field markdownDE already changed in DB", "detail": { "oldValue": "...", "databaseValue": "...", "newValue": "..." } }],
    "errors": []
  }
  ```
  A conflict (someone changed that field since the plan was computed) or a
  per-item error never aborts the rest of the batch.
- `409` — blog not eligible (see above).

## `GET /api/blogSync/:apiKey/:articleId/:property/changelog`

**Deprecated path variant** — use `GET /api/blogSync/:articleId/:property/changelog` with `Authorization: Bearer <key>`
instead (see "Key in the request header"); this `:apiKey` form will be
removed. Both behave the same otherwise; the `apiKey` route parameter
below exists only in the old form.

Blog-Sync-Merger changelog endpoint: the full changes-log history for one
tracked field of one article, plus its current live value. Built for a
client-side correction/rollback script that needs to pick its own revert
point — by timestamp, by user, or by whatever the problem at hand calls
for — rather than relying on a fixed server-side heuristic. One call also
covers what a subsequent `apply` patch needs for its `old` claim, no
separate `GET /blogSync` round-trip required. See
`tools/dataAdminTemplate.py` `rollback_property()`
for a full runnable example of the fetch-changelog → pick-revert-point →
apply flow (or any other data admin's own automation against the `apply`
endpoint above).

### Route parameters

| Param | Description |
|---|---|
| `articleId` | Numeric article id. `404` if it doesn't exist. |
| `property` | One of the fields `GET /blogSync` calls out under `trackedFields` (`categoryEN`, `predecessorId`, `title`, `unpublishReason`, `markdown<LANG>`) — `422` for anything else. |

### Responses

- `200` — `application/json`:
  ```json
  {
    "articleId": 12345,
    "property": "markdownDE",
    "current": "* second fix",
    "log": [
      { "timestamp": "2026-09-05T10:00:00.000Z", "user": "wp-backport", "from": "* original", "to": "* first fix" },
      { "timestamp": "2026-09-05T10:05:00.000Z", "user": "dataAdmin-Alice", "from": "* first fix", "to": "* second fix" }
    ]
  }
  ```
  `log` is **unfiltered across all users** (not just the caller's own
  `apiKeys` attribution) and ascending by time — the point is giving the
  caller the full picture, the same judgement call `rollback.js`'s own
  earliest-from/latest-to heuristic makes internally, just exposed instead
  of hardcoded to one synthetic user. `current` is a fresh read of the live
  value: pass it straight through as the `old` half of a later `apply`
  patch, and if it's gone stale by write time, that patch's own
  optimistic-concurrency check (`setAndSave`) catches it — same protection
  `rollback.js` relies on.
- `401` — invalid `apiKey`.
- `404` — no such article.
- `422` — `property` isn't one of the tracked fields.
