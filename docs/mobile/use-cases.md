# OSMBC use-case catalogue

Built from the code only (routes, views, client scripts, models,
`docs/*.md`, `test/uc.*`), state of `master` at the end of November 2026
(after 4.11.1). Main reader: whoever writes the user guide / help-bot
knowledge (`docs/helpbot/`). The mobile notes are kept, but secondary;
they are **hints**, not verdicts.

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
  `/help/<page>`" no longer exists as such (the `help/*.md` pages are not
  reachable from the UI any more); USR-05 now describes the Help menu.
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
- **Text of language XX** (`markdownXX`): locked when XX is closed or
  exported in the article's blog. Other languages stay editable.
- **Title, blog, category, predecessor (position), collection:** locked as
  soon as **any** language that has a real text in this article (anything
  but `no translation`) is closed or exported, **or** the whole blog is
  `closed`. So one fast team that closed early blocks category or blog
  changes for everybody.
- Unpublish reason / reference follow the text rule (default branch).
- In the UI: locked text fields are read-only, the language badge has a
  black font ("black font: language closed"), locked selects offer only
  the current value, title/collection are read-only. A request that tries
  anyway gets "`<field>` can not be edited. Blog is already exported."
- Way out: a full user reopens the language (BLOG-12), changes it, closes
  again.
- Articles in `Future`, `TBC`, `Trash` (no real blog) are never locked.

### R-BLOGFIELD — What the "Blog" field offers (`views/mixins.pug` `blogSelector`)
In this order:
1. every `open` blog (no suffix);
2. full users only: every `edit` blog in which **my first language** has
   no review yet, suffix "(Edit)";
3. full users only: every `edit` blog in which my first language is in
   review and not closed, suffix "(Review XX)" (XX = my first language);
4. `Future`;
5. `Trash` — only when the article's **saved** category is
   `--unpublished--` (the model refuses "Only unpublished articles can be
   moved to trash." otherwise);
6. `TBC` — only on instances whose `appName` has one particular legacy
   value (hard-coded in `blogSelector`); elsewhere TBC is never offered;
7. the article's current blog, if none of the above contains it (e.g. a
   closed blog, or an edit blog where my language is closed).

