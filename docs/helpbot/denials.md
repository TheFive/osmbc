# OSMBC denials catalogue: where an action is refused, hidden or locked

Built from the code of branch `feature/help-bot` (state of `master` after
4.11.1, 2026-11-28), read only; nothing was run. Two uses:

1. **Help bot:** answers to "why can't I …?" — every entry names the exact
   condition, what the user sees and who can change it.
2. **Bad error messages:** every entry rates its message; the worst are
   listed first.

Use-case IDs (ART-05, BLOG-09 …) and the shared rules R-LOCK, R-BLOGFIELD,
R-GUEST, R-STATUS, R-MOBILE, R-CONFLICT refer to
[`docs/mobile/use-cases.md`](../mobile/use-cases.md). Line numbers are
`file:line` in this branch; they drift with every change, so search for
the quoted code when a number no longer fits.

**Kind:** `domain` = the context does not fit (role, status, lock, input);
`config` = an admin switched it off or did not configure it; `technical` =
key wrong, credit/quota used up, service unreachable, or a bug.

**Who can fix:** "the user", "any full user", "an admin" (a full user doing
admin-page work, or whoever edits the server config — there is no admin role
in the code, see use-cases.md "How to read this"), "nobody (by design)".

**Message quality:** `good` (says what and why, user can act), `unclear`
(something is said, but not why or what to do), `misleading` (points to the
wrong cause or looks like success), `none` (silent, or the control is just
missing).

Entries marked *(not verified by running)* follow from reading the code
only and need a test before the bot relies on them.

---

## Summary

| Area | domain | config | technical | total |
|------|-------:|-------:|----------:|------:|
| Article | 19 | 4 | 7 | 30 |
| Blog / Review | 14 | 6 | 3 | 23 |
| Collect / Inbox | 5 | 0 | 3 | 8 |
| Guest | 8 | 2 | 2 | 12 |
| User / Profile | 9 | 3 | 2 | 14 |
| Wiki | 5 | 4 | 0 | 9 |
| Automatic transitions | 4 | 1 | 3 | 8 |
| Admin / Config | 6 | 4 | 2 | 12 |
| External services | 0 | 1 | 9 | 10 |
| **Total** | **70** | **25** | **31** | **126** |

Counted by the first kind and the first rating of each entry (several
entries have two, e.g. "config / domain"). Message quality: good 37,
unclear 27, misleading 13, none 48 (many of the "none" are a missing
control that is fine by design, e.g. votes for guests); ADM-D01 only
refers to GST-D01.

### Worst messages

Entries rated unclear / misleading / none, ordered by how often an editor
or guest would hit them (judged from the use-case frequencies, not
measured). The top 10 are the ones to fix first.

