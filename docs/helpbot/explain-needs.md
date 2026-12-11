# What the OSMBC user guide must explain (newcomer's view)

Review of the 76 use cases in [`docs/mobile/use-cases.md`](../mobile/use-cases.md)
from the point of view of a **new weeklyOSM editor**: what is *not*
self-explanatory, and so must be in the guide the help bot answers from.
Inputs: the use cases (state after 4.11.1), the denials catalogue
[`denials.md`](denials.md) (IDs like `ART-D02`), the existing draft
[`osmbc-guide.md`](osmbc-guide.md) (IDs `G-…`), and the wiki pages under
`/wiki/osmbc/` (local dev copy, read as data). The app was not run; a few
view texts were checked in `views/*.pug`.

**Categories:** TERM (word to define) · GOAL (why / where in the week) ·
HIDDEN (rule or lock the UI does not show; denial ID) · ORDER (sequence or
role) · TRAP (common mistake + consequence) · WIKI (what the wiki covers,
or where it is outdated against the code).

**Priority:** P1 = every newcomer hits it in the first two issues ·
P2 = regular editors · P3 = experts / rare, must still be answerable.

Counts are at the end ("Counts").

---

## 1. Proposed guide structure (weekly cycle, not screens)

Chapters follow what an editor wants to get done, in the order a newcomer
meets it. Every use case is in exactly one chapter; rules R-… are
explained where first needed and linked from the others.

| # | Chapter | Question it answers | Use cases | Rules |
|--:|---------|--------------------|-----------|-------|
| 0 | **Your first day** | "How do I get in and set myself up?" | GST-01, ADM-06 (asking side), USR-08, USR-02, USR-07, USR-01, USR-06, USR-05 | R-GUEST, R-MOBILE |
| 1 | **How a week works** | "What is an issue, who does what when, what is automatic?" | COL-05, BLOG-01, AUTO-01, BLOG-15 (reading the list) | R-STATUS |
| 2 | **Collecting news** (all week) | "I found news — how do I get it in, without a duplicate?" | COL-01, COL-02, ART-11, COL-07, COL-06, BLOG-17, COL-04 | R-BLOGFIELD |
| 3 | **Writing an article** (open/edit phase) | "How do I write the text in my language?" | ART-01, ART-02, ART-04, ART-12, ART-18, ART-15, ART-13, ART-17, BLOG-02, BLOG-04 | R-LOCK (intro) |
| 4 | **Sorting articles** | "Wrong week, wrong category, not relevant, only for some languages" | ART-05, ART-06, ART-07 | R-BLOGFIELD, R-LOCK |
| 5 | **Translating** | "How do I get the text into my language fast?" | ART-03, BLOG-03, AUTO-02, BLOG-11 | — |
| 6 | **Special articles** | "Lead picture and event calendar" | ART-19, ART-14 | — |
| 7 | **Working together** | "How do I ask, answer, vote, see who did what?" | ART-08, ART-09, COL-03, ART-10, ART-16, ART-20 | R-CONFLICT |
| 8 | **Review** | "When does review start, how do I review, what do I write?" | BLOG-05, AUTO-03, BLOG-06, BLOG-07, BLOG-08, LINK-01 | — |
| 9 | **Closing and publishing** | "How does my language get finished and out?" | BLOG-09, BLOG-18, AUTO-04, BLOG-10, AUTO-05, BLOG-12 | R-LOCK (full) |
| 10 | **Why can't I …?** | locked, missing, refused | ART-21 + section 3 below | all R-… |
| 11 | **Guests and submissions** | for guests, and for editors handling guest links | GST-02, GST-03, GST-04, GST-05, USR-03 | R-GUEST |
| 12 | **Team knowledge (wiki)** | "Where are our rules, how do I edit them?" | WIKI-01, WIKI-02, WIKI-03, WIKI-04 | — |
| 13 | **Occasional and admin tasks** | blog details, statistics, users, configs | BLOG-13, BLOG-14, BLOG-16, USR-04, ADM-01, ADM-02, ADM-03, ADM-05, ADM-07, LINK-02 | — |

Notes on the structure:

