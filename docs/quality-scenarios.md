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
    error, the log one line with the cause.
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
  - `Q-REL-03.11` — **Stimulus:** the prompt of the help bot gets close
    to the price step (more than 80,000 tokens). **Response:** the question
    is answered, the log gets a warning.
- **Measure:** results and errors of the loaders as listed; no request
  after 429.
- **Decided in:** `model/osmcalLoader.js`, `model/htmltitle.js`,
  `util/externalPage.js`, `model/firstDraft.js`, `model/helpBot.js`,
  `util/linkCheck.js`.

### Q-REL-04 — A programming error in the middle of a request

- **Stimulus:** a request reaches code that throws in the callback of a
  database query, where Express does not catch it.
- **Response / cases:**
  - `Q-REL-04.1` — **Stimulus:** the error happens before the answer has
    begun. **Response:** this request answers 500 with a neutral text; the
    log has a line starting with `UNEXPECTED ERROR` with method, path (no
    query, no API key), user and stack; the process and all other requests
    go on. **Note:** what the request had saved before stays saved, steps
    after the error are missing. The error has to be repaired.
  - `Q-REL-04.2` — **Stimulus:** the answer has already begun.
    **Response:** the connection is cut, the rest as above.
  - `Q-REL-04.3` — **Stimulus:** no request is involved (start, automatic
    steps). **Response:** as before: the process ends and the process
    manager restarts it.
- **Measure:** status 500, the next request 200, one marked log line.
- **Decided in:** `util/requestGuard.js`, `model/db.js` (`query`),
  `app.js`.

### Q-REL-05 — Something is much larger than usual

- **Stimulus:** a request body or a linked page is far larger than real
  ones.
- **Response / cases:**
  - `Q-REL-05.1` — **Stimulus:** a request body over 1 MB (blog sync:
    10 MB). **Response:** 413, the body is not read to the end.
  - `Q-REL-05.2` — **Stimulus:** a linked page over 5 MB. **Response:** the
    load stops and counts as failed (title "Something is wrong with url",
    First Draft: error).
  - `Q-REL-05.3` — **Stimulus:** a page that is slow to search for its
    charset. **Response:** only the first 1024 bytes are searched.
- **Measure:** status 413, rejected load, a page of 1 MB decoded in under a
  second.
- **Decided in:** `app.js`, `util/externalPage.js` (`fetchExternalPage`,
  `findCharset`).

## Q-SEC — Security

More candidates: access checks in the model (today in
`docs/use-cases.md` R-GUEST, R-LOCK), SSRF filter for outside pages,
secrets never in logs.

### Q-SEC-01 — How long a session lives

- **Stimulus:** somebody (a bot, a monitor) asks for a protected page
  without a login; a user logs in.
- **Response / cases:**
  - `Q-SEC-01.1` — **Stimulus:** no login. **Response:** the session (the
    page to open after the login) ends after an hour in the database; the
    cookie has no end, so a wrong clock in the browser does no harm.
  - `Q-SEC-01.2` — **Stimulus:** login. **Response:** the session is
    prolonged to the config `cookieMaxAge`.
- **Decided in:** `app.js` (`LOGIN_TTL`), `routes/sessionStore.js`, `routes/auth.js`
  (`ensureAuthenticated`).

### Q-SEC-02 — Login with a local password in production

- **Stimulus:** `auth.htaccess.enabled` is switched on.
- **Response / cases:**
  - `Q-SEC-02.1` — **Stimulus:** production without an own
    `auth.htaccess.file`. **Response:** OSMBC does not start and says why;
    the passwords of the test file are public.
- **Decided in:** `routes/auth.js` (`htaccessFile`).

### Q-SEC-03 — A link changes data

- **Stimulus:** a logged-in user opens a link of a foreign page.
- **Response / cases:**
  - `Q-SEC-03.1` — **Stimulus:** the link leads to an address that creates a
    blog or a user or switches the guest mode. **Response:** nothing
    changes; these need a button (POST), which the browser does not send
    from a foreign page with the login (cookie `sameSite: lax`).
    **Exception:** the link of the confirmation mail (USR-08), it needs the
    secret code and the login of the same user.
- **Decided in:** the routes (`routes/blog.js`, `routes/users.js`), `app.js`
  (session cookie).

### Q-SEC-04 — What an API key may do

- **Stimulus:** a program calls an address below `/api` with a key.
- **Response / cases:**
  - `Q-SEC-04.1` — **Stimulus:** a shared key (`apiKeys`) with some of the
    rights `monitor`, `export`, `sync`. **Response:** only the addresses of
    these rights answer; the others 403 "This API key is not allowed to: …",
    also for a blog that does not exist.
  - `Q-SEC-04.2` — **Stimulus:** the personal key of a full user.
    **Response:** only `export`; of a guest or denied user: 401 like an
    unknown key.
  - `Q-SEC-04.3` — **Stimulus:** start with a key in the old form (only a
    name), an unknown right, no right or no name. **Response:** the old form
    may do everything; the others get nothing they do not name. Each is a
    warning in the log, without the key.
  - `Q-SEC-04.4` — **Stimulus:** an address below `/api` that does not exist,
    e.g. the removed collect addresses. **Response:** 404 as text, no
    redirect to the login page.
  - `Q-SEC-04.5` — **Stimulus:** an entry with its key in the field `key`.
    **Response:** the name of the entry is only a label and no key. With an
    empty or wrong `key` the entry is not accepted; a key that is there twice
    has only the rights of the first entry. Both are a warning in the log.