| # | Entry | What the user gets | Quality |
|--:|-------|--------------------|---------|
| 1 | [ART-D02](#art-d02--change-title-blog-category-position-or-collection-of-an-article-in-a-locked-issue) | category/blog/position greyed out, title read-only, no hint which language locked it | unclear |
| 2 | [ART-D01](#art-d01--change-the-text-of-a-closed-or-exported-language) | text field read-only, only legend "black font: language closed" | unclear |
| 3 | [BLOG-D13](#blog-d13--quick-fix-a-text-in-the-blog-views-inline-editor) | inline editor opens on a locked language, then "not saved – please reload the page" | misleading |
| 4 | [ART-D14](#art-d14--translate-with-deepl-when-deepl-fails) | DeepL error text ("undefined\nQuota exceeded", "Request failed with status code 456") inserted into the text field, badge "done" | misleading |
| 5 | [ART-D08](#art-d08--move-an-article-to-a-blog-that-is-not-in-the-list) | the wanted blog is just not in the Blog list | none |
| 6 | [GST-D01](#gst-d01--open-a-blog-a-list-search-history-or-the-admin-page-as-a-guest) | bare text page "OSM User >x< has not enough access rights" | unclear |
| 7 | [ART-D11](#art-d11--translate-menu-entry-or-button-is-missing) | Translate entry missing, no reason | unclear |
| 8 | [ART-D18](#art-d18--first-draft-fails) | red ✗ only, reason in a tooltip (invisible on phones), raw Claude API JSON | none / misleading |
| 9 | [ADM-D09](#adm-d09--too-many-requests-rate-limit) | "Too many requests, please try again later." or, for page scripts, nothing | unclear / none |
| 10 | [ART-D03](#art-d03--save-is-refused-with--can-not-be-edited-blog-is-already-exported) | error page "markdownDE can not be edited. Blog is already exported." (500), also when the language is only closed | misleading |
| 11 | [BLOG-D04](#blog-d04--set-ready-for-review-hangs) | "Set … ready for review" stays at "wait ...", nothing else (osmcal down) | none |
| 12 | [ART-D13](#art-d13--translate-with-deepl-when-no-deepl-key-is-configured) | "No license for DeepLPro configured" inserted into the text field as translation | misleading |
| 13 | [COL-D03](#col-d03--collect-a-link-whose-page-cannot-be-loaded) | title "Something is wrong with url", collection gets "Please Review URL: Problem with url" | unclear |
| 14 | [ART-D23](#art-d23--add-or-change-a-comment-vote-mark-as-read-fails) | comment/vote/mark-read click does nothing (console only) | none |
| 15 | [BLOG-D15](#blog-d15--translate-the-whole-blog-request-fails) / [BLOG-D16](#blog-d16--translate-the-whole-blog-with-a-service-that-is-not-active) | Translate Blog: page reloads, nothing translated, or nothing happens | none |
| 16 | [BLOG-D17](#blog-d17--translate-the-whole-blog-when-deepl-fails-for-some-articles) / [AUTO-D04](#auto-d04--auto-translate-when-deepl-fails-or-is-not-configured) | comment "Problem with translation" on every failed article, no reason, no retry | unclear |
| 17 | [ART-D30](#art-d30--save-after-the-session-has-expired) | after login "Page Not Found /article/123/witholdvalues", typed text lost | misleading |
| 18 | [USR-D11](#usr-d11--switch-language-language-set-or-a-view-option) | language / language set switch does nothing (console only) | none |
| 19 | [AUTO-D01](#auto-d01--auto-close-did-not-close-my-language) | language not auto-closed, no message (too few reviews) | none |
| 20 | [USR-D08](#usr-d08--save-my-profile-when-openstreetmaporg-does-not-answer) | profile save fails with "User X avatar could not be loaded (503)." | misleading |
| 21 | [ART-D25](#art-d25--generate-the-event-calendar) | text field stuck at "Data will be recieved ..." | none |
| 22 | [ART-D05](#art-d05--save-is-refused-with-version-number-differs) | "Version Number Differs", hint only fits articles, status 500 | unclear |
| 23 | [GST-D11](#gst-d11--log-in-with-osm-and-it-fails) | back on the login page without a word | none |
| 24 | [USR-D05](#usr-d05--confirm-my-e-mail-address-with-the-link) | "No Validation pending for user >x<" after clicking the link twice | misleading |
| 25 | [GST-D02](#gst-d02--open-an-article-as-a-guest) | bare "This article is not allowed for guests" | unclear |
| 26 | [BLOG-D11](#blog-d11--a-language-status-button-fails-for-another-reason) | status button stuck at "wait ..." on any non-409 error | none |
| 27 | [ART-D10](#art-d10--save-a-picture-article) | Save on a Picture article silently does nothing when the image check request fails | none |
| 28 | [BLOG-D18](#blog-d18--copy-texts-from-another-language--set-empty-articles-to-no-translation) | "XX can not be edited" error page, some articles copied, some not | unclear |
| 29 | [COL-D06](#col-d06--collect-a-link-from-mattermost) | Mattermost: no answer at all when the title lookup fails | none |
| 30 | [GST-D09](#gst-d09--log-in-with-a-blocked-account) | "Please contact weeklyOSM Team" (instance name in code, no contact) | unclear |
| 31 | [ADM-D02](#adm-d02--save-a-configuration-with-a-yaml-error) | raw js-yaml parser message on the error page | unclear |
| 32 | [ADM-D06](#adm-d06--read-the-deepl-usage-on-the-admin-page) | DeepL usage "request failed" / "undefined" | unclear / misleading |
| 33 | the remaining unclear/none entries | rare (crafted requests, admin-only, by design) | — |

Patterns behind most of them:

- **Page scripts swallow errors.** Comment, vote, language switch, link
  answer, blog translate, event calendar, status buttons: `.fail()` logs to
  the console or is missing (`console.error` in
  `public/javascripts/article_view.js`, `osmbc_staff.js`,
  `views/blog/blog_mixin.pug`). Only the 409 of the close button is shown.
- **Errors without `status` become 500.** Model refusals like
  "… can not be edited", "Only unpublished articles …", "Version Number
  Differs", "Empty Comment Added" carry no `status`, so the error page
  says "500 Internal Server Error" for a domain refusal
  (against `docs/architecture.md` "Checking input: in the model").
- **Translation answers 200 with the error text** (`routes/article.js:1024`),
  so every translation failure looks like a translation.
- **Locks are shown, never explained.** R-LOCK is the most frequent
  "why can't I" and the UI only greys things out.
- **Plain-text 403/404 pages** (`res.status(…).send("…")`) have no menu,
  no way back and no reason (role, own article, mention).

---

## Article

#### ART-D01 — Change the text of a closed or exported language
- **Action:** write or fix the text in a language (ART-02, ART-21; R-LOCK)
- **Condition:** `Article.isChangeAllowed("markdownXX")` is false when the
  article's blog has `closeXX` or `exportedXX` (`model/article.js:193-198`).
  The field is rendered `readonly` (`views/article/article_mixin.pug:42`,
  via `markdownWithPreview` `:186`); Translate / First Draft / "no
  translation to rest" leave the language out (`:63`, `:172`, `:247`).
- **Kind:** domain
- **User sees:** read-only text field; language badge in black font,
  legend "black font: language closed" (`views/article/article.pug:113`).
- **Who can fix:** any full user — reopen the language (BLOG-12, "Reopen"
  in Edit Blog Detail), change, close again.
- **Message quality:** unclear — nothing says "language XX is closed in
  WN123, reopen it in Edit Blog Detail"; "exported" is not mentioned at all.

#### ART-D02 — Change title, blog, category, position or collection of an article in a locked issue
- **Action:** move/categorise/rename an article (ART-05, ART-06, ART-21; R-LOCK)
- **Condition:** `isChangeAllowed` for `title`, `blog`, `predecessorId`,
  `collection`, `categoryEN` is false as soon as **any** language with a
  real text (not `no translation`) is closed or exported, or the blog
  status is `closed` (`model/article.js:180-191`). View:
  `+blogSelector(article, … || !article.isChangeAllowed("blog"))`
  (`views/article/article.pug:34`), other categories `disabled` (`:47`),
  predecessor options `disabled` (`:82-95`), title / collection `readonly`
  (`:138`, `:155`).
- **Kind:** domain
- **User sees:** the selects offer only the current value (others greyed),
  title and collection read-only. No text.
- **Who can fix:** any full user — reopen every language that closed with a
  text (or set the blog back from `closed`, BLOG-13), change, close again.
- **Message quality:** unclear — the user cannot see that e.g. the IT team
  closed early; the bot must explain R-LOCK and name the closed languages
  (badges in black font).

#### ART-D03 — Save is refused with "… can not be edited. Blog is already exported."
- **Action:** save an article (ART-02, ART-05, BLOG-08)
- **Condition:** a changed field fails `isChangeAllowed`
  (`model/article.js:319-321`, Mark Auto Translation OK `:436-438`).
  Reached when the page was loaded before the language/blog was closed,
  through the blog views' inline editor (BLOG-D13), "no translation to
  rest", First Draft, or the API.
- **Kind:** domain
- **User sees:** error page "markdownDE can not be edited. Blog is already
  exported." with "500 Internal Server Error" (the error has no `status`).
- **Who can fix:** any full user (reopen the language, ART-D01/D02).
- **Message quality:** misleading — says "exported" also when the language
  is only closed, uses the field name `markdownDE`, and 500 suggests a bug.

#### ART-D04 — Save is refused because someone changed the article in between
- **Action:** save (ART-20; R-CONFLICT)
- **Condition:** an old value sent with the form differs from the database
  (`model/article.js:234-253`, also `reviewChanges` `:403-410`); 409.
- **Kind:** domain
- **User sees:** error page "Field markdownDE already changed in DB" plus
  the hint "Someone changed this text after you opened the page … Nothing
  was saved. Go back, reload the page …" (`views/error.pug:30-37`).
- **Who can fix:** the user (reload, merge, save).
- **Message quality:** good — clear hint; only the field name is internal.

#### ART-D05 — Save is refused with "Version Number Differs"
- **Action:** save an article through a form with `version`, or any
  object saved twice at the same time (double click, two tabs: blog, user,
  config)
- **Condition:** `model/article.js:229-233`; `model/pgMap.js:183` for every
  table.
- **Kind:** domain
- **User sees:** error page "Version Number Differs", status 500, hint
  "In case you edited an article … copy the text of your change"
  (`views/error.pug:21-28`).
- **Who can fix:** the user (reload, repeat).
- **Message quality:** unclear — hint only fits articles; nothing says what
  was not saved; 500.

#### ART-D06 — Unpublish without a reason
- **Action:** set `--unpublished--` or Trash (ART-06)
- **Condition:** client `checkUnpublishReason`
  (`public/javascripts/article_view.js:175-185`); server
  `model/article.js:262-266`.
- **Kind:** domain
- **User sees:** field marked red, "Choose a reason for unpublishing."
  (`views/article/article.pug:63`). Server fallback (no script): error page
  "Missing reason for unpublishing article." (500).
- **Who can fix:** the user.
- **Message quality:** good (client); server fallback unclear (500).

#### ART-D07 — Move an article to Trash
- **Action:** throw an article away (ART-05, ART-06; R-BLOGFIELD item 5)
- **Condition:** Trash is offered only when the **saved** category is
  `--unpublished--` (`views/mixins.pug:289-290`); server refuses
  otherwise "Only unpublished articles can be moved to trash."
  (`model/article.js:268-270`).
- **Kind:** domain
- **User sees:** Trash missing from the Blog list until the article was
  saved as unpublished once.
- **Who can fix:** the user (save as `--unpublished--` with a reason
  first, then choose Trash).
- **Message quality:** none — the two-step order is not explained anywhere.

#### ART-D08 — Move an article to a blog that is not in the list
- **Action:** choose a blog (ART-05, COL-01, COL-03; R-BLOGFIELD)
- **Condition:** the list holds open blogs, for full users edit blogs where
  **my first language** has no review / is in review and not closed,
  Future, Trash (ART-D07), the current blog (`views/mixins.pug:279-293`;
  lists `routes/layout.js:66-67`). Closed blogs and edit blogs where my
  first language is closed never appear.
- **Kind:** domain
- **User sees:** the blog is just missing.
- **Who can fix:** the user (switch the first language, USR-01, if another
  team's language is still open), or any full user (reopen the language /
  the blog).
- **Message quality:** none.

#### ART-D09 — Move an article to TBC
- **Action:** send an article back to "to be collected" (BLOG-17)
- **Condition:** `TBC` is offered only when `appName == "TheFiveBC"`
  (`views/mixins.pug:291-292`), a hard-coded instance value.
- **Kind:** config (instance data in code)
- **User sees:** TBC missing from the Blog list.
- **Who can fix:** nobody without a code change.
- **Message quality:** none.

#### ART-D10 — Save a Picture article
- **Action:** save the lead picture article (ART-19)
- **Condition:** feature image check before save
  (`public/javascripts/article_view.js:141-164`, server
  `model/article.js:355-382`, `util/featureImage.js:55-65`).
- **Kind:** domain; technical when the check request fails
- **User sees:** at the text field: "Picture article needs a feature image
  ![...](/...)", "Feature image "x" must be a relative path starting with /",
  "Feature image <url> does not exist (404)". Server fallback: error page
  "DE: …". **If the check request itself fails** (rate limit, session
  expired, network) the script only logs (`article_view.js:159-162`) and
  Save does nothing.
- **Who can fix:** the user (fix the image path); technical case: retry.
- **Message quality:** good for the image messages; none for the failed
  check request.

#### ART-D11 — Translate menu entry or button is missing
- **Action:** translate a text (ART-03)
- **Condition:** an entry exists only if the source language has text, the
  target is **empty** and not locked (`views/article/article_mixin.pug:63`,
  `:192-193`, `:221-226`), and the service is ticked in my profile
  (`useOneTranslation`, `:224`; mobile `:84-95`). Desktop menu lists my
  language pair/set only; phones get buttons at the field instead (R-MOBILE).
- **Kind:** domain (user setting for the profile part)
- **User sees:** Translate menu without that entry, or only "Configure your
  Translation services" (`:237`); on phones "Configure a translation
  service to translate from …" (`:89`).
- **Who can fix:** the user (empty the target text, tick a service in the
  profile, add the language to the pair); any full user for locks.
- **Message quality:** unclear — the "target must be empty" rule is never
  said; the mobile hint is good.

#### ART-D12 — Translate into several languages at once
- **Action:** "Translate DE -> [EN, IT, …]" (ART-03)
- **Condition:** config `manyTranslationEnabled` not false
  (`routes/layout.js:148`), service ticked under "many" in the profile
  (`views/user.pug:149-153`), more than one empty target
  (`views/article/article_mixin.pug:227-230`).
- **Kind:** config
- **User sees:** entry missing; profile field missing when switched off.
- **Who can fix:** an admin (config), the user (profile).
- **Message quality:** none.

#### ART-D13 — Translate with DeepL when no DeepL key is configured
- **Action:** Translate with `deeplPro` (ART-03)
- **Condition:** `translator.deeplPro.active()` false
  (`model/translator.js:124-126`); route answers **200** with
  "No license for DeepLPro configured" (`routes/article.js:1028-1031`).
  The profile offers `deeplPro` regardless (`views/user.pug:146`).
- **Kind:** config
- **User sees:** that sentence inserted into the target text field, badge
  "Translate DE->EN ✓" (`article_view.js:929-933`).
- **Who can fix:** an admin (`DeeplProConfig.authKey`), or the user picks
  another service.
- **Message quality:** misleading — looks like a successful translation;
  saving stores the sentence as the text.

#### ART-D14 — Translate with DeepL when DeepL fails
- **Action:** Translate (ART-03)
- **Condition:** any DeepL error — wrong key (403), quota/credit used up
  (456), rate limit (429), DeepL down. `deeplTranslate` reads
  `err.messsage` (typo, always undefined, `model/translator.js:29`), so the
  message becomes `"undefined\n" + DeepL's message` or, without one, the
  axios text "Request failed with status code 456"; the route answers 200
  with it (`routes/article.js:1038-1043`). A DeepL answer with only a
  `message` is returned as the translation (`translator.js:110`), an empty
  one as "Something went wrong with translation in this article."
  (`:111`). The key-masking `message.replaceAll(...)` result is thrown
  away (`:34`).
- **Kind:** technical
- **User sees:** the error text in the text field, badge "done".
- **Who can fix:** an admin (key, DeepL plan); the user can only use
  another service or translate by hand.
- **Message quality:** misleading.

#### ART-D15 — Translate request fails on the HTTP level
- **Action:** Translate (ART-03)
- **Condition:** the POST fails (403 role, 429 rate limit, 500).
  *(not verified by running)* With an expired session the POST is
  redirected to the login page (`routes/auth.js:262-264`), jQuery follows
  the redirect and gets the login page as 200 — its HTML would land in the
  text field.
- **Kind:** technical
- **User sees:** red "Translate DE->EN ✗" / "Error occured" / "translation
  from DE failed" (`views/article/article_mixin.pug:199`, `:70`, `:93`).
- **Who can fix:** the user (reload, log in again).
- **Message quality:** unclear — no reason.

#### ART-D16 — Free DeepL ("deepl") does not translate in OSMBC
- **Action:** Translate with service `deepl` (ART-03)
- **Condition:** only opens deepl.com in a new tab
  (`public/javascripts/article_view.js:937-943`); a popup blocker stops it.
- **Kind:** domain (by design)
- **User sees:** badge "done", nothing in the field (or nothing at all with
  a popup blocker).
- **Who can fix:** the user (copy the result back; allow popups).
- **Message quality:** misleading — "done" although OSMBC wrote nothing.

#### ART-D17 — First Draft menu / button is missing
- **Action:** let Claude write a draft (ART-18, COL-07)
- **Condition:** `FirstDraftConfig.visibleFor` names the user or `full` /
  `guest` (`model/firstDraft.js:62-74`), an API key is set (`:52-54`), the
  saved collection holds a URL, the language is empty and not locked
  (`views/article/article_mixin.pug:102`, `:246-249`,
  `routes/article.js:276-278`; collect: `:424-426`).
- **Kind:** config (domain for empty/locked/no URL)
- **User sees:** no First Draft menu / buttons.
- **Who can fix:** an admin (config); the user (save the link first, empty
  the text).
- **Message quality:** none.

#### ART-D18 — First Draft fails
- **Action:** First Draft on the article page or collect page (ART-18, COL-07)
- **Condition:** page not loadable (`util/externalPage.js` via
  `model/firstDraft.js:77-85`: axios "Request failed with status code 403",
  "timeout of 10000ms exceeded", SSRF block), no readable text
  ("Could not extract text from <url>"), Claude refuses / returns nothing /
  is cut off (`:160-180`), no key ("No Anthropic API key configured",
  `:194`), Claude API errors (wrong key, credit used up, overloaded: the
  SDK message, which holds the raw API JSON, e.g. `400 {"type":"error",…}`),
  conflict on save (409, `:282`). Route: `sendDraftError` 400/404/409 or
  502, plain text (`routes/article.js:1051-1054`).
- **Kind:** technical (domain for the 400/409 cases)
- **User sees:** article page: red ✗, the text only in the item's
  `title` tooltip (`public/javascripts/article_view.js:972-977`) — not
  visible on phones. Collect page: "First Draft failed: <text>"
  (`public/javascripts/collect_draft.js:67-70`).
- **Who can fix:** the user (other link, write by hand); an admin (key,
  credit).
- **Message quality:** none (article page) / misleading (raw API JSON,
  e.g. a used-up credit reads like a request error).

#### ART-D19 — First Draft for a link that is not in the saved collection
- **Action:** First Draft after editing the collection (ART-18)
- **Condition:** `model/firstDraft.js:278`, 400.
- **Kind:** domain
- **User sees:** ✗ with tooltip "The url is not in the collection of the
  article".
- **Who can fix:** the user (save first).
- **Message quality:** good text, but hidden in a tooltip (see ART-D18).

#### ART-D20 — "no translation to rest" is missing or skips a language
- **Action:** ART-07
- **Condition:** button only if an active language is empty and not locked
  (`views/article/article_mixin.pug:168-177`); the model skips
  `user.mainLang` (`model/article.js:803`), a stale field for users with a
  language array (use-cases.md "Could not classify").
- **Kind:** domain; technical for the `mainLang` part
- **User sees:** button missing, or one empty language stays empty.
- **Who can fix:** the user.
- **Message quality:** none.

#### ART-D21 — Vote, see votes, set the position (predecessor)
- **Action:** ART-10, ART-05
- **Condition:** votes and predecessor only for full users
  (`views/article/article.pug:72`, `:101`, `:189`; routes `allowFullAccess`
  `routes/article.js:1133`, `:1137-1138`).
- **Kind:** domain
- **User sees:** controls missing for guests.
- **Who can fix:** nobody (by design).
- **Message quality:** none (fine for guests).

#### ART-D22 — Add an empty comment
- **Action:** ART-08
- **Condition:** script ignores the click when the field is empty
  (`public/javascripts/article_view.js:55-62`); server "Empty Comment
  Added" (`model/article.js:578`, `:611`).
- **Kind:** domain
- **User sees:** nothing happens.
- **Who can fix:** the user.
- **Message quality:** none.

#### ART-D23 — Add or change a comment, vote, mark as read fails
- **Action:** ART-08, ART-09, ART-10
- **Condition:** the request fails (empty edited comment, rate limit,
  session, 500): `submitAndRedraw` logs only
  (`public/javascripts/article_view.js:905`), `callAndRedraw` /
  `redrawFunc` have no error handler (`:856-872`).
- **Kind:** technical
- **User sees:** nothing; the comment area is not redrawn.
- **Who can fix:** the user (reload).
- **Message quality:** none.

#### ART-D24 — Edit someone else's comment
- **Action:** ART-09
- **Condition:** pencil only on own comments
  (`views/article/commentArea.pug:38`); server "Only Writer is allowed to
  change a commment" 409 (`model/article.js:618-622`).
- **Kind:** domain
- **User sees:** no pencil.
- **Who can fix:** nobody (by design; ask the writer).
- **Message quality:** none (button missing; fine).

#### ART-D25 — Generate the event calendar
- **Action:** "(Re)Generate Calendar" in Upcoming Events (ART-14)
- **Condition:** button only for category `Upcoming Events` and an
  unlocked language (`views/article/article_mixin.pug:44-45`). osmcal not
  reachable → "osmcal did not reply with Eventlist"
  (`model/osmcalLoader.js:33-45`); the script only `console.info`s
  (`public/javascripts/article_view.js:208-232`, 80 s timeout).
- **Kind:** technical (domain for the hidden button)
- **User sees:** button disappears, text field stays "Data will be recieved ...".
- **Who can fix:** the user (reload later).
- **Message quality:** none.

#### ART-D26 — Read the linked page's text inside OSMBC
- **Action:** ART-12
- **Condition:** full only (`routes/article.js:1128`); errors as plain
  text: "No Link Found", "Readability Failed for <link>", axios messages
  (`:774-791`); a failed request has no handler
  (`public/javascripts/article_view.js:747-758`).
- **Kind:** technical
- **User sees:** the message in the text panel, or nothing.
- **Who can fix:** the user (open the page in the browser).
- **Message quality:** unclear — "Request failed with status code 403"
  does not say "the site refuses automatic readers".

#### ART-D27 — German text analysis link is missing
- **Action:** ART-17
- **Condition:** only for language `DE` with text
  (`views/article/article_mixin.pug:67-69`).
- **Kind:** domain
- **User sees:** link missing.
- **Who can fix:** nobody (by design).
- **Message quality:** none (fine).

#### ART-D28 — Language flags, second column on phones
- **Action:** ART-13 on a phone (R-MOBILE)
- **Condition:** flags hidden in mobile mode
  (`views/article/article_all_column.pug:31`); one language at a time.
- **Kind:** domain
- **User sees:** no flags.
- **Who can fix:** the user (desktop view).
- **Message quality:** none.

#### ART-D29 — Open an article by a wrong ID
- **Action:** follow an old/mistyped link (ART-01)
- **Condition:** `routes/article.js:68-76`.
- **Kind:** domain
- **User sees:** bare text page "Check Article ID in Url, it is not a number
  (conversion error)" / "Article ID n does not exist" (404).
- **Who can fix:** nobody.
- **Message quality:** good text, but a page without menu or way back.

#### ART-D30 — Save after the session has expired
- **Action:** save an article after a long edit (ART-02)
- **Condition:** `ensureAuthenticated` redirects to `/login` and stores the
  POST URL as `returnTo` (`routes/auth.js:262-264`). *(not verified by
  running)* After the login the browser GETs `/article/123/witholdvalues`,
  which hits the vote route (`routes/article.js:1138`, `:360`) and ends in
  "Page Not Found /article/123/witholdvalues" (`app.js:247-252`). The
  typed text is lost. Session length: config `cookieMaxAge`
  (`routes/auth.js:225-231`).
- **Kind:** technical
- **User sees:** login page, then a 404.
- **Who can fix:** the user (browser back may still hold the text); an
  admin (longer `cookieMaxAge`).
- **Message quality:** misleading.

---

## Blog / Review

#### BLOG-D01 — Open a blog that does not exist
- **Action:** BLOG-01 with a wrong name
- **Condition:** `requireBlog` (`routes/blog.js:49-54`).
- **Kind:** domain
- **User sees:** error page "Blog >X< does not exist" (404).
- **Who can fix:** nobody.
- **Message quality:** good.

#### BLOG-D02 — "Set … ready for review" button is missing
- **Action:** BLOG-05
- **Condition:** shown only when the language has no review entry, is not
  closed, and the blog status is not `open`
  (`views/blog/blog_mixin.pug:13`, `:37-39`). The server does not check
  the blog status (`model/blog.js:295-302`).
- **Kind:** domain
- **User sees:** no button while the issue still collects.
- **Who can fix:** any full user (blog status `edit`, BLOG-13) or Auto Edit
  Mode at `endDate`.
- **Message quality:** none.

#### BLOG-D03 — Review card / "Start Personal Review" is missing
- **Action:** BLOG-06
- **Condition:** review card only once the review was started
  (`views/blog/blogheader.pug:33`); review form only while the language is
  not closed (`:84`); pencil on own comments only, not when closed (`:56`).
- **Kind:** domain
- **User sees:** no card / no form.
- **Who can fix:** any full user (start the review, reopen the language).
- **Message quality:** none.

#### BLOG-D04 — "Set ready for review" hangs
- **Action:** BLOG-05
- **Condition:** `startReview` fills the Upcoming Events article from
  osmcal (`model/blog.js:298-301`, `:397-411`); osmcal down →
  "osmcal did not reply with Eventlist" (`model/osmcalLoader.js:43-45`).
  The review status was already broadcast before (`model/blog.js:270`),
  so Mattermost/mail may announce a review that was not saved.
- **Kind:** technical
- **User sees:** button stays disabled with "wait ..." (only 409 is shown,
  `views/blog/blog_mixin.pug:382-391`).
- **Who can fix:** the user (reload, try later); nobody while osmcal is down.
- **Message quality:** none.

#### BLOG-D05 — Review button is disabled
- **Action:** send a review comment (BLOG-06)
- **Condition:** disabled until the text field has text
  (`views/blog/blogheader.pug:101`, `views/blog/blog_mixin.pug:368-370`).
- **Kind:** domain
- **User sees:** greyed "Review" button next to "Stop review".
- **Who can fix:** the user.
- **Message quality:** good (obvious from the empty field).

#### BLOG-D06 — Review comment "startreview" / "reviewing..."
- **Action:** BLOG-06
- **Condition:** reserved marker texts, 400 (`model/blog.js:380-384`).
- **Kind:** domain
- **User sees:** error page "Review comment >startreview< is reserved".
- **Who can fix:** the user.
- **Message quality:** good (rare).

#### BLOG-D07 — Change someone else's review comment
- **Action:** BLOG-07
- **Condition:** pencil only on own comments
  (`views/blog/blogheader.pug:56`); server 403 ">x< is not allowed to
  change review", index out of range "Edit Review Comment, Index out of
  Range" (500) (`model/blog.js:426-433`).
- **Kind:** domain
- **User sees:** no pencil.
- **Who can fix:** nobody (by design).
- **Message quality:** good.

#### BLOG-D08 — Close button is disabled
- **Action:** BLOG-09, BLOG-18
- **Condition:** `getCloseProblems` (`model/blog.js:505-536`): articles
  not written (no text, not "no translation", or `-- no category yet --`)
  and broken footnote anchors (`util/anchorCheck.js:23-33`). View:
  `views/blog/blog_mixin.pug:18-27`; server again in `checkClosable`
  (`model/blog.js:545-557`) → 409, shown by `window.alert`
  (`views/blog/blog_mixin.pug:382-388`).
- **Kind:** domain
- **User sees:** greyed "Close WN123(DE)" with "Close is blocked:" and the
  sentences "3 articles are not written yet. Write a text or "no
  translation", or give it a category." / "Anchor "#wn796_33564" points to
  an unpublished article."
- **Who can fix:** the user / the language team (write the articles, fix
  the anchor).
- **Message quality:** good — but neither sentence names the article
  (which articles are unwritten; which article holds the anchor).

#### BLOG-D09 — Close is offered only after "Did Export"
- **Action:** BLOG-09
- **Condition:** for languages listed in config `ReviewInWP`
  (`routes/blog.js:35`) the Close button appears only after "Did Export"
  (`views/blog/blog_mixin.pug:17`, `:28-30`); afterwards the banner "Blog is
  exported, please do the last Review in WordPress" (`:32-35`). Exporting
  already locks the texts (R-LOCK).
- **Kind:** config
- **User sees:** "Did Export (XX)" instead of Close.
- **Who can fix:** an admin (`ReviewInWP`).
- **Message quality:** unclear — WordPress-specific wording in the code;
  the locking effect of "Did Export" is not said.

#### BLOG-D10 — Unknown language or action
- **Action:** status/review buttons from an old page or a crafted request
- **Condition:** `routes/blog.js:264-269`, `:303-308`,
  `model/language.js:112-113` (400).
- **Kind:** domain
- **User sees:** error page "Unknown action >x<" / "Unknown language >XX<".
- **Who can fix:** the user (reload the page).
- **Message quality:** good.

#### BLOG-D11 — A language status button fails for another reason
- **Action:** Start Review / Did Export / Close / Reopen / Delete Review
- **Condition:** any error but 409 (osmcal, DB, version conflict,
  400): `views/blog/blog_mixin.pug:389-391` only logs.
- **Kind:** technical
- **User sees:** button disabled with "wait ..." forever.
- **Who can fix:** the user (reload).
- **Message quality:** none.

#### BLOG-D12 — Close a language that has no review
- **Action:** BLOG-09
- **Condition:** Close appears only with a review entry
  (`views/blog/blog_mixin.pug:15-16`).
- **Kind:** domain
- **User sees:** "Set … ready for review" instead of Close.
- **Who can fix:** the user (start the review first).
- **Message quality:** none (the order is implicit).

#### BLOG-D13 — Quick fix a text in the blog views (inline editor)
- **Action:** BLOG-02, BLOG-03, BLOG-08
- **Condition:** the inline editors are offered for every language, also
  closed/exported ones (`views/blog/blog_overview.pug:26`,
  `views/blog/blog_full.pug:110`, `:141`,
  `views/blog/blog_review.pug:65` — no `isChangeAllowed`). The save goes
  to `setMarkdown` (`routes/article.js:644-676`) and fails with
  ART-D03 (500), a conflict (409) or an expired session.
- **Kind:** domain (lock), technical (session)
- **User sees:** "not saved – please reload the page"
  (`views/blog/blog_mixin.pug:226-236`).
- **Who can fix:** any full user (reopen the language); the user for a
  conflict.
- **Message quality:** misleading — for a locked language a reload does
  not help; the editor should not open at all.

#### BLOG-D14 — "Translate Blog" menu is missing or incomplete
- **Action:** BLOG-11
- **Condition:** config `blogTranslationVisibleFor` is `"full"` or lists
  the user (`views/blog/blogheader.pug:119`, `routes/layout.js:149`); only
  the user's first two languages and only targets not closed (`:111`,
  `:124-130`); one entry per service in the profile.
- **Kind:** config
- **User sees:** no menu / entry.
- **Who can fix:** an admin; the user (profile services).
- **Message quality:** none.

#### BLOG-D15 — Translate the whole blog: request fails
- **Action:** BLOG-11
- **Condition:** target exported (menu checks only closed) → "XX can not
  be edited" (`model/blog.js:759`), or any 4xx/5xx; the page script logs
  only (`views/blog/blog_mixin.pug:352-356`); the `translateWait` /
  `translateError` elements it switches do not exist in
  `blogTranslateMenu` (`views/blog/blogheader.pug:110-115`).
- **Kind:** domain / technical
- **User sees:** the menu entry disappears, nothing else.
- **Who can fix:** any full user (reopen); the user (reload).
- **Message quality:** none.

#### BLOG-D16 — Translate the whole blog with a service that is not active
- **Action:** BLOG-11 with `deepl` (free) or `deeplPro` without key
- **Condition:** `translator[service]` missing or inactive → every article
  is skipped silently (`model/blog.js:797-810`); the log entry
  "translation with …" is written anyway (`:773-777`).
- **Kind:** config
- **User sees:** page reloads, nothing translated.
- **Who can fix:** an admin (key); the user (use `deeplPro` /
  `copy`).
- **Message quality:** none.

#### BLOG-D17 — Translate the whole blog when DeepL fails for some articles
- **Action:** BLOG-11
- **Condition:** each failed article gets the comment "Problem with
  translation" by `deeplPro API Call` (`model/blog.js:799-802`); the reason
  is dropped.
- **Kind:** technical
- **User sees:** one comment per failed article (inbox noise for every
  mention filter on that article).
- **Who can fix:** an admin (DeepL key/plan); the user translates those
  articles one by one.
- **Message quality:** unclear — no reason (quota? key?), no hint that
  the text is still empty.

#### BLOG-D18 — Copy texts from another language / set empty articles to "no translation"
- **Action:** BLOG-12
- **Condition:** button only if config `copyLanguageFromAnother[XX]` is
  set and the language has no review (`views/blog/blog_edit.pug:152-161`);
  target closed/exported → "XX can not be edited" (`model/blog.js:710`,
  500); single articles may fail on their own lock, the others are already
  saved (`:724-743`).
- **Kind:** config / domain
- **User sees:** button missing, or error page.
- **Who can fix:** an admin (config); any full user (reopen).
- **Message quality:** unclear.

#### BLOG-D19 — Change blog details: categories
- **Action:** BLOG-13
- **Condition:** categories YAML is no YAML → 400 "Categories are no valid
  YAML: <parser message>" (`routes/blog.js` `readCategoriesYaml`); no list,
  entry without EN name, unknown language, EN name twice, workflow category
  removed → 400; category used by articles of the blog removed or renamed →
  409 (`model/blogCategories.js`, `Blog.changeCategories`). Status: only
  through the status buttons.
- **Kind:** domain
- **User sees:** error page with the message.
- **Who can fix:** the user (move the articles to another category first).
- **Message quality:** good.

#### BLOG-D20 — Everything in an issue is locked (blog closed)
- **Action:** any change after BLOG-15 "Close Blog" or Auto Blog Close
- **Condition:** blog `status: closed` locks every common field
  (`model/article.js:189`) and every language (`model/blog.js:1436`).
  "Close Blog" is a plain GET link without confirmation
  (`views/bloglist.pug:73`, handled in `routes/blog.js:387-395`) and has no
  check of the languages.
- **Kind:** domain
- **User sees:** ART-D01 / ART-D02 everywhere in that issue.
- **Who can fix:** any full user (status back to `edit`, BLOG-13).
- **Message quality:** none — and the lock can come from one click.

#### BLOG-D21 — Export menu or "Export all languages" is missing
- **Action:** BLOG-10
- **Condition:** export menu desktop only (`views/blog/blogheader.pug:251`);
  profiles only with `guiEnabled` (`routes/layout.js:150-153`); "Export all
  languages" and "Download corresponding Headers" only when at least one
  language is closed (`views/blog/blogheader.pug:267`, `:290`).
- **Kind:** config / domain
- **User sees:** menu or entries missing.
- **Who can fix:** the user (desktop, close a language); an admin
  (`ExportProfiles`).
- **Message quality:** none.

#### BLOG-D22 — Download the headers / export with a broken profile
- **Action:** BLOG-10
- **Condition:** `categorytranslation` has no entry for
  `Blog Title For Export` → "Categorie Translation is missing Tile"
  (`routes/blog.js:244`); unknown profile / renderer / missing
  `pathTemplate` (`model/blog.js:1027`, `:1036`, `:1126`).
- **Kind:** config
- **User sees:** error page with that text.
- **Who can fix:** an admin.
- **Message quality:** unclear (typos, no hint which config).

#### BLOG-D23 — Articles missing from a blog view
- **Action:** BLOG-04
- **Condition:** the user's own view filters (`views/blog/blog_overview.pug:95-119`,
  `views/blog/blog_full.pug:33-59`).
- **Kind:** domain (user setting)
- **User sees:** yellow alert "Collections of X are disabled", "Written
  markdown is disabled" … with a close ✕ that removes the filter.
- **Who can fix:** the user.
- **Message quality:** good.

---

## Collect / Inbox

#### COL-D01 — Search button is disabled
- **Action:** COL-01, COL-02
- **Condition:** enabled from 2 characters (`views/collect.pug:29`,
  `:213-220`).
- **Kind:** domain
- **User sees:** greyed Search.
- **Who can fix:** the user.
- **Message quality:** unclear (no hint), harmless.

#### COL-D02 — OK / Save is disabled on the collect page
- **Action:** COL-01, GST-02
- **Condition:** title of at least 6 characters (`views/collect.pug:205-209`);
  "Save with draft" needs title and draft (`:111`, `collect_draft.js`).
- **Kind:** domain
- **User sees:** greyed button; placeholder "Please enter a title with at
  last 6 characters" (`views/collect.pug:128`).
- **Who can fix:** the user.
- **Message quality:** good (placeholder disappears once typing starts).

#### COL-D03 — Collect a link whose page cannot be loaded
- **Action:** COL-01, GST-02
- **Condition:** `htmlTitle.getTitle` with 2 s timeout
  (`model/htmltitle.js:60-79`): timeout → title "<url> TIMEOUT", any other
  error → "Problem with url"; route puts title "Something is wrong with
  url" and appends "Please Review URL: Problem with url" to the collection
  (`routes/article.js:392-399`).
- **Kind:** technical
- **User sees:** those texts in the form.
- **Who can fix:** the user (type the title, remove the line).
- **Message quality:** unclear — no reason (site refuses robots, 404,
  DNS); the hint text ends up in the saved collection if not removed.

#### COL-D04 — Duplicates found
- **Action:** COL-01
- **Condition:** found articles listed; hint and no autofocus
  (`views/collect.pug:120-125`).
- **Kind:** domain
- **User sees:** "The search found n articles above. Please check that this
  is not a duplicate."
- **Who can fix:** the user.
- **Message quality:** good.

#### COL-D05 — "My Empty Collections" is always empty
- **Action:** COL-04
- **Condition:** `findEmptyUserCollectedArticles(lang, req.user.displayName)`
  (`routes/article.js:980`); user objects have no `displayName`.
- **Kind:** technical (bug)
- **User sees:** empty list.
- **Who can fix:** nobody without a code fix.
- **Message quality:** misleading (looks like "nothing to do").

#### COL-D06 — Collect a link from Mattermost
- **Action:** COL-06
- **Condition:** `routes/slack.js:27-73`, `:91-112`.
- **Kind:** domain; config for the token; technical for the title
- **User sees:** "I never heard from you. Please enter your Slack Name in
  OSMBC" (no `SlackUser` match), "is registered more than once",
  "@name Please enter an url."; wrong token "Authorisation forbidden"
  (401). Title lookup fails → `next(err)` → an HTML error page goes back to
  Mattermost → no visible answer.
- **Who can fix:** the user (Mattermost name in the profile); an admin
  (token in `slack.article.<team>`).
- **Message quality:** good for the user mapping; none for a failed title
  lookup.

#### COL-D07 — Inbox shows less for guests
- **Action:** COL-03, GST-04
- **Condition:** guests see only direct mentions and comments up to them
  (`views/inbox.pug:12`, `:29`); no language mentions.
- **Kind:** domain
- **User sees:** fewer entries.
- **Who can fix:** nobody (by design).
- **Message quality:** none (fine).

#### COL-D08 — Link marks never appear on a page
- **Action:** ART-11, LINK-01
- **Condition:** `POST /article/urlexist` fails (rate limit, session):
  `.always` just re-renders without results
  (`public/javascripts/osmbc_staff.js:227-241`).
- **Kind:** technical
- **User sees:** no link marks, card "Links: all ok"-like state.
- **Who can fix:** the user (reload).
- **Message quality:** misleading (no marks look like "all fine").

---

## Guest

#### GST-D01 — Open a blog, a list, search, history or the admin page as a guest
- **Action:** guest follows a link from a mail, Mattermost, the collect
  search results or a comment (R-GUEST)
- **Condition:** `auth.checkRole(["full"])` on blog, list, search,
  changes, admin, user list, link list, tool routes (`routes/blog.js:568-583`,
  `routes/article.js:1116-1146`, `routes/index.js:312-319` …).
  `checkRole` answers `res.status(403).send(...)` (`routes/auth.js:208`).
- **Kind:** domain
- **User sees:** a bare text page "OSM User >name< has not enough access
  rights" — no menu, no back button.
- **Who can fix:** any full user (give full access, ADM-06).
- **Message quality:** unclear — does not say "guests can only see their
  own submissions" or whom to ask.

#### GST-D02 — Open an article as a guest
- **Action:** GST-03, GST-04
- **Condition:** `requireOpenForGuest` → `Article.isOpenForGuest`: guest
  collected it (`firstCollector`) or a comment mentions `@guest`
  (`routes/article.js:1105-1109`, `model/article.js:153-157`).
- **Kind:** domain
- **User sees:** bare text "This article is not allowed for guests" (403).
- **Who can fix:** any full user (mention the guest in a comment).
- **Message quality:** unclear — the rule is not said.

#### GST-D03 — Open or save another user's profile as a guest
- **Action:** USR-04
- **Condition:** `routes/users.js:157-161`, `:303-307`, `:325`.
- **Kind:** domain
- **User sees:** "Not allowed for guests." / "Not Allowed To Post this user".
- **Who can fix:** nobody (by design).
- **Message quality:** good.

#### GST-D04 — Guest article page: fields and menus missing
- **Action:** GST-05
- **Condition:** blog field read-only (`views/article/article.pug:34`),
  no predecessor, votes, "no translation to rest", history
  (`:72`, `:101`, `:114`, `:228`); translate routes full only
  (`routes/article.js:1121-1122`). The Translate menu is still shown with
  only "Configure your Translation services"
  (`views/article/article_mixin.pug:205-237`), which leads to a guest
  profile without that setting.
- **Kind:** domain
- **User sees:** missing controls; an empty Translate menu.
- **Who can fix:** nobody (by design).
- **Message quality:** misleading (Translate menu); none for the rest.

#### GST-D05 — Links are never flagged for guests
- **Action:** GST-02, GST-05
- **Condition:** `urlExist` answers "OK" for every link of a guest
  (`routes/article.js:907-910`).
- **Kind:** domain (by design: no external requests for guests)
- **User sees:** no broken-link marks.
- **Who can fix:** nobody.
- **Message quality:** none.

#### GST-D06 — First Draft for guests
- **Action:** COL-07 / ART-18 as a guest
- **Condition:** only if `FirstDraftConfig.visibleFor` is `guest` or lists
  the guest (`model/firstDraft.js:62-70`); route 403 "First Draft is not
  enabled for <name>" (`routes/article.js:1065-1067`, `:1085-1087`);
  guest drafts get no issue context (`:231`).
- **Kind:** config
- **User sees:** no First Draft.
- **Who can fix:** an admin.
- **Message quality:** none (menu missing).

#### GST-D07 — Guest sees only some comments
- **Action:** GST-04
- **Condition:** only own comments and those mentioning the guest
  (`views/article/commentArea.pug:21`).
- **Kind:** domain
- **User sees:** a partial thread.
- **Who can fix:** nobody (by design).
- **Message quality:** none (fine).

#### GST-D08 — Guest search results link to blogs
- **Action:** GST-02 duplicate check
- **Condition:** found articles link to `/blog/<name>` and `/article/<id>`
  (`views/collect.pug:58-61`), which are closed for guests (GST-D01/D02).
- **Kind:** domain
- **User sees:** the bare 403 text after a click.
- **Who can fix:** nobody.
- **Message quality:** unclear.

#### GST-D09 — Log in with a blocked account
- **Action:** GST-01
- **Condition:** `access: denied` (`routes/auth.js:255-256`).
- **Kind:** domain
- **User sees:** "OSM User >x< has no access rights. Please contact
  weeklyOSM Team to enable your account."
- **Who can fix:** any full user (ADM-06).
- **Message quality:** unclear — instance name hard-coded, no contact.

#### GST-D10 — Log in as a new OSM user when guest creation is off
- **Action:** GST-01
- **Condition:** `createGuestUsersAutomatic` false and no `usert` row
  (`routes/auth.js:121-125`).
- **Kind:** config
- **User sees:** error page "User >x< does not exist".
- **Who can fix:** an admin (create the user, or switch the config).
- **Message quality:** unclear.

#### GST-D11 — Log in with OSM and it fails
- **Action:** GST-01
- **Condition:** OAuth refused/cancelled → `failureRedirect` to `/login`
  without a message (`routes/auth.js:74`, `:80`); OSM user API error →
  raw error on the error page (`:151-164`); old cookie mismatch → hint
  about "osmbc.openstreetmap.de" and request tokens (`views/error.pug:39-51`,
  instance domain in code, from the OAuth 1 era).
- **Kind:** technical
- **User sees:** the login page again, or an error page.
- **Who can fix:** the user (retry, delete cookies).
- **Message quality:** none (silent redirect) / unclear.

#### GST-D12 — Logged out without reason
- **Action:** any page
- **Condition:** `deserializeUser` gives up silently on a DB error or when
  the OSM name exists twice in `usert` (`routes/auth.js:106`, `:117`,
  `:126`).
- **Kind:** technical
- **User sees:** login page again (possibly a loop).
- **Who can fix:** an admin (remove the duplicate user row).
- **Message quality:** none.

---

## User / Profile

#### USR-D01 — Change the OSM name of a user who has logged in
- **Action:** ADM-06 (renamed OSM user), USR-02
- **Condition:** `model/user.js:129-134`; field read-only with "User
  already logged in, namechange not possible." (`views/user.pug:46-47`).
- **Kind:** domain
- **User sees:** read-only field with that text; server 403 with the same
  meaning.
- **Who can fix:** nobody (by design; create a new user).
- **Message quality:** good.

#### USR-D02 — Rename a user to an existing name / "autocreate"
- **Action:** ADM-06
- **Condition:** `model/user.js:89-91`, `:138-146`.
- **Kind:** domain
- **User sees:** "User >x< already exists." / "User >autocreate< not allowed".
- **Who can fix:** the user.
- **Message quality:** good.

#### USR-D03 — Change another user's e-mail
- **Action:** ADM-06, USR-02
- **Condition:** only the user himself once he logged in; never for a denied
  user (`model/user.js:96-99`), 401.
- **Kind:** domain
- **User sees:** "EMail address can only be changed by the user himself,
  after he has logged in."
- **Who can fix:** that user.
- **Message quality:** good.

#### USR-D04 — Enter an invalid e-mail
- **Action:** USR-02
- **Condition:** `model/user.js:101-106`, 409.
- **Kind:** domain
- **User sees:** "Invalid Email Address: x".
- **Who can fix:** the user.
- **Message quality:** good.

#### USR-D05 — Confirm my e-mail address with the link
- **Action:** USR-08
- **Condition:** `validateEmail` (`model/user.js:32-58`): logged in as
  someone else → "Wrong User: expected >A< given >B<"; nothing pending (link
  clicked a second time) → "No Validation pending for user >x<"; old link
  after "resend" → "Wrong Validation Code for EMail for user >x<" (409).
- **Kind:** domain
- **User sees:** error page with that text.
- **Who can fix:** the user.
- **Message quality:** misleading ("No Validation pending" after success
  reads like failure) / unclear (the others: no "log in as A" / "use the
  newest mail").

#### USR-D06 — I get no mails
- **Action:** USR-07, USR-08
- **Condition:** mails only after the address is confirmed and with "Notify
  via" mail (`notification/mailReceiver.js:442-453`).
- **Kind:** domain
- **User sees:** red banner "Waiting for email verification …" or "Please
  enter your email …" (`views/layout.pug:194-209`).
- **Who can fix:** the user.
- **Message quality:** good.

#### USR-D07 — Change someone else's public profile setting
- **Action:** USR-02
- **Condition:** `model/user.js:116-122`, 401.
- **Kind:** domain
- **User sees:** "Public Profile can only be changed by the user himself".
- **Who can fix:** that user.
- **Message quality:** good.

#### USR-D08 — Save my profile when openstreetmap.org does not answer
- **Action:** USR-02, USR-07, any profile save
- **Condition:** `setAndSave` looks up the OSM avatar
  (`model/user.js:146`); an error other than timeout/404 fails the save:
  "User X avatar could not be loaded (503)." (`:510-517`). Not when the
  avatar is cached (`:485-487`).
- **Kind:** technical
- **User sees:** error page with that text; nothing saved.
- **Who can fix:** the user (retry later).
- **Message quality:** misleading — the avatar is unrelated to what was
  changed.

#### USR-D09 — Mattermost direct messages
- **Action:** USR-07
- **Condition:** "Notify via" only when `MattermostUserNotification.team`
  names a `slacktool` hook (`notification/mattermostUserReceiver.js:24-30`,
  `views/user.pug:90-96`); without "Mattermost User" nothing is sent
  (`notification/mattermostUserReceiver.js:51-56`).
- **Kind:** config / domain
- **User sees:** field missing, or no messages; the form explains
  "Mattermost needs your name in the field "Mattermost User"".
- **Who can fix:** an admin (config); the user (name).
- **Message quality:** unclear (hint exists, no check on save).

#### USR-D10 — "Translate into many languages" setting missing
- **Action:** USR-02
- **Condition:** `manyTranslationEnabled: false` (`views/user.pug:149`,
  `routes/users.js:282-287`).
- **Kind:** config
- **User sees:** field missing.
- **Who can fix:** an admin.
- **Message quality:** none.

#### USR-D11 — Switch language, language set or a view option
- **Action:** USR-01, USR-06, BLOG-04
- **Condition:** request fails (unknown language 400 "Unknown language",
  `routes/index.js:208`; "Internal Error " for a broken stored language
  list, `:145`; rate limit; session). Scripts log only
  (`public/javascripts/osmbc_staff.js:245-262`, `:345-360`).
- **Kind:** technical
- **User sees:** nothing happens.
- **Who can fix:** the user (reload).
- **Message quality:** none.

#### USR-D12 — My access level does not change
- **Action:** ADM-06
- **Condition:** config `DefineRole` overrides the stored access at every
  request (`routes/auth.js:108-112`).
- **Kind:** config
- **User sees:** the profile shows the saved access, the app uses another.
- **Who can fix:** an admin.
- **Message quality:** none.

#### USR-D13 — Switch back from guest view
- **Action:** USR-03
- **Condition:** only for a temporary guest (`routes/users.js:143-151`,
  `views/user_guest.pug:66`).
- **Kind:** domain
- **User sees:** "[Switch back to full]" only for temporary guests.
- **Who can fix:** the user (temporary guest); any full user otherwise.
- **Message quality:** good.

#### USR-D14 — Functions missing on a phone
- **Action:** any (R-MOBILE)
- **Condition:** mobile mode below 992 px (`routes/layout.js:116-118`):
  export menu, admin link, "Close Blog", flags, second language column,
  review card of the second language, Translate / First Draft menus.
- **Kind:** domain
- **User sees:** controls missing (replacements at the text field exist
  for Translate / First Draft).
- **Who can fix:** the user (desktop view of the browser).
- **Message quality:** none.

---

## Wiki

#### WIKI-D01 — Wiki is not there
- **Action:** WIKI-01
- **Condition:** no `wiki.directory` → no router (`routes/wiki.js:33-35`,
  `app.js:240`); help menu hides wiki links (`views/mixins.pug:386-390`).
- **Kind:** config
- **User sees:** no Wiki entry; direct URL → "Page Not Found" (404).
- **Who can fix:** an admin.
- **Message quality:** none.

#### WIKI-D02 — No read access
- **Action:** WIKI-01
- **Condition:** `wiki.readAccess` (default `[full]`, `config.js:288`),
  `userHasAccess` (`wiki/wikiStore.js:123-129`), check
  `wiki/wikiRouter.js:129-132`.
- **Kind:** config
- **User sees:** Help menu without wiki links; direct URL → error page
  "OSM User >x< has not enough access rights to read the wiki" (403).
- **Who can fix:** an admin.
- **Message quality:** good (direct URL); none (menu).

#### WIKI-D03 — No write access
- **Action:** WIKI-02 … WIKI-04
- **Condition:** `wiki.writeAccess` (`wiki/wikiRouter.js:133`, `:190`);
  buttons hidden (`views/wiki/index.pug:8`, `views/wiki/page.pug:24-30`,
  `views/wiki/missing.pug:13`).
- **Kind:** config
- **User sees:** no edit / new / move buttons.
- **Who can fix:** an admin.
- **Message quality:** none.

#### WIKI-D04 — Page only for full users
- **Action:** WIKI-01
- **Condition:** front matter `access: full` (`wiki/wikiStore.js:133-136`,
  `wiki/wikiRouter.js:178-186`).
- **Kind:** domain
- **User sees:** "… has not enough access rights for this page" (403).
- **Who can fix:** a wiki writer (change the front matter).
- **Message quality:** good.

#### WIKI-D05 — Someone saved the page in between
- **Action:** WIKI-02, WIKI-03, WIKI-04
- **Condition:** `baseBlob` differs (`wiki/wikiStore.js:151`); router shows
  both texts (`wiki/wikiRouter.js:438-451`).
- **Kind:** domain
- **User sees:** editor with an alert and the current text
  (`views/wiki/edit.pug:9`, `:30`), "Page x was changed in the meantime,
  please check it and try again".
- **Who can fix:** the user.
- **Message quality:** good.

#### WIKI-D06 — Invalid page name
- **Action:** WIKI-02, WIKI-04
- **Condition:** `isValidPageId`; new page: 400 with "(allowed: a-z, 0-9,
  _ and -, namespaces separated by /)" (`wiki/wikiRouter.js:255`); URL /
  move target: 404 or 400 without the rule (`:28-29`, `:476`).
- **Kind:** domain
- **User sees:** error page "Invalid wiki page name: x …".
- **Who can fix:** the user.
- **Message quality:** good (new page) / unclear (move, URL).

#### WIKI-D07 — Move onto an existing page, page missing
- **Action:** WIKI-04
- **Condition:** `wiki/wikiStore.js:343-345`, `:368`.
- **Kind:** domain
- **User sees:** "Page x already exists" (409) / "Page x does not exist".
- **Who can fix:** the user.
- **Message quality:** good.

#### WIKI-D08 — Upload an image
- **Action:** WIKI-02
- **Condition:** too large (`wiki/wikiStore.js:514`, 413), no extension
  ("Invalid file name: x", `wiki/wikiRouter.js:293`), 100 files of that name
  (`:302`); shown by `public/javascripts/wiki_edit.js:92`; preview failure
  "Preview failed (status)" (`:30`).
- **Kind:** domain
- **User sees:** the message next to the upload; "Media file too large
  (n bytes, max m)".
- **Who can fix:** the user; an admin (`maxUploadBytes`).
- **Message quality:** good (size) / unclear (file name, preview).

#### WIKI-D09 — No Mattermost message for wiki changes
- **Action:** WIKI-02
- **Condition:** `wiki.mattermost.mode: off`, or the team has no
  `slacktool` hook → logged once (`routes/wiki.js:14-21`); failing posts
  never fail the change (`wiki/wikiRouter.js:137-143`).
- **Kind:** config / technical
- **User sees:** nothing.
- **Who can fix:** an admin.
- **Message quality:** none.

---

## Automatic transitions

#### AUTO-D01 — Auto Close did not close my language
- **Action:** AUTO-04, BLOG-09
- **Condition:** `planLanguageClose` (`model/blogTransitionScheduler.js:251-263`):
  close problems → `blocked` (banner + one Mattermost message,
  `views/blog/blog_mixin.pug:4-10`, `model/blog.js:1247-1257`); fewer
  closed reviews than `minReviews` (default 2, `:94`) → `waiting`;
  `onlyIfNotExported` and exported → skipped.
- **Kind:** domain
- **User sees:** blocked: "Auto Close could not close WN123 (DE):" plus the
  problems — good. Waiting: nothing outside the admin preview
  "Upcoming automatic actions".
- **Who can fix:** the team (write articles, a second reviewer).
- **Message quality:** good (blocked) / none (waiting for reviews).

#### AUTO-D02 — Auto Review Start did not start my language
- **Action:** AUTO-01
- **Condition:** `planReviewStart` (`model/blogTransitionScheduler.js:282-295`):
  unwritten articles, machine translations with `acceptAutoTranslated:
  false`, or no written article at all (inactive team).
- **Kind:** domain
- **User sees:** nothing (admin preview only).
- **Who can fix:** the team.
- **Message quality:** none.

#### AUTO-D03 — Auto Translate skipped my language
- **Action:** AUTO-02
- **Condition:** language "inactive" (none of the `previousBlogs` closed it),
  not editable, already translated once (`model/blogTransitionScheduler.js:266-276`);
  `sourceLanguage` missing → warning once in the server log (`:296-299`,
  `:395-398`).
- **Kind:** domain / config
- **User sees:** no machine translations.
- **Who can fix:** an admin (config); the team (close an issue to count as
  active).
- **Message quality:** none.

#### AUTO-D04 — Auto Translate when DeepL fails or is not configured
- **Action:** AUTO-02
- **Condition:** `translateAllArticles` comments "Problem with translation"
  per failed article (BLOG-D17) or skips everything without a key
  (BLOG-D16); then `markAsAutoTranslated` sets the once-per-language marker
  (`model/blogTransitionScheduler.js:410-424`), so it is never retried.
- **Kind:** technical
- **User sees:** comments, or nothing translated.
- **Who can fix:** an admin (key; marker), the team translates by hand.
- **Message quality:** unclear / none.

#### AUTO-D05 — Auto Review Start failed
- **Action:** AUTO-01
- **Condition:** `startReview` error (osmcal, BLOG-D04) → server log only
  (`model/blogTransitionScheduler.js:404-410`).
- **Kind:** technical
- **User sees:** nothing.
- **Who can fix:** an admin / the team starts it by hand.
- **Message quality:** none.

#### AUTO-D06 — Nothing automatic happens on this instance
- **Action:** AUTO-01
- **Condition:** `Transition.enabled` false (e.g. /beta),
  `model/blogTransitionScheduler.js:725`; each rule's `enabled`.
- **Kind:** config
- **User sees:** admin preview says the transitions are off.
- **Who can fix:** an admin.
- **Message quality:** good.

#### AUTO-D07 — The issue got closed automatically
- **Action:** AUTO-05
- **Condition:** Auto Blog Close after `idleDays` without changes, keeping
  `keepOpenBlogs` (`model/autoBlogClose.js:105-131`, `:171-182`); then
  BLOG-D20.
- **Kind:** domain
- **User sees:** everything locked; blog list shows it closed.
- **Who can fix:** any full user (status back to `edit`).
- **Message quality:** unclear (no message tells the late team why).

#### AUTO-D08 — An automatic action failed on one language
- **Action:** AUTO-04
- **Condition:** close/translate errors are logged and the next language
  goes on (`model/blogTransitionScheduler.js:338-340`, `:415-420`).
- **Kind:** technical
- **User sees:** nothing (issue #1182 wants it in the admin UI).
- **Who can fix:** an admin (server log).
- **Message quality:** none.

---

## Admin / Config

#### ADM-D01 — Admin page / admin functions
- **Action:** ADM-01 … ADM-07
- **Condition:** every full user (`routes/index.js:312`, `routes/config.js:124-125`);
  desktop only (R-MOBILE). No separate admin role.
- **Kind:** domain
- **User sees:** guests GST-D01; phones: no admin link.
- **Who can fix:** any full user.
- **Message quality:** see GST-D01.

#### ADM-D02 — Save a configuration with a YAML error
- **Action:** ADM-02
- **Condition:** `getJSON` catches the parser error
  (`model/config.js:96-101`), `setAndSave` refuses at the end
  (`:157-160`) — after the change was already written to the history
  (`:140-145`).
- **Kind:** domain
- **User sees:** error page with the raw js-yaml message.
- **Who can fix:** the user.
- **Message quality:** unclear (line/column only; the history shows a
  change that was not saved).

#### ADM-D03 — Open a configuration that does not exist
- **Action:** ADM-02 with a typo
- **Condition:** `getConfigObject` (`model/config.js:471-490`) asserts.
  *(not verified by running)* `postConfigId` reads `configData.id` on null
  (`routes/config.js`, `postConfigId`).
- **Kind:** domain
- **User sees:** 500 with an assertion text.
- **Who can fix:** the user.
- **Message quality:** unclear.

#### ADM-D04 — First Draft prompt configuration
- **Action:** ADM-07
- **Condition:** `checkFirstDraftAccess` (`routes/config.js` before the
  routes), `firstDraft.isVisibleFor`; admin page entry only then
  (`views/adminindex.pug:59`).
- **Kind:** config
- **User sees:** entry missing; direct URL "First Draft is not enabled for
  <name>" (403).
- **Who can fix:** an admin (`visibleFor`).
- **Message quality:** good.

#### ADM-D05 — Admin configuration help
- **Action:** USR-05
- **Condition:** `/help/admin-config` full only (`routes/index.js:314`,
  `views/mixins.pug:388-390`).
- **Kind:** domain
- **User sees:** entry missing for guests.
- **Who can fix:** nobody.
- **Message quality:** none (fine).

#### ADM-D06 — Read the DeepL usage on the admin page
- **Action:** ADM-01
- **Condition:** `deeplUsage` answers "request failed" for any error
  (`model/translator.js:68-71`); without key it returns an `Error` object
  (`:39-44`), shown as "Used Characters: undefined"
  (`views/adminindex.pug:229-233`).
- **Kind:** technical / config
- **User sees:** "request failed" or "undefined".
- **Who can fix:** an admin.
- **Message quality:** unclear / misleading.

#### ADM-D07 — Server does not start: missing configuration
- **Action:** deploy
- **Condition:** `getValue(…, { mustExist: true })` (`config.js:177`) for
  e.g. `AppName`, `limitValues`, `SessionSecret`, `DeeplProConfig`,
  `Feature Image Base URL`, `User-Agent`, `apiKeys`; missing
  `maillog_directory` → exit (`notification/mailReceiver.js:36-39`).
- **Kind:** config
- **User sees:** nobody can open OSMBC; the log says "Missing Value" /
  "Missing Directory (maillog_directory)".
- **Who can fix:** an admin.
- **Message quality:** good (for the admin).

#### ADM-D08 — API calls refused
- **Action:** external tools (collect API, blog sync, export)
- **Condition:** `verifyApiKey` (`routes/api.js:39-53`) "Not Authorised"
  401; collect "Missing Collection", "No OSMUser && EMail given" (422)
  (`:120-152`).
- **Kind:** config / domain
- **User sees:** plain text answer.
- **Who can fix:** an admin (key).
- **Message quality:** good.

#### ADM-D09 — Too many requests (rate limit)
- **Action:** anything
- **Condition:** global `express-rate-limit` before every route **and before
  the static files** (`app.js:49-59`, `:79` vs. `:160-161`): every CSS, JS,
  image request counts. Defaults 150 requests per 15 min per IP
  (`limitValues`); behind a proxy without `trustProxy` all users share the
  proxy's IP.
- **Kind:** config / technical
- **User sees:** page loads: "Too many requests, please try again later."
  (429, express-rate-limit default text). Page scripts: nothing (the
  silent cases above), Save on a Picture article does nothing (ART-D10).
- **Who can fix:** an admin (`limitValues`, `trustProxy`).
- **Message quality:** unclear (page) / none (scripts).

#### ADM-D10 — Search the user list with a long text
- **Action:** ADM-03
- **Condition:** `model/user.js:619-623` (> 100 characters), 400.
- **Kind:** domain
- **User sees:** "Search text must be a text of at most 100 characters".
- **Who can fix:** the user.
- **Message quality:** good.

#### ADM-D11 — Answer for a link
- **Action:** LINK-01, LINK-02
- **Condition:** full only, http(s) URL, exists true/false
  (`model/link.js:262-286`); unknown filter "Unknown filter x"
  (`:355`). Button clicks that fail are only re-enabled
  (`public/javascripts/osmbc_staff.js:193-215`).
- **Kind:** domain / technical
- **User sees:** nothing when the request fails.
- **Who can fix:** the user (retry).
- **Message quality:** none (failed click).

#### ADM-D12 — Database pool exhausted
- **Action:** any page, especially big blog pages
- **Condition:** `connectionTimeoutMillis` 10 s, 10 clients
  (`model/db.js:31-36`).
- **Kind:** technical
- **User sees:** error page "timeout exceeded when trying to connect".
- **Who can fix:** the user (reload); an admin if it repeats.
- **Message quality:** unclear (no "try again").

---

## External services

#### EXT-D01 — DeepL
- **Action:** ART-03, BLOG-11, AUTO-02, ADM-01
- **Condition / what happens:** no key → ART-D13, BLOG-D16, AUTO-D04,
  ADM-D06; wrong key (403), quota or credit used up (456), rate limit (429),
  DeepL down → ART-D14, BLOG-D17, AUTO-D04. No retry anywhere; the typo
  `err.messsage` (`model/translator.js:29`) loses the axios message.
- **Kind:** technical
- **Who can fix:** an admin.
- **Message quality:** misleading (inserted as text) / unclear (comment).

#### EXT-D02 — Claude (First Draft)
- **Action:** ART-18, COL-07
- **Condition / what happens:** no key → ART-D17 (hidden) / "No Anthropic
  API key configured"; wrong key, credit used up, overloaded, rate limit →
  SDK error with raw JSON, 502 (ART-D18); refusal / empty / cut-off answer
  → own messages (`model/firstDraft.js:160-180`).
- **Kind:** technical
- **Who can fix:** an admin (key, credit).
- **Message quality:** misleading (raw JSON) / none (tooltip only).

#### EXT-D03 — openstreetmap.org (login, avatars)
- **Action:** GST-01, USR-02
- **Condition / what happens:** GST-D11, USR-D08.
- **Kind:** technical
- **Who can fix:** nobody while OSM is down.
- **Message quality:** none / misleading.

#### EXT-D04 — Mail (SMTP)
- **Action:** USR-07, USR-08, every notification
- **Condition:** send errors go to the callback (`notification/mailReceiver.js:155` …)
  and are only logged by `IteratorReceiver._sendToAll`
  (`notification/IteratorReceiver.js:126-149`); the welcome / validation
  mail too.
- **Kind:** technical
- **User sees:** nothing; the validation mail never arrives.
- **Who can fix:** an admin (`SMTP`).
- **Message quality:** none (issue #1182).

#### EXT-D05 — Mattermost channel webhooks
- **Action:** notifications to the language channels
- **Condition:** failing posts are logged (`notification/SlackAPI.js:50-58`,
  `notification/slackReceiver.js:97-98`).
- **Kind:** technical
- **User sees:** nothing in the channel.
- **Who can fix:** an admin (`slacktool` hooks).
- **Message quality:** none.

#### EXT-D06 — Mattermost slash command / outgoing webhook
- **Action:** COL-06
- **Condition:** see COL-D06; config `slack.article.<team>.token`.
- **Kind:** config
- **Who can fix:** an admin.
- **Message quality:** good / none (see COL-D06).

#### EXT-D07 — osmcal
- **Action:** ART-14, BLOG-05, AUTO-01
- **Condition / what happens:** ART-D25, BLOG-D04, AUTO-D05 (errors of the
  request are swallowed and replaced by "osmcal did not reply with
  Eventlist", `model/osmcalLoader.js:37-45`).
- **Kind:** technical
- **Who can fix:** nobody while osmcal is down.
- **Message quality:** none.

#### EXT-D08 — Nominatim (event towns)
- **Action:** ART-14
- **Condition:** reverse lookups that fail are ignored
  (`model/osmcalLoader.js:55-62`).
- **Kind:** technical
- **User sees:** events without town name.
- **Who can fix:** nobody.
- **Message quality:** none.

#### EXT-D09 — Link check (external sites)
- **Action:** ART-11, LINK-01
- **Condition:** `util/linkCheck.js:46-69`: 401/403/451 and certificate
  errors → "blocked", 408/425/429/5xx and network errors → "unreachable",
  others → "broken" with the status or error message; private / local
  addresses refused (`util/ssrfAgents.js`).
- **Kind:** technical
- **User sees:** "can't be checked automatically (403)", "temporarily
  unreachable (503)", "not found (404)" (`public/javascripts/osmbc_staff.js:74-79`),
  with Exists / Missing buttons.
- **Who can fix:** any full user (answer exists / missing).
- **Message quality:** good (a raw error message like "getaddrinfo
  ENOTFOUND …" for "broken" is unclear).

#### EXT-D10 — Web pages for title, readability, First Draft
- **Action:** COL-01, ART-12, ART-18
- **Condition:** `util/externalPage.js` (10 s, 2 s for titles); axios
  messages pass through unchanged (COL-D03, ART-D26, ART-D18).
- **Kind:** technical
- **Who can fix:** nobody (the site); the user writes by hand.
- **Message quality:** unclear.