Consequences: `closed` blogs are never offered, and an `edit` blog in
which **my first language is already closed** is not offered either
(lists in `routes/layout.js`; the same lists feed the menu bar and the
Inbox). On the article page the whole field is read-only for guests and
when R-LOCK applies. Moving an article into a blog where some languages
are already closed or exported writes `no translation` into its empty
texts of those languages (#1133).

### R-GUEST — What a guest may open
- Guests see only articles they collected themselves (`firstCollector`)
  or in which a comment mentions them (`@name`, `Article.isOpenForGuest`).
  Anything else: "This article is not allowed for guests" (403).
- Guests never see blog pages, lists, history, search, user lists or the
  admin page (all `full` only). Another user's profile: "Not allowed for
  guests."
- In comments guests see only their own comments and those mentioning
  them; the Inbox shows them only direct mentions.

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
changed in DB" (409) and nothing (also no comment) is stored. Reload,
merge, save again. "Mark Auto Translation OK" has the same check.

---

## Overview

| ID | Goal (in the user's words) | Role | Frequency |
|----|----------------------------|------|-----------|
| ART-01 | Open an article and see where it stands | full | per article (very high) |
| ART-02 | Write or fix the text in my language and save it | full | per article × language (very high) |
| ART-03 | Translate an article with a translation service | full | per article × language (very high) |
| ART-04 | Turn a link into a markdown link | full | per article (high) |
| ART-05 | Move an article to another blog/category or set its position | full | per issue, several |
| ART-06 | Unpublish an article with a reason | full | per issue, a few |
| ART-07 | Mark the remaining languages as "no translation" | full | per issue, several |
| ART-08 | Comment, mention someone or a team, solve a thread | full, guest | per issue, many |
| ART-09 | Edit my own comment / mark comments as read | full, guest | weekly |
| ART-10 | Vote on an article | full | per issue, several |
| ART-11 | Check whether the link was already used | full | per article |
| ART-12 | Read the linked page's text inside OSMBC | full | per article, sometimes |
| ART-13 | Insert a language flag / emoji | full | per issue, a few |
| ART-14 | Get the event calendar text | full | per issue × language |
| ART-15 | Throw away my unsaved changes | full | rare |
| ART-16 | See who changed what in an article | full | rare |
| ART-17 | Run the German text analysis | full (DE) | rare |
| ART-18 | Let Claude write a first draft of an empty text | full, guest (config) | per article, often where enabled |
| ART-19 | Edit the lead picture article | full | per issue, once |
| ART-20 | Save although someone else changed the article | full, guest | rare |
| ART-21 | Find out why I can't change a text, the category or the blog | full | per issue, some |
| BLOG-01 | Open the current issue and see how far my language is | full | daily during an issue |
| BLOG-02 | Quickly fix an article in the blog overview | full | per issue, many |
| BLOG-03 | Read and edit the full text, two languages side by side | full | per issue |
| BLOG-04 | Change what the blog views show / filter articles | full | weekly |
| BLOG-05 | Set my language ready for review | full | per issue × language |
| BLOG-06 | Do my personal review and write the review comment | full | per issue × reviewer |
| BLOG-07 | Change my review comment | full | per issue, some |
| BLOG-08 | Correct texts in the Review tab / confirm a machine translation | full | per issue, many |
| BLOG-09 | Close my language (or confirm it was exported) | full | per issue × language |
| BLOG-10 | Export / download the issue | full | per issue × language |
| BLOG-11 | Translate the whole blog in one go | full (config) | per issue |
| BLOG-12 | Reopen a language, delete its reviews, copy texts from another language | full | rare |
| BLOG-13 | Edit the blog details (name, dates, status, categories, team) | full | rare |
| BLOG-14 | Look at the blog statistics | full | rare |
| BLOG-15 | See all blogs and close a finished one | full | per issue |
| BLOG-16 | Create a blog by hand | full | rare |
| BLOG-17 | Sort the TBC list into blogs | full | weekly |
| BLOG-18 | Find out why my language can't be closed and fix it | full | per issue, some |
| COL-01 | Collect a new link for the next issue | full | weekly, many |
| COL-02 | Search existing articles | full | weekly |
| COL-03 | Work through my inbox | full, guest | daily |
| COL-04 | Get a list of articles (my empty collections, trash, unwritten …) | full | weekly |
| COL-05 | See on the start page what needs to be done | full | daily |
| COL-06 | Collect a link from Mattermost | full | weekly, some |
| COL-07 | Collect a link with a First Draft | full, guest (config) | weekly, many where enabled |
| GST-01 | Log in with my OSM account | guest, full | per device / session |
| GST-02 | Submit a news link as a guest | guest | occasional |
| GST-03 | See what happened to my submitted links | guest | occasional |
| GST-04 | Answer a comment on my submission | guest | occasional |
| GST-05 | Write or correct the text of my submission | guest | occasional |
| USR-01 | Switch my language pair / language set (desktop) | full, guest | weekly |
| USR-02 | Change my profile (email, author name, public profile) | full, guest | rare |
| USR-03 | Try the guest view / log out | full | rare |
| USR-04 | Look at another editor's profile | full | rare |
| USR-05 | Find help (Help menu, wiki, version) | full, guest | rare |
| USR-06 | Choose the language I work in on my phone | full, guest | per device, sometimes |
| USR-07 | Choose which notifications I get, by mail or Mattermost | full, guest | once, then rare |
| USR-08 | Confirm my e-mail address | full, guest | once |
| LINK-01 | Say whether a link that can't be checked exists | full | per issue, some |
| LINK-02 | Look through all checked links / undo an answer | full | rare |
| AUTO-01 | See what OSMBC will do automatically next | full | weekly |
| AUTO-02 | Check the machine translations after Auto Translate | full | per issue × language |
| AUTO-03 | Undo an automatic review start | full | rare |
| AUTO-04 | React to "Auto Close could not close …" | full | per issue, some |
| AUTO-05 | Undo an automatic language close or blog close | full | rare |
| WIKI-01 | Read and search the wiki | full (config) | weekly |
| WIKI-02 | Create or edit a wiki page, insert an image | full (config) | weekly, some |
| WIKI-03 | See a page's history, compare, restore an old version | full (config) | rare |
| WIKI-04 | Move, rename or delete a wiki page | full (config) | rare |
| ADM-01 | Check the admin start page | full | weekly |
| ADM-02 | Edit a configuration (categories, votes, help menu, channels …) | full | rare |
| ADM-03 | Find users in the user lists | full | rare |
| ADM-05 | Search the change history | full | rare |
| ADM-06 | Give someone full access (or block them), handle a renamed OSM user | full | per new editor |
| ADM-07 | Change the First Draft prompt | full (config) | rare |

Counts: Article 21, Blog/Review 18, Collect/Inbox 7, Guest 5,
User/Profile 8, Link check 2, Automatic transitions 5, Wiki 4,
Admin/Config 6 — 76 in total (ADM-04 removed, its number not reused).

---

## Article

Main screen: `views/article/article.pug` + `article_mixin.pug`, rendered
through `article/article_all_column.pug` (`routes/article.js`
`renderArticleId`). Client logic: `public/javascripts/article_view.js`.
Comments: `views/article/commentArea.pug`.

### ART-01 — Open an article and see where it stands
- **Goal:** "I want to see what this article is about and which languages
  are still missing."
- **Role:** full; guests see their own articles (R-GUEST).
- **Frequency:** per article, very high — every edit, translation and
  comment starts here.
- **Preconditions/limits:** guests only for articles open to them
  (R-GUEST). Fields may be read-only (R-LOCK).
- **Steps:** edit icon (`fa-edit`) in a blog view, a title in the inbox /
  search / lists, or `#12345` in a comment (pasted OSMBC article URLs are
  turned into `#12345` automatically) → `/article/<id>`. The page shows
  **Blog Date**, **Blog** (the label is a link to the blog), **Category**
  with its description, **Predecessor** (full only), vote buttons (full
  only), a red **"N doub."** button if the link was used before, the
  language badges with the legend ("green: Article is ready", "light
  blue: Article is empty", "grey: No Translation", "black font: language
  closed"), **Title**, **Collection** (guests: **Submission**), the link
  area, the card "Links to check" (LINK-01), then one text field with
  live preview per shown language, comments, "Votes & Tags ...", "Links
  used in other Post", "History".
- If a guest collected the article, full users see "This article was
  collected by our guest user <name>."
- Which languages are shown: the user's language pair / set (USR-01); the
  set "Active" shows every active language.
- **Screens and controls:** `article.pug` `#blog`, `#categoryEN`,
  `#categoryDisplay`, `#predecessorId`, `#voteButtons`,
  `+languageDisplay`, `#title`, `#collection`, `#linkArea`,
  `#linkCheckCard`, `article_all_column.pug`.
- **Mobile:** only the mobile language is shown, with **Show XX** for the
  second language of the desktop pair (ART-03). Hint: the header blocks
  stack above the text field, so the text starts far down.

### ART-02 — Write or fix the text of an article in my language and save it
- **Goal:** "I want to write the news text in my language and have it
  stored."
- **Role:** full (guest variant: GST-05).
- **Frequency:** per article × language, the most frequent action.
- **Preconditions/limits:**
  - The field of a closed or exported language is read-only (R-LOCK).
  - Save is refused on a conflict (R-CONFLICT).
  - Category **Picture**: Save first checks the feature image
    (`/article/checkfeatureimage`); a failing check shows the message at
    the field and does **not** save (ART-19).
  - Unpublished / Trash without reason: Save stops at the reason field
    (ART-06).
  - `-` or `no translation` = this language is not wanted (the field hint
    says "'no translation' or '-' to specify no translation wanted.").
  - Warnings under the field while typing (they do not block Save):
    "Please shorten […]", "Please check links (e.g. …), some looks not to
    be in collection, nor be a translation link", "Please use a link from
    collection in article.", "Link … is used twice in markdown",
    "Feature image "…" must be a relative path starting with /".
- **Steps:** open the article (ART-01) → type into the text field of the
  language (Markdown; `^text^` = superscript; live preview below; a red
  "unsaved" badge and a yellow field show the change) → **Save**
  (`#saveButton`, top right). Save also stores whatever is typed in the
  comment box (same request since #914: either both or nothing). Leaving
  the page with unsaved changes asks first (`beforeunload`).
- **Screens and controls:** `+saveButton` / `+cancelButton` in
  `.col-md-7.text-end.d-none.d-lg-block`, `.markdownEdit`,
  `.markdownMessage`, `#<field>_unsaved`, hidden `#addCommentOnSave`.
- **Mobile:** below 992 px the top buttons are replaced by a **save bar
  at the bottom** (`.osmbc-save-bar`: **last Version**, **Save**) that
  appears only once something changed. Hint: `beforeunload` is unreliable
  on mobile browsers.

### ART-03 — Translate an article with a translation service
- **Goal:** "I want a machine translation into my language that I only
  have to correct."
- **Role:** full (the translate routes are full-only).
- **Frequency:** per article × target language, very high in the
  translation phase.
- **Preconditions/limits:**
  - An entry "Translate XX->YY" appears only if XX has a text, YY is
    **empty**, and YY is not locked (R-LOCK). The menu is built when the
    page loads: to translate again, empty YY, **Save**, and use the menu
    on the reloaded page.
  - Only languages shown on the page (language pair / set) are offered.
  - Services come from the profile field "Translation Services Used (One
    to One)": "Deepl Translator API" (`deeplPro`, needs the server's DeepL
    key, else the request fails), "DeeplTranslator Online" (`deepl`, opens
    the DeepL website in a new tab — copy the result back by hand),
    "Simple Text Copy" (`copy`). No service chosen = the menu only shows
    "Configure your Translation services".
  - "Translate into many": entries "Translate XX->YY,ZZ" only if the
    config `manyTranslationEnabled` is not `false`, the service is in
    "Translation Services Used (One to Many)" and at least two target
    languages are empty.
  - DeepL API and copy translate the Markdown; the online variant takes
    the preview text.
- **Steps:** menu **Translate** (`#articleTranslateMenu`, only on the
  article page) → under "Use <service>:" choose "Translate XX->YY" → the
  entry shows "Please Wait", then a check mark (or a cross on error) → the
  text appears in the YY field, **unsaved** → check → **Save** (ART-02).
- **Screens and controls:** `article_mixin.pug` `translationMenu`,
  `articleTranslateMenu`; `article_view.js` `translate()`.
- **Mobile:** no menu; above the empty field of the mobile language one
  button **Translate from XX** per language with text (EN first), per
  service if several; "Configure a translation service to translate from
  …" if none. Below the field **Show XX** / **Hide XX** opens the second
  language of the desktop pair, and **Translate → XX** translates into it
  in one tap (only while the mobile language has text and XX is empty).

### ART-04 — Turn a link into a markdown link
- **Goal:** "I want the link in my text without typing Markdown by hand."
- **Role:** full.
- **Frequency:** per article, high.
- **Preconditions/limits:** the links come from the **Collection** field;
  only editable text fields receive inserts.
- **Steps:** (a) select a word in the text field and paste a URL →
  `[word](url)`; paste without selection → `[](url)`; (b) desktop ≥ lg:
  drag a link badge from the link area into the field (hint "Drag me to a
  markdown field, or paste an URL into selected text to create an
  markdown link."); drag a language link (two-letter badge after the
  link) for a "translated page" link; (c) below lg: buttons **+ Link**
  (wraps the selected text) and **+ translated** next to each link; they
  insert into the field edited last.
- **Screens and controls:** `#linkArea` built by `onchangeCollection()`,
  `linkInsertButtons()`, `insertIntoMarkdown()`, `pasteEvent`.
- **Mobile:** one block per link: the link badge, **+ Link**,
  **+ translated** and a **⋯** menu ("Readable text", "Page content",
  "Translated page (XX)"). Drag & drop is not needed any more.

### ART-05 — Move an article to another blog/category or set its position
- **Goal:** "This news belongs into next week / into another category /
  at the top of its category."
- **Role:** full (guests: the blog field is read-only on the article
  page).
- **Frequency:** per issue, several.
- **Preconditions/limits:**
  - Which blogs are offered: R-BLOGFIELD (never closed blogs; Trash only
    for saved `--unpublished--`; edit blogs where my first language is
    closed are missing).
  - Locked by R-LOCK: as soon as any language with text is closed or
    exported, or the blog is closed, blog / category / predecessor offer
    only the current value.
  - Moving into a blog with closed or exported languages fills the empty
    texts of those languages with `no translation` (#1133).
  - Category: the list is the target blog's category list (as stored in
    the blog), shown as "left / right" language name. The category
    `-- no category yet --` counts as "not written" for review start and
    close (BLOG-18).
  - **Predecessor** (full only): "None", "First", or "after" another
    article of the same category; options whose own predecessor is
    locked are disabled.
- **Steps:** article page → **Blog**, **Category** (description shown
  below), **Predecessor** → **Save**.
- **Screens and controls:** `+blogSelector`, `#categoryEN`,
  `#predecessorId`; blog list from `routes/layout.js`.
- **Mobile:** native selects; Save in the save bar.

### ART-06 — Unpublish an article with a reason
- **Goal:** "This news is a duplicate / too old / not relevant; it must
  not be published."
- **Role:** full.
- **Frequency:** per issue, a few.
- **Preconditions/limits:**
  - A reason is required (client: the field is marked "Choose a reason
    for unpublishing."; model: "Missing reason for unpublishing
    article.").
  - Trash is offered only once the article is **saved** as
    `--unpublished--`: unpublish first, then move to Trash in a second
    save (R-BLOGFIELD).
  - Locked like the category (R-LOCK).
  - Saving writes an automatic comment "#solved because set to
    --unpublished--. Reason: …" — this **solves** the comment thread.
  - Unpublished articles don't count as missing anywhere (review start,
    close).
- **Steps:** category `--unpublished--` (or blog Trash) → row **Reason**
  appears right below the category → choose `old`, `doublette`, `not
  relevant`, `merged into`, `reported earlier`; optional reference ("e.g.
  link to the other article") → **Save**.
- **Screens and controls:** `#unpublishReasonRow`, `#unpublishReason`,
  `#unpublishReference`, `showHideUnpublishReason()`,
  `checkUnpublishReason()`. Test: `test/uc.article/uc.article.unpublish.test.js`.

### ART-07 — Mark the remaining languages as "no translation"
- **Goal:** "This news is only for some languages; the others should not
  show it as missing."
- **Role:** full.
- **Frequency:** per issue, several.
- **Preconditions/limits:**
  - The button **no translation to rest** is shown only if some active
    language is empty and not locked, and it turns invisible as soon as
    anything on the page is unsaved (no hint why — save first).
  - It sets `no translation` in all empty active languages **except the
    user's own main language** (`setNoTranslationForEmpty` skips
    `user.mainLang`).
  - Alternative per language: type `-` or `no translation` and Save.
- **Steps:** below the language legend → **no translation to rest** →
  page reloads.
- **Screens and controls:** `+noTranslationButton`, `#noTranslationForm`
  → `POST /article/:id/notranslation`.

### ART-08 — Comment, mention, solve
- **Goal:** "I want to ask the author or another team something, or tell
  that it's done."
- **Role:** full, guest (guests: R-GUEST).
- **Frequency:** per issue, many — main channel between teams.
- **Preconditions/limits:**
  - `@name` mentions a user, `@DE` a language team, `@all` everybody. The
    name must match exactly and end there (`@derFredX` is no mention of
    `@derFred`, `@DEx` none of `@DE`).
  - Every new comment sets the thread to **open** again, unless it
    contains `#solved`; `#open` reopens explicitly. Editing a comment
    changes the status only if the edited text contains `#solved` /
    `#open`.
  - **Solve Comment** is only shown while the thread is not solved.
  - Empty comments are refused ("Empty Comment Added").
  - Guests may comment only where they may open the article (R-GUEST);
    a guest mentioned in a comment may answer.
  - Writing a comment marks all earlier comments as read for the writer.
- **Steps:** comment box below the texts (placeholder explains `@LANG`,
  `#solved`, `#open`, `@OSMUser`) → **Add Comment**, or **Solve Comment**
  (appends ` #solved`). The heading "Comments (open|solved)" has a reload
  icon ("Reload comments"). Comments older than a day show date and time
  (tooltip: exact time). A comment typed before **Save** of the article
  is stored with the article (ART-02).
- **Screens and controls:** `commentArea.pug` `form#AddComment`,
  `data-submit`, `data-redraw`.
- **Mobile:** growing comment field, tap-sized buttons.

### ART-09 — Edit my own comment / mark comments as read
- **Goal:** "I want to fix my typo" / "I have read this, stop showing it
  in my inbox."
- **Role:** full, guest.
- **Frequency:** weekly.
- **Preconditions/limits:** only the writer may edit ("Only Writer is
  allowed to change a commment"); there is no delete. "Mark as read"
  marks this comment **and all before it** as read for me.
- **Steps:** pencil button ("Edit comment") next to my comment → text
  field → **Update** / **Cancel**. Envelope button ("Mark as read") at the
  end of an unread comment.
- **Screens and controls:** `commentArea.pug` `#EditComment<i>`,
  `#EditCommentForm`, `markCommentRead`.

### ART-10 — Vote on an article
- **Goal:** "I want to show that I like / doubt this news."
- **Role:** full.
- **Frequency:** per issue, several.
- **Preconditions/limits:** the votes are configured by admins (config
  `votes`: name, icon, `displayAtTop`, description). Votes are not locked
  by closing. Tags exist in the routes (`setTag`/`unsetTag`) but have no
  UI.
- **Steps:** vote buttons at the top (`displayAtTop`) or in the table
  "Votes & Tags ..." at the bottom (with names of voters and description)
  → click toggles my vote. In the blog views the vote labels (chosen in
  the view options, BLOG-04) toggle too.
- **Screens and controls:** `voteButtons.pug`, `voteButtonsList.pug`,
  `mixins.pug` `voteButton`, `voteLabel`.

### ART-11 — Check whether the link was already used
- **Goal:** "I don't want to publish the same news twice."
- **Role:** full.
- **Frequency:** per article.
- **Preconditions/limits:** links listed in the config `ignoreforsearch`
  ("Not a Doublette Link") are not counted. The table shows up to five
  other articles per link.
- **Steps:** red **"N doub."** button → jumps to "Links used in other
  Post" (link, article, category, blog); link badges marked "#(Check for
  Doublette)"; links already used are highlighted in the preview.
- **Screens and controls:** `+doublettesButton`, `#doublettes`
  (`table-responsive`).

### ART-12 — Read the linked page's text inside OSMBC
- **Goal:** "I want to read the source without leaving OSMBC."
- **Role:** full.
- **Frequency:** per article, sometimes.
- **Preconditions/limits:** the server fetches the page (10 s timeout,
  private addresses blocked); some sites refuse.
- **Steps:** desktop: one of the two text icons before a link (readable
  text / page content) → shown in the row **Text** below; click again to
  hide. Mobile: **⋯** → "Readable text" / "Page content".
- **Screens and controls:** `clickAndLoadLinktext`, `#linkTextPlainRow`,
  `GET /article/readability`.

### ART-13 — Insert a language flag / emoji
- **Goal:** "I want the small flag that marks a link in another language."
- **Role:** full.
- **Frequency:** per issue, a few.
- **Preconditions/limits:** flags come from the config `languageflags`
  ("Language Indicator Icons"). **Not on phones** (the row is hidden).
- **Steps:** click a flag below the texts → copied to the clipboard
  ("… flag is copied to clipboard"), paste into the text; or drag it in
  ("Click to copy to clipboard, or use drag and drop."). Emoji shortcuts
  from the same config render in the preview.
- **Screens and controls:** `#languageFlags`, `myclick`,
  `ondragstartflag`.

### ART-14 — Get the event calendar text
- **Goal:** "I want the upcoming events table without typing it."
- **Role:** full.
- **Frequency:** per issue × language.
- **Preconditions/limits:** only for the article in category **Upcoming
  Events**; the field placeholder says "Calendar will be generated from
  OSMCAL when starting review." — starting the review of a language
  (BLOG-05 or AUTO) fills the text automatically **if it is empty or
  shorter than 10 characters** (author `OSMCAL`). Event filter, flags and
  translations come from the configs `eventsfilter`, `calendarflags`,
  `calendartranslation`.
- **Steps:** **(Re)Generate Calendar** below the field (only if the
  field is not locked) → text filled from osmcal → **Save**.
- **Screens and controls:** `articleMarkdown` mixin, `getEventTable()` →
  `POST /tool/getEventTable` (full).
- **Mobile:** hint: the generated table is wide.

### ART-15 — Throw away my unsaved changes
- **Goal:** "I messed up, give me the saved version back."
- **Role:** full.
- **Frequency:** rare.
- **Preconditions/limits:** only unsaved changes; saved changes are
  undone by editing again (history: ART-16). A First Draft is already
  saved (ART-18).
- **Steps:** **last Version** (`#cancelButton`; mobile: in the save bar)
  → reload.

### ART-16 — See who changed what in an article
- **Goal:** "Who wrote this, and what did the text look like before?"
- **Role:** full.
- **Frequency:** rare.
- **Preconditions/limits:** comments are not in this table.
  Translation services appear as users (`deeplPro API Call`, `Copy
  User`, `ClaudeAI`, `OSMCAL`).
- **Steps:** table **History** at the bottom (user, what, change with
  inserted/removed text, when); info icon → single change `/changes/<id>`.
  On xs: link **[changes]** → `/changes/log?table=article&oid=<id>`
  (ADM-05).

### ART-17 — Run the German text analysis
- **Goal:** "Ich möchte meinen deutschen Text auf Lesbarkeit prüfen."
- **Role:** full, DE text only.
- **Frequency:** rare.
- **Preconditions/limits:** only below a non-empty DE field; sends the
  preview text to an external site in the same tab (save first).
- **Steps:** link **WORTLIGA Analyse (Aufruf einer externen Seite)**.

### ART-18 — Let Claude write a first draft of an empty text (new)
- **Goal:** "I want a first text from the linked page that I only have to
  polish."
- **Role:** users in `FirstDraftConfig.visibleFor` (list of names,
  `full` = all full users, `guest` = full users and guests); nobody if
  not set or no API key.
- **Frequency:** per article where enabled.
- **Preconditions/limits:**
  - Only for **empty**, not locked languages that are shown on the page,
    and only if the collection contains a URL (one entry per URL).
  - The draft is **saved at once** as user `ClaudeAI` (history shows
    Claude's text vs. your edits). Discarding = delete the text + Save.
  - If the field already has typed text: "Markdown XX is not empty,
    replace it?".
  - Full users' drafts get the current issue as context (varied wording).
  - Failure: red cross, the tooltip carries the error.
- **Steps:** menu **First Draft** → "XX -> <url>" → spinner → check mark,
  text in the field.
- **Screens and controls:** `firstDraftMenu`, `.firstDraftItem`,
  `article_view.js` `firstDraft()` → `POST /article/:id/firstdraft/:lang`.
- **Mobile:** buttons **First Draft <url>** above the empty field.

### ART-19 — Edit the lead picture article (new)
- **Goal:** "I want this week's lead picture with caption and licence."
- **Role:** full.
- **Frequency:** per issue, once.
- **Preconditions/limits:** category **Picture**. On Save each changed
  language text is checked: the feature image must be a **relative path
  starting with `/`** that exists under the configured "Feature Image
  Base URL"; otherwise the message is shown at the field and nothing is
  saved. Caption footnote links like `[[1](#wn851_12345)]` must point to
  an article of this issue that is published, else the language can't be
  closed (BLOG-18).
- **Steps:** as ART-02 in the Picture article.
- **Screens and controls:** `checkFeatureImageBeforeSave()`,
  `POST /article/checkfeatureimage`, `util/anchorCheck.js`.

### ART-20 — Save although someone else changed the article (new)
- **Goal:** "OSMBC says the field was already changed — how do I keep my
  text?"
- **Role:** full, guest.
- **Frequency:** rare.
- **Preconditions/limits:** R-CONFLICT. Nothing of the failed save is
  stored, also not the comment.
- **Steps:** copy your text, reload the article, merge, **Save**.

### ART-21 — Find out why I can't change a text, the category or the blog (new)
- **Goal:** "The field is grey / the select offers nothing — why?"
- **Role:** full.
- **Frequency:** per issue, some (late teams, fast teams).
- **Preconditions/limits:** R-LOCK (closed/exported language, closed
  blog), R-BLOGFIELD (blog not offered), guest rules (R-GUEST), conflict
  (R-CONFLICT).
- **Steps:** look at the language badges (black font = closed) and the
  blog header (BLOG-01); ask the team of the closed language to reopen
  (BLOG-12) or reopen yourself, change, close again.

---

## Blog / Review

Screens: `views/blog/blogheader.pug` (progress, status buttons, review
cards, tabs, export, link card) with `blog_overview.pug`,
`blog_full.pug`, `blog_review.pug`; client script and status buttons in
`blog_mixin.pug`; `blog_edit.pug` for "[Edit Blog Detail]". Routes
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
  **[Edit Blog Detail]**.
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
  text); leaving the field also saves (desktop habit). Status badge
  "saving …" → "saved". While the article has no text, the button reads
  **Open Editor** and opens the article page. Saves run in the background
  (no reload).
- **Screens and controls:** `displayOverviewRow`, `+inlineEditorButtons`,
  `saveInlineEditor()` → `POST /article/:id/setMarkdown/:lang`.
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
  TBC, Inbox). Filters: "disable written articles", "disable more actual
  edits", "disable own collections", "disable other collections",
  "disable No or Solved Comments" (Overview/Full). Active filters show a
  yellow box with a close button at the top.
- **Steps:** filter icon tab (desktop) or scroll to **Options** → tick an
  option → page reloads. Overview has a "Symbol Legend" and "Filter
  Explanation" below.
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
  type into "Please Type your Review here" → **Review**, or **Stop
  review** (ends without a comment). Links **[changes]** in the card show
  the language's text changes since the review start (per reviewer: their
  changes).