- Chapter 1 must come early: almost every later "why" depends on the blog
  and language states (R-STATUS) and on the **first language** of the
  language pair (USR-01 decides blog field, menu bar, inbox, "no
  translation to rest").
- Editorial rules (style, what is news, how many reviews, time schedule)
  stay in the wiki; the guide links them at the matching chapter (WIKI
  lines below) and the bot must say "this is a team rule, see …" instead of
  presenting it as a software rule.
- The existing `osmbc-guide.md` covers about chapters 0–9 in a screen
  order and lacks automatic transitions, link check, mobile, conflicts and
  most hidden rules; it can be re-sorted into this structure.

---

## 2. Glossary (all TERMs, deduplicated)

| Term | One-line definition |
|------|---------------------|
| OSMBC | The editorial tool where weeklyOSM / Wochennotiz is collected, written, translated, reviewed and exported. |
| Blog / issue / WNxxx | One weekly edition (e.g. `WN851`); "blog" in the UI means issue, not a web log. |
| Blog status `open` | The issue is collecting links (default target of Collect). |
| Blog status `edit` | Collecting is over (mostly); texts are written, translated, reviewed per language. |
| Blog status `closed` | Issue finished; everything in it is locked. |
| Blog status `trash` | Issue thrown away. |
| Review XX / Export XX / Close XX | The state of language XX inside an edit issue: review started / marked exported / closed. |
| Ready for review (start review) | Button "Set WNxxx(XX) ready for review": the team says "writing is done", reviewers may start; also fills the calendar. |
| Personal Review | One reviewer's session: "Start Personal Review" → read and correct → write a review comment → "Review" (or "Stop review"). |
| Review comment | The note a reviewer leaves on the language ("what I checked/changed"); counts as one review. |
| Did Export (XX) | For languages reviewed in WordPress: marks the language as exported; locks its texts; then the final review happens in WordPress. |
| Close (language) | Marks language XX of the issue finished; locks its texts and, for articles with text in XX, title/category/blog for everyone. |
| Close blog | Sets the whole issue to `closed` (blog list or blog details, after a confirmation); Reopen blog undoes it with a reason. |
| Reopen | Undo a language close (in Edit Blog Detail). |
| Delete Review | Removes all review entries of a language (back to "not in review"). |
| Copy From XX | Fills the empty texts of a language from another language (e.g. BR from PT), configured per language. |
| Edit Blog Detail | Link at the bottom of the blog page: language table with Reopen/Delete Review/Copy, and the blog's name, dates, status, categories. |
| `/blog/current` | Shortcut to the issue currently in edit. |
| TBC | "To be collected": holding area for links sent in from outside (Mattermost, API, bookmarklet), to be sorted into an issue. (The draft guide calls it "to be continued" — wrong.) |
| Future | Holding area for articles that belong to a later, not yet created issue (also used to park submissions that need rework). Shown at the end of blog views as "Future Articles". |
| Trash | Holding area for thrown-away articles; only reachable after unpublishing. |
| Article | One news item: title, collection, category, one text per language, comments. |
| Collect | Menu: search for a link first (duplicates), then create an article. |
| Collection / Submission | The article's source field: links and notes for the writers (guests see "Submission"); not published. |
| Title | Internal working title, not published; team rule: English. |
| Markdown | The text format of article texts; live preview below the field. |
| `^text^` | Superscript, used for footnote marks `^[1]^` in the picture caption. |
| no translation / `-` | Text value meaning "this article is not published in this language"; counts as done. |
| no translation to rest | Button: writes "no translation" into all other empty languages (except your main language). |
| Category | Section of the issue the article appears in; list stored per issue; description shown under the select. |
| `-- no category yet --` | Placeholder category; counts as "not written" for review start and close. |
| `--unpublished--` | Category for articles that must not be published; needs a reason. |
| Unpublish reason | `old`, `doublette`, `not relevant`, `merged into`, `reported earlier` (+ optional reference). |
| Doublette / "N doub." | Duplicate: the link was used in N other articles; red button on the article page. |
| Predecessor | Position of an article in its category ("First" or "after" another article). |
| Picture (lead picture) | The one article per issue holding the lead image + caption; checked on Save. |
| Feature image | The image in the Picture article; must be a relative path starting with `/` under the instance's image base URL. |
| Caption anchor | Footnote link in the caption, `[^[1]^](#wn<issue>_<articleId>)`, pointing to the article the picture belongs to. |
| Upcoming Events / calendar | Article whose text is generated from osmcal.org ("(Re)Generate Calendar", or automatically at review start). |
| Language pair / first and second language | The two language menus on desktop; first (left) language drives the blog field, menu bar, inbox and blog views. |
| Language set | A saved choice of several languages; "Active" = all active languages. |
| Main language | Profile field "Language"; used for collect drafts and skipped by "no translation to rest". |
| Mobile mode / mobile language | Below 992 px OSMBC shows one language, chosen in the pill at the top right, stored apart from the desktop pair. |
| Desktop view (phone) | The phone browser's "desktop site" setting; restores desktop-only controls. |
| Language badge / indicator | Coloured language labels on the article: green written, light blue empty, grey no translation, black font closed. |
| Translation link / "+ translated" | Link to an automatic translation of a non-English source page, marked with a small language label. |
| Language flag | Small flag image marking a link in another language; click copies its Markdown (desktop only). |
| deeplPro / "Deepl Translator API" | Machine translation inside OSMBC (needs the server's key). |
| "DeeplTranslator Online" | Only opens deepl.com in a new tab; you copy the result back yourself. |
| "Simple Text Copy" | Copies the source text unchanged into the target language. |
| Translate into many | One click translates into several empty languages (profile setting "One to Many"). |
| Translate Blog | Menu on the blog page: machine-translates all empty texts of one language (only for enabled users). |
| Machine translation / "auto" badge | Text whose last author is the DeepL user (`deeplPro API Call`); counted as "auto" until a human edits or confirms it. |
| Mark Auto Translation OK | Confirms an unedited machine translation as checked. |
| First Draft / ClaudeAI | Claude writes a first text from the linked page; saved at once as user `ClaudeAI` (only where enabled). |
| Save with draft / Save link only | Collect page buttons when a First Draft was made. |
| Auto Edit | Automatic switch of the old issue to edit and creation of the next issue at a set time. |
| Auto Translate | Automatic machine translation of empty texts for active languages at a set time. |
| Auto Review Start | Automatically starts the review of a language once every article is written. |
| Auto Close | Automatically closes a language once it has enough reviews (default 2 reviewers) and nothing blocks it. |
| Auto Blog Close | Automatically closes an old issue when newer issues are in edit and every language is closed or idle. |
| Next Automatic Action | Start page line with the next planned automatic step; full list on the admin page. |
| Close is blocked | Reason list under a disabled Close button (unwritten articles, broken caption anchors). |
| Comment / thread | Discussion below an article; one thread per article, open or solved. |
| Mention `@name` / `@DE` / `@all` | Addresses a user, a language team, everybody; exact spelling. |
| `#solved` / `#open` / Solve Comment | Marks the thread solved / reopens it; a new comment reopens it by default. |
| `#12345` | Link to article 12345 inside a comment. |
| Inbox (direct / indirect mention) | Your unread comments: direct = `@you`, indirect = your languages / `@all`. |
| Mark as read (envelope) | Marks this comment and all before it as read for you. |
| Vote | Configured buttons (e.g. thumbs up/down) to show opinion on an article. |
| Guest / full / denied | Access levels: guest = new login, may submit links; full = editor; denied = blocked. |
| Switch temporary to Guest | Lets a full user see OSMBC as a guest. |
| Author for Blog | Your name in the issue's author list (`anonymous` hides you). |
| Mattermost User | Your Mattermost name in the profile; needed for Mattermost collect and direct messages. |
| Notify via | Mail and/or Mattermost direct message. |
| Link check: ok / broken / blocked / unreachable | Automatic result per link; "blocked" = site refuses robots (401/403/451, certificate). |
| Links to check card / Exists / Missing / Undo | Card on article and blog page where editors confirm blocked links by hand. |
| Blog views: Overview / Full / Review | Tabs of the blog page: titles with inline edit / full texts two languages / reading view as published. |
| View options / filters | Per-user switches under "Options" that hide written articles, own/other collections, solved comments. |
| Preview / export profile | Rendered issue per language; export formats (HTML, Markdown, Hugo) set by admins. |
| [changes] / History | Change log of an article, a blog or everything (`/changes/log`). |
| [Statistic] | Who worked on an issue, per language. |
| Unsaved badge / save bar / last Version | Red "unsaved" mark; phone save bar at the bottom; button that discards unsaved changes. |
| "already changed in DB" (conflict) | Someone saved the same field after you opened the page; nothing was saved. |
| Admin page / configuration | `/osmbc/admin`, open to every full user; team-wide settings (categories, votes, channels …). |
| Wiki | Built-in team wiki under `/wiki` (where enabled), Markdown pages with history. |

---

## 3. "Why can't I …?" — questions the guide must answer

Each answer must name the condition, what to look at, and who can fix it.

| # | Question | Denials | Rules / use cases |
|--:|----------|---------|-------------------|
| 1 | Why can't I edit the text of my language? | ART-D01, ART-D03, BLOG-D20 | R-LOCK, ART-21, BLOG-12 |
| 2 | Why can't I change the category / blog / title / position? | ART-D02, BLOG-D20, AUTO-D07 | R-LOCK, ART-21 |
| 3 | Why is the issue I want not in the Blog list? | ART-D08 | R-BLOGFIELD, USR-01 |
| 4 | Why can't I move an article to Trash? | ART-D07 | R-BLOGFIELD, ART-06 |
| 5 | Why is TBC not offered in the Blog field? | ART-D09 | R-BLOGFIELD, BLOG-17 |
| 6 | Why does Save say "can not be edited. Blog is already exported" (500)? | ART-D03 | R-LOCK |
| 7 | Why does Save say "already changed in DB" / "Version Number Differs"? | ART-D04, ART-D05 | R-CONFLICT, ART-20 |
| 8 | Why did Save not save my picture article? | ART-D10 | ART-19 |
| 9 | Why does the inline editor say "not saved – please reload the page"? | BLOG-D13 | R-LOCK, BLOG-02 |
| 10 | Why is there no "Translate XX->YY" entry? | ART-D11, ART-D12 | ART-03 |
| 11 | Why did the translation put an error sentence into my text? | ART-D13, ART-D14, EXT-D01 | ART-03 |
| 12 | Why does "Translate" with DeepL Online say done but nothing changed? | ART-D16 | ART-03 |
| 13 | Why is there no First Draft / why did it fail (red ✗)? | ART-D17, ART-D18, ART-D19, GST-D06 | ART-18, COL-07 |
| 14 | Why is "no translation to rest" missing / why did one language stay empty? | ART-D20 | ART-07 |
| 15 | Why does nothing happen when I click Add Comment / vote / envelope? | ART-D22, ART-D23 | ART-08 |
| 16 | Why can't I edit someone's comment? | ART-D24, BLOG-D07 | ART-09, BLOG-07 |
| 17 | Why is there no "ready for review" button? | BLOG-D02 | R-STATUS, BLOG-05 |
| 18 | Why does "ready for review" hang at "wait ..."? | BLOG-D04, BLOG-D11 | BLOG-05 |
| 19 | Why is there no review card / Start Personal Review? | BLOG-D03 | BLOG-06 |
| 20 | Why is the Review button grey? | BLOG-D05 | BLOG-06 |
| 21 | Why is Close grey ("Close is blocked")? | BLOG-D08 | BLOG-18 |
| 22 | Why do I see "Did Export" instead of Close? | BLOG-D09 | BLOG-09 |
| 23 | Why is there Close but no "ready for review"? (or the reverse) | BLOG-D12 | BLOG-05, BLOG-09 |
| 24 | Why was my language not closed automatically? | AUTO-D01, AUTO-D08 | AUTO-04 |
| 25 | Why did the review not start automatically / why did it start too early? | AUTO-D02, AUTO-D05 | AUTO-03 |
| 26 | Why did Auto Translate skip my language? | AUTO-D03, AUTO-D04 | AUTO-02 |
| 27 | Why is everything in the issue locked although we were not done? | BLOG-D20, AUTO-D07 | AUTO-05, BLOG-15 |
| 28 | Why is there no Translate Blog menu / why did it translate nothing? | BLOG-D14, BLOG-D15, BLOG-D16, BLOG-D17 | BLOG-11 |
| 29 | Why can't I copy texts from another language? | BLOG-D18 | BLOG-12 |
| 30 | Why is there no export menu / "Export all languages"? | BLOG-D21, BLOG-D22 | BLOG-10, R-MOBILE |
| 31 | Why are articles missing from the blog view? | BLOG-D23 | BLOG-04 |
| 32 | Why are Search / OK grey on the collect page? | COL-D01, COL-D02 | COL-01 |
| 33 | Why is the title "Something is wrong with url"? | COL-D03, EXT-D10 | COL-01 |
| 34 | Why is "My Empty Collections" always empty? | COL-D05 | COL-04 |
| 35 | Why did my Mattermost link not arrive? | COL-D06, EXT-D06 | COL-06 |
| 36 | Why are link marks / the link card missing? | COL-D08, GST-D05 | LINK-01 |
| 37 | Why do I (guest) get "has not enough access rights" / "not allowed for guests"? | GST-D01, GST-D02, GST-D03, GST-D08 | R-GUEST, ADM-06 |
| 38 | Why are fields and menus missing for me as a guest? | GST-D04, GST-D07, COL-D07 | R-GUEST, GST-05 |
| 39 | Why can't I log in / why am I logged out? | GST-D09, GST-D10, GST-D11, GST-D12, ART-D30 | GST-01 |
| 40 | Why is my access still guest / does not change? | USR-D12, GST-D01 | ADM-06 |
| 41 | Why can't I change my OSM name / another user's e-mail or public profile? | USR-D01, USR-D02, USR-D03, USR-D07 | USR-02, ADM-06 |
| 42 | Why do I get no mails / no Mattermost messages? | USR-D06, USR-D09, EXT-D04, EXT-D05 | USR-07, USR-08 |
| 43 | Why does the e-mail link say "No Validation pending"? | USR-D05 | USR-08 |
| 44 | Why did my profile save fail with "avatar could not be loaded"? | USR-D08 | USR-02 |
| 45 | Why does switching language / view option do nothing? | USR-D11 | USR-01, BLOG-04 |
| 46 | Why is a function missing on my phone? | USR-D14, ART-D28 | R-MOBILE, USR-06 |
| 47 | Why is there no wiki / no Edit button / "not enough access rights for this page"? | WIKI-D01…D04 | WIKI-01, WIKI-02 |
| 48 | Why was my wiki save refused? | WIKI-D05…D08 | WIKI-02, WIKI-04 |
| 49 | Why do I get "Too many requests" / a timeout error? | ADM-D09, ADM-D12 | — |
| 50 | Why can't I open the First Draft prompt config / why did my config save fail? | ADM-D02, ADM-D03, ADM-D04 | ADM-02, ADM-07 |
| 51 | Why is the calendar text stuck at "Data will be recieved ..."? | ART-D25, EXT-D07 | ART-14 |
| 52 | Why can't I read the linked page inside OSMBC? | ART-D26 | ART-12 |

---

## 4. Gaps — not answered by the code-derived docs nor by the wiki

These need a human (editorial team / maintainer) decision or text before
the bot can answer them. Grouped; each names where the conflict shows.

### Editorial rules the software does not enforce (and the wiki is unclear or contradictory)
1. **Who presses "ready for review", and when.** Onboarding says
   beginners must *not* press it (and quotes an old label "Set WNxxx(EN) to
   review"); Auto Review Start may press it automatically; the button
   checks nothing. Needed: current team rule per language.
2. **How many reviews per language.** Wiki: "2 reviews obligatory"
   (general mode), DE 3 (export page), KO 1 (how-to-publish). Code: manual
   Close needs no review; Auto Close counts `minReviews` (default 2). The
   bot needs the per-language rule and must say it is a team rule.
3. **May articles be added or changed after review start?** Wiki: no new
   articles once any language is in review; no EN changes after Thursday
   18:00 UTC except urgent. Code allows both (blog field still offers the
   issue). Needed: how to tell the other teams (comment `@XX`? channel?).
4. **Unpublish procedure.** Wiki (vision, Q&A): ask in a comment +
   thumbs-down vote, a second author may then unpublish. Code: one click by
   anyone. Which votes exist is configured (no wiki page names them).
5. **Which reason to pick** (`old` vs `not relevant` vs `reported earlier`
   vs `merged into`) and what to put into the reference. No page says.
6. **Future vs Trash vs `--unpublished--` vs TBC.** Only "far too much
   text" mentions Future; categories page mentions unpublished vs trash in
   one line. Needed: one short rule.
7. **Which issue to collect into late in the week** (current edit issue
   vs next open one): wiki says "if it belongs to the period"; the code's
   default is the first open blog. The reporting period (Thursday to
   Wednesday) is in the time schedule page, but its times conflict
   (see 10).
8. **Machine translations:** when "Mark Auto Translation OK" is enough
   and when a human must rewrite; whether `acceptAutoTranslated` matches
   the team's view (review may start on unedited DeepL texts).
9. **AI / First Draft policy.** The wiki has "Why not AI?" and "Be careful
   – AI is by no means perfect", experiments with prompts, but no rule for
   the built-in First Draft (allowed for whom, must the draft be checked
   against the source, mark it?). The bot must not contradict the wiki.

### Time schedule and instance facts the bot cannot derive
10. **Actual weekly times.** Wiki pages disagree: new issue "Wednesday
    23:59" (time schedule, two duplicate pages) vs "Thursday 00:00"
    (general mode) vs "from Tuesday" (German page, pre-issue-704). The real
    times come from the instance's `Transition` config (Auto Edit
    `editAt`, Auto Translate `translateAt`, …), visible only on the admin
    preview. Needed: one current wiki page, or the bot reads the preview.
11. **Whom to ask for full access, and where.** Onboarding names a mail
    address; the code has no "request access" flow and the denied/guest
    messages name no contact (GST-D01, GST-D09). Inactivity rule (2 months
    → guest, new account without edit 1 month) is manual team practice.
12. **Language-specific processes:** RU "own process", CZ "not via this
    workflow", KO one reviewer, which languages use `ReviewInWP` (Did
    Export) — instance/team data, not in the code docs.
13. **How to publish today.** Wiki describes WordPress (HTML export, Text
    mode, author "weeklyteam", headers download) and an external notifier
    script; the code also has Markdown/Hugo profiles. Needed: which path is
    current per language, and who publishes.
14. **Who closes the old issue** ("close the oldest one" by hand in
    how-to-publish vs Auto Blog Close). If both exist, when to do it by
    hand.
15. **Mattermost channels** to join and which channel gets which OSMBC
    message (onboarding lists names; the routing is the admin config
    `slacknotification`, the wiki page about it shows the old format).

### Things neither source explains well enough for a newcomer
16. **How to get a lead picture image to a "relative path starting with
    /".** Code requires a path under the "Feature Image Base URL"; the wiki
    shows absolute `https://` URLs and an old title-based anchor format.
    Where does an editor upload the image? (WordPress media? another
    server?) Unknown to both.
17. **Picture licences and caption wording** beyond the old licence page
    (which also carries old private correspondence — should not be fed to
    the bot as is).
18. **What a review comment should contain** and what a reviewer may
    change (wiki "review": only errors, tell other languages — but not
    how).
19. **Style guide outside German.** Formulation/format rules exist only in
    German (Grundsätze, Übersetzungshilfe); Q&A has "2–3 sentences",
    "full links, no shorteners". An English (or per-language) version is
    missing.
20. **Collect integrations' current state:** bookmarklet (needs a personal
    API key, `/usert/createApiKey` has no UI entry), mail forwarding to an
    external address, Twitter favourites (Twitter era). Unknown whether any
    still work.
