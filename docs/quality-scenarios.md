# Quality scenarios

`docs/use-cases.md` says what users do and what they get, including every
refusal. This file covers the other half: how OSMBC behaves when
something around the user goes wrong or is measured — the database
fails, a notification channel or an outside service does not answer, a
request is hostile, a page is slow. The format follows the quality
scenarios of arc42 (chapter 10), the chapters follow the quality
characteristics of ISO 25010.

Each scenario has an ID and the same parts:

- **Stimulus:** what happens (source and event).
- **Response:** what OSMBC does, as it is today. Where today's behaviour
  is not what it should be, the scenario says so under **Note**; a change
  of behaviour updates the scenario in the same commit.
- **Measure:** what the test checks.
- **Decided in:** the code that decides the response.

IDs: `Q-<chapter>-NN` for a scenario, `Q-<chapter>-NN.<n>` for one case
of it (`Q-REL-01.2`). IDs are stable, like the use-case IDs: a case that
goes away is marked *removed*, its number is never reused. Tests name the
ID in their title (`it("[Q-REL-01.2] should …")`); `npm run
coverage:usecases` reads this file and `docs/use-cases.md` together.

Tests that check a building block on its own (a parser, a helper, the
config loader) and belong to neither catalogue carry `[tech]` in their
title (or sit in a file listed in `TECH_FILES` of
`tools/use-case-coverage.mjs`). UI and phone tests always operate the
application for a user goal and name a use case, never `[tech]`.

## Q-REL — Reliability (fault tolerance, recoverability)

### Q-REL-01 — The database fails during a request

- **Stimulus:** PostgreSQL does not answer (stopped, network gone) while
  an editor opens a page; or the server drops an idle pool connection.
- **Response / cases:**
  - `Q-REL-01.1` — **Stimulus:** a page is requested while the database
    refuses connections. **Response:** error page with status 500; its
    title is the driver's message (e.g. `connect ECONNREFUSED
    127.0.0.1:5432`), outside production with the stack. **Note:** the
    editor sees a technical text, no "please try again later"; the hint
    "is database started ?" in `model/db.js` is not reached, because
    loading the session fails first.
  - `Q-REL-01.2` — **Stimulus:** the database is back. **Response:** the
    next request works again, no restart needed.
  - `Q-REL-01.3` — **Stimulus:** an idle pool connection breaks (server
    restart, administrator command). **Response:** the error is written
    to stderr and the process ends with exit code 1; the process manager
    (pm2, systemd, Podman) must restart it. **Note:** requests running at
    that moment in the same process are lost.
- **Measure:** status and title of the error page; status 200 after
  recovery; `process.exit(1)` on a pool error.
- **Decided in:** `app.js` (error handler, `views/error.pug`),
  `model/db.js` (`getPool`, `pool.on("error")`), `routes/sessionStore.js`.

### Q-REL-02 — A notification channel fails while an editor saves

- **Stimulus:** an editor saves an article; a Mattermost webhook answers
  with an error or the mail server refuses the mail.
- **Response / cases:**
  - `Q-REL-02.1` — **Stimulus:** the Mattermost webhook answers 500.
    **Response:** the article is saved, the save answers without error;
    the failure is written to the application log as an error.
  - `Q-REL-02.2` — **Stimulus:** sending a mail fails. **Response:** the
    article is saved, the save answers without error. **Note:** the
    failure is written only to the mail log (`maillog_directory`), not to
    the application log; nobody sees it without looking there (issue
    #1182 plans failed notifications in the admin UI).
- **Measure:** save callback without error, article in the database,
  webhook/mail tried once, error line in the log (02.1).
- **Decided in:** `notification/messageCenter.js`,
  `notification/IteratorReceiver.js` (a failing receiver does not stop
  the others), `notification/SlackAPI.js`,
  `notification/mailReceiver.js` (`sendMailWithLog`).

### Q-REL-03 — An outside service does not answer as expected

- **Stimulus:** OSMCAL, Nominatim, a news page, Claude or a linked page
  fails, is slow or asks to slow down.
- **Response / cases:**
  - `Q-REL-03.1` — **Stimulus:** the OSMCAL event API fails.
    **Response:** the calendar table holds one row "osmcal did not reply
    with Eventlist" instead of events; no error to the editor.
  - `Q-REL-03.2` — **Stimulus:** Nominatim answers 429 while places are
    looked up. **Response:** the lookup stops at once (no further
    requests in this run), the place counts as failed.
  - `Q-REL-03.3` — **Stimulus:** the page of a collected link does not
    answer in time while its title is read. **Response:** the title
    becomes "<url> TIMEOUT"; the collect page keeps working.
  - `Q-REL-03.4` — **Stimulus:** an outside page loads longer than the
    timeout. **Response:** the load ends with `ECONNABORTED` (the caller
    decides what to show).
  - `Q-REL-03.5` — **Stimulus:** First Draft can't load the news page.
    **Response:** no draft, no call to Claude; the editor gets the
    error.
  - `Q-REL-03.6` — **Stimulus:** Claude declines to write a draft.
    **Response:** error "declined", nothing is stored.
  - `Q-REL-03.7` — **Stimulus:** the help bot's credit is used up, its
    key is invalid or Claude can't be reached. **Response:** 503 with a
    readable text per cause ("…credit is used up. Please tell an
    admin.", "…API key is not valid…", "Claude can't be reached right
    now…").
  - `Q-REL-03.8` — **Stimulus:** a linked page answers a temporary error
    (503) during the link check. **Response:** asked a second time, the
    second answer counts.
  - `Q-REL-03.9` — **Stimulus:** a linked page keeps answering a server
    error. **Response:** link state "unreachable" with the status.
  - `Q-REL-03.10` — **Stimulus:** a linked page answers 429.
    **Response:** no second request; state "unreachable".
- **Measure:** results and errors of the loaders as listed; no request
  after 429.
- **Decided in:** `model/osmcalLoader.js`, `model/htmltitle.js`,
  `util/externalPage.js`, `model/firstDraft.js`, `model/helpBot.js`,
  `util/linkCheck.js`.

## Q-SEC — Security

Not written yet. Candidates: access checks in the model (today in
`docs/use-cases.md` R-GUEST, R-LOCK), SSRF filter for outside pages,
secrets never in logs.

## Q-PERF — Performance efficiency

Not written yet. Candidates: response times of the main pages
(`tools/response-time-stats.mjs`), slow-query log, caches.

## Q-MAINT — Maintainability

Not written yet. Candidates: lint limits, coverage floors, use-case
coverage.

## Q-OPS — Operation (install, update, configuration)

Not written yet. Candidates: missing or deprecated config keys at start,
`createdb.js --updateIndex`, container start and stop.