- **Screens and controls:** `reviewBlog` mixin, `action` values
  `startpersonalreview` / `stoppersonalreview` / `comment` →
  `POST /blog/:id/setReviewComment`.
- **Mobile:** the card of the mobile language only; Review at the right
  under the thumb.

### BLOG-07 — Change my review comment
- **Goal:** "I want to add something to my review comment."
- **Role:** full.
- **Frequency:** per issue, some.
- **Preconditions/limits:** only my own comment (else 403), only while
  the language is not closed.
- **Steps:** pencil ("Edit review comment") next to my comment → edit →
  **Change**.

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
    counts as human-checked. Saving an edit also removes the marker.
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
  (XX)?" → reload, status "Close XX". Also in [Edit Blog Detail]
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
  all languages" / "Download corresponding Headers."; or the preview tabs
  per language (`/blog/<name>/preview?lang=XX`, **Edit** goes back).

### BLOG-11 — Translate the whole blog in one go
- **Goal:** "Fill every empty text in my language with a machine
  translation."
- **Role:** full, only if the config `blogTranslationVisibleFor` is
  `full` or lists the user.
- **Frequency:** per issue (mostly replaced by Auto Translate, AUTO-02).
- **Preconditions/limits:** menu entries for the first two languages of
  the pair and the user's services; hidden for a closed target; refused
  if the target is closed/exported or the blog is closed. Skips **Upcoming
  Events**, `--unpublished--`, articles with a text in the target, and
  sources with `no translation`. Only active server services work (DeepL
  API, copy); "DeeplTranslator Online" does nothing here. A failing
  article gets the comment "Problem with translation". No progress bar —
  the page reloads at the end.