21. **Inactivity / conflict-of-interest / external-submission rules**
    exist in the wiki but the bot needs to know they are editorial
    policies (and that they name individuals and article examples that
    should not be quoted to guests).
22. **"My Empty Collections" bug (COL-D05) and other known bugs** — the
    guide must decide whether to document workarounds (article lists from
    the start page badges) or wait for a fix.

---

## 5. Needs per use case

Format: `[Pn CATEGORY] text (→ denial / rule / wiki page)`. Wiki pages are
`/wiki/osmbc/<page>`.

### Chapter 0 — Your first day

#### GST-01 — Log in with my OSM account
- [P1 TERM] guest / full / denied: a new login is a **guest**; guests can only submit links and answer mentions (R-GUEST).
- [P1 GOAL] Logging in is not enough to edit: someone must set you to `full` (ADM-06).
- [P1 ORDER] Log in once **first**, then ask for full access — the account exists only after the first login.
- [P1 HIDDEN] Where/whom to ask is not shown anywhere in the UI (→ GST-D01, GST-D09; gap 11).
- [P2 TRAP] A renamed OSM account logs in as a **new guest**; old work stays under the old name (→ USR-D01, G-NAMECHANGE).
- [P2 HIDDEN] A failed or cancelled OSM login just returns to the login page without a message (→ GST-D11); being logged out in a loop can be a duplicate account (→ GST-D12).
- [P3 HIDDEN] Blocked accounts get "Please contact … Team" without a contact (→ GST-D09).
- [P1 WIKI] `/wiki/osmbc/onboarding` explains guest → full and the request mail; `/wiki/osmbc/q-and-a` explains "has not enough access rights" as inactivity — incomplete (also simply "still a guest").

#### ADM-06 — Get full access (newcomer's side)
- [P1 GOAL] "Full" is equal for everybody — there is no boss role; every full user can also open the admin page (ADM-01).
- [P2 HIDDEN] The instance config `DefineRole` can override the stored access (→ USR-D12).
- [P2 WIKI] `/wiki/osmbc/onboarding` §7: unused accounts go back to guest after 2 months (team practice, not code — gap 11).