- **Decided in:** `util/apiKeys.js`, `routes/api.js` (`verifyApiKey`,
  `createRouter`).

### Q-SEC-05 — HTML from configurations, blogs and foreign pages

- **Stimulus:** a text with scripts, event handlers or attributes OSMBC's own
  scripts react to is shown.
- **Response / cases:**
  - `Q-SEC-05.1` — **Stimulus:** in the team line (`editorstrings`, blog
    details) or the calendar footer. **Response:** only paragraph, line break,
    link (http, https, mailto), bold and italic remain, on the pages and in
    every export.
  - `Q-SEC-05.2` — **Stimulus:** in a flag or emoji. **Response:** only a
    picture or text.
  - `Q-SEC-05.3` — **Stimulus:** a help menu entry with an address other than
    `http(s)://` and `~/`. **Response:** shown without a link, warning on the
    configuration page.
  - `Q-SEC-05.4` — **Stimulus:** a blog name with quotes. **Response:** the
    links to it work, the name is in no script.
  - `Q-SEC-05.5` — **Stimulus:** "Page content" of a linked page.
    **Response:** only links, pictures and formatting; no `id`, `class`,
    `name`, `style`, `data-*` or `aria-*`, no form fields.
  - `Q-SEC-05.6` — **Stimulus:** a change of a view or a browser script
    writes a text as HTML or into a script block. **Response:** a test fails
    until the text is escaped or the place is listed with the reason why it
    is safe.
  - `Q-SEC-05.7` — **Stimulus:** in the description of a category
    (`categorydescription`). **Response:** shown as text, tags included.
- **Decided in:** `util/simpleHtml.js`, `getExternalText`
  (`routes/article.js`), `public/javascripts/article_view.js`,
  `views/collect.pug`, `test/views.htmlOutput.test.js` (the list).

### Q-SEC-06 — A script gets into a page all the same

- **Stimulus:** a text with a script or an event handler reaches a page
  unescaped (a gap in Q-SEC-05).
- **Response / cases:**
  - `Q-SEC-06.1` — **Stimulus:** any page. **Response:** the browser runs only
    script files of OSMBC and script blocks with the nonce of this answer; no
    event handlers in attributes, no scripts of other sites (Content Security
    Policy).
  - `Q-SEC-06.2` — **Stimulus:** a change of a view adds an inline handler or
    a script block without the nonce. **Response:** a test fails; the control
    would do nothing in the browser.
- **Limit:** styles in attributes stay allowed.
- **Decided in:** `app.js` (`contentSecurityPolicy`).

### Q-SEC-07 — Passwords and keys of the configuration

- **Stimulus:** somebody reads the config file or the log.
- **Response / cases:**
  - `Q-SEC-07.1` — **Stimulus:** a setting is `!secret <name>`. **Response:**
    its value is the content of that file in `secrets_directory`, without the
    line ends at the end.
  - `Q-SEC-07.2` — **Stimulus:** the file is missing or empty, its name leads
    out of the directory, or `secrets_directory` is not set. **Response:**
    OSMBC does not start and names every such setting; no other value is used
    instead.
  - `Q-SEC-07.3` — **Stimulus:** `!secret` stands in quotes or in the
    editorial config. **Response:** OSMBC does not start and names the setting.
  - `Q-SEC-07.4` — **Stimulus:** a known secret stands in the config file
    itself. **Response:** it is used, also if a file of that name exists; one
    warning at the start names the settings.
  - `Q-SEC-07.5` — **Stimulus:** the config has an error, or debug output is
    on. **Response:** neither shows a value; API keys are counted, not named.
  - `Q-SEC-07.6` — **Stimulus:** a message to Mattermost fails. **Response:**
    the log has the server of the webhook, not its address.
  - `Q-SEC-07.7` — **Stimulus:** the admin runs `tools/move-secrets.mjs`.
    **Response:** the secrets are in files only the owner can read, the rest
    of the config with its comments is unchanged, the output shows no secret.
    If anything does not fit, nothing is changed.
- **Limit:** whoever can run programs as the user of OSMBC can read the
  secrets.
- **Decided in:** `util/configSecrets.js`, `config.js`,
  `notification/SlackAPI.js`, `tools/move-secrets.mjs`.

## Q-PERF — Performance efficiency

Not written yet. Candidates: response times of the main pages
(`tools/response-time-stats.mjs`), slow-query log, caches.

## Q-MAINT — Maintainability

Not written yet. Candidates: lint limits, coverage floors, use-case
coverage.

## Q-OPS — Operation (install, update, configuration)

Not written yet. Candidates: missing or deprecated config keys at start,
`createdb.js --updateIndex`, container start and stop.