- **Steps:** menu **Translate Blog** → "Translate XX->YY" → wait → reload.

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
  - **Delete Review** — when not closed and a review exists; removes all
    review entries ("Delete all reviews of WNxxx (XX)?"). Auto Review
    Start may start it again (AUTO-03).
  - **Copy From XX** / **Set empty articles to no translation** — only
    when not closed, no review yet, and the config
    `copyLanguageFromAnother` names a source for this language. Fills
    only **empty** texts; refused if the target is closed/exported or the
    blog closed. No confirmation.
- **Steps:** **[Edit Blog Detail]** → table (Language, Status, Review
  Start by, Review Start Time, Review, Download, Action, Special) →
  button. "Action" holds the normal status buttons (BLOG-05/09).
- **Screens and controls:** `blog_edit.pug` view mode.
- **Mobile:** hint: 8-column table.

### BLOG-13 — Edit the blog details
- **Goal:** "Fix the dates, status, categories or the team line of an
  issue."
- **Role:** full.
- **Frequency:** rare.
- **Preconditions/limits:** status must be `open`, `edit`, `closed` or
  `trash`. Categories as YAML (order = heading order). Team (XX)
  overrides the automatic team line. Setting status `closed` locks the
  whole blog (R-LOCK); setting it back to `edit` undoes Auto Blog Close.