#### USR-08 — Confirm my e-mail address
- [P1 GOAL] Without a confirmed address you get no mails at all (review start, mentions) (→ USR-D06).
- [P1 ORDER] Enter e-mail → Save → click the link **while logged in as yourself** (→ USR-D05 "Wrong User").
- [P1 TRAP] Clicking the link a second time shows "No Validation pending" — that means it already worked (→ USR-D05).
- [P2 TRAP] After "resend" only the newest mail's link works ("Wrong Validation Code").
- [P2 HIDDEN] Mail errors are never shown; a missing welcome mail may be a server problem (→ EXT-D04).
- [P2 WIKI] `/wiki/osmbc/using-osmbc-notifications` is outdated: says "empty the field and enter again" to resend — now there are **resend** / **delete email** buttons.

#### USR-02 — Change my profile
- [P1 TERM] **Author for Blog**: the name printed in the issue; `anonymous` hides you.
- [P1 TERM] **Language** (main language) vs the language pair in the menu bar — two different settings.
- [P2 TERM] **Mattermost User**: must match your Mattermost name exactly (COL-06, USR-07).
- [P2 HIDDEN] OSMUser can't be changed once logged in (→ USR-D01); e-mail and Public Profile only by yourself (→ USR-D03, USR-D07).
- [P2 TRAP] A profile save can fail because openstreetmap.org does not answer — unrelated to your change; retry later (→ USR-D08).
- [P3 HIDDEN] Public Profile writes a public page; known issue: it is generated for the saving user.
- [P2 WIKI] `/wiki/osmbc/start` and onboarding point to an old Configuration.pdf (screenshots of an older UI) — outdated; fields changed (notifications, translation services, Notify via).

#### USR-07 — Choose my notifications
- [P1 GOAL] Typical newcomer setup: mentions of me + my language, review status of my language; everything else via Inbox (COL-03).
- [P1 TRAP] In "Mail defined comments" you must **tick your own name**, else you miss personal mentions.
- [P2 TERM] New Submissions / Changed Collections levels `all` / `only by editors` / `only by guests` / `off`; Text Changes by Guests.
- [P2 TERM] Thread Mentioning: also threads you (or people in your list) wrote in.
- [P2 HIDDEN] "Notify via" Mattermost exists only if the server has it; needs Mattermost User, not checked on save (→ USR-D09).
- [P2 HIDDEN] Language channels in Mattermost are configured by admins, not in your profile.
- [P3 HIDDEN] Editing a comment mails only if the edited comment itself matches (open question).
- [P2 WIKI] `/wiki/osmbc/using-osmbc-notifications` outdated: "only mail", "Mail a new Collection"; `/wiki/osmbc/mattermost-notification` shows the old channel config format (true/false). Current: `docs/admin-config.md`.

#### USR-01 — Switch my language pair / language set (desktop)
- [P1 TERM] Language pair: **first (left, yellow)** and **second (right, blue)** language; language set; "Active".
- [P1 HIDDEN] The **first language** decides which issues the Blog field and menu bar offer (R-BLOGFIELD), the Inbox lists, and which column the blog views edit — a wrong first language makes issues "disappear" (→ ART-D08).
- [P1 GOAL] Typical newcomer pair: own language left, EN right (source for translation).
- [P2 TERM] "Num Languages" in the profile: up to four languages on the article page.
- [P3 HIDDEN] A failing switch does nothing (console only) — reload (→ USR-D11).
- [P2 WIKI] `/wiki/osmbc/the-blog-views` "The languages" and `/wiki/osmbc/the-article-editor` explain the two menus; the "hidden language switcher" by clicking language badges in the editor is outdated (the article page renders badges without a click action).

#### USR-06 — Choose the language I work in on my phone
- [P1 TERM] Mobile mode (< 992 px) and the **mobile language** pill; stored apart from the desktop pair.
- [P1 HIDDEN] Inbox and menu badges still use the **desktop** pair, not the phone language.
- [P2 HIDDEN] Desktop-only on purpose: export, admin, Close Blog, flags, second column, Translate Blog (→ USR-D14); way out: the browser's "desktop site".
- [P1 WIKI] No wiki page about phones at all.

#### USR-05 — Find help
- [P1 GOAL] Help menu = wiki links + version; Mattermost Town Square for questions (wiki start, Q&A).
- [P3 HIDDEN] Wiki links appear only for users with wiki read access (→ WIKI-D02); "Admin configurations" only for full users (→ ADM-D05).
- [P2 WIKI] `/wiki/osmbc/beginners-how-to` lists videos from the 2015–2020 UI (drag & drop, "old editor") — many show controls that changed; the onboarding page even has "LINK FEHLT".

### Chapter 1 — How a week works

#### COL-05 — See on the start page what needs to be done
- [P1 TERM] Table "Blogs to work on": badges open / edit / auto / review / closed count; "Badge legend" (collapsed on phones).
- [P1 GOAL] The start page is the daily "what's next": which issue is in edit, how much is missing in my language.
- [P2 TERM] **Next Automatic Action** (AUTO-01).
- [P2 HIDDEN] Rows are only "active" languages (used in open/edit blogs, plus yours).
- [P3 HIDDEN] Admin link and "Last Changes" are desktop only.
- [P1 WIKI] No wiki page explains the start page.

#### BLOG-01 — Open the current issue and see how far my language is
- [P1 TERM] Issue / WNxxx, status texts "Review XX", "Close XX"; the progress bar colours (written / machine translated / not written / no translation); "N(*)" unsolved comments.
- [P1 GOAL] Weekly cycle: `open` (collecting) → `edit` (write/translate) → per language review → close/export → issue closed (R-STATUS).
- [P1 HIDDEN] The menu bar shows only two issues and hides an issue where **my first language** is closed (R-BLOGFIELD); `/blog/current` always opens the edit issue.
- [P2 TERM] [changes], [Statistic], [Edit Blog Detail] links at the bottom.
- [P2 HIDDEN] On phones only the mobile language's progress and buttons.
- [P1 WIKI] `/wiki/osmbc/general-mode-of-operation-en` and `/wiki/osmbc/time-schedule` give the week (times conflict — gap 10); `/wiki/osmbc/principles` "Blog Status" is outdated and wrong: says review mode locks the language (only close/export lock) and "only open and review blogs are editable".
- [P2 WIKI] `/wiki/osmbc/beginners-how-to` links a status PDF on the OSM wiki — old.

#### AUTO-01 — See what OSMBC will do automatically next
- [P2 TERM] Auto Edit, Auto Translate, Auto Review Start, Auto Close, Auto Blog Close.
- [P2 GOAL] Lets a team know when DeepL texts arrive, when review starts and when the language will be closed without them.
- [P2 HIDDEN] Everything is off unless the instance switched it on; the full list is on the admin page (desktop) (→ AUTO-D06).
- [P2 HIDDEN] "waiting: XX (3 not written)", "1 review: XX", "blocked XX" — only in the admin preview (→ AUTO-D01, AUTO-D02).
- [P2 WIKI] No wiki page; `docs/automatic-transitions.md` exists in the repo, not in the wiki. The wiki still describes the manual steps (Translate Blog, set every language ready for review) as the normal way.

#### BLOG-15 — See all blogs (and close a finished one)
- [P2 TERM] Badge set per language (missing / machine translated / total), "(+3d)" days to close.
- [P2 TRAP] **Close Blog** closes the whole issue **without confirmation and without checking the languages**; everything is locked for late teams (→ BLOG-D20). Undo: BLOG-13.
- [P2 ORDER] Close the old issue only after all languages are published (team rule; may be automatic, AUTO-05; gap 14).
- [P2 WIKI] `/wiki/osmbc/how-to-publish` §3 "close the oldest one" via "(more)" — matches the UI; does not mention Auto Blog Close.

### Chapter 2 — Collecting news

#### COL-01 — Collect a new link for the next issue
- [P1 TERM] Collect, Collection, Title (internal, not published), Category, `-- no category yet --`.
- [P1 ORDER] **Search first** (paste the link → Search), check the hits for duplicates, only then create (→ COL-D04).
- [P1 HIDDEN] Search needs 2 characters, OK needs a 6-character title, no hint (→ COL-D01, COL-D02).
- [P1 HIDDEN] Default blog is the first **open** issue; the list follows R-BLOGFIELD.
- [P1 TRAP] If the page title can't be fetched, the title is "Something is wrong with url" and the collection gets "Please Review URL: …" — fix both before OK, else it stays in the article (→ COL-D03).
- [P2 TRAP] `-- no category yet --` blocks review start and close later (BLOG-18); pick a category if you can.
- [P1 GOAL] weeklyOSM is a link blog: an article needs a link to existing content (Q&A "Can I write an article?").
- [P1 WIKI] `/wiki/osmbc/principles` "Collecting Information": search first, short title, **English** title and collection — still valid; `/wiki/osmbc/which-category-to-use` (editorial, valid); `/wiki/osmbc/beginners-how-to` collect video old.

