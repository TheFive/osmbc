# Readme for Developer

If you are interested in do some bugfixing, develop some enhancements or just get a local copy
running for your own multi language blog project, this readme should give you some usefull advise.


## Tooling

Following development tools are required

* PostgreSQL (tested with 16.10)
* Node.js 22 or newer with npm (tested with 22.22.0)
* main developer is using VS Code with some plugins to develop

More info in the [Installation Guide](install.md). How the code is organised:
[Architecture](architecture.md).

## Tests

Tests use mocha; the files are in `test/`. Requirements:

* a local Postgres server. `config.test.yaml` holds the connection (user
  `postgres`/`postgres` on `localhost:5432`); the `POSTGRES_HOST`,
  `POSTGRES_PORT`, `POSTGRES_USER` and `POSTGRES_PASSWORD` environment
  variables override it. The user must be allowed to create databases.
* Chrome for the Selenium UI tests (`uc.*.test.js`); selenium-webdriver
  finds the matching chromedriver itself.

| Command | What runs |
|---|---|
| `npm test` | everything, without coverage (`test:fast` is the same) |
| `npm run test:model` | model, notification, render, util and merger tests |
| `npm run test:router` | `test/routes.*.test.js` |
| `npm run test:ui` | Selenium use case tests `test/**/uc.*.test.js` |
| `npm run test:coverage` | everything, with coverage (`c8`), report in `coverage/` |
| `npm run coverage:check` | coverage per directory against `coverage-thresholds.json` |
| `npm run coverage:dead` | candidates for dead code, after `test:coverage` (see below) |

Single files: `npm test -- test/model.blog.test.js`
(add `-g "<name part>"` for single tests).

**Who may call a route.** `test/routes.article.access.test.js` holds one
table: every data-changing article route against every role (full user,
guest with their own submission, guest mentioned in a comment, other
guest, denied user, not logged in). It checks only the access gate. A
new article route that changes data gets a row there instead of
hand-written deny tests in `routes.article.test.js`.

### Coverage

Coverage is measured with [c8](https://github.com/bcoe/c8) (V8's own
coverage, works with ES modules; settings in `.c8rc.json`). It is a
separate run, `npm test` does not measure it, and neither does the CI run
of a push. The workflow "Coverage" (`.github/workflows/coverage.yml`) runs
`npm run test:coverage` followed by `npm run coverage:check` every Monday
on `master`, and by hand with `gh workflow run coverage.yml` (add
`--ref <branch>` for a branch). The Monday run is skipped if only
documentation (`docs/`, `*.md`) changed since the last successful one; a
run by hand always measures. It attaches the HTML report
(`coverage/index.html`) as artifact `coverage-report`; the per-directory
table is in the job summary.