- **Steps:** [Edit Blog Detail] → **Edit** → Name, Period (two text
  fields), Status, Categories, Team (XX) → **OK** / **Cancel**. **List of
  all articles** opens the article list of the blog.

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
- **Mobile:** only the mobile language column, no Close.

### BLOG-16 — Create a blog by hand
- **Goal:** "There is no blog to collect into."
- **Role:** full.
- **Frequency:** rare (Auto Edit creates the next blog, AUTO-01).
- **Preconditions/limits:** the menus are on admin pages and on user pages (desktop only). The new blog is named after the newest `WN…` blog plus one, its period follows that blog's end date, status `open`, and it gets the empty articles of the config `newArticles`. Every click creates one more blog; with Auto Edit on this is rarely needed.
- **Steps:** admin page menu **Tools → Create Blog**, or on a user page
  **UserLists → Create Blog** (desktop) → page "Create Blog Page" →
  **Create Blog** → blog list of open blogs. The page text still says a
  blog is created "every tuesday" (outdated; the time is set by the
  admins).

### BLOG-17 — Sort the TBC list into blogs
- **Goal:** "Links sent from Mattermost should go into the right issue."
- **Role:** full.
- **Frequency:** weekly.
- **Preconditions/limits:** the menu entry **TBC** appears only when TBC
  holds articles not written in my first language; with no own TBC
  articles it is hidden below 576 px. Fallback: **Search → TBC**.