#### COL-02 — Search existing articles
- [P2 GOAL] Duplicate check and "where was that article?".
- [P2 HIDDEN] Full users only; searches all blogs, newest first.
- [P2 WIKI] `/wiki/osmbc/article-searching-articles` outdated: menu "List → Search" is now **Search**, "My Collections" is now "My Empty Collections"; says search covers only EN and DE.

#### ART-11 — Check whether the link was already used
- [P1 TERM] "N doub." (doublette = duplicate).
- [P1 GOAL] Avoid reporting the same news twice; old link may need "we reported earlier" wording.
- [P3 HIDDEN] Links in the config `ignoreforsearch` are not counted; max five hits per link.
- [P2 WIKI] `/wiki/osmbc/we-reported-earlier` gives the editorial syntax for linking an earlier report (archive number, `#wn<issue>_<id>`).

#### COL-07 — Collect a link with a First Draft
- [P2 TERM] First Draft, ClaudeAI, Save with draft / Save link only.
- [P2 HIDDEN] Only where enabled for you, only when the search text is a URL; draft in your main language (phone: mobile language) (→ ART-D17).
- [P2 TRAP] Claude may replace the title and category unless you changed them first.
- [P2 TRAP] "Save link only" still leaves Claude's text in the history.
- [P2 HIDDEN] Failure message "First Draft failed: …" may be raw API text (→ ART-D18).
- [P2 WIKI] No wiki page on the tool; wiki AI pages ("Why not AI?", "Be careful") set a sceptical tone — policy gap 9.

#### COL-06 — Collect a link from Mattermost
- [P2 ORDER] Set **Mattermost User** in the profile first, else "I never heard from you…".
- [P2 HIDDEN] The article lands in **TBC**, not in the issue; someone must sort it (BLOG-17).
- [P3 HIDDEN] If the page title lookup fails, the bot gives no answer at all (→ COL-D06).
- [P2 WIKI] `/wiki/osmbc/collecting-with-mattermost` matches (channel name may vary); sibling pages: bookmarklet (needs a personal API key — no UI to create one any more), mail forwarding, Twitter favourites — state unknown (gap 20).

#### BLOG-17 — Sort the TBC list into blogs
- [P2 TERM] TBC = "to be collected" (not "to be continued").
- [P2 GOAL] Links sent from outside go through TBC so the duplicate check happens before they reach an issue (wiki start "Integration Possibilities").
- [P2 HIDDEN] The TBC menu shows only when it has articles not written in my first language; fallback **Search → TBC**.
- [P3 HIDDEN] Moving an article *back* to TBC is offered only on one legacy instance name (→ ART-D09).
- [P2 GAP] Who sorts TBC each week is not written down.

#### COL-04 — Get a list of articles
- [P2 TERM] Lists "My Empty Collections", "Trash", "TBC", "Future", "No Blog".
- [P2 TRAP] "My Empty Collections" is always empty (bug) — use the start page badges (unwritten in my language) instead (→ COL-D05).
- [P2 WIKI] `/wiki/osmbc/principles` mentions "Article → empty Text" menu — no longer exists.

### Chapter 3 — Writing an article

#### ART-01 — Open an article and see where it stands
- [P1 TERM] Language badges and legend: green ready, light blue empty, grey no translation, **black font = closed**.
- [P1 TERM] Collection vs text: the collection is for editors, only the language texts are published.
- [P1 GOAL] Article page = the one place for text, comments, category, position.
- [P2 HIDDEN] Which languages are shown depends on your pair / set (USR-01); phones: one language + "Show XX".
- [P2 TERM] "This article was collected by our guest user …" — a guest submission (chapter 11).
- [P3 HIDDEN] Wrong article ID gives a bare text page without menu (→ ART-D29).
- [P2 WIKI] `/wiki/osmbc/article-the-language-indicator` mostly right; says empty = "light grey" (UI legend: light blue) and mentions "-s/-t" suffixes that are not in the UI; `/wiki/osmbc/the-article-editor` "How to get there" ("blue open arrow", "List → Search") outdated.

#### ART-02 — Write or fix the text in my language and save it
- [P1 TERM] Markdown, live preview, red "unsaved" badge, **Save**, phone save bar, `^text^`.
- [P1 ORDER] Nothing is stored until **Save**; the comment typed in the box is saved with the article (both or nothing).
- [P1 TRAP] Leaving the page with unsaved text: the browser asks, but not reliably on phones.
- [P1 TRAP] Long editing → session expired → after login a "Page Not Found" and the text is lost; copy long texts before saving (→ ART-D30).
- [P1 HIDDEN] Warnings under the field ("Please shorten", "link not in collection", "used twice") do not block Save — but should be fixed.
- [P1 HIDDEN] Field read-only = language closed or exported (R-LOCK, → ART-D01).
- [P1 GOAL] Editorial: 2–3 sentences, full links (no shorteners), link on the verb (DE style), complete sentences that make sense without the link.
- [P2 TRAP] English is the source for the other languages: after review start, change EN only in urgent cases and tell the other teams (time schedule page; gap 3).
- [P1 WIKI] `/wiki/osmbc/q-and-a` (length, links, "write your language and EN"), `/wiki/osmbc/grundsaetze-zur-formulierung-und-formatierung` (DE only — gap 19), `/wiki/osmbc/the-article-editor` "Editing" (still right, but says fields lock only when "closed and published").

#### ART-04 — Turn a link into a markdown link
- [P1 ORDER] Select the word, then paste the URL → `[word](url)`; on narrow screens **+ Link** wraps the selection.
- [P1 TERM] "+ translated" / language label: link to an automatic translation of a foreign-language source.
- [P1 GOAL] Why add the translation link in EN: other languages get it for free when translated (wiki add_language_icon).
- [P2 HIDDEN] Inserts go into the field edited last; drag & drop only on desktop.
- [P1 WIKI] `/wiki/osmbc/the-article-editor` "Collection Links" and drag & drop videos (old UI); `/wiki/osmbc/add_language_icon` (valid).

#### ART-12 — Read the linked page's text inside OSMBC
- [P3 GOAL] Read the source without leaving OSMBC (or when the site is slow).
- [P3 HIDDEN] Some sites refuse automatic readers; the message is a raw "Request failed with status code 403" (→ ART-D26).

#### ART-18 — Let Claude write a first draft of an empty text
- [P2 TERM] First Draft, ClaudeAI user in the history.
- [P2 HIDDEN] Only for empty, unlocked, shown languages, and only for links in the **saved** collection (→ ART-D17, ART-D19).
- [P2 TRAP] The draft is **saved immediately**; to discard it, delete the text and Save.
- [P2 HIDDEN] Failure reason only in a tooltip (invisible on phones) (→ ART-D18).
- [P2 GAP] Team policy on checking AI drafts against the source (gap 9); wiki `/wiki/osmbc/be_careful` shows an example of AI errors.

#### ART-15 — Throw away my unsaved changes
- [P2 TERM] **last Version** = discard unsaved changes (not "show previous version").
- [P2 HIDDEN] Saved changes (and First Drafts) can't be undone this way; use the history (ART-16).

#### ART-13 — Insert a language flag / emoji
- [P2 TERM] Language flag vs language label of a translation link.
- [P2 HIDDEN] Desktop only (→ ART-D28); flags come from an admin config.
- [P3 WIKI] `/wiki/osmbc/the-article-editor` "Language Flags" (still right, "black flag" hint outdated); `/wiki/osmbc/how_to_add_a_new_language_icon` (admin).

#### ART-17 — Run the German text analysis
- [P3 HIDDEN] Only for DE with text; sends the preview to an external site in the same tab — save first.

#### BLOG-02 — Quickly fix an article in the blog overview
- [P1 TERM] Blog views: Overview / Full / Review tabs; inline editor; "Open Editor".
- [P1 TRAP] **Leaving the inline field also saves** (unlike the article page).
- [P1 HIDDEN] Edits only the first language of the view (phone: mobile language).
- [P2 TRAP] The inline editor opens on a closed language too, then says "not saved – please reload the page" — a reload does not help, the language is closed (→ BLOG-D13).
- [P2 WIKI] `/wiki/osmbc/the-blog-views` and `/wiki/osmbc/principles` describe views that no longer exist (translate, fullFinal, Final) and "View/Create/Edit/Translate" links — outdated.