`coverage-thresholds.json` holds one floor per top-level directory
(lines, branches, functions in %). It means "don't get worse", not a
target: the check fails when a directory drops below its floor, for
example because new code came without tests. After adding tests, raise
the floors with `node tools/coverage-check.mjs --write` (it writes the
current values rounded down, minus one point of headroom, because the UI
tests don't hit exactly the same code in every run) and commit the file.
Never lower a floor just to get CI green without saying why in the commit.

`coverage:check` also fails for a file in `model`, `routes`,
`notification`, `util`, `render` or `wiki` with 0 % lines: no test loads
it, which usually means nothing in the app imports it either. Such a file
hides in the directory average (two unused notification filters did for
years). Delete it, or write a test if it is used.

**Dead code.** `npm run coverage:dead` (after `npm run test:coverage`)
lists functions that no test executed *and* whose name appears nowhere
else in the code (outside strings and comments, not counting the
definition and plain export lines). These are candidates, not facts: it
is a text search over the code, not the call tree of production. A
function called through a computed name (`receiver[method](...)`, an
action table, a callback a library calls, such as `pathRewrite`) is
listed although it is used; a dead function with a common name is
missed. Check every hit (`git log -S <name>` shows when its last caller
went) before deleting it.

More useful than the percentage is the list of untested code: open
`coverage/index.html` and look for red branches in code you touch.
`render/` has its own, stricter check (`npm run test:coverage:render:check`).

### Business test coverage

Line coverage shows what a test *ran*, not what it *checked*: a test can
run a lock rule without ever asserting that the field is locked. The
yardstick for what must be checked is the use-case catalogue
`docs/use-cases.md`: every use case (`ART-02`), every shared rule
(`R-LOCK`) and every refusal or exception has an ID (`ART-02.E1`,
`R-LOCK.3`) and states the expected result (status and message, or what
the page shows).

A test names the cases it checks in square brackets in its `it()` or
`describe()` title:

```js
it("[ART-02.E1] should refuse a save with an old version", …);
describe("[R-LOCK] isChangeAllowed", …);      // counts for every test inside
it(`[${c.id}] should lock …`, …);              // table tests: the ID in the row
```

`npm run coverage:usecases` lists every ID with the number of tests per
level (model, router, ui, phone); `-- --missing` only the IDs without a
test, `-- --area ART` one area. It reads the titles with
`mocha --dry-run` (nothing runs, about two seconds), so titles built in a
loop count too. A test that names an ID the catalogue does not know fails
(`test/tools.useCaseCoverage.test.js`): change the test or the catalogue
when a case is renamed or removed. An ID without a test is not an error
— the list is the work list, not a gate.

This is part of every change, not a separate task: whoever changes what
a user can do or sees (a step, a refusal, an error answer, a lock)
updates the case in `docs/use-cases.md` in the same commit, or adds one
with the next free number, and names it in the tests that check it.
Areas of the catalogue not yet converted to numbered cases get the text
change only; converting an area is its own piece of work.

**Quality scenarios and technical tests.** What happens when something
around the user fails (database down, a notification channel or an
outside service fails) is described in `docs/quality-scenarios.md`, with
IDs like `Q-REL-01.2`; tests name them the same way, and
`coverage:usecases` reads both catalogues. A test that checks a building
block on its own (parser, helper, config loader) and fits neither
catalogue carries `[tech]` in its title; whole files of such tests are
listed in `TECH_FILES` of `tools/use-case-coverage.mjs` (`render.*`,
`util*`, `config.*`, `model.pgMap`, `model.db` …). Rules per level:

- UI and phone tests (`uc.*`) always name a use case; `[tech]` does not
  count there.
- Router and model tests name a use case, a quality scenario, or carry
  `[tech]`.

`npm run coverage:usecases -- --untagged` lists the tests that do
neither, per file, and a table per level with assigned / tech /
untagged. Like the missing IDs, this is a work list, not a gate.

Which level a case belongs on: see "Who may call a route" above and the
level table in `.claude/agents/test-reviewer.md` — the cheapest level that
can see the result (model for the rule, router for status and rendered
page, UI only for what needs a browser).

### Parallel jobs in CI

`.github/workflows/test.yml` runs the suite in four jobs at the same time:
`other` (everything but the UI tests) and the UI tests in three parts.
`tools/test-group.mjs` decides which file belongs where: UI tests by their
name (`uc.*`), the parts by file length, so a new test file needs no entry
anywhere. To repeat one job locally:

```sh
npm test -- $(node tools/test-group.mjs ui 2/3)
```

If the UI parts get too slow, add a part to the matrix (`ui 1/4` …
`ui 4/4`); `test/tools.testGroup.test.js` fails if a file is then in no
job or in two.

### Parallel test runs

The `npm` scripts run through `tools/run-tests.mjs`. For every run it

1. picks a free port for the test server,
2. creates the database `osmbc_test_<port>`,
3. creates a temp directory for the mail log, the export log and the blog
   sync state file,
4. starts the tests with these values in `OSMBC_TEST_PORT`,
   `OSMBC_TEST_DB`, `OSMBC_TEST_TMPDIR` and `OSMBC_SYNC_STATE_FILE`
   (`config.js` and `syncState.js` read them; `config.test.yaml` is not
   changed),
5. ends the run's test browsers that are still running and deletes their
   Chrome profiles, then drops the database and deletes the temp
   directory, also after Ctrl-C or when the test process crashed.

Test browsers: every Chrome of a UI test carries the run's temp directory
in its command line (`--osmbc-test-browser=…`, its chromedriver in
`--log-path=…`), so only that run's browsers are ended, never your own
Chrome or a parallel run (`tools/testProcesses.js`, uses `ps`: macOS and
Linux). Within a run, `test/browserCleanup.mjs` quits browsers a test
left open (e.g. quit at the end of its body, after a failed check) after
each test, and browsers a test file left open (a browser start that
outlasted its hook's timeout) when the next file starts; `test/browser.js`
ends open browsers on `process.exit()`. A browser shared by several tests
must be started in `before`, not in a test body. chromedriver leaves its temp profile
(`org.chromium.Chromium.scoped_dir.*`, several MB) behind even on a
normal quit; it is deleted after every quit. Without the wrapper none of
this applies.

So several test runs can run at the same time, in different worktrees or
in the same one. CI uses the same scripts. Two `npm test` runs in the same
worktree still write the same `coverage/` report (the last one wins);
the tests themselves are not affected.

To look at the database after a run, start the wrapper with `--keep`:

```
NODE_ENV=test node tools/run-tests.mjs --keep npx mocha test/model.blog.test.js
```

The first output line names port, database and temp directory. Drop the
database by hand afterwards (`DROP DATABASE osmbc_test_<port>`); a run
killed with `kill -9` leaves its database as well:

```
psql -U postgres -h localhost -c "SELECT datname FROM pg_database WHERE datname LIKE 'osmbc_test_%'"
```

Calling `mocha` directly with `NODE_ENV=test` (without the wrapper) uses
the fixed port 35043 and the database from `config.test.yaml`; such runs
must not run in parallel.

### Environment variables

* `TEST_HEADLESS=TRUE` runs Chrome without a window, the default of
  `tools/run-tests.mjs` and all `npm` scripts. To watch the UI tests call
  the wrapper with `TEST_HEADLESS=FALSE`, or `mocha` directly.
* `TEST_LOG=TRUE` shows the application log during tests.
* `TEST_HTML_PRETTY=TRUE` reformats expected HTML files that are not
  pretty-printed.

### HTML comparison

Many UI tests compare the rendered page with an expected file
`test/<area>/<name>.html`. On a difference the test writes
`<name>_actual.html` next to it (CI uploads these as artifact
`test-actual-files`). If the new page is correct, rename the
`_actual` file to the expected one; `test/mv_actual2test.sh` does that for
all `_actual.html` files in the current directory.

## Lint rules for readability

The goal: code that a person can read and change without help.
**Good function names and small functions are the best
documentation.** A function does one business action and its name says
which (`closeLanguage` / `reopenLanguage`, not `closeBlog({ status })`);
a boolean or a command string that switches between actions is a sign
that it wants to be two functions. Helper steps get a name of their own
(`_resetExportState`) instead of a comment above an `if` block.

ESLint (`eslint.config.js`) checks the application code (not `test/`,
not `tools/`) for

| Rule | Limit | Why |
|---|---|---|
| `complexity` | 15 | branches per function; more is hard to follow and to test |
| `max-depth` | 4 | nested blocks |
| `max-lines-per-function` | 80 (without blank and comment lines) | a function should fit on a screen |
| `max-params` | 5 | more parameters want an options object |
| `jsdoc/require-jsdoc` | exported functions, classes and methods | what a module offers is described where it is defined |
| `jsdoc/check-param-names`, `jsdoc/check-tag-names` | — | a JSDoc comment that exists matches the code |

A JSDoc comment says what the function does and what the caller has to
know (side effects, callback/promise, errors), not what the name already
says. Parameters don't have to be listed one by one; if they are, the
names must be right.

**Regular expressions** are not readable the way normal code is. Every
non-trivial one gets a comment before it that says what it is meant to
find, with an example of a matching text. ESLint can't check this; it
applies to new and changed code, like the JSDoc rule.

**Existing code** breaks these rules in about 480 places. They are listed
per file and rule in `eslint-suppressions.json`
([bulk suppressions](https://eslint.org/docs/latest/use/suppressions)),
so they don't fail the lint. New violations do — `npm run lint` and the
ESLint test in `npm test` fail. When a file goes over its allowed count,
ESLint shows *all* violations of that rule in the file; the new one is
the one you added.

When you fix old violations (split a function, add a JSDoc), the
suppression file still allows the old count and `npm run lint` says
"There are suppressions left that do not occur anymore". Run
`npm run lint:prune` and commit `eslint-suppressions.json`, so the
allowed count goes down for good. Don't add entries by hand and don't run
`--suppress-all` again to hide new violations.

## Commit messages

Please follow the Conventional Commits format described in
[CONTRIBUTING.md](../CONTRIBUTING.md) — the project is moving its changelog
generation to read directly from commit history.

To check your commit messages locally before pushing, install the
commit-msg hook once per clone (all worktrees of a clone share its
`.git/hooks`, so it applies to them automatically):

```
cp git-hooks/CommitMsg.sh .git/hooks/commit-msg
```

(requires `npm install` to have run, so `commitlint` is available).

## User guide

`docs/helpbot/osmbc-guide.md` describes how each use case works in the
current software (where to click, who may, why something is not
possible), with stable IDs `G-…` (goals) and `W-…` ("Why can't I …?").
The help bot answers from it together with the wiki pages marked
`helpbot: true`.

- A change of what users see or can do (label, menu entry, button, step,
  page, access or lock rule) updates the affected guide step in the same
  commit, or adds a new one.
- Editorial rules (what is news, how many reviews, who presses which
  button) are team rules in the wiki; the guide only points there.
- The wiki pages are production data, outside the repo: needed changes
  are noted for the deploy and made in the wiki afterwards, when the
  software they describe is live.

## Data migrations

When a release changes how something is stored (a renamed value, a moved
field), the existing data is changed once after the deploy by
`import/migrate-data.js` (see `docs/install.md` "Updating"). The
migrations are a list in `model/dataMigration.js`, `MIGRATIONS`, oldest
first:

* Each entry has `version` (the release that brings it), a `name` for the
  log and a `run` function.
* A migration is **idempotent**: a second run changes nothing (select by
  the old value, e.g. `where data->>'unpublishReason' = 'doublette'`).
  The script always runs all of them, so nobody has to remember which
  ones a database already had.
* It raises the `version` of every changed row, so a page opened before
  the deploy gets a version conflict instead of writing the old value
  back.
* It writes **no** change log entries unless the change matters for
  the history: the credits of an issue count change log entries per user.
* SQL works on both `json` (tables created by the tests) and `jsonb`
  (production databases): cast with `data::jsonb`, and try it once on a
  copy of production inside `begin; … rollback;`.
* A model test covers it (`test/model.dataMigration.test.js`); a test
  checks that the versions are in order and the names unique.
* Append new entries, never reorder or rename old ones. An old migration
  stays as long as someone may restore a dump from before its release;
  it is removed only when it gets slow or needs code that is gone, and
  then the release notes say from which version an upgrade must first
  go through an intermediate release.

Before a release, set `version` of the migrations added since the last
release to the release number, and name the step in the release notes.

## Changelog and releases

`CHANGELOG.md` is generated by [git-cliff](https://git-cliff.org/)
(npm devDependency, config in `cliff.toml`) from the commit history since
4.4.9 and fully regenerated on every run; older releases are in the
static `docs/CHANGELOG-ARCHIVE.md`. Between releases the committed
`CHANGELOG.md` is not updated; it is regenerated as part of each release.

When the tests run:

* while working: only the affected part, `npm test -- test/<file>` or
  `npm run test:model` (a full run takes about 7 minutes locally);
* on every push to `master`, `feature/**`, `fix/**`, `ci/**`: the full
  suite in CI, in parallel jobs, without coverage;
* **before merging a branch into `master`:** the CI run of the branch's
  last commit is green;
* **before a release:** the CI run of the commit on `master` that the
  release is cut from is green (`gh run list --branch master --workflow Tests --limit 1`).
  A look at the last coverage run is useful, but it does not block a release.
  The release commit itself only changes version and changelog.

Before a release, check the documentation for users against what the
release changes:

1. `git log --first-parent <last tag>..master`: for every user-visible
   change, is the guide step (`docs/helpbot/osmbc-guide.md`) current?
   Missing steps are a commit before the release.
2. The wiki pages marked `helpbot: true` (a current copy of the
   production wiki): search them for the labels and steps the release
   changes; list the text changes to make after the deploy.
3. `docs/admin-config.md` for changed configurations (a test checks only
   that every config has a section).

To cut a release:

```
npm version <x.y.z|patch|minor|major> -m "chore(release): %s"
git push origin master <x.y.z>
```

Then publish a GitHub Release for the tag, not only the tag: Renovate on
installations that deploy OSMBC with their own tooling (e.g. an Ansible
role) learns about new versions from the GitHub Releases.

```
gh release create <x.y.z> -R TheFive/osmbc --title <x.y.z> --notes-file <notes.md>
```

`-R` is needed when the checkout has more than one remote. The notes
describe in words what changed for editors and admins: only what is live
with this version (a feature behind a configuration is announced when it
is switched on), no measurements or before/after numbers.

`npm version` bumps `package.json`/`package-lock.json`, runs the
`version` script (`npm run changelog` + stage `CHANGELOG.md`), commits
everything as one release commit and tags exactly that commit (`.npmrc`
sets `tag-version-prefix=""`, so tags stay `x.y.z`, not `vx.y.z`). The
commit-msg hook checks the release message too; if it rejects it, no
commit or tag is created, but the bumped files stay staged — reset them
with `git checkout HEAD -- package.json package-lock.json CHANGELOG.md`
before retrying.