- **Steps:** **TBC** → list with collectors → edit icon → set blog and
  category (ART-05) → **Save**. Option "disable other collections".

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
  - **Search** is enabled from 2 characters.
  - For a URL OSMBC fetches the page title as title; if that fails the
    title is "Something is wrong with url" and the collection gets
    "Please Review URL: …".
  - Up to 15 hits are shown ("Show All" for more); a hint above the title
    says "The search found N article(s) above. Please check that this is
    not a duplicate." and the title is then **not** focused.
  - **OK** is enabled from 6 characters of title.
  - Blog field: R-BLOGFIELD (default: the first open blog).
- **Steps:** menu **Collect** → paste link or words → **Search** → check
  the hits (tap a row for the texts) → "Create Article": Blog, Category
  (description shown), Title, Collection → **OK** → the new article opens
  (ART-02).
- **Screens and controls:** `collect.pug`, `GET /article/searchandcreate`,
  `POST /article/create`. Tests: `test/collect/uc.collect*.test.js`.
- **Mobile:** category names in the mobile language; Search next to the
  field.

### COL-02 — Search existing articles
- **Goal:** "Did we have this before? Where is that article?"
- **Role:** full.
- **Frequency:** weekly.
- **Preconditions/limits:** full users only (guests search only through Submit Link, GST-02). Full-text search over the articles (all blogs, newest blog first); no create form here.
- **Steps:** **Search → Search** → same page without the create form.

