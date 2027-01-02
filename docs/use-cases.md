# OSMBC use-case catalogue

Built from the code only (routes, views, client scripts, models,
`docs/*.md`, `test/**`). Readers: the user guide / help bot
(`docs/helpbot/`), the tests (case IDs, see "How to read this") and the
mobile review. The mobile notes are **hints**, not verdicts. State of the
code: area **Article** and the rules R-LOCK, R-BLOGFIELD, R-GUEST as of
`master` mid-December 2026 (after 4.14.0 plus the merged guest and
article-lock branches); all other areas as of the end of November 2026
(after 4.11.1).

## Change note (2026-12-13, third pass: Article)

Only the area **Article** and the shared rules **R-LOCK**, **R-BLOGFIELD**
and **R-GUEST** were checked against the current code and converted to
the new format (numbered **Refused / exceptions** with case IDs). All
other areas and rules keep the format of the second pass for now.

- **Checked:** ART-01 … ART-21, R-LOCK, R-BLOGFIELD, R-GUEST.
- **New format:** every Article use case has **Refused / exceptions**
  (`ART-nn.En`: when, result, decided in); the three rules have numbered
  cases (`R-LOCK.n`, `R-BLOGFIELD.n`, `R-GUEST.n`). The overview table has
  a column with the number of refusal cases.
- **Changed by the code since the second pass:** a closed blog now locks
  all texts, except languages reopened for a correction; an open
  correction lifts the lock of title, collection, blog, category and
  predecessor (R-LOCK.4/.5). Guest submissions go to the special blog
  `Guest`; guests change only title, collection and texts, other fields
  are refused with 403 (R-GUEST.5/.6); guests lost the Translate menu and
  the Blog / Category fields (R-GUEST.7); guests have their own collect
  search (R-GUEST.10). Article refusals answer 400/409 instead of 500.
  Editors' comment field on a waiting guest submission starts with
  "@guest " (ART-08.E8).
- **Corrected (old text was wrong):** R-LOCK said unpublish reason and
  reference follow the text rule — they were never locked. Since
  `fix/article-input-checks` they lock with the main fields (R-LOCK.11).
  ART-05 said predecessor options are disabled when *their own*
  predecessor is locked — all other options are disabled when the
  article's predecessor is locked. ART-14 said "shorter than 10
  characters" — the calendar is filled when the text has 10 characters or
  fewer. ART-11 said "up to five other articles" without the exceptions
  (Upcoming Events / Releases not checked, Trash and unpublished not
  counted). R-GUEST said guests never see search — they have the collect
  search.
- **Added:** **ART-22** "Accept or deny a guest submission" (review list
  `/article/guest`). No Article use case was removed.
- **Case IDs:** all `ART-nn.En`, `R-LOCK.n`, `R-BLOGFIELD.n`, `R-GUEST.n`
  are new; R-LOCK.1–.7 follow the rows of the table test
  "isChangeAllowed" in `test/model.article.test.js`.

## Change note (2026-11-28, second pass)

The first pass (October 2026, before 4.5) was a mobile analysis. This pass
re-checked every use case against the current code and turned the
catalogue into a base for a user guide.

- **Checked:** all 53 use cases of the first pass.
- **Fixed:** 43 (labels, steps, conditions, mobile behaviour changed
  since 4.5: one mobile language, save bar, side-panel menu, inline Save /
  Cancel in the blog views, review action buttons, close blocked reasons,
  confirmations, link check, help menu, user list paging, history date
  filter, comment saved with the article, …).
- **Removed:** 1 — **ADM-04** "Run a script plugin" (the script plugin and
  its menu were removed in 4.4.14). The old **USR-05** "help pages under
  `/help/<page>`" no longer exists as such (the route is gone since 2017,
  the old `help/*.md` pages were deleted in 2026-12; their content lives
  in the wiki); USR-05 now describes the Help menu.
- **Added:** 24 new use cases (marked "(new)"), including new sections **LINK** (link
  check), **AUTO** (automatic transitions) and **WIKI** (built-in wiki).
- **New in every use case:** **Goal** (in the user's words) and
  **Preconditions/limits** (who, when, which status, which config switch,
  which locks, and what the code does in edge cases).
- The old "Hidden-on-small-screen inventory" is replaced by a short
  section "Mobile mode" (most hidden controls now have a mobile
  replacement).

## How to read this

- **Roles:** `guest` (every new OSM login), `full` (editor), `denied`
  (blocked). There is **no separate admin role** in the code: every full
  user can open the admin page and edit configurations. "admin" in this
  catalogue means "a full user doing admin-page work"; who does that is a
  team agreement, not a permission.
- **Steps** describe the desktop UI (≥ 992 px). **Mobile** lines say what
  differs in mobile mode (see R-MOBILE).
- **Rules R-…** below are shared hidden rules that many use cases refer
  to. They answer most "why can't I …?" questions.
- **Case IDs** (converted areas only): the normal path of a use case has
  the use case ID (`ART-02`); every refusal or exception has its own ID
  (`ART-02.E3`), every case of a shared rule too (`R-LOCK.4`). Tests name
  the case they check in square brackets in the `it()` title, e.g.
  `it("[ART-02.E3] should refuse …")`. IDs are stable: a case that no
  longer applies is removed, its number is not reused.

## Shared rules

### R-STATUS — Blog and language states
- A blog has a status: `open` (collecting), `edit` (writing, translating,
  reviewing), `closed`, `trash` (`BLOG_STATUS` in `model/blog.js`).
- Inside an `edit` blog every language has its own state, shown as
  "Review XX" / "Export XX" / "Close XX" (`Blog.getStatus`):
  1. no review yet,
  2. review started (`reviewComment<XX>` exists, at first only a
     "startreview" marker),
  3. exported (`exported<XX>`, only for languages listed in the config
     `ReviewInWP`),
  4. closed (`close<XX>`).
- Special "blogs" that are not issues: `TBC` (to be collected, links from
  Mattermost), `Future`, `Trash`. `/blog/current` opens the current edit
  blog.

### R-LOCK — Which article fields are locked (`Article.isChangeAllowed`)
Decided in `model/article.js` `Article.isChangeAllowed`, with
`Blog.isLanguageLocked` and `Blog.hasOpenCorrection` (`model/blog.js`).
The article fields fall into three groups:
- **Text** of language XX (`markdownXX`): locked when XX is closed or
  exported in the article's blog, **or** the whole blog is closed and XX
  has no open correction.
- **Main fields** (title, collection, blog, category, predecessor): locked
  when **any** language in which this article has a real text (anything
  but `no translation`) is closed or exported, **or** the blog is closed.
  This lock does not apply while **any** language of the blog has an open
  correction (BLOG-12), whatever its blog status. So one fast team that
  closed early blocks category or blog changes for everybody.
- **Never locked:** unpublish reason and reference, comments, votes.

Cases (one per state; "main" = the five main fields). The first seven are
the rows of the table test in `test/model.article.test.js`
"isChangeAllowed":

- **R-LOCK.1** — nothing closed (blog `open` or `edit`). **Result:** all
  texts and main fields editable.
- **R-LOCK.2** — language EN exported, the article has an EN text.
  **Result:** EN text locked, main fields locked, the other texts
  editable.
- **R-LOCK.3** — language EN closed, the article has an EN text.
  **Result:** as R-LOCK.2.
- **R-LOCK.4** — blog closed. **Result:** all texts and all main fields
  locked.
- **R-LOCK.5** — blog closed, DE reopened for a correction. **Result:** DE
  text editable, the other texts locked, main fields editable.
- **R-LOCK.6** — EN closed, the article has `no translation` in EN.
  **Result:** EN text locked; main fields not locked by EN (editable if no
  other language locks them).
- **R-LOCK.7** — article without a blog record: the special blogs
  `Future`, `TBC`, `Trash`, `Guest`, or a blog name that does not exist.
  **Result:** nothing locked.

UI and request cases (`test/routes.article.locks.test.js` checks
title, collection, texts and the blog select):

- **R-LOCK.8** — a text is locked (R-LOCK.2–.6). **Result:** on the article
  page the text field is read-only and its language badge has a black font
  ("black font: language closed", also for exported languages and closed
  blogs); no Translate entry, Translate button, First Draft entry or
  **(Re)Generate Calendar** for it; it does not count for **no
  translation to rest**. **Decided in:** views `article_mixin.pug`
  (`markdownWithPreview`, `articleTranslateMenu`, `mobileTranslateButtons`,
  `firstDraftMenu`, `noTranslationButton`), `mixins.pug` `languageDisplay`.
- **R-LOCK.9** — the main fields are locked (R-LOCK.2–.4). **Result:**
  **Title** and **Collection** read-only; **Blog**: only the current blog
  is selectable, every other option is disabled; **Category** and
  **Predecessor**: every option except the current one is disabled.
  **Decided in:** view `article.pug`, `mixins.pug` `blogSelector`.
- **R-LOCK.10** — a save changes a locked field anyway (an old page, a
  form in another tab, a hand-made request; also "Mark Auto Translation
  OK" and First Draft on a locked text). **Result:** 409 "`<field>` can not
  be edited. Blog is already exported." on the error page (the text says
  "exported" for closed languages and closed blogs too); nothing is saved,
  also not a comment typed before **Save**. A locked field sent with its
  unchanged value is ignored, not refused. **Decided in:** model
  `Article.setAndSave`, `Article.reviewChanges`.
- **R-LOCK.11** — the main fields are locked (R-LOCK.2–.4). **Result:**
  unpublish reason and reference are locked with them: the reference is
  read-only, the reason offers only its current value; a save anyway:
  R-LOCK.10 (409). Comments can always be written and edited, votes
  always set. **Decided in:** model `Article.isChangeAllowed`, view
  `article.pug`; `addCommentFunction`, `setVote`.

Way out of a lock: a full user reopens the language with a reason
(BLOG-12, it becomes a correction), changes the article and closes the
correction again.

### R-BLOGFIELD — What the "Blog" field offers (`views/mixins.pug` `blogSelector`)
Only full users see the field (guests: R-GUEST.7). The lists come from
`routes/layout.js` `navbarDataFor` (the same lists feed the menu bar and
the Inbox). "My first language" is the first displayed language, on phones
the phone language (`User.getWorkingLanguages`). Options appear in the
order of the cases below.

- **R-BLOGFIELD.1** — blog with status `open`. **Result:** offered, no
  suffix.
- **R-BLOGFIELD.2** — blog in `edit`, my first language has no review
  entry yet. **Result:** offered with the suffix "(Edit)". The rule only
  looks at the review entry: a language closed without one still shows the
  blog here.
- **R-BLOGFIELD.3** — blog in `edit`, review of my first language started
  and not closed. **Result:** offered with the suffix "(Review XX)", XX =
  my first language.
- **R-BLOGFIELD.4** — blog in `edit`, my first language reviewed and
  closed. **Result:** not offered.
- **R-BLOGFIELD.5** — blog `closed` (also with an open correction) or in
  `trash`. **Result:** never offered as a target.
- **R-BLOGFIELD.6** — `Future`. **Result:** always offered.
- **R-BLOGFIELD.7** — `Trash`. **Result:** offered only when the article's
  **saved** category is `--unpublished--`. A request that moves another
  article to Trash: 409 "Only unpublished articles can be moved to
  trash."; a move to Trash with no reason stored or sent: 400 "Missing
  reason for unpublishing article." (the page stops earlier at the reason
  field, ART-06). **Decided in:** view `blogSelector`, model
  `Article.setAndSave`.
- **R-BLOGFIELD.8** — `TBC`. **Result:** offered only on instances whose
  `appName` has one particular legacy value (hard-coded in
  `blogSelector`); elsewhere never.
- **R-BLOGFIELD.9** — `Guest`. **Result:** never offered as a target;
  guest submissions are moved by ART-22. An editor who opens a guest
  submission sees `Guest` as the current blog (R-BLOGFIELD.10).
- **R-BLOGFIELD.10** — the article's current blog is in none of the lists
  above (a closed blog, an edit blog where my first language is closed,
  `Guest`, `Trash` …). **Result:** added at the end and selected.
- **R-BLOGFIELD.11** — the main fields are locked (R-LOCK.9). **Result:**
  all options except the current blog are disabled.