#### BLOG-04 — Change what the blog views show / filter articles
- [P2 TERM] View options: "disable written articles", "disable own/other collections", "disable more actual edits", "disable No or Solved Comments".
- [P2 TRAP] Filters are stored per user and view; a forgotten filter hides articles — the yellow box at the top removes it (→ BLOG-D23).
- [P2 WIKI] `/wiki/osmbc/article-searching-articles` "Filter in Overview" (valid); start page points to the old Configuration.pdf p. 2 for options.

### Chapter 4 — Sorting articles

#### ART-05 — Move an article to another blog/category or set its position
- [P2 TERM] Blog field, Category (description below), Predecessor ("None", "First", "after …").
- [P1 HIDDEN] The Blog list never offers closed issues, nor an edit issue where **my first language** is closed; Trash only after unpublishing (R-BLOGFIELD, → ART-D07, ART-D08).
- [P1 HIDDEN] Category/blog/position lock as soon as **any** language with a text is closed or exported (R-LOCK, → ART-D02).
- [P2 TRAP] Moving into an issue with closed languages writes `no translation` into those empty languages (#1133).
- [P2 TRAP] One fast team that closed early blocks category changes for every other team — coordinate before closing.
- [P3 HIDDEN] Guests can't change the blog field (R-GUEST).
- [P2 WIKI] `/wiki/osmbc/which-category-to-use` (editorial, valid; "Breaking News" rule: inform languages already written); `/wiki/osmbc/principles` "Sort Articles" (title sort + predecessor, valid); `/wiki/osmbc/changing-categories` (admin side).

#### ART-06 — Unpublish an article with a reason
- [P2 TERM] `--unpublished--`, reasons `old`, `doublette`, `not relevant`, `merged into`, `reported earlier`, reference.
- [P2 ORDER] Trash needs two saves: first save as `--unpublished--` with a reason, then choose Trash (→ ART-D07).
- [P2 TRAP] Saving writes "#solved because set to --unpublished--" — this **solves** the comment thread.
- [P2 HIDDEN] Unpublished articles no longer count as missing for review/close.
- [P2 ORDER] Team rule: propose in a comment (thumbs-down vote), a second editor unpublishes — not enforced (gap 4).
- [P2 WIKI] `/wiki/osmbc/vision-and-rules-en` and `/wiki/osmbc/q-and-a` describe the two-author process; `/wiki/osmbc/which-category-to-use` "–unpublished–" vs trash; `/wiki/osmbc/external_submissions` (right to reject).

#### ART-07 — Mark the remaining languages as "no translation"
- [P1 TERM] `no translation` and `-`; "no translation to rest".
- [P1 GOAL] Tells the other teams "nothing to do here", so the article no longer counts as missing.
- [P1 HIDDEN] The button disappears as soon as anything is unsaved — save first (→ ART-D20).
- [P2 HIDDEN] It skips your own main language (and may skip a stale one).
- [P2 GOAL] Each team decides what is relevant for its community (Q&A "Who decides what is relevant").
- [P2 WIKI] `/wiki/osmbc/q-and-a` "Who presses no translation to rest?" (usually the collector) and "publish only for my community"; `/wiki/osmbc/the-article-editor` still has a FIXME there.

### Chapter 5 — Translating

#### ART-03 — Translate an article with a translation service
- [P1 ORDER] Tick a service in the profile first ("Translation Services Used (One to One)"), else the menu only says "Configure your Translation services".
- [P1 TERM] deeplPro ("Deepl Translator API") vs "DeeplTranslator Online" vs "Simple Text Copy"; "Translate into many".
- [P1 HIDDEN] An entry exists only if the target is **empty**, unlocked and shown; to translate again: empty the field, Save, reload (→ ART-D11).
- [P1 ORDER] Translated text is **unsaved** — check it, then Save.
- [P1 TRAP] On DeepL errors (no key, quota) the **error text lands in the field** with a "done" mark; saving stores it (→ ART-D13, ART-D14).
- [P2 TRAP] "DeeplTranslator Online" only opens deepl.com; OSMBC writes nothing (→ ART-D16).
- [P1 GOAL] EN is the hub: write your language, translate to EN, others translate from EN (Q&A "Should I write my language only?").
- [P2 HIDDEN] Phones: buttons "Translate from XX" above the empty field instead of the menu.
- [P2 WIKI] `/wiki/osmbc/q-and-a` (EN as hub, valid); videos on translation links old; `/wiki/osmbc/uebersetzungshilfe` (DE/EN terms).

#### BLOG-03 — Full view, two languages side by side
- [P2 GOAL] Compare your translation with the source.
- [P2 HIDDEN] Desktop only; right column = second language of the pair.

#### AUTO-02 — Check the machine translations after Auto Translate
- [P2 TERM] "auto" badge / machine translated, `deeplPro API Call` as author, Mark Auto Translation OK.
- [P2 GOAL] On many teams DeepL fills the language on a fixed day; the team's job is checking, not translating.
- [P2 HIDDEN] Only "active" languages (closed one of the last 2 issues) get it; only once per issue; skips Upcoming Events and unpublished (→ AUTO-D03).
- [P2 HIDDEN] Failures leave a comment "Problem with translation" without reason, never retried (→ AUTO-D04).
- [P2 TRAP] Unchecked machine texts count as written — review may start on them (`acceptAutoTranslated`, gap 8).
- [P2 WIKI] No wiki page on Auto Translate; `/wiki/osmbc/time-schedule` mentions DeepL as the reason for the schedule.

#### BLOG-11 — Translate the whole blog in one go
- [P3 HIDDEN] Only for users the instance enabled (`blogTranslationVisibleFor`) (→ BLOG-D14).
- [P3 HIDDEN] Only DeepL API and copy work; failures are silent or "Problem with translation" comments (→ BLOG-D15…D17).
- [P3 WIKI] `/wiki/osmbc/the_automatic_translation_with_deepl_for_a_complete_weekly_edition` and `/wiki/osmbc/how_to_set_all_languages_to_ready_for_review_in_osmbc` describe it as the normal step — now mostly replaced by Auto Translate; the calendar-order warning there is outdated (Translate Blog skips Upcoming Events).

### Chapter 6 — Special articles

#### ART-19 — Edit the lead picture article
- [P2 TERM] Picture category, feature image, caption, caption anchor `#wn<issue>_<articleId>`.
- [P2 HIDDEN] Save checks the image: must be a **relative path starting with `/`** that exists under the image base URL; otherwise nothing is saved (→ ART-D10).
- [P2 HIDDEN] A caption anchor to a missing/unpublished/other-issue article blocks closing the language (BLOG-18).
- [P2 ORDER] Add the `[1]` link target for each language already translated (wiki how_to_lead_picture).
- [P2 GAP] Where to upload the image so the relative path works (gap 16); licences (gap 17).
- [P2 WIKI] `/wiki/osmbc/how_to_integrate_a_picture_in_osmbc` outdated: absolute `https://` image URL, `=WxH` sizes, title-based anchor `#WN271_title`, "picture tool in menu Tool" (no longer exists); `/wiki/osmbc/principles` picture section likewise; `/wiki/osmbc/how_to_lead_picture` is only an image; `/wiki/osmbc/picture-licenses` (editorial).

#### ART-14 — Get the event calendar text
- [P2 TERM] Upcoming Events, osmcal.
- [P2 HIDDEN] Generated automatically at review start **only if the field is empty or shorter than 10 characters**; otherwise (Re)Generate by hand.
- [P2 TRAP] If osmcal does not answer, the field stays "Data will be recieved ..." and "ready for review" can hang (→ ART-D25, BLOG-D04).
- [P3 HIDDEN] Event filter, flags and translations are admin configs; missing flags are a wiki how-to.
- [P2 WIKI] `/wiki/osmbc/how_to_generate_the_weekly_calendar` (valid); `/wiki/osmbc/create_a_flag_for_the_calendar` (expert).

### Chapter 7 — Working together

#### ART-08 — Comment, mention, solve
- [P1 TERM] `@name`, `@DE`, `@all`, `#solved`, `#open`, Solve Comment, `#12345`.
- [P1 GOAL] Comments are the channel between teams ("EN changed, please update", "is this relevant?").
- [P1 HIDDEN] Mentions must match exactly (`@DEx` is not `@DE`).
- [P1 HIDDEN] Every new comment **reopens** a solved thread unless it contains `#solved`.
- [P2 TRAP] A comment typed before Save of the article is stored with it — and lost with it on a conflict.
- [P2 HIDDEN] Empty comment / failed request: nothing happens (→ ART-D22, ART-D23).
- [P2 HIDDEN] Guests see only their own comments and those mentioning them (R-GUEST).
- [P2 WIKI] No wiki page on comments/mentions; `/wiki/osmbc/osmbc-inbox` covers the receiving side.

#### ART-09 — Edit my own comment / mark comments as read
- [P2 HIDDEN] Only the writer can edit; there is no delete (→ ART-D24).
- [P1 HIDDEN] "Mark as read" marks this comment **and all before it**.

#### COL-03 — Work through my inbox
- [P1 TERM] Direct mention vs indirect mention; envelope = mark read.
- [P1 HIDDEN] Only open and edit issues; solved threads never show; uses the **desktop** pair (→ COL-D07 for guests).
- [P2 HIDDEN] Not shown: closed issues and edit issues where my first language is closed.
- [P1 WIKI] `/wiki/osmbc/osmbc-inbox` mostly valid (colouring, envelope, read filter).

#### ART-10 — Vote on an article
- [P2 TERM] Votes are instance-configured (e.g. thumbs down = "I doubt this news").
- [P2 GOAL] Part of the unpublish process (thumbs down + second opinion, gap 4).
- [P3 HIDDEN] Votes are never locked; failures are silent (→ ART-D23).
- [P2 WIKI] `/wiki/osmbc/vision-and-rules-en` mentions the thumbs-down; no page lists the votes.

#### ART-16 — See who changed what in an article
- [P2 TERM] Service users in the history: `deeplPro API Call`, `Copy User`, `ClaudeAI`, `OSMCAL`.
- [P3 HIDDEN] Comments are not in the history table.

#### ART-20 — Save although someone else changed the article
- [P2 TERM] Conflict "Field … already changed in DB".
- [P2 ORDER] Copy your text, reload, merge, Save (→ ART-D04).
- [P2 TRAP] Nothing was saved — including the comment.
- [P3 HIDDEN] "Version Number Differs" means the same, also from double clicks (→ ART-D05).

### Chapter 8 — Review

#### BLOG-05 — Set my language ready for review
- [P1 TERM] Ready for review / review start ("Set WNxxx(XX) ready for review").
- [P1 ORDER] Who may press it and when is a team rule (onboarding: beginners don't) — gap 1.
- [P2 HIDDEN] Only while the issue is not `open` and the language has no review yet (→ BLOG-D02); checks nothing — unwritten articles stay unwritten.
- [P2 HIDDEN] Starting fills the calendar and notifies subscribers and the language channel.
- [P2 TRAP] If osmcal is down the button hangs at "wait ..." although a notification may already be out (→ BLOG-D04, BLOG-D11).
- [P2 TRAP] After review start, changes to EN should stop (other teams translate from it) — time schedule page.
- [P2 WIKI] `/wiki/osmbc/onboarding` (old label "to review"); `/wiki/osmbc/how_to_set_all_languages_to_ready_for_review_in_osmbc` (manual procedure, RU exception).

#### AUTO-03 — Undo an automatic review start
- [P2 HIDDEN] Auto Review Start starts as soon as every article counts as written (incl. machine texts), rechecked hourly.
- [P2 TRAP] After **Delete Review**, the next check starts it again — empty the article you still work on.

#### BLOG-06 — Do my personal review and write the review comment
- [P2 TERM] Personal Review, review card, review comment, Stop review.
- [P2 ORDER] Start Personal Review → read (Review tab) → correct → type comment → **Review**.
- [P2 HIDDEN] Review card only after review start; nothing after close (→ BLOG-D03).
- [P2 HIDDEN] **Review** is grey until you type text (→ BLOG-D05); `startreview` / `reviewing...` are reserved words (→ BLOG-D06).
- [P2 HIDDEN] Several people may review at the same time; Auto Close counts different reviewers.
- [P2 TERM] [changes] in the card: what changed in the language since review start.
- [P2 GOAL] Review rules: only fix errors, tell the other languages (wiki review) — what the comment must contain is gap 18.
- [P2 WIKI] `/wiki/osmbc/review` (editorial, short); review video in `/wiki/osmbc/beginners-how-to` (old UI).

#### BLOG-07 — Change my review comment
- [P3 HIDDEN] Only your own, only until the language is closed (→ BLOG-D07).

#### BLOG-08 — Correct texts in the Review tab / confirm a machine translation
- [P2 TERM] Review tab, Mark Auto Translation OK.
- [P2 TRAP] A click on a link opens the editor, it does not follow the link — use the context menu / right click.
- [P2 HIDDEN] "Mark Auto Translation OK" only while the last author is DeepL; refused if the text changed meanwhile (R-CONFLICT).
- [P2 HIDDEN] `no translation` articles are not shown here.
- [P2 WIKI] `/wiki/osmbc/the-blog-views` "Review" right about the right-click, wrong about saving ("leave the editor") — now Save/Cancel buttons.

#### LINK-01 — Say whether a link that can't be checked exists
- [P2 TERM] ok / broken / blocked / unreachable; Exists / Missing / Undo; card "Links to check".
- [P2 GOAL] Sites that block robots (e.g. news sites) are no longer shown as broken once an editor confirmed them.
- [P2 HIDDEN] Your answer counts for **every article** with that link, for 180 days by default; "Missing" makes it show as broken.
- [P3 HIDDEN] No link marks at all can mean the check request failed, not "all fine" (→ COL-D08); guests never get marks (→ GST-D05).
- [P2 WIKI] No wiki page.

### Chapter 9 — Closing and publishing

#### BLOG-09 — Close my language (or confirm it was exported)
- [P2 TERM] Close, Did Export, "Blog is exported, please do the last Review in WordPress".
- [P2 ORDER] Review started → reviews done → (Did Export →) publish → Close (→ BLOG-D12, BLOG-D09).
- [P2 HIDDEN] No minimum number of reviews for the button; the team rule (2, DE 3, KO 1) is not in the software (gap 2).
- [P2 HIDDEN] "Did Export" already locks the texts.
- [P1 TRAP] Closing locks texts and, for articles with text in your language, title/category/blog **for every team** (R-LOCK) — don't close before other teams finished moving articles.
- [P2 WIKI] `/wiki/osmbc/how-to-publish` (close all languages with two reviews, KO/CZ exceptions) and `/wiki/osmbc/export-how-to-publish-an-issue` (DE: Did Export + Close).

#### BLOG-18 — Find out why my language can't be closed
- [P2 TERM] "Close is blocked"; not written = no text, not `no translation`, or `-- no category yet --`.
- [P2 HIDDEN] The message does not name the articles; find them via the start page badge / article list "unwritten" (→ BLOG-D08).
- [P2 HIDDEN] Broken caption anchors in the Picture article also block (ART-19).
- [P2 WIKI] No wiki page.

#### AUTO-04 — React to "Auto Close could not close …"
- [P2 TERM] Auto Close, minReviews.
- [P2 HIDDEN] Yellow box only when blocked; too few reviews shows nothing outside the admin preview (→ AUTO-D01).
- [P2 HIDDEN] Exported languages are left to the team.

#### BLOG-10 — Export / download the issue
- [P2 TERM] Export profile, "Export by language", "Export all languages", "Download corresponding Headers", preview tabs.
- [P2 HIDDEN] Desktop only; "Export all languages" only once a language is closed; warning triangle = unwritten articles (→ BLOG-D21, BLOG-D22).
- [P2 ORDER] Publishing steps per target (WordPress paste in Text mode, author, headers) — team process.
- [P2 WIKI] `/wiki/osmbc/how-to-publish` and `/wiki/osmbc/export-how-to-publish-an-issue` (WordPress-specific, partly German, "to be continued"); `/wiki/osmbc/principles` "Exporting" ("view preview / previewEN") outdated. Current publishing path: gap 13.

#### AUTO-05 — Undo an automatic language close or blog close
- [P2 HIDDEN] Auto Blog Close closes an issue once 2 newer ones are in edit and every language is closed or idle 14 days; no one is told (→ AUTO-D07).
- [P2 ORDER] Language: Edit Blog Detail → Reopen; issue: Edit → Status `edit` → OK.

#### BLOG-12 — Reopen a language, delete its reviews, copy texts
- [P2 TERM] Edit Blog Detail, Reopen, Delete Review, Copy From XX, "Set empty articles to no translation".
- [P2 ORDER] Locked field fix: Reopen → change → Close again (the way out of every R-LOCK question).
- [P2 TRAP] Reopen and Copy have **no confirmation**; Reopen drops a review that was only started.
- [P3 HIDDEN] Copy only when configured for the language and no review yet; partial results on errors (→ BLOG-D18).
- [P2 WIKI] `/wiki/osmbc/unintentionally_closed_a_language` (valid, short).

### Chapter 10 — Why can't I …?

#### ART-21 — Find out why I can't change a text, the category or the blog
- [P1 HIDDEN] Three different locks look the same: own language closed/exported (text), **any** language with text closed (title/category/blog), whole issue closed (everything) (R-LOCK, → ART-D01, ART-D02, BLOG-D20).
- [P1 ORDER] Look at the badges (black font) → ask that team or reopen yourself (BLOG-12) → change → close again.
- [P1 TRAP] Error page "markdownXX can not be edited. Blog is already exported." also appears for "closed" (→ ART-D03).
- [P2 HIDDEN] A missing issue in the Blog list is R-BLOGFIELD, not a lock (→ ART-D08).
- [P2 WIKI] `/wiki/osmbc/the-article-editor` "Fields are not editable, if the blog is already closed and published" — incomplete; `/wiki/osmbc/principles` claims review locks — wrong.

### Chapter 11 — Guests and submissions

#### GST-02 — Submit a news link as a guest
- [P1 TERM] Submit Link, Submission.
- [P1 ORDER] Search for duplicates first (hint on the page).
- [P2 HIDDEN] Blog field offers only open issues and Future; found articles link to pages a guest can't open (→ GST-D08).
- [P3 HIDDEN] Guests' links are never checked (→ GST-D05).
- [P2 WIKI] `/wiki/osmbc/external_submissions` and `/wiki/osmbc/far_too_much_text` (editorial; examples link real articles).

#### GST-03 — See what happened to my submitted links
- [P2 TERM] Unpublish reason / reference as shown to the guest.
- [P2 HIDDEN] Blog names are links but blog pages are full-only (→ GST-D01).

#### GST-04 — Answer a comment on my submission
- [P2 HIDDEN] A guest sees only own comments and those mentioning them; a mention opens the article to the guest (→ GST-D02, GST-D07).
- [P2 ORDER] Editors: mention the guest (`@name`) so they can see and answer.

#### GST-05 — Write or correct the text of my submission
- [P2 HIDDEN] No translate, votes, history, "no translation to rest"; Translate menu shows only "Configure …", which leads nowhere (→ GST-D04).
- [P2 GOAL] Editors can get notified of guest text changes ("Text Changes by Guests", USR-07).

#### USR-03 — Try the guest view / log out
- [P3 TERM] Switch temporary to Guest / Switch back to full.
- [P3 HIDDEN] Logout only on your own profile page; switch back only for a temporary guest (→ USR-D13).

### Chapter 12 — Team knowledge (wiki)

#### WIKI-01 — Read and search the wiki
- [P2 GOAL] The wiki holds the editorial rules (style, categories, schedule, publishing).
- [P2 HIDDEN] Only where configured and for users in the read list (default full); `access: full` pages hidden from guests (→ WIKI-D01, WIKI-D02, WIKI-D04).
- [P2 WIKI] Many pages predate the current UI (this file, WIKI lines); duplicate pages (`time-schedule` / `time_schedule`).

#### WIKI-02 — Create or edit a page, insert an image
- [P3 HIDDEN] Page names a-z, 0-9, `_`, `-`; `folder/name` makes a folder (→ WIKI-D06).
- [P3 HIDDEN] Save refused if someone saved in between; both texts shown (→ WIKI-D05).
- [P3 HIDDEN] Images up to 5 MB by default (→ WIKI-D08); no write buttons without write access (→ WIKI-D03).

#### WIKI-03 — History, compare, restore
- [P3 HIDDEN] Restore makes a new change; only writers.

#### WIKI-04 — Move, rename or delete a page
- [P3 TRAP] Links to the old name are not updated.
- [P3 HIDDEN] A deleted page keeps its history and can be restored.

### Chapter 13 — Occasional and admin tasks

#### BLOG-13 — Edit the blog details
- [P3 TERM] Categories as YAML (order = heading order), Team (XX) line.
- [P3 TRAP] Setting status `closed` locks everything; deleting a category leaves its articles in an invisible category ("Wrong Categorie …" in Overview).
- [P3 HIDDEN] YAML errors show a raw parser message (→ BLOG-D19).
- [P3 WIKI] `/wiki/osmbc/changing-categories` (valid concept; mentions fixed categories; the "rename a blog makes articles orphan" note in principles is unverified).

#### BLOG-14 — Look at the blog statistics
- [P3 HIDDEN] A user is listed per language only from 3 collection changes, 2 text changes or 1 review.
- [P3 WIKI] `/wiki/osmbc/article-searching-articles` "Search for special users" (valid).

#### BLOG-16 — Create a blog by hand
- [P3 GOAL] Rarely needed — Auto Edit creates the next issue.
- [P3 TRAP] Every click creates one more issue; the page text "every tuesday" is outdated.

#### USR-04 — Look at another editor's profile
- [P3 HIDDEN] Any full user can change another user's fields except e-mail, name (after login) and Public Profile — be careful.

#### ADM-01 — Check the admin start page
- [P3 GOAL] Every full user may look; who *changes* configs is a team agreement, not a permission.
- [P3 HIDDEN] Desktop link only; DeepL usage may show "undefined" (→ ADM-D06).

#### ADM-02 — Edit a configuration
- [P3 HIDDEN] A YAML error is refused but already appears in the history (→ ADM-D02).
- [P3 WIKI] `/wiki/osmbc/new_language_what_to_do`, `/wiki/osmbc/changing-categories`, `/wiki/osmbc/how_to_add_a_new_language_icon` describe configs; current reference is `docs/admin-config.md` (`/help/admin-config`).

#### ADM-03 — Find users in the user lists
- [P3 HIDDEN] UserLists menu only on admin/user pages, desktop; search by OSM, author or Mattermost name.

#### ADM-05 — Search the change history
- [P3 TERM] Filter syntax: `2026-11` = month, `WN29%` prefix, `>…` / `GE:…` compare.

#### ADM-06 — Give someone full access (giver's side)
- [P2 ORDER] The person logs in once; then profile → Access `full` → Save.
- [P2 HIDDEN] Renamed OSM user = new account; avoid `autocreate`; duplicates refused (→ USR-D02).
- [P2 WIKI] `/wiki/osmbc/onboarding` (team steps: Mattermost invite, channels); `/wiki/osmbc/principles` "User Management" (valid).

#### ADM-07 — Change the First Draft prompt
- [P3 HIDDEN] Only for users in `FirstDraftConfig.visibleFor` (→ ADM-D04).
- [P3 WIKI] Prompt experiments in `/wiki/osmbc/experiments_with_ai*`, `/wiki/osmbc/weeklyosm_template`.

#### LINK-02 — Look through all checked links / undo an answer
- [P3 HIDDEN] Answers expire (badge "expired"); long lists show only the most recent.

---

## 6. The ten most important P1 needs

1. **R-LOCK explained** (ART-21, ART-05, BLOG-09): a closed language locks
   its texts *and*, for every article with text in it, title / category /
   blog for all teams; the badge with black font shows which; way out
   Reopen → change → Close (ART-D01, ART-D02, ART-D03).
2. **Guest first, ask for full** (GST-01, ADM-06): log in once, then ask;
   the UI never says whom (GST-D01, GST-D09; gap 11).
3. **The first language rules** (USR-01): it decides which issues the Blog
   field and menu bar offer, the inbox and the blog-view edit column
   (ART-D08).
4. **Save semantics** (ART-02, BLOG-02): article page saves only on Save
   (comment included), the blog views save when you leave the field; long
   edits can be lost to an expired session (ART-D30).
5. **Search before collecting** (COL-01, ART-11): duplicate hits,
   "N doub.", 6-character title, "Something is wrong with url" left in the
   collection (COL-D03).
6. **Translate rules** (ART-03): service must be ticked in the profile,
   target must be empty, result is unsaved, DeepL errors arrive as text
   (ART-D11, ART-D13, ART-D14).
7. **`no translation` / "no translation to rest"** (ART-07): what it
   means, that it counts as done, and that the button hides while anything
   is unsaved (ART-D20).
8. **The weekly cycle and states** (BLOG-01, COL-05): open → edit →
   review → close per language → issue closed, the start page badges, and
   which steps may be automatic (R-STATUS, AUTO-01; wiki times conflict).
9. **Comments that reach people** (ART-08, COL-03): exact `@name` / `@XX`,
   new comment reopens the thread, `#solved`, envelope marks all earlier
   as read, inbox shows only open/edit issues.
10. **E-mail confirmation and notifications** (USR-08, USR-07): no mail
    without a confirmed address; tick your own name in "Mail defined
    comments"; "No Validation pending" after a second click means success.

---

## Counts

Needs listed in section 5, by priority (each `[Pn …]` line counts once):

| Priority | Count |
|----------|------:|
| P1 | 81 |
| P2 | 183 |
| P3 | 52 |
| **Total** | **316** |

By category: TERM 57, GOAL 30, HIDDEN 114, ORDER 23, TRAP 37, WIKI 52,
plus 3 `GAP` lines (BLOG-17, ART-18, ART-19) that point to section 4.
All 76 use cases are covered; ADM-06 appears twice (newcomer's side in
chapter 0, giver's side in chapter 13). Glossary: 86 terms; "Why can't
I": 52 questions; gaps: 22.