### COL-03 — Work through my inbox
- **Goal:** "Show me the comments that are meant for me or my team."
- **Role:** full, guest.
- **Frequency:** daily.
- **Preconditions/limits:**
  - Only articles in **open** and **edit** blogs from the menu lists
    (R-BLOGFIELD — not closed blogs, not an edit blog where my first
    language is closed, not Future/TBC/Trash).
  - **Solved** threads never appear.
  - Per article one list: a direct `@me` anywhere in the thread wins over
    a language mention; then my first language (or `@all`), then my second
    language — the desktop pair, not the phone language.
  - Only unread comments (after my last "read" mark), unless "show read
    messages".
  - Guests: only direct mentions, only comments mentioning them.
  - Menu badges: unread direct mentions, and (full) unread mentions of my
    first and second language.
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
  that have no text in my main language, not in closed blogs (see "Could
  not classify" at the end).
- **Steps:** **Search** menu → "My Empty Collections", "Trash", "TBC",
  "Future", "No Blog"; or a badge in the start page table (unwritten /
  written in a language) → `articlelist.pug`.

### COL-05 — See on the start page what needs to be done
- **Goal:** "What is going on, what should I do now?"
- **Role:** full.
- **Frequency:** daily.
- **Preconditions/limits:** guests get their own start page (GST-03). Rows = active languages (used in open/edit blogs, plus your own); badge links to article lists for full users. "Next Automatic Action" only if automatic transitions are on and something is planned.
- **Steps:** `/` → "Blogs to work on (more)": table languages × blogs
  (open blogs: pending/auto/written; edit blogs: closed check mark, review
  count, not written, auto, written; badges link to article lists),
  "Badge legend", "Current Users", "Full Visitors Today", "Guest Visitors
  Today", "Welcome To The Team", **Next Automatic Action** (AUTO-01),
  "Admin View — click here", and (≥ lg) "Last Changes (more)".
- **Mobile:** the legend opens on tap, the row of the mobile language is
  the tall one; no admin link, no last changes.

### COL-06 — Collect a link from Mattermost (new)
- **Goal:** "I want to drop a link from the chat into OSMBC."
- **Role:** full (any OSMBC user whose Mattermost name is known).
- **Frequency:** weekly, some.
- **Preconditions/limits:** the instance must have the Mattermost
  integration set up (command/webhook to `/slack/create/<team>`, config
  `slacktool`). Your profile field **Mattermost User** must match your
  Mattermost name, else the bot answers "I never heard from you…" (or
  "registered more than once"). The text must be a URL ("Please enter an
  url."). The article lands in **TBC** with the page title.
- **Steps:** in Mattermost send the link with the configured command →
  answer "Article: … created in your TBC Folder." → sort it (BLOG-17).

### COL-07 — Collect a link with a First Draft (new)
- **Goal:** "When I collect, give me a draft text right away."
- **Role:** as ART-18 (`FirstDraftConfig.visibleFor`).
- **Frequency:** weekly, many where enabled.
- **Preconditions/limits:** only when the search text is a URL. Language:
  my main language (phone: mobile language). New link: the draft starts
  at once; link already found: only on **First Draft (XX)**. Claude may
  also replace the page title and the category, unless you changed them.
  **Save with draft** needs a title and a draft; **Save link only** saves
  without (the draft is still in the history as `ClaudeAI`, removed).
- **Steps:** COL-01 → "Draft XX" area: "Claude is writing a first draft
  …" → edit the draft (preview below) → **Save with draft** / **Save link
  only** / **Cancel**.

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
  may also offer "Login with Local Passwort" (test setups).
- **Steps:** `/login` → **Login with OpenStreetMap OAuth 2.0** → OSM asks
  for permission → back to the start page.

### GST-02 — Submit a news link as a guest
- **Goal:** "I want to suggest a news item for the weekly."
- **Role:** guest.
- **Frequency:** occasional.
- **Preconditions/limits:** blog field: open blogs and Future only.
  Hint: "Please check your link for duplicates before submit it."
- **Steps:** menu **Submit Link** → as COL-01 ("Submission" instead of
  "Collection") → **OK**.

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
- **Role:** full, guest.
- **Frequency:** weekly.
- **Preconditions/limits:** desktop only (phones: USR-06). Pages show two
  language menus; the article page up to the profile's "Num Languages"
  (two/three/four). A chosen language can't be chosen twice. Language
  sets: save the current choice as a set ("Add Set"), choose a set, "Delete
  Set", "Active" = all active languages, "Individual" = back to single
  menus.
- **Steps:** coloured language menus at the right of the menu bar →
  choose.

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
- **Steps:** avatar (menu bar; in the side panel with your name) →
  "Edit OSMBC User …" → fields → **Save**. Below: heatmap (≥ md),
  history.
- **Mobile:** explanations next to fields are hidden below md.

### USR-03 — Try the guest view / log out
- **Goal:** "What does a guest see?" / "Log me out."
- **Role:** full.
- **Frequency:** rare.
- **Steps:** own profile → **Switch temporary to Guest** (badge "User is
  testing guest mode"; back with **[Switch back to full]** on the guest
  profile) / **logout user**.
- **Preconditions/limits:** logout only on the own profile page.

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
- **Role:** full, guest.
- **Frequency:** per device, sometimes.
- **Preconditions/limits:** mobile mode only; stored separately from the
  desktop pair (desktop choice unchanged). Choice: active languages and
  the user's own. Menu-bar badges and the Inbox still use the desktop
  pair.
- **Steps:** language pill at the top right (`#mobileLangMenu`) → choose.
  Test: `test/layout/uc.mobilelanguage.test.js`.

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
    defined comments** (comments mentioning one of the chosen languages or
    your own name — tick your name, else you miss personal mentions),
    **Thread Mentioning** (also threads where you, or people in your list,
    wrote before; works through the names in "Mail defined comments").
  - **Mail Change in Review Status**: review start/comments/close of the
    chosen languages.
  - Language channels in Mattermost are set by admins (ADM-02
    `slacknotification`).
- **Steps:** profile → fields → **Save**.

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
- **Steps:** [Edit Blog Detail] → **Delete Review** (BLOG-12); empty the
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
- **Steps:** language: [Edit Blog Detail] → **Reopen**; blog: [Edit Blog
  Detail] → **Edit** → Status `edit` → **OK** (BLOG-13).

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
  does**, config links grouped Calendar / Editor Info / Pictures / Blog /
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
  warnings are shown after **OK**. `licenses` is read by no code.
- **Steps:** admin page → config link → edit → **OK**.

### ADM-03 — Find users in the user lists
- **Goal:** "Find the account of a new editor."
- **Role:** full.
- **Frequency:** rare.
- **Preconditions/limits:** full users only; the **UserLists** menu is not shown on phones. Sorting by "OSMBC Changes" counts over all users and is slower.
- **Steps:** **UserLists** (admin pages, desktop user pages) → List
  Active / List Guest / List Full User Testing Guest / List Denied / List
  All / Who Is Online → 100 per page ("« Previous", "Page x of y (n
  users)", "Next »"), **Search OSM name, author name or Mattermost name**,
  sort by column → name opens the profile. **Create** makes an empty
  user (name editable until first login).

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

### ADM-07 — Change the First Draft prompt (new)
- **Goal:** "Claude's drafts should be shorter."
- **Role:** users in `FirstDraftConfig.visibleFor` only (others: 403).
- **Frequency:** rare.
- **Preconditions/limits:** the link is shown only to users in `FirstDraftConfig.visibleFor`; others get "First Draft is not enabled for <name>" (403). The default prompt is copied into the database on first start; later edits only here.
- **Steps:** admin page **First Draft Prompt (Claude)** → text → **OK**.

---

## Mobile mode (secondary)

The October inventory of hidden controls is mostly obsolete; see
R-MOBILE. Remaining hints for the UX review (not verdicts):

- Desktop-only by design: export, admin, Close Blog, flags, second
  language in the blog views, Translate Blog.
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
- **Mail on comment edit** checks only the edited comment for "Mail
  defined comments", not the thread ("Thread Mentioning" is built but not
  used) — known open question.
- **`Article.copyToBlog`** and **`/usert/createApiKey`** have no UI entry;
  **tags** (`setTag`) have routes but no UI.
- **"no translation to rest"** skips `user.mainLang`, a field that may be
  stale or missing for users with a language array; which language is
  really skipped depends on the stored data.
- **Guest article page:** the Translate menu is shown with only
  "Configure your Translation services", which leads to a guest profile
  without that setting.
- **`help/*.md`** pages and `/changelog` (rendered CHANGELOG) exist but
  are not linked by the default help menu.
- **Tools menu** in the normal layout holds two hard-coded external links
  (team chat, skills list) — instance data in the code.
- **Public profile** is generated for the saving user, not for the edited
  user (known issue).