- **R-BLOGFIELD.12** — the target blog has languages that are already
  closed or exported. **Result:** on the move the article's empty texts in
  those languages become `no translation` (#1133). **Decided in:** model
  `addNoTranslationForClosedLanguages` (`Article.setAndSave`).

### R-GUEST — What a guest may open and change
Every new OSM login is a guest (GST-01). Decided in `routes/article.js`
`requireOpenForGuest` (`Article.isOpenForGuest`), `auth.checkRole` and
model `applyGuestRules`.

- **R-GUEST.1** — the guest collected the article (`firstCollector`).
  **Result:** may open it, comment, and change what R-GUEST.5 allows.
- **R-GUEST.2** — a comment of the article mentions the guest (`@name`,
  the exact name; the longest known user name counts, so `@Foo-Bar` is no
  mention of `Foo` if there is a user `Foo-Bar`; `@all` and languages
  (`@DE`) never mean a user with that name). **Result:** as R-GUEST.1. The
  same rule decides the Inbox, the shown comments and mails.
  **Decided in:** model `mentionsUser`.
- **R-GUEST.3** — any other article. **Result:** 403 "This article is not
  allowed for guests" for the page, the comment area, adding / editing
  comments, "mark as read", saving and First Draft.
- **R-GUEST.4** — an article route for full users only (votes, tags,
  translate, readable text, feature image check, inline text save of the
  blog views, "Mark Auto Translation OK", "no translation to rest",
  `POST /article/<id>`, article lists, article search, guest review list,
  accept / deny) or `POST /tool/getEventTable`. **Result:** 403 "OSM User
  >name< has not enough access rights".
- **R-GUEST.5** — a guest saves an article they may open. **Result:** title,
  collection and the texts of configured languages are saved (R-LOCK
  applies as for everybody); any other field that would change (blog,
  category, predecessor, unpublish reason, comment state …): 403 "Guests
  can not change the `<field>` of an article.", nothing saved. Fields sent
  with their unchanged value are ignored. **Decided in:** model
  `applyGuestRules` (`GUEST_EDITABLE_FIELDS`).
- **R-GUEST.6** — a guest creates an article. **Result:** it goes to the
  special blog `Guest` with the category `-- no category yet --`, whatever
  the form sent; it waits for an editor (ART-22).
- **R-GUEST.7** — the article page for a guest. **Result:** no Blog,
  Category or Predecessor field (a waiting submission shows the notice
  "Submitted, waiting for the editors", otherwise the blog name as text),
  no votes, no "no translation to rest", no Translate menu or buttons, no
  history, no drag hint; "Submission" instead of "Collection"; First Draft
  only if `FirstDraftConfig.visibleFor` includes guests. **Decided in:**
  views `article.pug`, `article_mixin.pug`.
- **R-GUEST.8** — comments. **Result:** a guest sees only their own
  comments and those that mention them; the Inbox shows them only comments
  that mention them. **Decided in:** views `commentArea.pug`, `inbox.pug`.
- **R-GUEST.9** — blog pages, article lists, the article search
  (`/article/search`), history, user lists, admin page. **Result:** 403
  "OSM User >name< has not enough access rights". Another user's profile:
  "Not allowed for guests."
- **R-GUEST.10** — a guest searches on the collect page. **Result:** only
  titles, a link only for articles of R-GUEST.1/.2, and a state ("waiting
  for the editors", "not taken", or the blog name); the same per link after
  a search for several links. **Decided in:** view
  `collect.pug`.
- **R-GUEST.11** — a `denied` account, or not logged in. **Result:**
  denied: 403 "OSM User >name< has no access rights. Please contact …
  Team to enable your account."; not logged in: redirect to `/login`, back
  to the requested page after the login. **Decided in:** `routes/auth.js`
  `ensureAuthenticated`.
- **R-GUEST.12** — "Links used in other Post" on the article page
  (ART-11). **Result:** an article of R-GUEST.1/.2 as for editors; of any
  other article only the title and the state as in R-GUEST.10, no
  category; its link answers R-GUEST.3 (403). **Decided in:** model
  `asReferenceFor`.

### R-MOBILE — Mobile mode
- Below 992 px viewport width OSMBC renders a **mobile mode** (cookie
  `osmbc_view`, class `osmbc-mobile`); a phone browser's "desktop view"
  stays desktop.
- The menu is a **side panel from the left** (toggler at the top left);
  the panel header "OSMBC" leads home. The top bar shows the current issue
  (on blog/article pages) and a pill with the **mobile language**
  (`#mobileLangMenu`); the bar hides while scrolling down.
- On phones you work in **one language**, the mobile language, kept apart
  from the desktop language pair (USR-06).
- Desktop-only on purpose: export/download menu, admin page link and
  admin menus, "Close Blog" in the blog list, language flags, the
  second-language column of the blog views, the review card and status
  buttons of the second language, the Translate / First Draft menus
  (replaced by buttons at the text field).

### R-CONFLICT — Someone saved in between
The article form sends the old values; if a field changed in the
database meanwhile the save is refused with "Field `<field>` already
changed in DB" (409) and nothing (also no comment) is stored. A page shows
who changed it and when, the saved and the own values and what to do now
(ART-20). Reload, merge, save again. "Mark Auto Translation OK" has the same check.

---

## Overview

| ID | Goal (in the user's words) | Role | Frequency | Refusal cases |
|----|----------------------------|------|-----------|---------------|
| ART-01 | Open an article and see where it stands | full, guest | per article (very high) | 7 |
| ART-02 | Write or fix the text in my language and save it | full (guest: GST-05) | per article × language (very high) | 14 |
| ART-03 | Translate an article with a translation service | full | per article × language (very high) | 6 |
| ART-04 | Turn a link into a markdown link | full, guest | per article (high) | 3 |
| ART-05 | Move an article to another blog/category or set its position | full | per issue, several | 12 |
| ART-06 | Unpublish an article with a reason | full | per issue, a few | 6 |
| ART-07 | Mark the remaining languages as "no translation" | full | per issue, several | 7 |
| ART-08 | Comment, mention someone or a team, solve a thread | full, guest | per issue, many | 9 |
| ART-09 | Edit my own comment / mark comments as read | full, guest | weekly | 6 |
| ART-10 | Vote on an article | full | per issue, several | 5 |
| ART-11 | Check whether the link was already used | full, guest | per article | 6 |
| ART-12 | Read the linked page's text inside OSMBC | full | per article, sometimes | 3 |
| ART-13 | Insert a language flag / emoji | full, guest | per issue, a few | 2 |
| ART-14 | Get the event calendar text | full | per issue × language | 4 |
| ART-15 | Throw away my unsaved changes | full, guest | rare | 2 |
| ART-16 | See who changed what in an article | full | rare | 3 |
| ART-17 | Run the German text analysis | full, guest (DE) | rare | 1 |
| ART-18 | Let Claude write a first draft of an empty text | visibleFor (full, guest) | per article, often where enabled | 9 |
| ART-19 | Edit the lead picture article | full | per issue, once | 5 |
| ART-20 | Save although someone else changed the article | full, guest | rare | 3 |
| ART-21 | Find out why I can't change a text, the category or the blog | full, guest | per issue, some | 5 |
| ART-22 | Accept or deny a guest submission | full | weekly, many | 10 |
| ART-23 | Go through the articles of an issue one after the other | full | per issue × language, many | 3 |
| BLOG-01 | Open the current issue and see how far my language is | full | daily during an issue | – (not converted) |
| BLOG-02 | Quickly fix an article in the blog overview | full | per issue, many | – (not converted) |
| BLOG-03 | Read and edit the full text, two languages side by side | full | per issue | – (not converted) |
| BLOG-04 | Change what the blog views show / filter articles | full | weekly | – (not converted) |
| BLOG-05 | Set my language ready for review | full | per issue × language | – (not converted) |
| BLOG-06 | Do my personal review and write the review comment | full | per issue × reviewer | 5 |
| BLOG-07 | Change or delete my review comment | full | per issue, some | 7 |
| BLOG-08 | Correct texts in the Review tab / confirm a machine translation | full | per issue, many | – (not converted) |
| BLOG-09 | Close my language (or confirm it was exported) | full | per issue × language | – (not converted) |
| BLOG-10 | Export / download the issue | full | per issue × language | – (not converted) |
| BLOG-11 | Translate the whole blog in one go, see later what became of it | full (config) | per issue | 7 |
| BLOG-12 | Reopen a language, delete its reviews, copy texts from another language | full | rare | – (not converted) |
| BLOG-13 | Edit the blog details (name, dates, status, categories, team) | full | rare | – (not converted) |
| BLOG-14 | Look at the blog statistics | full | rare | – (not converted) |
| BLOG-15 | See all blogs and close a finished one | full | per issue | – (not converted) |
| BLOG-16 | Create a blog by hand | full | rare | – (not converted) |
| BLOG-17 | Sort the TBC list into blogs | full | weekly | – (not converted) |
| BLOG-18 | Find out why my language can't be closed and fix it | full | per issue, some | – (not converted) |
| COL-01 | Collect a new link for the next issue | full | weekly, many | – (not converted) |
| COL-02 | Search existing articles | full | weekly | – (not converted) |
| COL-03 | Work through my inbox | full, guest | daily | – (not converted) |
| COL-04 | Get a list of articles (my empty collections, trash, unwritten …) | full | weekly | – (not converted) |
| COL-05 | See on the start page what needs to be done | full | daily | – (not converted) |
| COL-06 | Collect a link from Mattermost (removed) | – | – | – |
| COL-07 | Collect a link with a First Draft | full, guest (config) | weekly, many where enabled | – (not converted) |
| GST-01 | Log in with my OSM account | guest, full | per device / session | – (not converted) |
| GST-02 | Submit a news link as a guest | guest | occasional | – (not converted) |
| GST-03 | See what happened to my submitted links | guest | occasional | – (not converted) |
| GST-04 | Answer a comment on my submission | guest | occasional | – (not converted) |
| GST-05 | Write or correct the text of my submission | guest | occasional | – (not converted) |
| USR-01 | Switch my language pair / language set (desktop) | full | weekly | – (not converted) |
| USR-02 | Change my profile (email, author name, public profile) | full, guest | rare | – (not converted) |
| USR-03 | Try the guest view / log out | full | rare | – (not converted) |
| USR-04 | Look at another editor's profile | full | rare | – (not converted) |
| USR-05 | Find help (Help menu, wiki, version) | full, guest | rare | – (not converted) |
| USR-06 | Choose the language I work in on my phone | full | per device, sometimes | – (not converted) |
| USR-07 | Choose which notifications I get, by mail or Mattermost | full, guest | once, then rare | 1 |
| USR-08 | Confirm my e-mail address | full, guest | once | – (not converted) |
| LINK-01 | Say whether a link that can't be checked exists | full | per issue, some | – (not converted) |
| LINK-02 | Look through all checked links / undo an answer | full | rare | – (not converted) |
| AUTO-01 | See what OSMBC will do automatically next | full | weekly | – (not converted) |
| AUTO-02 | Check the machine translations after Auto Translate | full | per issue × language | – (not converted) |
| AUTO-03 | Undo an automatic review start | full | rare | – (not converted) |
| AUTO-04 | React to "Auto Close could not close …" | full | per issue, some | – (not converted) |
| AUTO-05 | Undo an automatic language close or blog close | full | rare | – (not converted) |
| WIKI-01 | Read and search the wiki | full (config) | weekly | – (not converted) |
| WIKI-02 | Create or edit a wiki page, insert an image | full (config) | weekly, some | – (not converted) |
| WIKI-03 | See a page's history, compare, restore an old version | full (config) | rare | – (not converted) |
| WIKI-04 | Move, rename or delete a wiki page | full (config) | rare | – (not converted) |
| ADM-01 | Check the admin start page | full | weekly | – (not converted) |
| ADM-02 | Edit a configuration (categories, votes, help menu, channels …) | full | rare | – (not converted) |
| ADM-03 | Find users in the user lists | full | rare | – (not converted) |
| ADM-05 | Search the change history | full | rare | – (not converted) |
| ADM-06 | Give someone full access (or block them), handle a renamed OSM user | full | per new editor | – (not converted) |
| ADM-07 | Change the First Draft prompt | full (config) | rare | – (not converted) |

Counts: Article 22, Blog/Review 18, Collect/Inbox 7, Guest 5,
User/Profile 8, Link check 2, Automatic transitions 5, Wiki 4,
Admin/Config 6 — 77 in total (ADM-04 removed, its number not reused).
Refusal cases so far (Article only): 116 in the use cases, plus R-LOCK 11,
R-BLOGFIELD 12, R-GUEST 12.

---

## Article

Main screen: `views/article/article.pug` + `article_mixin.pug`, rendered
through `article/article_all_column.pug` (`routes/article.js`
`renderArticleId`). Client logic: `public/javascripts/article_view.js`.
Comments: `views/article/commentArea.pug`. Business rules and refusals:
`model/article.js`.

**How refusals show on the article page.** **Save** is a normal form post
(`POST /article/<id>/witholdvalues`): a refusal opens the error page
"OSMBC Error" with the message, the status and the buttons **OSMBC Home**,
**Go Back**, **logout**; OSMBC keeps no typed text, only the browser's
back button may still have it. Comments, votes, "mark as read", Translate,
readable text and the calendar are background requests: most of them show
nothing on a failure (error only in the browser console), as noted per
case.

### ART-01 — Open an article and see where it stands
- **Goal:** "I want to see what this article is about and which languages
  are still missing."
- **Role:** full; guest for articles open to them (R-GUEST.1/.2).
- **Frequency:** per article, very high — every edit, translation and
  comment starts here.
- **Preconditions/limits:** R-GUEST for guests; fields may be read-only
  (R-LOCK).
- **Steps:** edit icon (`fa-edit`) in a blog view, a title in the inbox /
  search / lists, or `#12345` in a comment (pasted OSMBC article URLs are
  turned into `#12345`) → `/article/<id>`. The page shows at the top the
  bar with the blog name (link to the blog), the position and the dates of
  the issue (ART-23), below **Blog**, **Category** with its
  description, **Predecessor**, vote buttons, above them a yellow hint "Links
  of this article are already used in N other articles" (ART-11), the language badges with the legend ("green:
  Article is ready", "light blue: Article is empty", "grey: No
  Translation", "black font: language closed"), **Title**, **Collection**,
  the link area, the card "Links to check" (LINK-01), one text field with
  live preview per shown language, comments, "Votes & Tags ...", "Links
  used in other Post", "History". Shown languages: the user's language
  list (USR-01).
- **Refused / exceptions:**
  - `ART-01.E1` — **When:** the id in the URL is not a number. **Result:**
    404 "Check Article ID in Url, it is not a number (conversion error)".
    **Decided in:** route `getArticleFromID`.
  - `ART-01.E2` — **When:** no article with this id. **Result:** 404
    "Article ID `<n>` does not exist". **Decided in:** route
    `getArticleFromID`.
  - `ART-01.E3` — **When:** a guest opens an article not open to them.
    **Result:** R-GUEST.3 (403).
  - `ART-01.E4` — **When:** denied account / not logged in. **Result:**
    R-GUEST.11.
  - `ART-01.E5` — **When:** the article is in a special blog (`Future`,
    `TBC`, `Trash`, `Guest`) or in no blog. **Result:** no
    bar and no dates; the label **Blog** links to the articles there
    (`Future`, `Trash`, no blog: article list; `Guest`: review list; `TBC`:
    its blog page; phones: the blog name itself), on phones also the title of the menu bar; nothing is
    locked (R-LOCK.7). **Decided in:** view `article.pug`, `blogUrl` in
    `routes/layout.js`.
  - `ART-01.E6` — **When:** a guest opens their waiting submission.
    **Result:** notice "Submitted, waiting for the editors" with the next
    step instead of the Blog row (R-GUEST.7). **Decided in:** view
    `article.pug` `#guestNextStep`.
  - `ART-01.E7` — **When:** a full user opens an article a guest
    collected. **Result:** badge "This article was collected by our guest
    user `<name>`."; while it is a waiting guest submission the comment
    field starts with "@`<name>` " (ART-08.E8). **Decided in:** views
    `article.pug`, `commentArea.pug`.
- **Screens and controls:** `article.pug` `#blog`, `#categoryEN`,
  `#categoryDisplay`, `#predecessorId`, `#voteButtons`,
  `+languageDisplay`, `#title`, `#collection`, `#linkArea`,
  `#linkCheckCard`, `article_all_column.pug`.
- **Mobile:** only the mobile language is shown, with **Show XX** for the
  second language of the desktop pair (ART-03). Blog, category and
  predecessor are text with a pencil (ART-05.E11).

### ART-02 — Write or fix the text of an article in my language and save it
- **Goal:** "I want to write the news text in my language and have it
  stored."
- **Role:** full (guest variant: GST-05, limits R-GUEST.5).
- **Frequency:** per article × language, the most frequent action.
- **Preconditions/limits:** text field not locked (R-LOCK); `-` or `no
  translation` = this language is not wanted (field hint "'no translation'
  or '-' to specify no translation wanted."). Warnings under the field
  while typing do not block Save: "Please shorten […]", "Please check
  links (e.g. …), some looks not to be in collection, nor be a translation
  link", "Please use a link from collection in article.", "Link … is used
  twice in markdown", "Feature image "…" must be a relative path starting
  with /".
- **Steps:** open the article (ART-01) → type into the text field of the
  language (Markdown; `^text^` = superscript; live preview below; a red
  "unsaved" badge and a coloured field show the change; a text with a
  Markdown table is shown in monospace) → **Save**
  (`#saveButton`, top right). Save also stores what is typed in the
  comment box (same request since #914: both or nothing). Only changed
  fields are sent, each with the value the page was loaded with.
- **Refused / exceptions:**
  - `ART-02.E1` — **When:** nothing changed. **Result:** **Save** and
    **last Version** disabled; the phone save bar is hidden. **Decided
    in:** client `showFormState`.
  - `ART-02.E2` — **When:** the text is locked. **Result:** field
    read-only (R-LOCK.8); a save anyway: R-LOCK.10 (409).
  - `ART-02.E3` — **When:** someone saved the same field in between.
    **Result:** 409 "Field `markdownXX` already changed in DB" (ART-20.E1).
  - `ART-02.E4` — **When:** category **Picture** and the feature image of
    a changed text is wrong. **Result:** message at the field (ART-19),
    nothing sent, typed text stays. **Decided in:** client
    `checkFeatureImageBeforeSave`.
  - `ART-02.E5` — **When:** category `--unpublished--` or blog Trash and
    no reason. **Result:** reason field marked "Choose a reason for
    unpublishing.", nothing sent (ART-06.E1).
  - `ART-02.E6` — **When:** the user leaves the page with unsaved changes.
    **Result:** the browser asks before leaving (`beforeunload`; the
    browser shows its own text). **Decided in:** client
    `unloadWindowWarning`.
  - `ART-02.E7` — **When:** the text is only `-`. **Result:** turned into
    `no translation` when the field loses focus. **Decided in:** client
    `convertMinusNoTranslation`.
  - `ART-02.E8` — **When:** a hand-made save sends a field without its
    `old_<field>` value. **Result:** 400 "No Version and no History Value
    for <`field`> given", nothing saved. **Decided in:** model
    `Article.setAndSave`.
  - `ART-02.E9` — **When:** a hand-made save sends `markdownXX` for a
    language that is not configured. **Result:** ignored (the route reads
    only configured languages). **Decided in:** route
    `postArticleWithOldValues`.
  - `ART-02.E10` — **When:** a hand-made `POST /article/<id>` (no UI uses
    it) sends a field `comment`. **Result:** 400 "comment in article
    setAndSave is unsupported". **Decided in:** model `Article.setAndSave`.
  - `ART-02.E11` — **When:** a guest's save changes a field other than
    title, collection or a text. **Result:** R-GUEST.5 (403).
  - `ART-02.E12` — **When:** a hand-made save, inline save
    (`setMarkdown/:lang`), review (`reviewChange/:lang`) or blog sync sends
    a text for a language that is not configured. **Result:** 400
    "Unknown language >XX<", nothing saved or logged. **Decided in:** model
    `Article.setAndSave`, `reviewChanges` (`checkMarkdownLanguages`).
  - `ART-02.E13` — **When:** a hand-made save (also blog sync) sends a value
    that is no text (list, number, object). **Result:** 400 "The value of
    `<field>` must be a text", nothing saved. **Decided in:** model
    `checkArticleTypes`.
  - `ART-02.E14` — **When:** a changed text is longer than allowed: title
    500 characters, collection 10,000, text per language 100,000.
    **Result:** 400 "The `<field>` is too long: …" with both numbers,
    nothing is saved and nothing cut. An older, longer text stays valid
    while it is not changed; the blog sync has no limit. **Decided in:**
    model `checkArticleLengths`.
  - `ART-02.E15` — **When:** a double click on **Save**. **Result:** saved
    once; **Save** is disabled until the next page is there, going back or
    15 seconds without an answer enable it again. **Decided in:**
    `article_view.js` `lockSave`.
- **Screens and controls:** `+cancelButton` / `+saveButton` in
  `.col-md-7.text-end.d-none.d-lg-block`, `.markdownEdit`,
  `.markdownMessage`, `#<field>_unsaved`, hidden `#addCommentOnSave`,
  `old_<field>` hidden fields; client `saveButton`, `saveWithComment`,
  `disableUnchanged`.
- **Mobile:** below 992 px the top buttons are replaced by a **save bar
  at the bottom** (`.osmbc-save-bar`: **last Version**, **Save**) that
  appears only once something changed. Hint: `beforeunload` is unreliable
  on mobile browsers.

### ART-03 — Translate an article with a translation service
- **Goal:** "I want a machine translation into my language that I only
  have to correct."
- **Role:** full.
- **Frequency:** per article × target language, very high in the
  translation phase.
- **Preconditions/limits:** services come from the profile field
  "Translation Services Used (One to One)": "Deepl Translator API"
  (`deeplPro`, needs the server's DeepL key), "DeeplTranslator Online"
  (`deepl`, opens the DeepL website in a new tab — copy the result back
  by hand), "Simple Text Copy" (`copy`). Only languages shown on the page
  (language pair / set) are offered. The menu is built when the page
  loads: to translate again, empty YY, **Save**, and use the menu on the
  reloaded page. DeepL API and copy translate the Markdown; the online
  variant takes the preview text.
- **Steps:** menu **Translate** (`#articleTranslateMenu`, only on the
  article page) → under "Use <service>:" choose "Translate XX->YY" → the
  entry is inactive and shows a spinner with "Translating …", then a check
  mark → the text appears in the
  YY field, **unsaved** → check → **Save** (ART-02).
- **Refused / exceptions:**
  - `ART-03.E1` — **When:** XX has no text, YY is not empty, or YY is
    locked (R-LOCK.8). **Result:** no entry "Translate XX->YY". **Decided
    in:** view `translationMenu` / `articleTranslateMenu`.
  - `ART-03.E2` — **When:** no service chosen in the profile. **Result:**
    the menu shows only "Configure your Translation services" (phone:
    link "Configure a translation service to translate from …").
    **Decided in:** views `translationMenu`, `mobileTranslateButtons`.
  - `ART-03.E3` — **When:** "Translate into many" ("Translate
    XX->YY,ZZ") wanted, but the config `manyTranslationEnabled` is
    `false`, the service is not in "Translation Services Used (One to
    Many)", or fewer than two target languages are empty. **Result:** no
    such entry. **Decided in:** view `translationMenu`.
  - `ART-03.E4` — **When:** DeepL API is chosen but the server has no
    DeepL key, or DeepL answers with an error. **Result:** red text above
    the YY field "Translation from XX failed: …" with the reason ("No
    license for … configured", DeepL's message, or "DeepL sent no
    translation"); the field stays as it was, the entry can be clicked
    again at once. **Decided in:** route `translateWithPlugin` (503/502),
    `model/translator.js`.
  - `ART-03.E5` — **When:** the request fails (network, 403) or the session
    has expired. **Result:** as in E4, with "the server refused or did not
    answer, please try again later." or "please reload the page, you may
    have to log in again." **Decided in:** client `requestTranslation`.
  - `ART-03.E6` — **When:** a guest. **Result:** no menu, no buttons
    (R-GUEST.7); the translate routes answer 403 (R-GUEST.4).
- **Screens and controls:** `article_mixin.pug` `translationMenu`,
  `articleTranslateMenu`; `article_view.js` `startTranslation()`.
- **Mobile:** no menu; above the empty field of the mobile language one
  button **Translate from XX** per language with text (EN first), per
  service if several. Below the field **Show XX** / **Hide XX** opens the
  second language of the desktop pair, and **Translate → XX** translates
  into it in one tap (only while the mobile language has text and XX is
  empty).

### ART-04 — Turn a link into a markdown link
- **Goal:** "I want the link in my text without typing Markdown by hand."
- **Role:** full; guest (no drag hint).
- **Frequency:** per article, high.
- **Preconditions/limits:** the links come from the **Collection** field.
- **Steps:** (a) select a word in the text field and paste a URL →
  `[word](url)`; paste without selection → `[](url)`; (b) desktop ≥ lg:
  drag a link badge from the link area into the field (hint "Drag me to a
  markdown field, or paste an URL into selected text to create an
  markdown link."); drag a language link (two-letter badge after the
  link) for a "translated page" link; (c) below lg: buttons **+ Link**
  (wraps the selected text) and **+ translated** next to each link; they
  insert into the field edited last.
- **Refused / exceptions:**
  - `ART-04.E1` — **When:** the collection holds no URL. **Result:** the
    link area is empty, no buttons. **Decided in:** client
    `onchangeCollection`.
  - `ART-04.E2` — **When:** the field edited last is read-only (R-LOCK.8)
    or hidden. **Result:** **+ Link** / **+ translated** insert into the
    first visible editable field; with none, nothing happens. **Decided
    in:** client `insertTargetField`.
  - `ART-04.E3` — **When:** the pasted text is no URL. **Result:** a
    normal paste. **Decided in:** client `pasteEvent` /
    `generateMarkdownLink2`.
- **Screens and controls:** `#linkArea` built by `onchangeCollection()`,
  `linkInsertButtons()`, `insertIntoMarkdown()`, `pasteEvent`.
- **Mobile:** one block per link: the link badge, **+ Link**,
  **+ translated** and a **⋯** menu ("Readable text", "Page content",
  "Translated page (XX)"). No drag & drop needed.

### ART-05 — Move an article to another blog/category or set its position
- **Goal:** "This news belongs into next week / into another category /
  at the top of its category."
- **Role:** full.
- **Frequency:** per issue, several.
- **Preconditions/limits:** blogs offered: R-BLOGFIELD; main fields not
  locked (R-LOCK.9). Category: the current blog's category list, shown as
  "left / right" language name; `-- no category yet --` counts as "not
  written" for review start and close (BLOG-18). **Predecessor**: "None",
  "First", or another article of the same category.
- **Steps:** article page → **Blog**, **Category** (description shown
  below; the field is red while it is `-- no category yet --`),
  **Predecessor** → **Save**.
- **Refused / exceptions:**
  - `ART-05.E1` — **When:** the wanted blog is closed, in trash, or an edit
    blog where my first language is closed. **Result:** not in the list
    (R-BLOGFIELD.4/.5).
  - `ART-05.E2` — **When:** the main fields are locked. **Result:** only
    the current blog / category / predecessor selectable (R-LOCK.9); a
    save anyway: R-LOCK.10 (409).
  - `ART-05.E3` — **When:** move to Trash. **Result:** R-BLOGFIELD.7
    (only after the article is saved as `--unpublished--`).
  - `ART-05.E4` — **When:** the target blog has closed or exported
    languages. **Result:** empty texts of those languages become `no
    translation` (R-BLOGFIELD.12).
  - `ART-05.E5` — **When:** blog and category are changed in one save.
    **Result:** the Category list stays the one of the current blog until
    the page is reloaded after the save; it is not refreshed when another
    blog is chosen. **Decided in:** view `article.pug` (list rendered once).
  - `ART-05.E6` — **When:** an editor moves a waiting guest submission
    here instead of accepting it (ART-22). **Result:** allowed; it keeps
    `-- no category yet --` until a category is chosen.
  - `ART-05.E7` — **When:** a guest. **Result:** no fields (R-GUEST.7); a
    hand-made change: R-GUEST.5 (403).
  - `ART-05.E8` — **When:** a hand-made save moves the article to a blog
    the list does not offer. **Result:** closed or trashed blog: 409 "Blog
    WNxxx is closed, articles can not be moved there."; the guest blog: 409
    "Articles can not be moved into the guest submissions."; a name that is
    no blog: 400 "Unknown blog >name<.". `Future`, `TBC` and `Trash` (ART-06)
    are accepted. An edit blog in which my first language is closed is not
    offered (R-BLOGFIELD.4) but accepted. **Decided in:** model
    `Article.setAndSave` (`checkBlogTarget`).
  - `ART-05.E9` — **When:** a hand-made save sets a category that is not
    in the blog's category list (the global list for `Future`/`TBC`).
    **Result:** 400 "Unknown category >name<.". A category no longer in the
    list stays as it is when other fields are saved. **Decided in:** model
    (`checkCategory`).
  - `ART-05.E10` — **When:** a hand-made save sets a predecessor that is
    not "None" (empty), "First" (`0`) or another article of the same blog.
    **Result:** 400 "Unknown predecessor >id<.". **Decided in:** model
    (`checkPredecessor`).
  - `ART-05.E11` — **When:** on a phone. **Result:** blog, category,
    predecessor (and the reason of an unpublished article) stand there as
    text; the pencil next to it brings back the fields until the page is
    loaded again (**Save**, **last Version**). No pencil when the main
    fields are locked. **Decided in:** `describePlacement` in
    `routes/articlePlacement.js`, view `placementFields`.
  - `ART-05.E12` — **When:** on a phone, and there is something to do in
    these fields: `-- no category yet --` or a category the blog does not
    have, no reason for unpublishing, predecessor not in the category any
    more. **Result:** the fields are shown at once. **Decided in:**
    `describePlacement`.
- **Screens and controls:** `+blogSelector`, `#categoryEN`,
  `#predecessorId`; blog lists from `routes/layout.js`.
- **Mobile:** text with a pencil first (E11, E12); then native selects,
  Save in the save bar.

### ART-06 — Unpublish an article with a reason
- **Goal:** "This news is a duplicate / too old / not relevant; it must
  not be published."
- **Role:** full.
- **Frequency:** per issue, a few.
- **Preconditions/limits:** category not locked (R-LOCK.9). Saving writes
  an automatic comment "#solved because set to --unpublished--. Reason: …"
  (plus the reference), which **solves** the comment thread. Unpublished
  articles count as missing nowhere (review start, close).
- **Steps:** category `--unpublished--` → row **Reason** appears right
  below the category → choose `old`, `duplicate`, `not relevant`, `merged
  into`, `reported earlier`; optional reference ("Reference, e.g. link to
  the other article") → **Save**. To move it out of the issue: in a
  second save choose blog **Trash**.
- **Refused / exceptions:**
  - `ART-06.E1` — **When:** no reason chosen (and none stored).
    **Result:** the field is marked "Choose a reason for unpublishing.",
    nothing sent; a hand-made save: 400 "Missing reason for unpublishing
    article.". **Decided in:** client `checkUnpublishReason`, model
    `Article.setAndSave`.
  - `ART-06.E2` — **When:** Trash wanted before the article is saved as
    unpublished. **Result:** Trash not offered; a hand-made move: 409
    (R-BLOGFIELD.7).
  - `ART-06.E3` — **When:** the category is locked. **Result:**
    `--unpublished--` can't be chosen (R-LOCK.9).
  - `ART-06.E4` — **When:** the article is already unpublished.
    **Result:** reason and reference stay changeable until the main fields
    are locked (R-LOCK.11).
  - `ART-06.E5` — **When:** a guest. **Result:** no category field; a
    hand-made change: R-GUEST.5 (403).
  - `ART-06.E6` — **When:** a hand-made save sets a reason that is not one
    of the five in the list. **Result:** 400 "Unknown reason >text<.".
    **Decided in:** model (`checkUnpublishReason`).
- **Screens and controls:** `#unpublishReasonRow`, `#unpublishReason`,
  `#unpublishReference`, `showHideUnpublishReason()`,
  `checkUnpublishReason()`. Test: `test/uc.article/uc.article.unpublish.test.js`.

### ART-07 — Mark the remaining languages as "no translation"
- **Goal:** "This news is only for some languages; the others should not
  show it as missing."
- **Role:** full.
- **Frequency:** per issue, several.
- **Preconditions/limits:** at least one language has a text (not empty,
  not only spaces, not `no translation`): write the text of the language
  the article is for first. The button sends all **active** languages; the
  server sets `no translation` in each of them that is empty (only spaces
  counts as empty), whoever clicks — the user's own language is not
  skipped (until 2026-12 the language stored as `mainLang` was).
  Alternative per language: type `-` or `no translation` and Save.
- **Steps:** below the language legend → **no translation to rest** →
  page reloads.
- **Refused / exceptions:**
  - `ART-07.E1` — **When:** no active language is both empty and
    editable. **Result:** no button. **Decided in:** view
    `noTranslationButton`.
  - `ART-07.E2` — **When:** something on the page is unsaved. **Result:**
    the button is invisible, no hint why (save first). **Decided in:**
    client `showFormState`.
  - `ART-07.E3` — dropped 2026-12-14 (was: own language set too when the
    user record has no `mainLang`; the main-language exception is gone,
    see ART-07.E8). Number not to be reused.
  - `ART-07.E4` — **When:** an active language is empty **and** locked
    (e.g. a closed blog with a correction in another language). **Result:**
    409 R-LOCK.10 for that language, nothing saved. **Decided in:** model
    `setNoTranslationForEmpty` → `setAndSave`. Seen in the code, not
    covered by a test.
  - `ART-07.E5` — **When:** someone wrote a text in an empty language
    after the page was loaded. **Result:** that text is kept. **Decided
    in:** model (works on the article as stored).
  - `ART-07.E6` — **When:** a hand-made request with a bad language list.
    **Result:** 400 "Language list is not valid JSON" / "Language list
    expected" / "Unknown language >XX<". **Decided in:** route
    `postArticleNoTranslation`, model `checkLanguageList`.
  - `ART-07.E7` — **When:** a guest. **Result:** no button; 403
    (R-GUEST.4).
  - `ART-07.E8` — **When:** no language has a text yet. **Result:** no
    button; a hand-made request gets 400 "No language has a text yet.
    Write the text of the language the article is for first.", nothing
    saved. Else the article would count as written in every language and
    vanish from the issue unnoticed. **Decided in:** model
    `hasWrittenText` / `setNoTranslationForEmpty`, view
    `noTranslationButton`.
- **Screens and controls:** `+noTranslationButton`, `#noTranslationForm`
  → `POST /article/:id/notranslation`.

### ART-08 — Comment, mention, solve
- **Goal:** "I want to ask the author or another team something, or tell
  that it's done."
- **Role:** full, guest (R-GUEST.1/.2).
- **Frequency:** per issue, many — main channel between teams.
- **Preconditions/limits:** `@name` mentions a user, `@DE` a language
  team, `@all` everybody; the name must match exactly and end there.
  Every new comment sets the thread to **open**, unless it contains
  `#solved`; `#open` reopens explicitly. Writing a comment marks all
  earlier comments as read for the writer. Comments are not locked
  (R-LOCK.11).
- **Steps:** comment box below the texts (placeholder explains `@LANG`,
  `#solved`, `#open`, `@OSMUser`) → **Add Comment**, or **Mark as solved**
  (appends ` #solved`). The heading "Comments (open|solved)" has a reload
  button ("Reload comments"). Comments older than a day show date and
  time (tooltip: exact time). A comment typed before **Save** of the
  article is stored with the article (ART-02).
- **Refused / exceptions:**
  - `ART-08.E1` — **When:** the comment field is empty. **Result:** the
    buttons do nothing; a hand-made request: 400 "Empty Comment Added".
    **Decided in:** client (`data-field`), model `addCommentFunction`.
  - `ART-08.E2` — **When:** the request fails (refused, network).
    **Result:** nothing visible; the text stays in the field, the comment
    list is not redrawn; error only in the console. **Decided in:** client
    `submitAndRedraw`.
  - `ART-08.E3` — **When:** a guest on an article not open to them.
    **Result:** R-GUEST.3 (403).
  - `ART-08.E4` — **When:** a guest reads the comments. **Result:** only
    their own and those mentioning them (R-GUEST.8).
  - `ART-08.E5` — **When:** the thread is solved. **Result:** **Solve
    Comment** is not shown. **Decided in:** view `commentArea.pug`.
  - `ART-08.E6` — **When:** the mention does not match a name exactly
    (`@derFredX`, `@DEx`). **Result:** no mention, nobody notified.
    **Decided in:** `util.mentions`.
  - `ART-08.E7` — **When:** a comment typed before a **Save** that is
    refused. **Result:** the comment is not stored either (#914).
  - `ART-08.E8` — **When:** an editor opens a waiting guest submission.
    **Result:** the field starts with "@`<guest>` "; **Save** with only that
    text stores no comment, **Add Comment** stores it as a comment.
    **Decided in:** view `commentArea.pug` (`data-prefill`), client
    `saveWithComment`.
  - `ART-08.E9` — **When:** the comment has more than 20,000 characters, or
    a hand-made request sends none or a list. **Result:** 400, nothing
    stored (shown as in ART-08.E2; with **Save** as an error page). The
    same when a comment is edited. **Decided in:** model
    `checkCommentText`.
- **Screens and controls:** `commentArea.pug` `form#AddComment`,
  `data-submit`, `data-redraw`.
- **Mobile:** growing comment field, tap-sized buttons.

### ART-09 — Edit my own comment / mark comments as read
- **Goal:** "I want to fix my typo" / "I have read this, stop showing it
  in my inbox."
- **Role:** full, guest (R-GUEST.1/.2).
- **Frequency:** weekly.
- **Preconditions/limits:** there is no delete. "Mark as read" marks this
  comment **and all before it** as read for me. Editing changes the thread
  status only if the new text contains `#solved` / `#open`.
- **Steps:** pencil button ("Edit comment") next to my comment → text
  field → **Update** / **Cancel**. Envelope button ("Mark as read") at the
  end of an unread comment.
- **Refused / exceptions:**
  - `ART-09.E1` — **When:** someone else's comment. **Result:** no pencil;
    a hand-made request: 409 "Only the writer is allowed to change a
    comment". **Decided in:** view `commentArea.pug`, model
    `editComment`.
  - `ART-09.E2` — **When:** the edited text is empty. **Result:**
    **Update** does nothing; a hand-made request: 400 "Empty Comment
    Added". **Decided in:** client, model `editComment`.
  - `ART-09.E3` — **When:** a hand-made request with a comment number that
    does not exist. **Result:** 400 "There is no comment with this
    number.". **Decided in:** model `editComment`.
  - `ART-09.E4` — **When:** a hand-made "mark as read" with an index that
    is no whole number or below -1. **Result:** 400 "Comment index must be
    a number from -1 on."; an index past the last comment marks all as
    read. **Decided in:** model `markCommentRead`. Marking is a `POST`
    (button on the article page and in the Inbox); a link (GET) changes
    nothing.
  - `ART-09.E5` — **When:** the request fails. **Result:** nothing visible
    (console only). **Decided in:** client `submitAndRedraw` /
    `callAndRedraw`.
  - `ART-09.E6` — **When:** a guest on an article not open to them.
    **Result:** R-GUEST.3 (403).
- **Screens and controls:** `commentArea.pug` `#EditComment<i>`,
  `#EditCommentForm`, `markCommentRead`; inbox `inbox.pug`.

### ART-10 — Vote on an article
- **Goal:** "I want to show that I like / doubt this news."
- **Role:** full.
- **Frequency:** per issue, several.
- **Preconditions/limits:** the votes are configured in the config `votes`
  (name, icon, `displayAtTop`, `displayInGuestList`, description). Votes are not locked
  (R-LOCK.11). A vote is a `POST`; a link (GET) changes nothing.
- **Steps:** vote buttons at the top (`displayAtTop`) or in the table
  "Votes & Tags ..." at the bottom (with voters and description) → click
  toggles my vote. In the blog views the vote labels (chosen in the view
  options, BLOG-04) toggle too, and so do those in the list of guest
  submissions (`displayInGuestList`, ART-22).
- **Refused / exceptions:**
  - `ART-10.E1` — **When:** a guest. **Result:** no vote buttons; 403
    (R-GUEST.4).
  - `ART-10.E2` — **When:** a hand-made action other than
    `setVote`/`unsetVote`. **Result:** 400 "`<action>` is unknown".
    **Decided in:** route `doAction`.
  - `ART-10.E3` — **When:** the vote label of a vote name that is not
    configured is requested. **Result:** 404. **Decided in:** route
    `renderArticleIdVotesBlog`.
  - `ART-10.E4` — **When:** the request fails. **Result:** nothing visible,
    the button is not redrawn (console only). **Decided in:** client
    `callAndRedraw`.
  - `ART-10.E5` — **When:** a hand-made vote with a name that is not in
    the config `votes`. **Result:** 400 "Unknown vote >name<.", nothing
    stored. **Decided in:** model `setVote`/`unsetVote` (`checkVoteName`).
- **Screens and controls:** `voteButtons.pug`, `voteButtonsList.pug`,
  `mixins.pug` `voteButton`, `voteLabel`.

### ART-11 — Check whether the link was already used
- **Goal:** "I don't want to publish the same news twice."
- **Role:** full; guests see the hint and the table too.
- **Frequency:** per article.
- **Preconditions/limits:** the check runs when the page loads, over the
  links of collection and texts.
- **Steps:** yellow hint above the form: "Links of this article are
  already used in **N other articles**" (an article sharing several links
  counts once; no hint without a hit) → the link jumps to "Links used in
  other Post" at the end of the page (link, article, category, blog); link badges marked "#(Check for
  duplicate)"; links already used are highlighted in the preview.
- **Refused / exceptions:**
  - `ART-11.E1` — **When:** category **Upcoming Events** or **Releases**.
    **Result:** no check, no hint. **Decided in:** model
    `calculateUsedLinks`.
  - `ART-11.E2` — **When:** the link is listed in the config
    `ignoreforsearch` ("Not a Duplicate Link"), compared as in COL-01: the
    whole link, without http/https and a slash at the end. **Result:** not
    counted. **Decided in:** `generalLinkFilter` (`model/generalLinks.js`).
  - `ART-11.E3` — **When:** the other article is in Trash or unpublished.
    **Result:** not counted.
  - `ART-11.E4` — **When:** a link was used in many articles. **Result:**
    the table lists the first five per link, below them "And N further
    articles." **Decided in:** view
    `article.pug` `#doublettes`.
  - `ART-11.E5` — **When:** anybody opens the page. **Result:** the page
    gets only id, title, category and blog of the other articles, never
    their texts, collection, votes or comments. **Decided in:** model
    `findReferencesFor`.
  - `ART-11.E6` — **When:** a guest. **Result:** R-GUEST.12.
- **Screens and controls:** `+duplicateWarning`, `#doublettes`
  (`table-responsive`).

### ART-12 — Read the linked page's text inside OSMBC
- **Goal:** "I want to read the source without leaving OSMBC."
- **Role:** full.
- **Frequency:** per article, sometimes.
- **Preconditions/limits:** the server fetches the page (10 s timeout,
  private addresses blocked).
- **Steps:** desktop: one of the two text icons before a link (readable
  text / page content) → shown in the row **Text** below; click again to
  hide. Phone: **⋯** → "Readable text" / "Page content".
- **Variants:**
  - `ART-12.1` — the page is not written in UTF-8 (e.g. windows-1252,
    Shift_JIS). **Result:** letters like "ü" are right, if the page names
    its charset in the header or in a `<meta>` tag. Holds for every linked
    page: also the title when collecting (COL-01) and First Draft
    (ART-18). **Decided in:** `findCharset` (`util/externalPage.js`).
- **Refused / exceptions:**
  - `ART-12.E1` — **When:** the page can't be loaded (timeout, blocked
    address, error status). **Result:** the error text is shown in the row
    **Text**. **Decided in:** route `getExternalText` (answers errors as
    text with status 200).
  - `ART-12.E2` — **When:** the page has no readable article. **Result:**
    "Readability Failed for `<link>`" in the row **Text**.
  - `ART-12.E3` — **When:** a guest (the icons are shown to guests too).
    **Result:** nothing happens (403, R-GUEST.4; the page ignores the
    error). **Decided in:** client `clickAndLoadLinktext`.
- **Screens and controls:** `clickAndLoadLinktext`, `#linkTextPlainRow`,
  `GET /article/readability`.

### ART-13 — Insert a language flag / emoji
- **Goal:** "I want the small flag that marks a link in another language."
- **Role:** full, guest.
- **Frequency:** per issue, a few.
- **Preconditions/limits:** flags come from the config `languageflags`
  ("Language Indicator Icons"). Emoji shortcuts from the same config render
  in the preview.
- **Steps:** click a flag below the texts → copied to the clipboard
  ("… flag is copied to clipboard"), paste into the text; or drag it in
  ("Click to copy to clipboard, or use drag and drop.").
- **Refused / exceptions:**
  - `ART-13.E1` — **When:** mobile mode. **Result:** the flag row is
    hidden. **Decided in:** view `article_all_column.pug`.
  - `ART-13.E2` — **When:** the browser can't copy. **Result:** alert
    "Copy not supported, use your mobile to copy and press enter".
    **Decided in:** client `clip`.
- **Screens and controls:** `#languageFlags`, `myclick`,
  `ondragstartflag`.

### ART-14 — Get the event calendar text
- **Goal:** "I want the upcoming events table without typing it."
- **Role:** full.
- **Frequency:** per issue × language.
- **Preconditions/limits:** the article in category **Upcoming Events**;
  the field placeholder says "Calendar will be generated from OSMCAL when
  starting review." Starting the review of a language (BLOG-05 or AUTO)
  fills the text automatically if it is empty or 10 characters or shorter
  (author `OSMCAL`; places that could not be found become a comment).
  Event filter and translations come from the configs `eventsfilter` and
  `calendartranslation`.
- **Rules:**
  - `ART-14.1` — The flag of an event is the emoji built from the ISO code
    of its country, as Nominatim delivers it (`de` → 🇩🇪); no configuration
    is needed. Without a known place there is no flag. Calendars generated
    earlier keep the flags they were saved with. **Decided in:**
    `util/countryFlag.js`.
  - `ART-14.2` — `eventsfilter` leaves out the events of excluded countries,
    or shows only those of included ones; upper or lower case makes no
    difference. Events without a known place are always shown. **Decided
    in:** `isCountryFiltered` (`model/osmcalLoader.js`).
- **Steps:** **(Re)Generate Calendar** below the field → the field shows
  "Data will be recieved ..." → text filled from osmcal → **Save**.
- **Refused / exceptions:**
  - `ART-14.E1` — **When:** other category, or the field is locked.
    **Result:** no button. **Decided in:** view `articleMarkdown`.
  - `ART-14.E2` — **When:** the request fails (osmcal not reachable,
    refused). **Result:** the field keeps "Data will be recieved ...", the
    button stays hidden; error only in the console; **last Version**
    brings the text back. **Decided in:** client `getEventTable`.
  - `ART-14.E3` — **When:** places of some events could not be looked up.
    **Result:** a warning below the field, not in the text. **Decided
    in:** route `getEventTable` (header `X-OSMBC-Calendar-Hint`), client
    `showCalendarHint`.
  - `ART-14.E4` — **When:** a guest on such an article. **Result:** the
    button is shown, the request is refused (403, R-GUEST.4) → as E2.
- **Screens and controls:** `articleMarkdown` mixin, `getEventTable()` →
  `POST /tool/getEventTable` (full).
- **Mobile:** hint: the generated table is wide.

### ART-15 — Throw away my unsaved changes
- **Goal:** "I messed up, give me the saved version back."
- **Role:** full, guest.
- **Frequency:** rare.
- **Preconditions/limits:** only unsaved changes; saved changes are
  undone by editing again (history: ART-16).
- **Steps:** **last Version** (`#cancelButton`; phone: in the save bar)
  → reload.
- **Refused / exceptions:**
  - `ART-15.E1` — **When:** nothing changed. **Result:** button disabled
    (phone: no save bar). **Decided in:** client `showFormState`.
  - `ART-15.E2` — **When:** the text came from First Draft. **Result:** it
    is already saved; **last Version** keeps it (ART-18).
- **Screens and controls:** `+cancelButton`, `#cancelButtonBar`.

### ART-16 — See who changed what in an article
- **Goal:** "Who wrote this, and what did the text look like before?"
- **Role:** full.
- **Frequency:** rare.
- **Preconditions/limits:** translation services and automatic actions
  appear as users (`deeplPro API Call`, `Copy User`, `ClaudeAI`,
  `OSMCAL`).
- **Steps:** table **History** at the bottom (user, what, change with
  inserted/removed text, when); info icon → single change `/changes/<id>`.
- **Refused / exceptions:**
  - `ART-16.E1` — **When:** comments. **Result:** not in this table.
    **Decided in:** route `renderArticleId` (query excludes `comment%`).
  - `ART-16.E2` — **When:** screen below 576 px. **Result:** link
    **[changes]** instead → `/changes/log?table=article&oid=<id>`
    (ADM-05). **Decided in:** view `article.pug`.
  - `ART-16.E3` — **When:** a guest. **Result:** no history (R-GUEST.7);
    `/changes/…` 403 (R-GUEST.9).
  - `ART-16.E4` — **When:** the old or new text contains HTML (e.g. typed by
    a guest). **Result:** shown as text, never run. **Decided in:** model
    `htmlDiffText`.
- **Screens and controls:** `article.pug` History table.

### ART-17 — Run the German text analysis
- **Goal:** "Ich möchte meinen deutschen Text auf Lesbarkeit prüfen."
- **Role:** full, guest (DE text only).
- **Frequency:** rare.
- **Preconditions/limits:** sends the current preview text to an external
  site in the same tab (save first).
- **Steps:** link **WORTLIGA Analyse (Aufruf einer externen Seite)** below
  the DE field.
- **Refused / exceptions:**
  - `ART-17.E1` — **When:** the DE text was empty when the page loaded.
    **Result:** no link. **Decided in:** view `articleTextanalyse`.

### ART-18 — Let Claude write a first draft of an empty text
- **Goal:** "I want a first text from the linked page that I only have to
  polish."
- **Role:** users in `FirstDraftConfig.visibleFor` (a list of OSM names,
  or `full` = all full users, `guest` = full users and guests); nobody if
  not set.
- **Frequency:** per article where enabled.
- **Preconditions/limits:** an API key is configured; the collection
  contains a URL (one entry per URL); offered for **empty**, not locked,
  shown languages. The draft is **saved at once** as user `ClaudeAI`
  (history shows Claude's text vs. your edits); discarding = delete the
  text + Save. Full users' drafts get the current issue as context.
  A linked page in another charset than UTF-8: ART-12.1.
- **Steps:** menu **First Draft** (first line "with <configured model>")
  → "XX -> <url>" → spinner → check mark, text in the field (saved),
  badge "Draft by <model>" at the language. The history names the model
  at `ClaudeAI` ("ClaudeAI (claude-sonnet-5-5)", change field `model`);
  the log gets one line with model, tokens, cost and time.
- **Refused / exceptions:**
  - `ART-18.E1` — **When:** user not in `visibleFor`, no API key, or no URL
    in the collection. **Result:** no menu / buttons; a hand-made request
    from a user not in `visibleFor`: 403 "First Draft is not enabled for
    `<name>`". **Decided in:** route `renderArticleId`,
    `postArticleFirstDraft`.
  - `ART-18.E2` — **When:** the field already has typed text. **Result:**
    confirmation "Markdown XX is not empty, replace it?"; cancel = nothing
    happens. **Decided in:** client `firstDraft`.
  - `ART-18.E3` — **When:** a hand-made request for a URL that is not in
    the collection. **Result:** 400 "The url is not in the collection of
    the article". **Decided in:** model `draftIntoArticle`.
  - `ART-18.E4` — **When:** a hand-made request for an unknown language.
    **Result:** 400 "Unknown language >XX<".
  - `ART-18.E5` — **When:** the text is locked. **Result:** no entry
    (R-LOCK.8); a request anyway: 409 (R-LOCK.10).
  - `ART-18.E6` — **When:** someone saved the field after the page was
    loaded. **Result:** 409 "Field `markdownXX` already changed in DB".
  - `ART-18.E7` — **When:** the page can't be read or Claude gives no
    usable answer. **Result:** 502 with "Could not extract text from
    `<url>`", "Claude declined to summarise `<url>`", "Claude returned no
    text for `<url>`", "Claude's answer for `<url>` was cut off" or the
    loading error; also "No Anthropic API key configured".
  - All errors: red cross at the entry, the message in its tooltip; the
    entries of that language can be clicked again. The log gets one line
    "FirstDraft failed: …" with article, language, server of the link,
    status and message. **Decided in:** route `sendDraftError`, client
    `firstDraft`.
  - `ART-18.E8` — **When:** a guest in `visibleFor`. **Result:** works on
    articles open to them (R-GUEST.1/.2), without the issue as context.
    **Decided in:** model `issueContext`.
  - `ART-18.E9` — **When:** a hand-made request for a language whose text
    is not empty in the database. **Result:** 409 "Markdown XX is not
    empty, a draft only fills an empty text.", Claude is not asked.
    **Decided in:** model `firstDraft.draftIntoArticle`.
  - `ART-18.E10` — **When:** the configured model declines and the API
    lets another model write the draft (server-side fallback).
    **Result:** badge, history and log name the model that answered; the
    log line adds "(configured <model>)". **Decided in:** model
    `firstDraft.createDraft` (`response.model`).
- **Screens and controls:** `firstDraftMenu`, `.firstDraftItem`,
  `article_view.js` `firstDraft()` → `POST /article/:id/firstdraft/:lang`.
- **Mobile:** buttons **First Draft <url>** above the empty field.

### ART-19 — Edit the lead picture article
- **Goal:** "I want this week's lead picture with caption and licence."
- **Role:** full.
- **Frequency:** per issue, once.
- **Preconditions/limits:** category **Picture**. On Save each changed
  language text (every text, if the category just became Picture) is
  checked: the feature image must be a **relative path starting with
  `/`** that exists under the configured "Feature Image Base URL". An
  empty text is not checked. Caption footnote links like
  `[[1](#wn851_12345)]` must point to a published article of this issue,
  else the language can't be closed (BLOG-18).
- **Steps:** as ART-02 in the Picture article.
- **Refused / exceptions:**
  - `ART-19.E1` — **When:** no image in the text. **Result:** at the field:
    "Picture article needs a feature image ![...](/...)", nothing sent.
  - `ART-19.E2` — **When:** the image path is not relative. **Result:** at
    the field: "Feature image "`<link>`" must be a relative path starting
    with /".
  - `ART-19.E3` — **When:** the image does not exist. **Result:** at the
    field: "Feature image `<url>` does not exist (`<status>`)".
  - `ART-19.E4` — **When:** the check request itself fails. **Result:**
    nothing saved, nothing shown (console only). **Decided in:** client
    `checkFeatureImageBeforeSave`.
  - `ART-19.E5` — **When:** the save reaches the server with a bad image
    (no client check, e.g. a guest's save or a hand-made request).
    **Result:** 400 "`<LANG>`: `<message>`" on the error page. **Decided
    in:** model `checkFeatureImageChanges` (route
    `postArticleWithOldValues`).
- **Screens and controls:** `checkFeatureImageBeforeSave()`,
  `POST /article/checkfeatureimage`, `util/featureImage.js`,
  `util/anchorCheck.js`.

### ART-20 — Save although someone else changed the article
- **Goal:** "OSMBC says the field was already changed — how do I keep my
  text?"
- **Role:** full, guest.
- **Frequency:** rare.
- **Preconditions/limits:** R-CONFLICT. Only fields changed in this save
  are compared with the database; changes of others in other fields stay.
- **Steps:** on the conflict page **Copy** your text → **Open article** →
  add what is missing → **Save**.
  - `ART-20.1` — I changed the field myself (other tab, inline editor): the
    page says so; if the saved text is the right one there is nothing to do.
  - `ART-20.2` — the saved values are the same as mine and nothing else was
    left unsaved: the page says that there is nothing to do.
- **Refused / exceptions:**
  - `ART-20.E1` — **When:** a field I changed was saved by someone else
    since I loaded the page. **Result:** 409, page "The DE text was changed
    in the meantime": who and when, for every changed field the saved and my
    value, my other unsaved values and my comment, each with **Copy**;
    nothing saved, also no comment. The inline editor shows the conflict at
    the text (BLOG-02), the API gets the message "Field `<field>` already
    changed in DB".
    **Decided in:** model `Article.setAndSave` (`checkOldValues`),
    `model/articleConflict.js`, view `article/conflict.pug`.
  - `ART-20.E2` — **When:** a hand-made `POST /article/<id>` with an old
    `version`. **Result:** 409 "Version Number Differs" with the hint
    "Note on version conflicts". No page uses this route.
    **Decided in:** model `Article.setAndSave`.
  - `ART-20.E3` — **When:** "Mark Auto Translation OK" on a text changed in
    between (BLOG-08). **Result:** 409, the same page with the saved text:
    a person edited or confirmed it (already counts as checked) or it was
    translated again (check the new text); **Back to the blog** loads it
    fresh. **Decided in:** model `reviewChanges`,
    `model/articleConflict.js`.

### ART-21 — Find out why I can't change a text, the category or the blog
- **Goal:** "The field is grey / the select offers nothing — why?"
- **Role:** full, guest.
- **Frequency:** per issue, some (late teams, fast teams).
- **Preconditions/limits:** the page shows no reason for a lock; the
  reasons are the shared rules.
- **Steps:** look at the language badges (black font = text locked) and
  the blog header (BLOG-01: closed, exported, corrections); ask the team
  of the closed language, or reopen it for a correction yourself
  (BLOG-12), change, close again.
- **Refused / exceptions:** (each points to the rule case that decides it)
  - `ART-21.E1` — **When:** the text field is read-only. **Result:** the
    language is closed or exported, or the blog is closed (R-LOCK.2–.6,
    R-LOCK.8).
  - `ART-21.E2` — **When:** title, collection, blog, category, predecessor
    can't be changed. **Result:** another language with text is closed or
    exported, or the blog is closed (R-LOCK.2–.4, R-LOCK.9).
  - `ART-21.E3` — **When:** the wanted blog is missing in the list.
    **Result:** R-BLOGFIELD.4/.5/.7/.8/.9.
  - `ART-21.E4` — **When:** a guest misses blog, category, Translate,
    votes. **Result:** R-GUEST.5/.7.
  - `ART-21.E5` — **When:** the save ends on an error page. **Result:**
    R-LOCK.10 (locked) or ART-20.E1 (changed in between).

### ART-22 — Accept or deny a guest submission (new)
- **Goal:** "A guest sent a link; I want to put it into an issue, or tell
  the guest why not."
- **Role:** full.
- **Frequency:** weekly, many — every guest submission waits here.
- **Preconditions/limits:** the article is in the blog `Guest` and not
  unpublished (`Article.isOpenGuestSubmission`). The menu entry **Guest
  Articles** (with the number) appears only while submissions wait.
  Questions to the guest: comment on the article with `@name` (ART-08.E8);
  the submission stays in the list until accepted or denied.
- **Steps:** menu **Guest Articles** → `/article/guest`: one card per
  submission (title link, "Submitted by `<name>`", collection with links,
  texts; next to the name the votes with `displayInGuestList`, a click
  votes as in ART-10 and only shows an opinion) → either choose the issue (open blogs and blogs in edit, "(Edit)")
  and the category → **Accept** (moves it there); or choose a reason
  (default `not relevant`), write the comment for the guest → **Deny**
  (unpublished with that reason, stays in `Guest`, comment "@`<guest>`
  `<text>`" plus the automatic unpublish comment).
- **Refused / exceptions:**
  - `ART-22.E1` — **When:** no submission waits. **Result:** no menu
    entry; the page says "No guest submissions waiting.". **Decided in:**
    views `layout.pug` `guestSubmissionMenu`, `guestSubmissions.pug`.
  - `ART-22.E2` — **When:** no blog is open or in edit. **Result:**
    **Accept** disabled.
  - `ART-22.E3` — **When:** the chosen issue doesn't have the chosen
    category (the category list is the one of the first listed blog), or
    the category is `--unpublished--` / `-- no category yet --`.
    **Result:** 400 "Choose a category of `<blog>`." on the error page.
    **Decided in:** model `acceptGuestSubmission`.
  - `ART-22.E4` — **When:** the blog is not open or in edit (closed in the
    meantime, unknown). **Result:** 400 "Blog `<name>` is not open for new
    articles.".
  - `ART-22.E5` — **When:** Deny with an empty comment. **Result:** the
    browser asks for the field (`required`); a hand-made request: 400
    "Tell the guest why the submission is denied.". **Decided in:** view,
    model `denyGuestSubmission`.
  - `ART-22.E6` — **When:** a hand-made Deny with a reason not in the
    list. **Result:** 400 "Unknown reason `<reason>`.".
  - `ART-22.E7` — **When:** another editor accepted or denied it first.
    **Result:** 409 "This article is no open guest submission (any
    more).". **Decided in:** model `#checkGuestReview`.
  - `ART-22.E8` — **When:** the chosen issue has closed or exported
    languages. **Result:** empty texts there become `no translation`
    (R-BLOGFIELD.12).
  - `ART-22.E9` — **When:** a guest. **Result:** page and actions 403
    (R-GUEST.4).
  - `ART-22.E10` — **When:** no vote of the config `votes` has
    `displayInGuestList`. **Result:** the cards show no votes. **Decided
    in:** route `renderGuestSubmissions`.
- **Screens and controls:** `views/guestSubmissions.pug`
  `.osmbc-guest-submission`, `form.osmbc-accept-guest`,
  `form.osmbc-deny-guest`, `.osmbc-vote-label`; routes `renderGuestSubmissions`,
  `postAcceptGuestSubmission`, `postDenyGuestSubmission`. Test:
  `test/uc.article/uc.guestSubmissions.test.js`.
- **Mobile:** the selects and buttons wrap (`flex-wrap`); hint: long
  collections and texts make each card tall.

### ART-23 — Go through the articles of an issue one after the other (new)
- **Goal:** "I translate the issue article by article and don't want to go
  back to the list after each one."
- **Role:** full.
- **Frequency:** per issue × language, many.
- **Preconditions/limits:** the article is in an issue. The order is the
  one of the blog overview: categories of the blog, in a category by
  predecessor and title, articles in an unknown category last. All
  articles count, also unpublished ones and those with `no translation`;
  the filters of the blog views don't apply.
- **Steps:** open an article (ART-01) → at the top of the page **Next ›**
  or **‹ Previous**; between them the position ("WN857: 3 of 12"). The
  blog name there leads back to the blog; next to it (phones: below) the
  dates of the issue.
- **Refused / exceptions:**
  - `ART-23.E1` — **When:** the first / last article of the issue.
    **Result:** **‹ Previous** / **Next ›** is shown but inactive.
    **Decided in:** view mixin `articleNavigationButton`.
  - `ART-23.E2` — **When:** the article is in a special blog (`Future`,
    `TBC`, `Trash`, `Guest`), or a guest opens it. **Result:** no
    buttons. **Decided in:** model `findArticleNavigation`, route
    `renderArticleId`.
  - `ART-23.E3` — **When:** something is unsaved. **Result:** the browser
    asks before leaving, as for every link on the page (not reliable on
    phones). **Decided in:** client `unloadWindowWarning`.
- **Screens and controls:** `article_mixin.pug` `+articleNavigationBar`:
  `#previousArticle`, `#articlePosition`, `#articleBlog`,
  `#nextArticle`, `#articleBlogDate`.
- **Mobile:** the same buttons at the top of the page.

---

## Blog / Review

Screens: `views/blog/blogheader.pug` (progress, status buttons, review
cards, tabs, export, link card) with `blog_overview.pug`,
`blog_full.pug`, `blog_review.pug`; client script and status buttons in
`blog_mixin.pug`; `blog_edit.pug` for "[Manage WNxxx]". Routes
`routes/blog.js` (all `full` only). Model `model/blog.js`.

### BLOG-01 — Open the current issue and see how far my language is
- **Goal:** "How much is still to do in my language this week?"
- **Role:** full.
- **Frequency:** daily during an issue.
- **Preconditions/limits:** the menu bar shows the first two blogs of:
  blogs in review for my first language, edit blogs, open blogs
  (R-BLOGFIELD lists; a blog where my first language is closed is not in
  the menu). Badges in the menu: not-written count for my first and
  second language.
- **Steps:** blog entry in the menu bar, the start page table (COL-05),
  or `/blog/current` → `/blog/<name>`. Header: language badge with the
  unsolved comments count "N(*)", progress bar (written / machine
  translated / not written / no translation), name and status ("Review
  XX", "Close XX" …), status button (BLOG-05/09), review card (BLOG-06),
  the yellow box "Auto Close could not close …" if due (AUTO-04), tabs,
  link card (LINK-01). At the bottom: **[changes]**, **[Statistic]**,
  **[Manage WNxxx]**.
- **Mobile:** only the mobile language (progress, button, review card);
  the second language is desktop only.

### BLOG-02 — Quickly fix an article in the blog overview
- **Goal:** "I want to fix a text without opening every article."
- **Role:** full.
- **Frequency:** per issue, many.
- **Preconditions/limits:** edits the first language of the view (mobile:
  the mobile language) only. Locked languages are refused by the server
  (R-LOCK) and show "not saved – please reload the page". Category
  Picture runs the feature image check.
- **Steps:** tab **Overview** → click an article title → inline editor
  opens → type → **Save** (closes) or **Cancel** (back to the saved
  text); leaving the field also saves (desktop habit). While the text
  differs from the saved one, a red "unsaved" badge and a coloured field
  show it (gone after undoing the change or **Cancel**; white space at the
  start or end is no change, the server trims it). Status badge
  "saving …" → "saved". While the article has no text, the button reads
  **Open Editor** and opens the article page. Saves run in the background
  (no reload).
- **Conflict** (R-CONFLICT), the own text stays in the field:
  - the stored text is the one just sent, or an earlier one of this editor
    whose answer got lost (bad connection): saved without a question.
  - I changed the text myself meanwhile (other tab, article page): the
    editor says when and shows the stored text; **Save my text** or **Load
    saved text**.
  - somebody else changed it: name, time and the stored text; **Copy my
    text, load saved text**, then add what is missing. No overwriting.
  - **Cancel** shows the stored text.
- **Back** in the browser loads the blog view again if an article was saved
  since, unless it holds unsaved text.
- **Screens and controls:** `displayOverviewRow`, `+inlineEditorButtons`,
  `saveInlineEditor()` → `POST /article/:id/setMarkdown/:lang`;
  `inline_conflict.js`.
- **Mobile:** an open button at the end of each row; after Save/Cancel the
  article scrolls to the top with a short flash; "Back to top" button.

### BLOG-03 — Read and edit the full text, two languages side by side
- **Goal:** "I want to compare my translation with the source."
- **Role:** full.
- **Frequency:** per issue.
- **Preconditions/limits:** right column = second language of the pair;
  **desktop only** (on phones one language). Same inline editor and
  locks as BLOG-02; **Mark Auto Translation OK** as in BLOG-08.
- **Steps:** tab **Full** → click a text (left or right) → edit → **Save**
  / **Cancel**.

### BLOG-04 — Change what the blog views show / filter articles
- **Goal:** "Show me only what I still have to write."
- **Role:** full.
- **Frequency:** weekly (stored per user and view).
- **Preconditions/limits:** options per view (Overview, Full, Review,
  TBC, Inbox). Filters: "hide written articles", "hide newer left
  texts", "hide own collections", "hide other collections",
  "hide articles without open comments" (Overview/Full). Active filters show a
  yellow box with a close button at the top.
- **Steps:** filter icon tab (desktop) or scroll to **Options** → tick an
  option → page reloads. Overview, Full and Review have a "Symbol Legend" (comment symbols in the colours of the list, unread envelope) and "Filter
  Explanation" below.
- **Refusals:** only these five views, an option name that is not
  reserved and a text as value are accepted; anything else (never sent by
  the page) is refused with 400 and nothing is stored.
- **Screens and controls:** `userConfigOption` → `POST /setuserconfig`.

### BLOG-05 — Set my language ready for review
- **Goal:** "My team is done writing; the review can start."
- **Role:** full.
- **Frequency:** per issue × language.
- **Preconditions/limits:** button only while the blog status is **not
  `open`**, the language has **no review entry yet** and is not closed.
  No check that everything is written (Auto Review Start checks, AUTO-03).
  Starting fills the calendar article (ART-14) and notifies the language
  channel / subscribers (USR-07).
- **Steps:** blog header → **Set WNxxx(XX) ready for review** → "wait
  ..." → reload; the review card shows "(enabled by <user> …)".
- **Screens and controls:** `blogReviewButtons` `#readyreview`
  (`data-lang-status="startreview"`).

### BLOG-06 — Do my personal review and write the review comment
- **Goal:** "I want to proofread my language and say what I did."
- **Role:** full.
- **Frequency:** per issue × reviewer × language.
- **Preconditions/limits:**
  - The review card appears only once the review is started (BLOG-05).
  - Nothing is possible in the card after the language is closed.
  - Several people can review the same language at the same time; Auto
    Close counts **distinct reviewers with a comment** (default 2).
  - **Review** stays disabled until text is typed. The texts
    `startreview` and `reviewing...` are reserved (refused).
- **Steps:** review card "Review XX" → **Start Personal Review** → the
  card shows "<user> is reviewing since …" → read and correct (BLOG-08) →
  type into "Please type your review here" → **Review**, or **Stop
  review** (ends without a comment). Links **[changes]** in the card show
  the language's text changes since the review start (per reviewer: their
  changes).
- **Variants:**
  - `BLOG-06.1` — **When:** I wrote the same review comment at least twice
    in this language in the last 12 months (all blogs; upper/lower case and
    a final "." or "!" make no difference). **Result:** the list "Your
    frequent comments …" above the text field offers it, most frequent
    first, at most 10. Choosing one puts it into the field (on a new line
    after text already there) and enables **Review**; nothing is sent yet.
    Nobody sees texts of others there; without such texts there is no
    list. **Decided in:** `Blog.isPersonalReviewRunning`,
    `findFrequentReviewComments` (`model/blog.js`), `frequentComments`
    (`model/blogReview.js`).
- **Refusals and exceptions:**
  - `BLOG-06.E1` — **When:** the comment is `startreview` or `reviewing...`.
    **Result:** 400 "Review comment >…< is reserved", nothing saved.
    **Decided in:** `checkReviewComment` (`model/blogReview.js`).
  - `BLOG-06.E2` — **When:** the comment is empty. **Result:** **Review** is
    disabled; a hand-made request: 400 "Empty review comment". **Decided
    in:** client (`data-review-text`), model `Blog.addReviewComment`.
  - `BLOG-06.E3` — **When:** the language was closed after the page was
    loaded. **Result:** 409 "Language XX is closed, …", nothing saved.
    **Decided in:** `checkReviewComment`.
  - `BLOG-06.E4` — **When:** a hand-made request with an unknown language.
    **Result:** 400, nothing saved. **Decided in:** model `_changeReview`.
- **Screens and controls:** `reviewBlog` mixin, `action` values
  `startpersonalreview` / `stoppersonalreview` / `comment` →
  `POST /blog/:id/setReviewComment`.
- **Mobile:** the card of the mobile language only; Review at the right
  under the thumb.

### BLOG-07 — Change or delete my review comment
- **Goal:** "I want to add something to my review comment."
- **Role:** full.
- **Frequency:** per issue, some.
- **Preconditions/limits:** only my own comment, only while the language
  is not closed.
- **Steps:** pencil ("Edit review comment") next to my comment → edit →
  **Change**. Mails and channel messages say "review comment changed", the
  history shows old and new text.
- **Variants:**
  - `BLOG-07.1` — an empty text deletes the comment (hint in the empty
    field). It no longer counts as a review for Auto Close; mails and
    channel messages say "deleted", the history keeps the old text
    (ADM-05.1).
- **Refusals and exceptions** (nothing is saved, logged or sent):
  - `BLOG-07.E1` — **When:** someone else's comment. **Result:** no pencil;
    a hand-made request: 403.
  - `BLOG-07.E2` — **When:** the language was closed after the page was
    loaded. **Result:** 409 "Language XX is closed, …".
  - `BLOG-07.E3` — **When:** the new text is `startreview` or
    `reviewing...`. **Result:** 400 "Review comment >…< is reserved".
  - `BLOG-07.E4` — **When:** a hand-made request with a number that is no
    comment, or that of a marker (review started, review running).
    **Result:** 400 "There is no review comment with this number.".
  - `BLOG-07.E5` — **When:** the comment has no longer the text my page
    shows (changed elsewhere, or the numbers moved because an entry was
    deleted). **Result:** 409 "The review comments were changed in the
    meantime. Please reload the page.".
  - `BLOG-07.E6` — **When:** a hand-made request with an unknown language.
    **Result:** 400.
- **Decided in:** `checkReviewComment`, `checkOwnReviewComment`
  (`model/blogReview.js`), `Blog.editReviewComment`.

### BLOG-08 — Correct texts in the Review tab / confirm a machine translation
- **Goal:** "I want to read the issue as it will be published and fix
  mistakes on the spot."
- **Role:** full.
- **Frequency:** per issue, many.
- **Preconditions/limits:**
  - Articles with `no translation` are not shown.
  - A click on a text opens the editor; **links in the text do not
    navigate** (open them from the article page or with the browser's
    context menu).
  - **Mark Auto Translation OK** appears only while the last author of the
    text is the DeepL API user; it confirms the text unchanged (refused
    with 409 if the text changed meanwhile, R-CONFLICT), after that it
    counts as human-checked. It confirms only the saved text: while the
    text in the editor is changed the button is disabled (Save or Cancel
    first). Saving an edit also removes the marker and the button.
  - Locks as BLOG-02.
- **Steps:** tab **Review** → click a text → edit → **Save** / **Cancel**;
  or **Mark Auto Translation OK**.
- **Screens and controls:** `blog_review.pug` `#reviewTranslation<id><XX>`
  → `POST /article/:id/reviewChange/:lang`.

### BLOG-09 — Close my language (or confirm it was exported)
- **Goal:** "My language is reviewed and published; lock it."
- **Role:** full.
- **Frequency:** per issue × language.
- **Preconditions/limits:**
  - The Close button exists only once the review is started (BLOG-05) and
    the language is not closed.
  - For languages in the config `ReviewInWP` the button is first **Did
    Export (XX)** ("Mark WNxxx (XX) as exported?"); after that a red box
    "Blog is exported, please do the last Review in WordPress" and the
    Close button. Exporting already locks the texts (R-LOCK).
  - Close is **blocked** while articles are not written or caption
    anchors are broken: the button is disabled and lists "Close is
    blocked: …" (BLOG-18); the server checks again and answers with an
    alert.
  - No minimum number of reviews for the button (only Auto Close needs
    them).
  - Closing locks the language texts and — if the article has text in
    this language — title/category/blog for everyone (R-LOCK); new or
    moved articles get `no translation` in it.
- **Steps:** blog header → **Close WNxxx(XX)** → confirm "Close WNxxx
  (XX)?" → reload, status "Close XX". Also in [Manage WNxxx]
  (BLOG-12). Can happen automatically (Auto Close, AUTO-04).
- **Screens and controls:** `blogReviewButtons` `#closebutton`,
  `#didexport`, `#closeblocked`.

### BLOG-10 — Export / download the issue
- **Goal:** "I need the finished issue as HTML/Markdown for publishing."
- **Role:** full.
- **Frequency:** per issue × language.
- **Preconditions/limits:** **desktop only**. Profiles come from the
  config `ExportProfiles`. "Export all languages" appears only once at
  least one language is closed and contains only closed languages. A
  warning triangle marks languages with unwritten articles.
- **Steps:** download dropdown → "Export by language" (per profile; with
  more than three languages each profile opens a language list) / "Export
  all languages" / "Download the matching headers."; or the preview tabs
  per language (`/blog/<name>/preview?lang=XX`, **Edit** goes back).

### BLOG-11 — Translate the whole blog in one go
- **Goal:** "Fill every empty text in a language with a machine
  translation."
- **Role:** full, only if the config `blogTranslationVisibleFor` is
  `full` or lists the user.
- **Frequency:** per issue (the main languages also by Auto Translate,
  AUTO-02).
- **Preconditions/limits:** the same dialog on phones and desktop. It
  offers every translation between active languages, independent of the
  languages of the menu bar; the admin configuration `blogtranslation` can
  limit that and says which source language comes first.
  Only services that work for a whole blog: DeepL API and copy. Never
  replaces a text; skips **Upcoming Events**, `--unpublished--`, articles
  without a text in the source and sources with `no translation`.
- **Steps:** menu **Translate Blog** → **Translate from** (a language with a
  running or failed translation is marked and chosen first) → the row of the
  target language shows "12 to translate" →
  **Translate** → "Translating … 3 of 12" → "Last: 12 translated · service ·
  user · time". The server does the work, the page can be left. Further rows
  can be started meanwhile, they show "Waiting"; one blog is translated into
  one language after the other. **Close** reloads the page if texts were
  written.
- **Variants:**
  - `BLOG-11.1` — look up later what became of a translation: the state of a
    running one and the result of the last run of every pair (service, user,
    time, failures) stay visible for everybody who may use the dialog, also
    after closing the page and for runs of Auto Translate.
  - `BLOG-11.2` — the team limits the offered translations and their order
    with the admin configuration `blogtranslation` (ADM-02); without it every
    translation between active languages is offered.
- **Refusals and exceptions:**
  - `BLOG-11.E1` — **When:** the config does not name me. **Result:** no
    menu entry; a hand-made request for the state: 403.
  - `BLOG-11.E2` — **When:** the target language is closed or exported, or
    the blog is closed. **Result:** no row, but the note "Not offered,
    closed or exported: XX"; closed after the page was loaded: "Not started:
    XX can not be edited" (409); closed while the run waited: "Last:
    Stopped: XX can not be edited".
  - `BLOG-11.E3` — **When:** some articles can not be translated.
    **Result:** the others are; "Last: 9 translated, 3 failed", **What
    failed** lists articles and reasons, the menu entry shows a warning sign
    until the next run without a failure. If the service failed, the article
    also gets the comment "Problem with translation".
  - `BLOG-11.E4` — **When:** a hand-made request with an unknown language,
    twice the same one, or a service that does not work here. **Result:**
    400. Without a usable service in my profile the dialog has no buttons
    and links to the profile.
  - `BLOG-11.E5` — **When:** the server is restarted during a run.
    **Result:** after two minutes "Last: Interrupted by a restart of the
    server"; it can be started again. If only my page has no connection:
    "No connection to the server. …", the run goes on.
  - `BLOG-11.E6` — **When:** someone else works on the blog during the run.
    **Result:** only a change of the target text counts: a text an editor
    wrote meanwhile stays, other changes (title, comments) disturb nothing.
  - `BLOG-11.E7` — **When:** somebody else (or Auto Translate) has already
    started the pair. **Result:** the open dialog shows it within a few
    seconds: "Translating … 3 of 12" or "Waiting", below "Started: service ·
    user · time", no button. A click that comes before that starts nothing
    (409), the row then shows the run.
- **Decided in:** `model/translationRules.js`, `model/blogTranslate.js`,
  `model/translationRuns.js`, `Blog.translateAllArticles`, client
  `blog_translate.js`, view `blog/blog_translate.pug`.

### BLOG-12 — Reopen a language, delete its reviews, copy texts from another language
- **Goal:** "We closed too early" / "start the review again" / "fill BR
  from PT".
- **Role:** full.
- **Frequency:** rare.
- **Preconditions/limits:** one button per language row, column
  "Special":
  - **Reopen** — when the language is closed. Resets the export state;
    a review that was only started is dropped, real review comments stay.
    No confirmation.
  - **Delete Review** (red) — when not closed and a review exists; removes all
    review entries ("Delete all reviews of WNxxx (XX)?"). Auto Review
    Start may start it again (AUTO-03).
  - **Copy From XX** / **Set empty articles to no translation** — only
    when not closed, no review yet, and the config
    `copyLanguageFromAnother` names a source for this language. Fills
    only **empty** texts; refused if the target is closed/exported or the
    blog closed. No confirmation.
- **Steps:** **[Manage WNxxx]** → table (Language, Status, Review
  Start by, Review Start Time, Review, Download, Action, Special) →
  button. "Action" holds the normal status buttons (BLOG-05/09).
- **Screens and controls:** `blog_edit.pug` view mode.
- **Mobile:** one block per language instead of the table: status in words,
  Download, who started and wrote reviews, the "Special" button on the
  left, the "Action" button on the right; no scrolling sideways.

### BLOG-13 — Edit the blog details
- **Goal:** "Fix the dates, status, categories or the team line of an
  issue."
- **Role:** full.
- **Frequency:** rare.
- **Preconditions/limits:** status must be `open`, `edit`, `closed` or
  `trash`. Categories as YAML (order = heading order). Team (XX)
  overrides the automatic team line. Setting status `closed` locks the
  whole blog (R-LOCK); setting it back to `edit` undoes Auto Blog Close.
- **Steps:** [Manage WNxxx] → **Edit** → Name, Period (two text
  fields), Status, Categories, Team (XX) → **OK** / **Cancel**. **View WNxxx**
  (next to **Edit**) opens the blog page (BLOG-01), e.g. after a reopen
  for a correction (BLOG-12); the button "List of all articles" is gone
  (2026-12-14).
- **Refusals and exceptions** (only for changed values, old names and dates
  stay valid; nothing is saved). **Decided in:** model `checkBlogFields`,
  `checkNameIsFree`.
  - `BLOG-13.E1` — **When:** the name has other characters than letters,
    digits, spaces and `- _ . ( )`, starts with `IN` or has more than 100
    characters. **Result:** 400.
  - `BLOG-13.E2` — **When:** start or end is no date (`2026-01-31`,
    `2026-01-31T00:00:00.000Z`). **Result:** 400.
  - `BLOG-13.E3` — **When:** another blog or a special blog (Trash, Guest …)
    has the name. **Result:** 409.
  - `BLOG-13.E4` — **When:** a hand-made request sends a team line or the
    picture text as something else than a text. **Result:** 400, nothing
    saved. **Decided in:** model `checkBlogFields`.

### BLOG-14 — Look at the blog statistics
- **Goal:** "Who worked on this issue?"
- **Role:** full.
- **Frequency:** rare.
- **Preconditions/limits:** counts come from the change log: a user is listed for a language with at least 3 collection changes, 2 text changes or 1 review entry. Desktop and phone alike.
- **Steps:** **[Statistic]** → counts per user and field; a number links
  to the list of those articles.
- **Mobile:** hint: rotated-header matrix.

### BLOG-15 — See all blogs and close a finished one
- **Goal:** "Which issues are still open, and close the old one."
- **Role:** full.
- **Frequency:** per issue (Auto Blog Close can do it, AUTO-05).
- **Preconditions/limits:** **Close Blog** (desktop only, column
  "service") sets the status `closed` **without confirmation and without
  checking the languages**; it locks every language (R-LOCK). Undo:
  BLOG-13.
- **Steps:** start page "(more)" or `/blog/list?status=…` → table with a
  badge set per language (missing / machine translated / total,
  "(+3d)" = days to close) → **Close Blog**. Links "(open) (edit)
  (closed) (trash)" filter.
- **Variants:**
  - `BLOG-15.1` — more than 50 blogs: newest first, 50 per page,
    **« Previous** / **Next »** above and below the table keep the filter;
    after **Close Blog** the same page is shown. A page number that is too
    high shows the last page, an invalid one the first. **Decided in:**
    `renderBlogList` (`routes/blog.js`), `pagingFor` (`routes/listPaging.js`).
  - `BLOG-15.2` — blogs with status `help` appear only with `?status=help`.
- **Mobile:** only the mobile language column, no Close; pages as on the
  desktop.

### BLOG-16 — Create a blog by hand
- **Goal:** "There is no blog to collect into."
- **Role:** full.
- **Frequency:** rare (Auto Edit creates the next blog, AUTO-01).
- **Preconditions/limits:** the menus are on admin pages and on user pages (desktop only). The new blog is named after the newest `WN…` blog plus one, its period follows that blog's end date, status `open`, and it gets the empty articles of the config `newArticles`. Every click creates one more blog; with Auto Edit on this is rarely needed. Only the button creates a blog, a link to `/blog/create` does nothing (Q-SEC-03).
- **Steps:** admin page menu **Tools → Create Blog**, or on a user page
  **UserLists → Create Blog** (desktop) → page "Create Blog Page" →
  **Create Blog** → blog list of open blogs. The page text still says a
  blog is created "every tuesday" (outdated; the time is set by the
  admins).

### BLOG-17 — Sort the TBC list into blogs
- **Goal:** "Links waiting in TBC should go into the right issue."
- **Role:** full.
- **Frequency:** weekly.
- **Preconditions/limits:** the menu entry **TBC** appears only when TBC
  holds articles not written in my first language; with no own TBC
  articles it is hidden below 576 px. Fallback: **Search → TBC**.
- **Steps:** **TBC** → list with collectors → edit icon → set blog and
  category (ART-05) → **Save**. Option "hide other collections".

### BLOG-18 — Find out why my language can't be closed and fix it (new)
- **Goal:** "The Close button is grey — what is missing?"
- **Role:** full.
- **Frequency:** per issue, some.
- **Preconditions/limits:** problems (`Blog._getCloseProblems`):
  - "N articles are not written yet. Write a text or "no translation", or
    give it a category." — counts articles without text and not `no
    translation`, and articles in `-- no category yet --`; unpublished
    articles don't count;
  - broken caption anchors (`#wn<issue>_<id>` pointing to a missing,
    unpublished or other-issue article).
- **Steps:** read the list under the button → status table / article
  list "unwritten" (COL-04) → fix → reload → **Close**.

---

## Collect / Inbox

### COL-01 — Collect a new link for the next issue
- **Goal:** "I found news; I want it in the next issue."
- **Role:** full (guest: GST-02).
- **Frequency:** weekly, many per editor.
- **Preconditions/limits:**
  - **Search** is enabled from 2 characters. **Enter** searches,
    **Shift+Enter** makes a new line.
  - **Several links** (or one link with notes in further lines) are searched
    link by link, each different link once. A list shows per link: "new",
    "N article(s)" with the titles (the first 5, "N more" shows all), or
    "not checked". Below it the found articles as usual, one that several
    links find only once; it also counts once in the hint.
  - "not checked" = the link is in the admin configuration "Not a Duplicate
    Link" (`ignoreforsearch`), compared without http/https and a slash at
    the end; it stays in the collection. A search for one link or for words
    does not look at that configuration.
    **Decided in:** `searchForCollect` (`model/collectSearch.js`).
  - The collection starts with the pasted text, unchanged. With several
    links the title (and a First Draft, COL-07) is made from the first one.
  - For a URL OSMBC fetches the page title as title; if that fails the
    title is "Something is wrong with url" and the collection gets
    "Please Review URL: …". A page without a title leaves the title empty.
    A page in another charset than UTF-8: ART-12.1.
  - Up to 15 hits are shown ("Show all" for more); a hint above the title
    says "The search found N article(s) above. Please check that this is
    not a duplicate." and the title is then **not** focused.
  - **OK** is enabled from 6 characters of title.
  - Blog field: R-BLOGFIELD (default: the first open blog).
- **Steps:** menu **Collect** → paste link(s) or words → **Search** → check
  the hits (tap a row for the texts) → "Create Article": Blog, Category
  (description shown), Title, Collection → at the end of the form **OK**
  (left of it **Cancel**) → the new article opens (ART-02).
- **Screens and controls:** `collect.pug`, `GET /article/searchandcreate`,
  `POST /article/create`. Tests: `test/collect/uc.collect*.test.js`.
- **Mobile:** category names in the mobile language; Search next to the
  field.

### COL-02 — Search existing articles
- **Goal:** "Did we have this before? Where is that article?"
- **Role:** full.
- **Frequency:** weekly.
- **Preconditions/limits:** full users only (guests search only through Submit Link, GST-02). Full-text search over the articles (all blogs, newest blog first); no create form here. Several links are searched one by one as in COL-01.
- **Steps:** **Search → Search** → same page without the create form.
- **Variants:**
  - `COL-02.1` — more than 50 found articles: 50 per page, **« Previous** /
    **Next »** above and below the table. (COL-01 keeps "Show all".)
    **Decided in:** `searchArticlePage` (`model/collectSearch.js`).

### COL-03 — Work through my inbox
- **Goal:** "Show me the comments that are meant for me or my team."
- **Role:** full, guest.
- **Frequency:** daily.
- **Preconditions/limits:**
  - Only articles in **open** and **edit** blogs from the menu lists
    (R-BLOGFIELD — not closed blogs, not an edit blog where my first
    language is closed, not Future/TBC/Trash).
  - Exception: a **closed** blog with a language reopened for a
    correction: direct `@me` mentions, mentions of one of my languages
    only while that language is in correction, `@all` only while one of
    my languages is.
    **Decided in:** `Blog.correctionMentionsFor`, `routes/layout.js`.
  - **Solved** threads never appear.
  - My languages = all languages of my desktop language list (or of the
    active language set), in its order — not the phone language. Until
    2026-12 only the first and second language counted. The page names
    them above the indirect mentions.
  - Per article one list: a direct `@me` anywhere in the thread wins over
    a language mention; then the first of my languages (in list order)
    that the thread mentions, then `@all` (own group).
  - Only unread comments (after my last "read" mark), unless "show read
    messages".
  - Guests: only direct mentions, only comments mentioning them.
  - Menu badges: unread direct mentions, and (full) one badge for the
    unread mentions of all my languages and `@all`.
- **Steps:** **Inbox** → "Inbox Direct Mention:" / "Inbox Indirect
  Mention:" per blog → envelope marks a comment read (page reloads) →
  title opens the article (ART-08).
- **Mobile:** no icon column; an open button in the card header.

### COL-04 — Get a list of articles
- **Goal:** "Show me all articles still missing in my language / my empty
  collections / the trash."
- **Role:** full.
- **Frequency:** weekly.
- **Preconditions/limits:** "My Empty Collections" = articles I collected
  that have no text in my first language (phone: phone language), not in closed blogs (see "Could
  not classify" at the end).
- **Steps:** **Search** menu → "My Empty Collections", "Trash", "TBC",
  "Future", "No Blog"; or a badge in the start page table (unwritten /
  written in a language) → `articlelist.pug`.
- **Variants:**
  - `COL-04.1` — more than 50 articles: 50 per page by title (Trash: newest
    first), **« Previous** / **Next »** above and below the table.
  - `COL-04.2` — list behind a badge: the number of articles on all pages is
    the number on the badge. **Decided in:** `findListPage`
    (`routes/article.js`) with `Article.textStatus`.

### COL-05 — See on the start page what needs to be done
- **Goal:** "What is going on, what should I do now?"
- **Role:** full.
- **Frequency:** daily.
- **Preconditions/limits:** guests get their own start page (GST-03). Rows = active languages (used in open/edit blogs, plus your own); badge links to article lists for full users. "Next Automatic Action" only if automatic transitions are on and something is planned.
- **Steps:** `/` → "Blogs to work on (more)": table languages × blogs
  (open blogs: pending/auto/written; edit blogs: closed check mark, review
  count, not written, auto, written; badges link to article lists),
  "Badge legend", "Current Users", "Editors Today", "Guest Visitors
  Today", "Welcome to the team", **Next Automatic Action** (AUTO-01),
  "Admin View — click here", and (≥ lg) "Last Changes (more)".
- **Mobile:** the legend opens on tap, the row of the mobile language is
  the tall one; no admin link, no last changes.

### COL-06 — Collect a link from Mattermost (removed)
- Removed, also the collect addresses of the API (bookmarklet and other
  programs; they answer 404, `Q-SEC-04.4`). Collect the link in OSMBC
  (COL-01), also on the phone.

### COL-07 — Collect a link with a First Draft (new)
- **Goal:** "When I collect, give me a draft text right away."
- **Role:** as ART-18 (`FirstDraftConfig.visibleFor`).
- **Frequency:** weekly, many where enabled.
- **Preconditions/limits:** only when the search text is a URL. Language:
  my first language (phone: phone language). New link: the draft starts
  at once; link already found: only on **First Draft (XX)**. Claude may
  also replace the page title and the category, unless you changed them.
  **Save with draft** needs a title and a draft; **Save link only** saves
  without (the draft is still in the history as `ClaudeAI`, removed).
- **Steps:** COL-01 → "Draft XX" area: "<configured model> is writing a
  first draft …" → "Draft by <model that answered>" → edit the draft
  (preview below) → below it **Cancel** / **Save link only** / **Save with
  draft**.
- **Refused / exceptions:**
  - `COL-07.E1` — **When:** the page can't be read or Claude gives no
    usable answer. **Result:** 502, red text "First Draft failed: …" with
    the message; one log line as in ART-18. **Decided in:** route
    `sendDraftError`.

---

## Guest

New OSM logins become guests (`routes/auth.js`, author name
`anonymous`). See R-GUEST.

### GST-01 — Log in with my OSM account
- **Goal:** "I want to use OSMBC with my OpenStreetMap account."
- **Role:** guest, full.
- **Frequency:** per device / session.
- **Preconditions/limits:** a `denied` account gets "OSM User >…< has no
  access rights. Please contact … Team to enable your account." A changed
  OSM display name creates a **new guest account** (ADM-06). Instances
  may also offer "Login with local password" (test setups).
- **Steps:** `/login` → **Login with OpenStreetMap OAuth 2.0** → OSM asks
  for permission → back to the page that was asked for, else the start
  page.
- **Refusals and exceptions:**
  - `GST-01.E1` — **When:** the answer from OSM does not belong to a login
    this browser has started (foreign link, a second login started
    meanwhile, more than an hour passed). **Result:** login page, a login
    that exists stays; just click again. **Decided in:** `routes/auth.js`
    (`state` of the OAuth strategy).
  - `GST-01.E2` — **When:** the address asked for before the login would
    lead to another server. **Result:** start page. **Decided in:**
    `returnPath` (`routes/redirectBack.js`).
  - `GST-01.E3` — **When:** the login ended before a **Save**. **Result:**
    login page, then the start page; nothing is saved. **Decided in:**
    `returnPath`.

### GST-02 — Submit a news link as a guest
- **Goal:** "I want to suggest a news item for the weekly."
- **Role:** guest.
- **Frequency:** occasional.
- **Preconditions/limits:** blog field: open blogs and Future only.
  Hint: "Search for your link first: maybe it was already submitted."
  Several links are checked one by one as in COL-01; the guest sees the
  found articles per link, as in R-GUEST.10 (no table with texts).
- **Steps:** menu **Submit Link** → as COL-01 ("Submission" instead of
  "Collection") → **OK**. Below the field stands the hint of the admin
  configuration `guestcollecthint` in the guest's main language, else in
  English; no hint if it is empty.

### GST-03 — See what happened to my submitted links
- **Goal:** "Was my link used, or why not?"
- **Role:** guest.
- **Frequency:** occasional.
- **Steps:** start page / **My Articles** → "Your Articles" (blog,
  category, title, unpublish reason and reference) → open one; right:
  "Current Production Status" table.
- **Preconditions/limits:** the blog names in the status table are links,
  but blog pages are full-only (403).

### GST-04 — Answer a comment on my submission
- **Goal:** "An editor asked me something; I want to answer."
- **Role:** guest.
- **Frequency:** occasional (triggered by mail or inbox badge).
- **Preconditions/limits:** only on articles open to me (R-GUEST); I see
  only my own comments and those mentioning me.
- **Steps:** Inbox or mail link → article → comment box → **Add Comment**.

### GST-05 — Write or correct the text of my submission (new)
- **Goal:** "I want to improve the text of the news I sent."
- **Role:** guest.
- **Frequency:** occasional.
- **Preconditions/limits:** only own submissions (or where mentioned);
  blog field read-only; locks as R-LOCK; no translate (full-only), no
  votes, no "no translation to rest", no history. Changes by guests can
  notify editors ("Text Changes by Guests", USR-07).
- **Steps:** as ART-02 → **Save**.

---

## User / Profile

Screens: `views/user.pug` (full), `views/user_guest.pug` (guest),
`views/mixins.pug` `langMenu`. Routes `routes/users.js`,
`routes/index.js`.

### USR-01 — Switch my language pair / language set (desktop)
- **Goal:** "I work in German and English today."
- **Role:** full (guests: USR-01.2).
- **Frequency:** weekly.
- **Preconditions/limits:** desktop only (phones: USR-06). The **displayed
  languages** are the user's list, one language menu each. They are not
  the **main language** of the profile (USR-02), which only sets personal
  defaults and need not be displayed. Pages show two language menus, the
  article page one per displayed language and one to add another ("--"),
  the admin pages and the profile only the first. A user who never chose
  one sees the main language (else EN).
  Language sets are saved lists: "Save languages as set"
  stores the current list (and translation services) under a name;
  choosing a set in the first language menu makes its languages the
  user's list (columns, review state and inbox
  follow); the set equal to the current list is marked, shown next to the
  menus and can be deleted ("Delete set …"). The fixed set "All active
  languages" (always in the menu, not deletable) is for editors who look
  over the whole issue: it adds every language with a written text in an
  open issue or one in edit to the list, after the own languages (first
  and second language stay); marked and shown next to the menus while
  none is missing. Refused with a message: no
  name (400), unknown set (404), a set without a known language (400),
  "All active languages" while no language has a text (400),
  an unknown action (400). Changing a language afterwards just leaves the
  set unmarked.
- **Steps:** coloured language menus at the right of the menu bar →
  choose. A language that is already displayed **changes places** with the
  one in this menu (DE, EN → EN in the first menu → EN, DE). **none** (from
  the second menu on) removes the language, the next ones move up.
- **Variants:**
  - `USR-01.1` — the main language of the profile is not active (nobody
    writes in it yet). **Result:** the menus offer it anyway, so a new
    language can start; it is not displayed by itself. **Decided in:**
    model `User.getSelectableLanguages`.
  - `USR-01.2` — a guest. **Result:** one language on every device: the
    main language of the profile (without one: what was chosen earlier,
    else EN). No language menu; a button at the top right shows the
    language and leads to the profile field "Language", where it is
    changed. **Decided in:** model `User._languageList`, view mixin
    `guestLanguage`.
- **Refusals and exceptions** (the list stays as it is, the message is
  shown):
  - `USR-01.E1` — **When:** a language that is not configured. **Result:**
    400 "Unknown language >XX<". **Decided in:** model
    `User.setLanguageAt`.
  - `USR-01.E2` — **When:** a position without a language menu (page open
    while the list was shortened elsewhere). **Result:** 400 "Unknown
    position in the language list". **Decided in:** model
    `User.setLanguageAt`, `User.removeLanguageAt`.
  - `USR-01.E3` — **When:** a hand-made request of a guest (language menus,
    language sets, phone language). **Result:** 403. **Decided in:**
    `routes/index.js`.

### USR-02 — Change my profile
- **Goal:** "I want my e-mail, my name in the issue and my public page
  right."
- **Role:** full, guest (guest form: OSMUser, EMail, Language only).
- **Frequency:** rare.
- **Preconditions/limits:**
  - **OSMUser** can't be changed once the account has logged in.
  - **EMail**: only the user may change it once logged in; a new address
    must be confirmed (USR-08); a space deletes it.
  - **Author for Blog**: Markdown, `anonymous` hides you in the author
    list.
  - **Public Profile** (Yes/No, then "Public Markdown"): only the user
    himself may change it; saving writes a public page.
  - **Access** is shown to full users on every profile (ADM-06).
  - **Language** is the main language: date formats, always offered in the
    language menus (USR-01.1); guests write their texts in it (USR-01.2).
- **Steps:** avatar (menu bar; in the side panel with your name) →
  "Edit OSMBC User …" → fields → **Save**. Below: heatmap (≥ md),
  history.
- **Refusals and exceptions:**
  - `USR-02.E1` — **When:** a hand-made request changes **Language** to one
    that is not configured. **Result:** 400, nothing saved; an old value
    stays and does not block saving other fields. **Decided in:** model
    `User.setAndSave`.
  - `USR-02.E2` — **When:** a profile that does not exist is saved.
    **Result:** 404. **Decided in:** route `postUserId`.
  - `USR-02.E3` — **When:** a hand-made request sends a value of a wrong
    type (a field twice, a text instead of a list). **Result:** 400, nothing
    saved. **Decided in:** model `User.setAndSave`.
- **Mobile:** explanations next to fields are hidden below md.

### USR-03 — Try the guest view / log out
- **Goal:** "What does a guest see?" / "Log me out."
- **Role:** full.
- **Frequency:** rare.
- **Steps:** own profile → **Switch to guest mode temporarily** (badge "User is
  testing guest mode"; back with **[Switch back to full]** on the guest
  profile) / **logout user**.
- **Preconditions/limits:** logout only on the own profile page. Both
  switches are in the history of the user. **Decided in:** model
  `User.startGuestMode` / `endGuestMode`.
- **Refusals and exceptions:**
  - `USR-03.E1` — **When:** someone else saved the user's profile (it always
    sends **Access**) during the guest mode. **Result:** the guest mode is
    over, the user stays what was saved; switching back answers 403, an
    editor has to give full access again (ADM-06). **Decided in:** model
    `User.setAndSave`.
  - `USR-03.E2` — **When:** OSMBC does not know the user's OpenStreetMap
    user id. **Result:** 400 as ADM-06.E1, nothing changes.

### USR-04 — Look at another editor's profile
- **Goal:** "Who is this editor?"
- **Role:** full.
- **Frequency:** rare.
- **Preconditions/limits:** full users only; guests get "Not allowed for guests." for any profile but their own. Fields of another user can be changed by a full user except e-mail (once logged in), name (once logged in) and Public Profile.
- **Steps:** names on the start page or in user lists → profile with OSM
  and "How did you contribute" links, heatmap, history.

### USR-05 — Find help (Help menu, wiki, version)
- **Goal:** "Where can I read how this works?"
- **Role:** full, guest.
- **Frequency:** rare.
- **Preconditions/limits:** entries come from the config `helpmenu`
  (ADM-02). Wiki links only for users who may read the wiki (WIKI-01);
  "Admin configurations" (`~/help/admin-config`) only for full users.
  The last line shows "OSMBC <version>".
- **Steps:** menu **Help** → entry.

### USR-06 — Choose the language I work in on my phone (new)
- **Goal:** "On my phone I only translate into Portuguese."
- **Role:** full (guests: USR-01.2).
- **Frequency:** per device, sometimes.
- **Preconditions/limits:** mobile mode only; stored separately from the
  displayed languages of the desktop (they stay unchanged). Choice: active
  languages, the main language and the user's own. **Everything on the
  phone follows this language**: texts, article list, Inbox titles, menu
  counters, which blogs count as "Edit" or "Review" and the Blog field.
  Only mentions count for all the user's languages (COL-03). An unknown
  language is refused (400).
- **Steps:** language pill at the top right (`#mobileLangMenu`) → choose.
- **Decided in:** model `User.getWorkingLanguages`.

### USR-07 — Choose which notifications I get (new)
- **Goal:** "Tell me about mentions and new guest submissions, but not
  everything."
- **Role:** full, guest (guests: only mails about comments mentioning
  them).
- **Frequency:** once, then rare.
- **Preconditions/limits:**
  - **Notify via** (Mail / Mattermost direct message / both) only if the
    server has `MattermostUserNotification`; Mattermost needs **Mattermost
    User**.
  - Article notifications are for **full users only**: **New
    Submissions** and **Changed Collections** (`all` / `only by editors` /
    `only by guests` / `off`), **Text Changes by Guests** (on/off).
  - Comments: **Mail All Comments** (every new or changed comment), **Mail
    for mentions** (comments mentioning one of the chosen languages or
    your own name — tick your name, else you miss personal mentions),
    **Thread Mentioning** (also threads where you, or people in your list,
    wrote before; works through the names in "Mail for mentions"). An
    edited comment is checked by the same rules as a new one.
  - Every notification mail ends with the setting that caused it (with the
    matching mention, e.g. `@DE`) and a link to the own profile to change
    it; guests are told to delete their e-mail address there.
  - **Mail Change in Review Status**: review start/comments/close of the
    chosen languages.
  - Language channels in Mattermost are set by admins (ADM-02
    `slacknotification`).
- **Steps:** profile → fields → **Save**.
- **Variants:** (what the mails say)
  - `USR-07.1` — an article is collected. **Result:** subject "WN800 added:
    `<title>`", with a text already in it "added with text (DE)"; the mail
    lists the filled fields with the labels of the article page.
  - `USR-07.2` — collection or text changed. **Result:** the subject names
    both, e.g. "WN800 collection and text (DE) changed: `<title>`"; the
    mail shows every changed field "Before" and "Now".
  - `USR-07.3` — a field was emptied. **Result:** "Title was deleted" with
    the text it had before.
  - `USR-07.4` — the article has no title. **Result:** "NO TITLE" in
    subject and mail.
  - `USR-07.5` — a guest made the change. **Result:** the subject ends with
    "(guest `<name>`)". Who gets it: New Submissions, Changed Collections,
    Text Changes by Guests.
  - `USR-07.6` — a comment was written or changed. **Result:** subject
    "WN800 comment: `<title>`", the mail shows the comment.
  - `USR-07.7` — any notification mail. **Result:** it ends with the setting
    that caused it.
  - **Decided in:** `notification/articleMail.js` (.1 to .4, .5 subject),
    `notification/articleChangeFilter.js` (.5 receivers),
    `notification/mailReason.js` (.6 receivers, .7).
- **Refusals and exceptions:**
  - `USR-07.E1` — **When:** a guest, for an article change. **Result:** no
    mail, whatever the profile says; guests only get comments that mention
    them. **Decided in:** `articleMailReason`, `commentMailReason`.

### USR-08 — Confirm my e-mail address (new)
- **Goal:** "OSMBC shows a red bar about my e-mail."
- **Role:** full, guest.
- **Frequency:** once.
- **Preconditions/limits:** red bars on every page: "Please enter your
  email …" or "Waiting for email verification, have a look at the email
  with the title '[OSMBC] Welcome to OSMBC' …"; mails keep going to the
  old address until confirmed.
- **Steps:** profile → EMail → **Save** → link in the mail; profile
  buttons **resend** / **delete email**.
- **Refusals and exceptions:**
  - `USR-08.E1` — **When:** a hand-made request with a code that is no text
    (sent twice). **Result:** 400, the address stays unconfirmed.
    **Decided in:** model `User.validateEmail`.

---

## Link check

Model `model/link.js`, routes `routes/link.js` (full only), card mixin
`linkCheckCard` (`views/mixins.pug`), client `osmbc_staff.js`.

### LINK-01 — Say whether a link that can't be checked exists (new)
- **Goal:** "This site blocks robots; I checked it and it works."
- **Role:** full (the card is hidden for guests).
- **Frequency:** per issue, some.
- **Preconditions/limits:** results: ok, broken (not found), blocked
  ("can't be checked automatically", e.g. 401/403/451, certificate),
  unreachable (temporarily). An editor's answer wins over the check for
  `LinkCheck.confirmationValidDays` (default 180 days) and counts for
  **every article** with this link. A link marked missing shows as broken
  in previews.
- **Steps:** card **Links to check** on the article or blog page (title
  "Links: all ok" if nothing to do; "N to check, M ok") → open the link →
  **Exists** / **Missing**; **Undo** takes the answer back; "Show the N
  links that are ok"; **All checked links** → LINK-02.

### LINK-02 — Look through all checked links / undo an answer (new)
- **Goal:** "Who said this link is missing, and when does it expire?"
- **Role:** full.
- **Frequency:** rare.
- **Preconditions/limits:** full users only. Shows the most recent links when the list is long ("N links, showing the last M"); an expired answer gets the badge "expired" and Exists/Missing again.
- **Steps:** admin page **Checked Links** (or card link) → "Checked links":
  **Search url or user**, **Show** (all, open, missing, exists, answered,
  expired) → **Filter**; per link Exists / Missing / Undo.

---

## Automatic transitions

Docs `docs/automatic-transitions.md`; code
`model/blogTransitionScheduler.js`, `model/autoBlogClose.js`. Every step
is off unless the admins switch it on (`Transition` config); names in the
log: `autoclose`, `autotranslate`, `autoreview-start`,
`autoclose-review`, `autoclose-blog`.

### AUTO-01 — See what OSMBC will do automatically next (new)
- **Goal:** "When will the review start / my language be closed?"
- **Role:** full.
- **Frequency:** weekly.
- **Steps:** start page **Next Automatic Action** (one line: "Set … to
  edit", "Auto translate …", "Start review of …", "Close complete
  languages of …", with time; desktop "(more)") → admin page "Upcoming
  automatic actions": rows Auto Edit, Auto Translate, Auto Review Start,
  Auto Close, Auto Blog Close with blog, time, rechecks and per language
  why it waits ("waiting: XX (3 not written)", "1 review: XX", "blocked
  XX: …").
- **Preconditions/limits:** "Automatic transitions are switched off
  (Transition.enabled)." when off; admin page desktop only.

### AUTO-02 — Check the machine translations after Auto Translate (new)
- **Goal:** "DeepL filled my language; I want to check every text."
- **Role:** full.
- **Frequency:** per issue × language.
- **Preconditions/limits:** Auto Translate fills only empty texts, once
  per blog and language, only for languages whose team closed one of the
  last `previousBlogs` (default 2) blogs; skips `no translation`
  sources, Upcoming Events, unpublished. Machine texts are counted in the
  "auto" badge and marked in the blog views.
- **Steps:** blog views → read → correct (BLOG-08) or **Mark Auto
  Translation OK**.

### AUTO-03 — Undo an automatic review start (new)
- **Goal:** "The review started, but we are not done."
- **Role:** full.
- **Frequency:** rare.
- **Preconditions/limits:** Auto Review Start starts a language when
  every article is written (text or `no translation`; `-- no category yet
  --` counts as not written; machine translations count as written unless
  `acceptAutoTranslated: false`); it rechecks hourly until Auto Close.
- **Steps:** [Manage WNxxx] → **Delete Review** (BLOG-12); empty the
  article you are still working on, else the next check starts it again.

### AUTO-04 — React to "Auto Close could not close …" (new)
- **Goal:** "Why was my reviewed language not closed?"
- **Role:** full.
- **Frequency:** per issue, some.
- **Preconditions/limits:** Auto Close closes languages with enough
  reviews (`minReviews`, default 2 different reviewers); the yellow box
  appears when Auto Close is due, the language has enough reviews and is
  blocked (BLOG-18); the language channel gets one message. Exported
  languages are left alone.
- **Steps:** read the box on the blog page → fix → wait for the next check
  or **Close** (BLOG-09).

### AUTO-05 — Undo an automatic language close or blog close (new)
- **Goal:** "Our language / the whole blog was closed but we still need to
  change something."
- **Role:** full.
- **Preconditions/limits:** Auto Blog Close closes an edit blog once
  `keepOpenBlogs` (default 2) newer blogs are in edit and every active
  language is closed or idle for `idleDays` (default 14).
- **Frequency:** rare.
- **Steps:** language: [Manage WNxxx] → **Reopen**; blog: [Manage
  WNxxx] → **Edit** → Status `edit` → **OK** (BLOG-13).

---

## Wiki

`/wiki`, router `wiki/wikiRouter.js`, store `wiki/wikiStore.js`, views
`views/wiki/*.pug`, docs `docs/wiki.md`. Off unless `wiki.directory` is
configured.

Access for all wiki use cases: `wiki.readAccess` / `wiki.writeAccess`
(default `[full]`) are lists of `full`, `guest` and user names (names
ignore case); `denied` never. A page with front matter `access: full` is
for full users only (badge "only full users"), whatever the lists say.

### WIKI-01 — Read and search the wiki (new)
- **Goal:** "Where is our checklist for the review?"
- **Role:** readers per `readAccess`.
- **Frequency:** weekly.
- **Preconditions/limits:** wiki configured and you are in `readAccess`; the Help menu shows the wiki link only then. Pages with `access: full` are hidden from guests even in the index.
- **Steps:** Help menu entry (e.g. "Wiki") → index (pages per folder,
  "N pages") → page with breadcrumbs, "Contents", sidebar; **Search the
  wiki** (names and texts).

### WIKI-02 — Create or edit a page, insert an image (new)
- **Goal:** "I want to write down how we do things."
- **Role:** writers per `writeAccess`.
- **Frequency:** weekly, some.
- **Preconditions/limits:** names: a-z, 0-9, `_`, `-`; `folder/name`
  creates a folder. If someone saved in between, the save is refused and
  both texts are shown ("Someone saved this page while you were editing
  it…"). Images: png, jpg, gif, webp, svg, up to `maxUploadBytes`
  (default 5 MB). Optional Mattermost message per change.
- **Steps:** index → Folder + **New page name** → **New page** (or a link
  to a missing page → **Create this page**); page → **Edit** → Markdown
  with Preview, **Insert image**, "What did you change? (optional)" →
  **Save** / **Cancel**.

### WIKI-03 — History, compare, restore (new)
- **Goal:** "Who changed this, and can I get the old text back?"
- **Role:** readers (restore: writers).
- **Frequency:** rare.
- **Preconditions/limits:** reading per `readAccess`; **Restore this version** only for writers; an old version of a `access: full` page only for full users.
- **Steps:** **History** → per change **Changes** (diff) / **View** → old
  version → **Restore this version** (a new change).

### WIKI-04 — Move, rename or delete a page (new)
- **Goal:** "This page belongs into another folder / is obsolete."
- **Role:** writers.
- **Frequency:** rare.
- **Preconditions/limits:** links to the old name are not changed; a
  deleted page keeps its history and can be restored from there.
- **Steps:** page → **More** → **Move / rename** (Folder, Page name) or
  **Delete** → confirm on the form.

---

## Admin / Config

Admin pages use `views/adminlayout.pug` (menus **UserLists**, **Tools**,
Help, language, avatar). Any full user may use them (see "How to read").

### ADM-01 — Check the admin start page
- **Goal:** "What is configured, who is long absent, how much DeepL is
  left?"
- **Role:** full.
- **Frequency:** weekly.
- **Preconditions/limits:** any full user (`/osmbc/admin`); the link on the start page is desktop only, on phones type the URL. "DeeplUsage" only with a DeepL API key.
- **Steps:** start page "Admin View — click here" (desktop) or
  `/osmbc/admin` → left "Configuration" (link **What each configuration
  does**, config links grouped Calendar / Editor Info / Blog /
  Article / IM Notification, **Checked Links**, **First Draft Prompt
  (Claude)** if allowed) → right "Upcoming automatic actions" (AUTO-01),
  "Long Absent", "DeeplUsage", "Last Changes".

### ADM-02 — Edit a configuration
- **Goal:** "Add a vote / change the help menu / route DE messages to our
  channel."
- **Role:** full.
- **Frequency:** rare.
- **Preconditions/limits:** each config page shows its help section from
  `docs/admin-config.md`. YAML or text in a monospace field; errors and
  warnings are shown after **OK**.
- **Steps:** admin page → config link → edit → **OK**. In `languageflags`,
  the "Emoji´s Preview" renders `emoji:` values below one of the
  configured local media folders (`"media folder".local`) as pictures, not
  as bare paths (#1197). Another path starting with `/` stays text and gives
  a warning.
- **Refusals and exceptions:**
  - `ADM-02.E1` — **When:** a hand-made request changes the name of a
    configuration. **Result:** the page ignores the name; in the model 400.
    **Decided in:** route `postConfigId`, model `checkConfigChange`.
  - `ADM-02.E2` — **When:** a country in `eventsfilter` is no two-letter
    code (`USA`). **Result:** not saved, the message names the value.
    **Decided in:** `countryCodesProblem` (`util/countryCodes.js`).
  - HTML in `editorstrings`, `calendartranslation`, flags and links of the
    help menu: reduced to simple HTML, pictures and safe links, see
    `Q-SEC-05` in `docs/quality-scenarios.md`.

### ADM-03 — Find users in the user lists
- **Goal:** "Find the account of a new editor."
- **Role:** full.
- **Frequency:** rare.
- **Preconditions/limits:** full users only; the **UserLists** menu is not shown on phones. Sorting by "OSMBC Changes" counts over all users and is slower.
- **Steps:** **UserLists** (admin pages, desktop user pages) → List
  Active / List Guest / List Full Users in Guest Mode / List Denied / List
  All / Who Is Online → 100 per page ("« Previous", "Page x of y (n
  users)", "Next »"), **Search OSM name, author name or Mattermost name**,
  sort by column → name opens the profile. **Create** makes an empty
  user (name editable until first login; full access only after it,
  ADM-06.E1).

### ADM-05 — Search the change history
- **Goal:** "Who changed this, when?"
- **Role:** full.
- **Frequency:** rare.
- **Preconditions/limits:** date `2026`, `2026-11`, `2026-11-28` = that
  year/month/day; other text = prefix (`%` as wildcard, "e.g. WN29% for
  all WN starting with 29"); `>…` / `GE:…` compare.
- **Steps:** **[changes]** links or `/changes/log` → user, blog, table,
  Object Id, property, date → **Filter** → row: show text / info icon →
  `/changes/<id>`.
- **Variants:**
  - `ADM-05.1` — a deleted review comment (BLOG-07.1) shows "deleted:" and
    the old text. **Decided in:** model `Change.deletedNote`.
  - `ADM-05.2` — more than 150 changes: newest first, 150 per page,
    **« Previous** / **Next »** keep the filter. The number of all found
    changes is not shown (counting them takes too long). **Decided in:**
    `renderHistoryLog` (`routes/changes.js`).
- **Refusals and exceptions:**
  - `ADM-05.E1` — **When:** a changed text contains HTML. **Result:** list
    and detail page show it as text, never run it. **Decided in:** model
    `htmlDiffText`, route `generateHTMLDiff`.

### ADM-06 — Give someone full access, block them, handle a renamed OSM user (new)
- **Goal:** "A new team member should be able to edit."
- **Role:** full.
- **Frequency:** per new editor.
- **Preconditions/limits:** the person must have logged in once (account
  as guest). A renamed OSM account is a new guest account; work under
  the old name stays under the old name. Avoid `autocreate` as name;
  duplicate names are refused.
- **Steps:** ADM-03 → profile → **Access** `full` (or `denied`) →
  **Save**.
- **Refusals and exceptions:**
  - `ADM-06.E1` — **When:** OSMBC does not know the OpenStreetMap user id of
    the user (never logged in, or not since the id is stored). **Result:**
    the profile does not offer `full` and says that the user has to log in
    (again) first; a hand-made request: 400, nothing saved. Users who
    already are `full` keep it. **Decided in:** model `checkAccessChange`,
    view `user.pug`.

### ADM-07 — Change the First Draft prompt (new)
- **Goal:** "Claude's drafts should be shorter."
- **Role:** users in `FirstDraftConfig.visibleFor` only (others: 403).
- **Frequency:** rare.
- **Preconditions/limits:** the link is shown only to users in `FirstDraftConfig.visibleFor`; others get "First Draft is not enabled for <name>" (403). The default prompt is copied into the database on first start; later edits only here.
- **Steps:** admin page **First Draft Prompt (Claude)** → text → **OK**.
  The page names the configured model and effort (set in the
  configuration file, not here).

---

## Mobile mode (secondary)

The October inventory of hidden controls is mostly obsolete; see
R-MOBILE. Remaining hints for the UX review (not verdicts):

- Desktop-only by design: export, admin, Close Blog, flags, second
  language in the blog views.
- Wide tables remain: blog detail language table, statistics, history,
  user list, doublettes.
- `userConfigOption` checkboxes share one id (`exampleCheck1`) and react
  on the wrapping `div`.
- Several AJAX actions still only log failures to the console
  (`submitAndRedraw`, vote toggles).

---

## Use cases a new editor needs first

1. GST-01 — Log in with my OSM account (then ask for full access, ADM-06)
2. USR-08 / USR-02 — Enter and confirm my e-mail, set my author name
3. USR-07 — Choose my notifications
4. USR-01 / USR-06 — Choose my languages (desktop pair, phone language)
5. COL-05 — Read the start page
6. BLOG-01 — Open the current issue
7. COL-01 — Collect a link (and COL-02 / ART-11: check for duplicates)
8. ART-01 — Open an article
9. ART-02 — Write and save my text
10. ART-03 — Translate an article
11. BLOG-02 — Fix texts quickly in the overview
12. ART-08 — Comment and mention
13. COL-03 — Work through my inbox
14. ART-21 — Understand locked fields
15. BLOG-06 / BLOG-09 — Review and close my language

---

## Could not classify (found while reading the code, not verified by running)

- **COL-04 "My Empty Collections"** calls
  `findEmptyUserCollectedArticles(lang, req.user.displayName)`; a user
  object has no `displayName`, so the list is probably always empty. The
  SQL also casts the language to `character` (one character), so the
  "exported" check may never match.
- **Guest profile save:** `postUserId` copies `req.body.access` for
  everyone; the model does not check who changes `access`. A guest
  posting to their own profile might be able to set `access=full`.
  Needs a test before anyone relies on it.
- **`Article.copyToBlog`** has no UI entry;
  **tags** (`setTag`) have routes but no UI.
- **Tools menu** in the normal layout holds two hard-coded external links
  (team chat, skills list) — instance data in the code.
- **Public profile** is generated for the saving user, not for the edited
  user (known issue).
