# OSMBC user guide (for the help bot)

How the current OSMBC works, written for answering editors' questions.
Built from the software. Stable IDs: `G-…` (goals), `W-…` ("Why can't I …?").

**How to use this guide:**
- It says what the **software** does. Editorial rules (style, what is
  news, how many reviews, who presses which button, weekly times) are
  **team rules** in the wiki: say so and point to the wiki or the
  language channel.
- Times, channels, people and contacts differ per installation. Never
  invent them: say "the admins set this" or "ask your language team".
- "Admin" = a full user doing admin-page work; there is no admin role.
- Wiki and guide disagree about **where to click**: this guide is newer.
  About an editorial rule: the wiki wins.

## What OSMBC is

OpenStreetMap (OSM) is the free world map that volunteers ("mappers")
create and keep up to date; its community is spread over many countries
and languages. A weekly news issue tells this community what happened:
new tools, events, discussions, projects. Its editors are volunteers too.

OSMBC (OpenStreetMap Blog Collector) is the editorial tool for a weekly
OpenStreetMap news issue. Editors collect links to news, write a short
text per news item in several languages, translate, review, and export
the finished issue for publishing. One issue is called a **blog** in the
UI (names like `WN851`). One news item is an **article**.

The weekly cycle in short:
1. A blog is **open**: everybody collects links into it for about a week.
2. Collecting ends: the blog goes to **edit**, the next blog opens.
3. Each language team writes and translates the texts of its language.
4. Each language is set **ready for review**, reviewers check it and write a review comment.
5. Each language is **closed** (some teams first mark it exported) and published; later the whole blog is closed.

Several of these steps can run automatically (see G-1-AUTO).

---

## 0. Your first day

### G-0-LOGIN — Log in
**Goal:** "I want to use OSMBC with my OpenStreetMap account."
**Who:** everybody.
**Steps:**
1. Open OSMBC → **Login with OpenStreetMap OAuth 2.0**.
2. OpenStreetMap asks for permission → allow → you are back on the start page.

**Good to know:**
- A new login is a **guest**. Guests can only submit links and answer comments that mention them (chapter 11). Logging in is not enough to edit.
- Log in **once first**, then ask for full access (G-0-FULLACCESS). Your account exists only after the first login.
- A failed OSM login just shows the login page again. Retry; else delete OSMBC's cookies.

### G-0-FULLACCESS — Get full access
**Goal:** "I want to edit, not only submit links."
**Who:** a new guest asks; any full user can give it.
**Steps:**
1. Log in once (G-0-LOGIN).
2. Ask the team for full access. Whom to ask and where is not shown in OSMBC. Your team decides this; see the wiki (onboarding) or ask in the team chat.
3. A full user sets your profile field **Access** to `full` (G-13-GIVEACCESS). Reload OSMBC.

**Good to know:**
- "Full" is the same for everybody: there is no boss role. Every full user can also open the admin page.
- "Unused accounts go back to guest" is team practice, not software (see the wiki).

### G-0-NAMECHANGE — I renamed my OSM account
**Goal:** "I changed my OSM display name — what happens in OSMBC?"
**Who:** the renamed user.
**Steps:**
1. Log in as usual. OSMBC knows you by your OSM user number, not only by the name, so you land in your **old account** with your access, settings and history.
2. Your profile page shows "On OpenStreetMap your name is now …". Nothing else changes: you keep working under the old name.
3. Optional: to work under the new name, tick "I understand that my history stays under the old name" on your profile page and press **Switch to <new name>**.

**Good to know:**
- The switch moves access, settings, picture and API key to the new name. The old account is locked and notes who replaced it.
- What you did so far (articles, comments, reviews, history) **stays under the old name**; it is not renamed. Mentions of `@OldName` no longer reach you after the switch.
- If OSMBC already has a user with the new name that has done something (or is a full user), the switch is refused: ask an admin.
- The field **OSMUser** can't be changed by hand once an account has logged in ("The user has already logged in, the name can't be changed.").

### G-0-EMAIL — Enter and confirm my e-mail
**Goal:** "OSMBC shows a red bar about my e-mail."
**Who:** everybody.
**Steps:**
1. Click your avatar in the menu bar → your profile.
2. Type your address into **EMail** → **Save**.
3. Open the mail "[OSMBC] Welcome to OSMBC" and click the link **while logged in as yourself**.

**Good to know:**
- Without a confirmed address you get **no mails at all** (mentions, review start). Until you confirm a new address, mails go to the old one.
- Clicking the link a second time shows "No Validation pending for user …". That means it **already worked**.
- Next to "Waiting for validation of EMail" are **resend** and **delete email**. After **resend** only the newest mail's link works (old link: "Wrong Validation Code").
- Logged in as someone else: "Wrong User: expected … given …". Log in as the right user.
- A space in **EMail** deletes the address.
- No mail at all may be a mail server problem (no error shown). Tell an admin.

### G-0-PROFILE — Set up my profile
**Goal:** "My name in the issue and my settings should be right."
**Who:** everybody (guests see only OSMUser, EMail, Language).
**Steps:** avatar in the menu bar (phone: in the side panel, with your name) → change fields → **Save**.
- **Author for Blog**: the name printed in the issue's author list. Markdown links are allowed; `anonymous` hides you.
- **Language**: your main language. Not the same as the displayed languages in the menu bar (G-0-LANGPAIR). It sets date formats and is always offered in the language menus, even if nobody writes in it yet. Guests write their texts in it.
- **Mattermost User**: your Mattermost name, exactly. Needed for Mattermost direct messages.
- **Translation Services Used (One to One)** / **(One to Many)**: see G-5-TRANSLATE.
- **Public Profile** / **Public Markdown**: a public page about you. Only you can change it.

**Good to know:**
- Your picture is the one of your OpenStreetMap profile. OSMBC takes it at login; after changing it on OSM, log out and in again.
- Only you can change your e-mail and Public Profile.

### G-0-NOTIFY — Choose my notifications
**Goal:** "Tell me about mentions and my language, not everything."
**Who:** everybody (guests only get mails about comments mentioning them).
**Steps:** profile → fields below → **Save**.
- **Notify via**: Mail, Mattermost direct message, or both. Only shown if the installation has Mattermost messages set up. Mattermost needs **Mattermost User** (not checked on save).
- **New Submissions**, **Changed Collections**: `all` / `only by editors` / `only by guests` / `off`. **Text Changes by Guests**: on/off.
- **Mail All Comments**: every comment (usually off).
- **Mail for mentions**: comments that mention one of the chosen languages (e.g. `@DE`) or names. **Tick your own name**, else you miss personal mentions.
- **Thread Mentioning**: also threads where you (or people in your list) wrote before.
- **Mail Change in Review Status**: review start, review comments, close of the chosen languages.

**Good to know:**
- A typical start: your own name + your language in **Mail for mentions**, your language in **Mail Change in Review Status**; read the rest in the Inbox (G-7-INBOX).
- Language channels in Mattermost are set up by the admins, not in your profile. Which channels to join: ask your language team.
- An edited comment is mailed by the same settings as a new one.
- A mail about an article shows each changed field with the text before and now; an emptied field is shown as deleted.
- Every mail says at the end which setting caused it, with a link to your profile to switch it off.

### G-0-LANGPAIR — Choose my languages (desktop)
**Goal:** "I work in German and English."
**Who:** full users. Guests have one language: the button at the top right shows it and leads to **Language** in the profile, also on the phone.
**Steps:** the two coloured language menus at the right of the menu bar → choose the **first** (left) and **second** (right) language. Choosing a language that is already shown swaps the two. The article page shows a menu for every language of your list and **--** to add another; **none** removes one. Language sets: type a name below the last language menu and click **Save languages as set**; later choose the set under **Language sets** in the first language menu — its languages become your list. The set matching your current list is marked and shown next to the menus; **Delete set …** removes it (your languages stay). **All active languages** (always at the top of **Language sets**) adds every language that has a text in the open issues to your list, after your own languages — for looking over the whole issue; your first and second language stay. To go back, choose a saved set: save your own languages as a set before.

**Good to know:**
- The **first language** matters a lot. It decides which blogs the **Blog** field and the menu bar offer, the Inbox, and which column the blog views edit. A wrong first language makes blogs "disappear" (W-03).
- A common choice: your own language first, EN second (EN is often the source for translations).
- Your language is not offered? Only active languages are, plus the main language of your profile: set **Language** there (G-0-PROFILE), then choose it in the menu.
- If a switch is refused with a message, reload the page.

### G-0-PHONE — Work on a phone
**Goal:** "On my phone I only work in one language."
**Who:** full users (guests: the button shows your one language and leads to the profile).
**Steps:** the language pill at the top right → choose your **mobile language**. The menu is a side panel (button at the top left).

**Good to know:**
- On narrow screens OSMBC shows one language at a time. The phone language is stored apart from the desktop pair.
- Everything on the phone follows this language: texts, Inbox titles, menu counters and which blogs the **Blog** field offers. Only mentions in the Inbox still count for all languages of your desktop list.
- Desktop only, on purpose: export/download menu, admin page link, **Close Blog**, language flags, the second-language column of the blog views. Translate and First Draft are buttons at the text field instead of menus.
- Way out: the phone browser's "desktop site" setting shows the desktop version.

### G-0-HELP — Find help
**Goal:** "Where can I read how this works?"
**Who:** everybody.
**Steps:** menu **Help** → entry. The last line shows the OSMBC version.

**Good to know:** the admins set the entries; wiki links only show for wiki readers. For questions, ask in your team's chat (see the wiki).

---

## 1. How a week works

### G-1-CYCLE — Blog and language states
**Goal:** "What is an issue, and what happens when?"
**Who:** everybody.
- A blog has one status: **open** (collecting), **edit** (writing, translating, reviewing), **closed** (finished, everything locked), **trash** (thrown away).
- Inside an edit blog every language has its own state: no review yet → **review started** ("Review XX") → for some languages **exported** ("Export XX") → **closed** ("Close XX").
- Special "blogs" that are not issues: **TBC** (to be collected: links sent in from outside), **Guest** (guest submissions waiting for an editor, G-11-REVIEW), **Future** (for a later issue), **Trash** (thrown-away articles).
- What locks what: only **close** and **export** lock texts, the review does not (W-01).

**Good to know:** the real weekly times come from your installation; old wiki pages may differ. The admin page shows the planned times (G-1-AUTO).

### G-1-STARTPAGE — See what needs to be done
**Goal:** "What should I do today?"
**Who:** full users (guests have their own start page, G-11-MYLINKS).
**Steps:** click the OSMBC logo / home → "Blogs to work on": a table of languages × blogs.
- Open blogs: pending / auto / written counts. Edit blogs: closed check mark, review count, not written, auto (machine translated), written. A badge opens the article list.
- "Badge legend" explains the badges (on phones: tap to open).
- Last row **Manage**: opens the blog details (status buttons, categories, corrections).
- **Corrections** (only if there are any): every open correction (wrench) and those closed in the last 7 days (check mark), with who, when and the reasons; click opens the blog details.
- **Next Automatic Action**: the next planned automatic step with time.
- **Editor activity, last 4 h** (only if there is any): table issue × language with the number of article changes by editors (no automatic or machine changes); "general" = title, link collection, category, comments. A wrench marks a language reopened for a correction, also without changes. Each number opens the history log filtered to it, "(log)" all changes since then.

**Good to know:** rows are only active languages (used in open/edit blogs, plus yours). "Admin View" is desktop only.

### G-1-ISSUE — Open the current issue
**Goal:** "How far is my language this week?"
**Who:** full users.
**Steps:** blog entry in the menu bar, or a blog in the start page table, or add `/blog/current` to the OSMBC address (always the edit blog).
The blog page shows: unsolved comments "N(*)", a progress bar (written / machine translated / not written / no translation), the status ("Review XX", "Close XX"), the status button, the review card, tabs **Overview** / **Full** / **Review**, **Links to check**, and at the bottom **[changes]**, **[Statistic]**, **[Manage WNxxx]**.

**Good to know:**
- The menu bar shows only two blogs, and hides an edit blog where **your first language** is closed.
- On phones only your mobile language is shown.

### G-1-AUTO — What OSMBC does automatically
**Goal:** "When will DeepL fill my texts, when does review start, when is my language closed?"
**Who:** full users.
**Steps:** start page **Next Automatic Action** (one line) → admin page (desktop), table "Upcoming automatic actions": per step the blog, time, its check window ("then every 15 min until 13:00"), and per language why it waits ("waiting: XX (3 not written)", "1 review: XX", "blocked XX: …").

The five steps (each one only if your installation switched it on; times and numbers are set by the admins):
- **Auto Edit**: when collecting ends, the open blog goes to edit and the next blog is created.
- **Auto Translate**: empty texts of active languages get a DeepL translation, once per blog and language (G-5-AUTOCHECK).
- **Auto Review Start**: starts the review of a language once every article is written, checked again until the end of its window (G-8-UNDOAUTOREVIEW).
- **Auto Close**: closes a language with enough reviews by different people (default 2) if nothing blocks it, checked again until the end of its window (G-9-AUTOCLOSE).
- **Auto Blog Close**: closes an old blog once newer blogs are in edit and every active language is closed or idle (G-9-UNDOAUTO).

**Good to know:**
- Automatic steps act under their own names: `autoclose` (Auto Edit), `autotranslate`, `autoreview-start`, `autoclose-review` (Auto Close), `autoclose-blog`; DeepL in article histories: `deeplPro API Call`.
- "Automatic transitions are switched off" on the admin page = nothing automatic happens on this installation.
- **Check window:** a step does not act only at its time, it checks again until the end of a window and acts once a language is ready. Without a recheck the window is one hour, checked at every scheduler run (e.g. every 15 min); with a recheck as the admins set it (e.g. hourly until 24:00). Example: time 12:00, checks every 15 min, second review at 12:20 → closed at 12:30. After the window ends nothing happens automatically for that blog: do the step by hand. Window and number of reviews of your installation: admin page, or the asker context.

### G-1-BLOGLIST — See all blogs, close an old one
**Goal:** "Which issues are still open?"
**Who:** full users.
**Steps:** start page "(more)" → table of blogs with a badge set per language (missing / machine translated / total; "(+3d)" = days until that language closes). Links (open) (edit) (closed) (trash) filter. Newest first, 50 per page: **Next »** shows older ones. **Close blog** (desktop, only for blogs in `edit`) closes a blog.

**Good to know:**
- **Close blog** closes the whole issue after one confirmation, **without checking the languages**. Everything in it is locked for late teams. Undo: G-9-UNDOAUTO (**Reopen blog** with a reason).
- When to close the old blog by hand, and who does it, is a team rule (Auto Blog Close may do it). Your team decides this; ask in your language channel.

---

## 2. Collecting news

### G-2-COLLECT — Collect a link
**Goal:** "I found news; I want it in the next issue."
**Who:** full users (guests: G-11-SUBMIT).
**Steps:**
1. Menu **Collect** → paste the link, several links or words → **Search** or Enter (needs 2 characters). Shift+Enter makes a new line.
2. Check the hits: is it a duplicate? Tap/click a row to see its texts. "Show all" for more than 15 hits. With hits, OSMBC says "The search found N article(s) above. Please check that this is not a duplicate."
3. "Create Article": **Blog** (default: the first open blog), **Category** (its description is shown), **Title**, **Collection**.
4. At the end of the form **OK** (needs a title of at least 6 characters) → the new article opens. **Cancel** is left of it.

**Good to know:**
- **Search first.** It is the duplicate check.
- **Several links that belong together:** paste them all at once, with or without text around them. OSMBC checks each link and shows "new", "N article(s)" with the titles, or "not checked". The whole text goes into the **Collection**, the title comes from the first link.
- **"not checked"** = a general link (e.g. the OpenStreetMap start page) that admins put on the list "Not a Duplicate Link". It stays in the collection.
- OSMBC fills the title from the page. If that fails, the title is "Something is wrong with url" and the collection gets "Please Review URL: …". **Fix both** before OK, else the line stays in the article. If the page has no title, the field stays empty: type one.
- The **Title** is internal (not published). The **Collection** holds links and notes for the writers (not published). Only the language texts are published. Team rule (often: title and collection in English): see the wiki.
- Pick a category if you can: `-- no category yet --` counts as "not written" and blocks review start and close later.
- The article needs a link to existing content. What counts as news, which category: team rules, see the wiki.
- Which blog to collect into late in the week (current edit blog or next open one): your team decides this; ask in your language channel. OSMBC only defaults to the first open blog.

### G-2-SEARCH — Search existing articles
**Goal:** "Did we have this before? Where is that article?"
**Who:** full users.
**Steps:** menu **Search** → **Search** → type → **Search**. Searches all blogs, newest first, 50 articles per page (**« Previous** / **Next »**). Several links are searched one by one (G-2-COLLECT).

### G-2-DUPLICATE — Was the link used before?
**Goal:** "I don't want to report the same news twice."
**Who:** full users.
**Steps:** a yellow hint at the top of the article page says "Links of this article are already used in **N other articles**" → the link jumps to the list "Links used in other Post" at the end of the page (link, article, category, blog). Used links are highlighted in the preview. Guests see of other people's articles only the title and the state; the link to them is refused.

**Good to know:** admins can exclude general links. How to write "we reported earlier": team rule, see the wiki.

### G-2-FIRSTDRAFT — Collect with a First Draft
**Goal:** "When I collect, give me a draft text right away."
**Who:** only users the admins enabled for First Draft.
**Steps:** G-2-COLLECT with a URL → area "Draft XX": "<model> is writing a first draft …" (e.g. "Claude Haiku 5.5") → "Draft by <model>" below the draft → edit the draft (preview below) → below the draft: **Save with draft**, **Save link only**, or **Cancel**. For a link already found: **First Draft (XX)**.

**Good to know:**
- Draft language: your first language in the menu bar (phone: phone language).
- Claude may replace the title and the category unless you changed them first.
- **Save link only** still keeps Claude's text in the history (as user `ClaudeAI`, then removed).
- A failure shows "First Draft failed: …". The text may be a raw technical message (also when the AI credit is used up). Known problem: tell an admin if it repeats.
- Whether and how to use AI drafts (check against the source?) is a team rule. Your team decides this; see the wiki or ask in your language channel.

### G-2-MATTERMOST — Collect from Mattermost (no longer possible)
**Goal:** "I want to drop a link from the chat into OSMBC."
Not possible any more: the Mattermost command and the API addresses (bookmarklet) that created TBC articles were removed. Collect the link in OSMBC (G-2-COLLECT), also on the phone (G-0-PHONE).

### G-2-TBC — Sort TBC into blogs
**Goal:** "Links sent from outside should go into the right issue."
**Who:** full users.
**Steps:** menu **TBC** (or **Search** → **TBC**) → edit icon of an article → set **Blog** and **Category** → **Save**.

**Good to know:**
- **TBC means "to be collected"**: links sent in from outside wait here so the duplicate check happens before they reach an issue.
- The **TBC** menu entry appears only when TBC holds articles not written in your first language. Fallback: **Search** → **TBC**.
- You can't move an article back into TBC (W-05).
- Who sorts TBC each week: your team decides this; ask in your language channel.

### G-2-LISTS — Get article lists
**Goal:** "Show me the trash / TBC / future articles / what is unwritten."
**Who:** full users.
**Steps:** menu **Search** → **My Empty Collections**, **Trash**, **TBC**, **Future**, **Guest (all)** (also accepted and denied ones), **No Blog**; or click a badge in the start page table (e.g. not written in a language). Long lists have 50 articles per page (**« Previous** / **Next »**).

**Good to know:** known problem: **My Empty Collections** stays empty. Use the start page badges instead, and tell an admin if you need it.

---

## 3. Writing an article

### G-3-ARTICLE — Open an article and see where it stands
**Goal:** "Which languages are still missing?"
**Who:** full users (guests: their own articles).
**Steps:** edit icon in a blog view, a title in the Inbox, search or lists, or `#12345` in a comment. The page shows **Blog**, **Category**, **Predecessor**, votes, the language badges, **Title**, **Collection**, the links, one text field with preview per shown language, comments and "History".

**Good to know:**
- Badge legend: "green: Article is ready", "light blue: Article is empty", "grey: No Translation", "black font: language closed".
- Shown languages follow your language pair / set (G-0-LANGPAIR). Phones: one language, **Show XX** opens the second.
- "This article was collected by our guest user …" = a guest submission (chapter 11).
- A wrong article number gives a bare text page ("Article ID … does not exist").
- **‹ Previous** / **Next ›** at the top of the page go through the articles of the issue in the order of the blog overview; between them the position ("WN857: 3 of 12"). Tap the blog name there to get back to the blog; the dates of the issue stand next to it (phones: below). Full users only; not in Future, TBC, Trash and Guest: there the label **Blog** (phones: the blog name) is the link to the articles in the same place. Save first: the buttons don't save.

### G-3-WRITE — Write my text and save it
**Goal:** "I want to write the news text in my language and have it stored."
**Who:** full users (guests: G-11-GUESTTEXT).
**Steps:**
1. Type in the text field of your language. Markdown; live preview below. A red "unsaved" badge shows the change.
2. **Save** (top right; on phones in the save bar at the bottom, which appears once something changed).

**Good to know:**
- **Nothing is stored until Save.** A comment typed in the comment box is saved together with the article: both or nothing.
- Leaving with unsaved text: the browser asks, but not reliably on phones.
- Long editing can end the login session. After the new login you may see "Page Not Found" and the text is lost. **Copy long texts before saving.** Browser "back" may still hold the text.
- Warnings under the field ("Please shorten", a link not in the collection, "Link … is used twice") do **not** block Save. Fix them anyway.
- `-` or `no translation` = this language does not publish the article.
- `^text^` = superscript (used for footnote marks `^[1]^`).
- A read-only field = your language is closed or exported (W-01).
- Many teams translate from EN. After the review started, change EN only when needed and tell the other teams in a comment. Your team decides this; see the wiki.
- Length, link style, sentence rules: team rules, see the wiki.

### G-3-AFTER — My text is written: what happens now?
**Goal:** "I saved my text. Who checks it, when, and do I have to do anything?"
**Who:** full users (guests: G-11-GUESTTEXT).
**What happens next, in this order:**
1. **Saved?** Only a saved text counts (G-3-WRITE). Nothing else is needed from you to "hand it in".
2. **Review starts per language**, not per article: when the team is done writing, someone presses **Set WNxxx(XX) ready for review** (G-8-READY), or **Auto Review Start** does it at a time set by the admins, once every article of that language is written (G-1-AUTO). If your issue is still **open** (collecting), the review comes only after it went to **edit**.
3. **Others read and correct** the texts of the language, mostly in the **Review** tab (G-8-REVIEW). They may change your text directly or ask in a comment.
4. **You notice it** through comments that mention you (`@yourname`) or your language (`@DE`): in the **Inbox** and, depending on your profile, by mail or Mattermost (G-0-NOTIFY). If nobody mentions you, there is nothing to do.
5. **The language is closed** (by hand or **Auto Close** after enough reviews), then texts of that language are locked (G-9-CLOSE). Until then you can still change your text.
6. **The issue is published** by the team (G-9-EXPORT).

**Good to know:**
- The review is not "your" review: it covers all texts of the language in the issue.
- When the review starts or the language is closed on your installation: the start page shows the next automatic action; how many reviews and who reviews is a team rule (ask in your language channel).
- Want to review texts yourself? That is G-8-REVIEW.

### G-3-LINK — Turn a link into a Markdown link
**Goal:** "I want the link without typing Markdown."
**Who:** full users.
**Steps:** select a word in the text → paste the URL → `[word](url)`. On narrow screens: **+ Link** (wraps the selection) and **+ translated** next to each collected link. On desktop you can also drag a link badge into the field.

**Good to know:**
- **+ translated** / the small language label after a link = a link to an automatic translation of a non-English source page. Adding it in EN gives the other languages the link for free when they translate.
- Inserts go into the field you edited last.

### G-3-EARLIER — Link to an article of an earlier issue ("we reported earlier")
**Goal:** "Readers should find what we wrote about this before."
**Who:** full users.
**Steps:**
1. Find the old article: menu **Search** → **Search** (G-2-SEARCH). Note its issue (e.g. WN424) and its article id, the number at the end of its OSMBC address `/article/<id>`.
2. Open that issue on the published website, in the language of your text, and copy the page address.
3. Add the anchor of the article: `#wn<issue number>_<article id>`, e.g. `#wn424_18379` (lower case, no space).
4. Write the link into your text, e.g. `(we [reported](<issue address>#wn424_18379))`, and **Save**.

**Good to know:**
- Never link the OSMBC address `/article/<id>`: readers have no OSMBC login, the link only works for editors.
- Every exported article carries this anchor in the published issue, so the link jumps to the article itself.
- The website address of an issue and the wording around the link ("we reported earlier") are set by your team; see the wiki or ask in your language channel.
- The same anchor without the website address (`#wn851_12345`) is the caption footnote of the lead picture; there it must point to **this** issue (G-6-PICTURE).

### G-3-READSOURCE — Read the linked page inside OSMBC
A text icon before a link (phone: **⋯** → "Readable text" / "Page content") shows the page text. Some sites refuse this (W-52).

### G-3-FIRSTDRAFT — Let Claude write a first draft
**Goal:** "I want a first text from the linked page."
**Who:** only users the admins enabled.
**Steps:** menu **First Draft** (its first line: "with <model>") → "XX -> <url>" → spinner → check mark; the text is in the field, a badge "Draft by <model>" next to the language. Phones: **First Draft <url>** above the empty field.

**Good to know:**
- Only for **empty**, unlocked, shown languages, and only for links in the **saved** collection (save after adding a link).
- The draft is **saved at once** as user `ClaudeAI`. To discard it: delete the text and **Save**.
- On failure a red ✗; the reason is only in the tooltip (not visible on phones). The reason can be raw technical text. Known problem: tell an admin if it repeats.
- AI policy (check facts against the source?): team rule. Your team decides this; see the wiki.

### G-3-DISCARD — Throw away my unsaved changes
**Steps:** **last Version** (phone: in the save bar) → reloads the saved state. It does **not** show an older version. Saved changes (and First Drafts) can't be undone this way: see the history (G-7-HISTORY) and edit again.

### G-3-FLAG — Insert a language flag
Click a flag below the texts → copied → paste (or drag it in). Desktop only. Admins set the flags; how to add one: see the wiki.

### G-3-WORTLIGA — German text analysis
**WORTLIGA Analyse (Aufruf einer externen Seite)** below a DE text opens an external check in the same tab. Save first.

### G-3-INLINE — Fix a text in the blog overview
**Goal:** "I want to fix a text without opening every article."
**Who:** full users.
**Steps:** blog page → tab **Overview** → click an article text → inline editor → **Save** or **Cancel**. If the article has no text yet, the button is **Open Editor** (opens the article page).

**Good to know:**
- While you type, a red "unsaved" badge and a coloured field show the change, then "saving …" and "saved".
- **Leaving the field also saves** (unlike the article page).
- It edits only the first language of the view (phone: mobile language).
- On a closed language the editor still opens, then says "not saved – please reload the page". A reload does not help: the language is closed (W-09).

### G-3-FILTER — Filter the blog views
**Goal:** "Show me only what I still have to write."
**Who:** full users.
**Steps:** filter tab (desktop) or **Options** at the bottom → tick e.g. "hide written articles", "hide newer left texts", "hide own collections", "hide other collections", "hide articles without open comments" → the page reloads. Below the options "Symbol Legend" explains the symbols of the list: red speech bubble = an open comment mentions you, yellow = your left language, blue = your second language, grey = other open comments; envelope = comments you have not marked as read.

**Good to know:** filters are stored per user and view. A forgotten filter hides articles: the yellow box at the top names it; ✕ removes it.

---

## 4. Sorting articles

### G-4-MOVE — Move an article, change category or position
**Goal:** "This belongs into next week / another category / to the top."
**Who:** full users.
**Steps:** article page → **Blog**, **Category** (description shown below), **Predecessor** ("None", "First", or after another article of the category) → **Save**. Phones: the three stand there as text; tap the pencil next to them to get the fields.

**Good to know:**
- The **Blog** list offers: open blogs; edit blogs where **your first language** is not closed (suffix "(Edit)" or "(Review XX)"); **Future**; **Trash** only after the article was saved as `--unpublished--`; the article's current blog. Closed blogs never appear (W-03).
- Blog, category, title, position and collection **lock** once any closed or exported language does not say `no translation` in this article, or the whole blog is closed (W-02).
- Moving into a blog where some languages are already closed or exported writes `no translation` into the article's empty texts of those languages.
- One team that closes early blocks category changes for every team. Coordinate before closing.
- Which category: team rule, see the wiki.

### G-4-UNPUBLISH — Unpublish an article with a reason
**Goal:** "Duplicate / too old / not relevant: it must not be published."
**Who:** full users.
**Steps:** (phones: pencil next to blog and category first) **Category** `--unpublished--` → row **Reason** appears → choose `old`, `duplicate`, `not relevant`, `merged into` or `reported earlier`; optional reference (e.g. link to the other article) → **Save**. To move it to **Trash**: after that save, choose **Blog** → **Trash** → **Save** again.

**Good to know:**
- Without a reason, Save stops: "Choose a reason for unpublishing."
- Reason and reference are locked like the category once a language with text is closed or exported, or the blog is closed (W-02).
- Saving writes a comment "#solved because set to --unpublished--. Reason: …", which **solves** the thread.
- Unpublished articles no longer count as missing for review start or close.
- OSMBC lets anybody unpublish with one click. Whether to ask first (comment, thumbs-down vote, second editor), which reason to choose, and when to use Future, Trash or `--unpublished--`: team rules. Your team decides this; see the wiki or ask in your language channel.

### G-4-NOTRANSLATION — Article only for some languages
**Goal:** "The other languages should not show it as missing."
**Who:** full users.
**Steps:** first write and save the text of the language the article is for → below the language legend → **no translation to rest** → page reloads. Or per language: type `-` or `no translation` → **Save**.

**Good to know:**
- `no translation` counts as done for review start and close.
- The button **disappears as soon as anything is unsaved**. Save first.
- It sets **every** shown empty language, your own included. Languages with a text stay as they are.
- The button appears only once some language has a text. Without one the article would count as done everywhere and silently miss the issue.
- Each team decides what is relevant for its community. Team rules: see the wiki.

---

## 5. Translating

### G-5-TRANSLATE — Translate an article
**Goal:** "A machine translation into my language that I only correct."
**Who:** full users.
**Steps:**
1. Once: profile → **Translation Services Used (One to One)** → tick e.g. "Deepl Translator API" → **Save**.
2. Article page → menu **Translate** → "Translate XX->YY". Phones: **Translate from XX** above your empty field.
3. The entry or button shows "Translating …", then the text appears in YY, **unsaved**.
4. Check it → **Save**.

**Good to know:**
- An entry exists only if the source has text, the target is **empty** and not locked, and the target is shown on the page. To translate again: empty the target, **Save**, use the menu on the reloaded page.
- Services: "Deepl Translator API" translates inside OSMBC. "DeeplTranslator Online" only opens deepl.com in a new tab; you copy the result back yourself (OSMBC writes nothing, even if it says done). "Simple Text Copy" copies the source unchanged.
- **"Translation from XX failed: …"** in red above the field: the reason follows, e.g. "No license for DeepLPro configured" or "Request failed with status code 456" (credit used up). The field is unchanged and you can try again at once. If it fails again, tell an admin.
- **Translate into many** ("Translate XX->YY,ZZ"): profile **(One to Many)**; needs two empty targets; admins may switch it off.
- Phones: **Translate → XX** below the field translates into the second desktop language in one tap.
- Which language to translate from (often EN as the hub): team rule, see the wiki.

### G-5-FULLVIEW — Two languages side by side
Blog page → tab **Full** → left the first, right the second language → click a text → **Save** / **Cancel**. Desktop only. **Mark Auto Translation OK** works here too.

### G-5-AUTOCHECK — Check the machine translations
**Goal:** "DeepL filled my language; I want to check every text."
**Who:** full users.
**Steps:** blog page → the "auto" badge counts unchecked machine texts → tab **Review** (or **Full**) → correct the text, or **Mark Auto Translation OK** if it needs no change.

**Good to know:**
- Auto Translate fills only **empty** texts, once per blog and language, and only for **active** languages (the team closed one of the last blogs). It skips Upcoming Events, `--unpublished--` and sources with `no translation`.
- If DeepL fails, articles get a comment "Problem with translation" without a reason, and it is not retried. Translate those by hand; tell an admin.
- Unchecked machine texts count as written: the review may start on them (an installation can change that).
- When "Mark Auto Translation OK" is enough and when a human must rewrite: your team decides this; ask in your language channel.

### G-5-TRANSLATEBLOG — Translate the whole blog
**Goal:** "Fill all empty texts of a language in one go."
**Who:** full users the admins enabled for it. Works the same on phones and desktop.
**Steps:** blog page → menu **Translate Blog** (phone: in the side panel) → choose the source language in **Translate from** → press **Translate** in the row of the target language. Later the row says "Last: … translated" with service, user and time.

**Good to know:**
- You can leave the page: the server goes on. Open the dialog again to see the state and the result.
- The number "… to translate" says how many texts would be filled. Existing texts are never changed. Upcoming Events, unpublished articles, articles without a source text and `no translation` are skipped.
- Several languages: press **Translate** in several rows, they run one after the other.
- The dialog does not depend on the languages in your menu bar. Your team can limit the translations it offers (admin page, 'Languages for "Translate Blog"'). Closed and exported languages are named below the list.
- Only "Deepl Translator API" and "Simple Text Copy" work here (your profile, G-0-PROFILE).
- "… failed": open **What failed** for the articles and the reasons; the menu entry and the source language are marked until a run without a failure. Press **Translate** again or translate them by hand. A quota or key problem: tell an admin.
- Somebody else has already started it: the row says "Started: …" with service, user and time and has no button until it is finished. A translation can not be started twice.
- Editing at the same time is fine: a text you write yourself stays.

---

## 6. Special articles

### G-6-PICTURE — The lead picture article
**Goal:** "This week's lead picture with caption."
**Who:** full users.
**Steps:** the article in category **Picture** → write image and caption in each language → **Save**.

**Good to know:**
- On Save OSMBC checks the image. It must be a **relative path starting with `/`** that exists on the image server the admins set. Otherwise the message appears at the field and **nothing is saved**: "Picture article needs a feature image …", "Feature image "…" must be a relative path starting with /", "Feature image … does not exist (404)".
- If Save does nothing at all, the image check itself failed (session, too many requests). Reload and try again.
- A caption footnote link like `[[1](#wn851_12345)]` must point to a published article of **this** issue (`#wn<issue number>_<article id>`). A wrong one (often copied from last week) **blocks closing** the language.
- Where to upload the image, licences, caption wording: your team decides this; see the wiki or ask in your language channel. Old wiki pages show full `https://` image URLs; the software now needs the relative path.

### G-6-CALENDAR — The event calendar
**Goal:** "The upcoming events table without typing it."
**Who:** full users.
**Steps:** article in category **Upcoming Events** → **(Re)Generate Calendar** below the field → text filled from osmcal.org → **Save**.

**Good to know:**
- Starting the review of a language fills it automatically, but **only if the text is empty or very short** (under 10 characters). Otherwise regenerate by hand.
- If osmcal does not answer, the field stays "Data will be recieved ..." and the button disappears. Reload later.
- Town names come from OpenStreetMap in the calendar's language ("Mailand" in DE, "Milão" in PT). If OSM has no name in that language, the local name is shown.
- If town and flag are missing for some events, OSMBC could not look up the place (Nominatim, the OSM place search, did not answer in time or asked to slow down). On **(Re)Generate Calendar** a yellow hint below the field names the events; when the review start fills the calendar, the user `OSMCAL` writes the same hint as a comment. Regenerate the calendar later (after asking to slow down: an hour or more). The hint is never part of the calendar text.
- OSMBC sets the country flag by itself from the country of the place; nobody has to add flags. Event filter and translations of the calendar are admin settings.

---

## 7. Working together

### G-7-COMMENT — Comment, mention, solve
**Goal:** "I want to ask the author or another team, or say it's done."
**Who:** full users and guests (guests: chapter 11).
**Steps:** comment box below the texts → `@name` (a user), `@DE` (a language team), `@all` (everybody), `#12345` (link to article 12345) → **Add Comment**. **Mark as solved** adds `#solved` and solves the thread.

**Good to know:**
- Mentions must match **exactly**: `@DEx` is not `@DE`. If two user names fit, the longer one counts: `@Foo-Bar` reaches Foo-Bar, not Foo.
- **Every new comment reopens a solved thread** unless it contains `#solved`. `#open` reopens on purpose.
- A comment typed before **Save** of the article is stored with the article, and lost with it on a conflict.
- An empty comment does nothing. If a click does nothing at all, reload the page.

### G-7-EDITCOMMENT — Edit my comment, mark as read
Pencil ("Edit comment") next to **your own** comment → edit → **Update** / **Cancel**. There is no delete. The envelope ("Mark as read") marks this comment **and all before it** as read for you. Writing a comment marks the earlier ones as read for you.

### G-7-INBOX — Work through my Inbox
**Goal:** "Show me the comments meant for me or my team."
**Who:** everybody.
**Steps:** menu **Inbox** → "Inbox Direct Mention:" (`@you`) and "Inbox Indirect Mention:" (every language of your language list, `@all`) per blog → envelope marks read → title opens the article. Option "show read messages".

**Good to know:**
- Only articles in **open** and **edit** blogs from the menu list, plus the guest submissions (blog Guest): not closed blogs, not an edit blog where your first language is closed, not Future/TBC/Trash.
- A **closed** blog with a language reopened for a correction (G-9-REOPEN) shows too: comments mentioning `@you`, mentions of one of your languages only while that language is in correction, `@all` only while one of your languages is. To reach a language team in a closed issue: reopen their language with a reason, then comment `@XX`.
- **Solved threads never show.**
- It uses all languages of your **desktop** language list, also on the phone. The page names them above "Inbox Indirect Mention:". To see a team's mentions, add its language (G-0-LANGPAIR).
- Menu badges: unread direct mentions, and one badge for unread mentions of all your languages and `@all`.

### G-7-VOTE — Vote on an article
Vote buttons at the top or in "Votes & Tags ..." → click toggles your vote. In the list **Guest Articles** you can vote on a submission before it is accepted or denied (G-11-REVIEW). Which votes exist, what they mean and where they are shown is set by the admins. Votes are never locked. Using a vote to propose unpublishing: team rule, see the wiki.

### G-7-HISTORY — Who changed what
Article page → table **History** at the bottom (user, what, inserted/removed text, when). Service users: `deeplPro API Call` (DeepL), `Copy User` (copy), `ClaudeAI` (First Draft, with the model that wrote the text, e.g. "ClaudeAI (claude-haiku-5-5)"), `OSMCAL` (calendar). Comments are not in this table. More: G-13-CHANGELOG.

### G-7-CONFLICT — "The … was changed in the meantime"
**Goal:** "OSMBC says someone changed it — how do I keep my text?"
**Who:** everybody.
**Steps:** the page shows who changed it and when, the saved text and yours → **Copy** your text → **Open article** → add what is missing → **Save**. If it says "Nothing to do", the saved text is the same as yours.

**Good to know:** **nothing** of the failed save was stored, also not the comment; the page shows your other unsaved values and the comment with **Copy**, too. After **Mark Auto Translation OK**: read the saved text, **Back to the blog** loads the current state. Blog details still say "Field … already changed in DB". "Version Number Differs" means the same (also from a double click or two tabs).

---

## 8. Review

### G-8-READY — Set my language ready for review
**Goal:** "My team is done writing; reviewers may start."
**Who:** full users.
**Steps:** blog page → **Set WNxxx(XX) ready for review** → "wait ..." → reload. The review card shows "(enabled by <user> …)".

**Good to know:**
- The button exists only while the blog is **not open** and the language has **no review yet** and is not closed.
- It **checks nothing**: unwritten articles stay unwritten (Auto Review Start does check).
- Starting fills the calendar (G-6-CALENDAR) and notifies subscribers and the language channel.
- If osmcal is down, the button hangs at "wait ..." although a notification may already be out. Reload and check the review card.
- Who presses it and when (beginners or not): team rule. Your team decides this; ask in your language channel.
- May articles still be added or EN changed after review start? OSMBC allows both. Your team decides this; see the wiki.

### G-8-UNDOAUTOREVIEW — Undo an automatic review start
**Goal:** "The review started, but we are not done."
**Who:** full users.
**Steps:** **[Manage WNxxx]** → your language row → **Delete Review** → confirm.

**Good to know:** Auto Review Start starts a language once every article is written (text or `no translation`; machine texts count; `-- no category yet --` does not). It checks again until the end of its window (G-1-AUTO), so **empty the article you still work on**, else it starts again. Or ask the admins to switch it off for your language.

### G-8-REVIEW — Do my personal review
**Goal:** "I want to proofread my language and say what I did."
**Who:** full users.
**Steps:**
1. Blog page → review card "Review XX" → **Start Personal Review**. The card shows "<you> is reviewing since …".
2. Read and correct, best in the tab **Review** (G-8-REVIEWTAB).
3. Type what you checked/changed into "Please type your review here" → **Review**. Or **Stop review** to end without a comment.

**Good to know:**
- **Your frequent comments …** above the text field lists review comments you wrote at least twice in this language in the last 12 months. Choosing one puts it into the text field, where you can still change it; it is sent only with **Review**. No list = you have no such comments yet. Only your own texts are offered.
- The card appears only after the review started (G-8-READY), and is gone after close.
- **Review** stays grey until you type text. `startreview` and `reviewing...` are reserved words.
- Several people may review the same language at the same time; each writes their own comment. Auto Close counts **different** reviewers.
- **[changes]** in the card shows what changed in the language since review start.
- What a review comment should contain, what a reviewer may change, how many reviews: team rules. Your team decides this; see the wiki.

### G-8-EDITREVIEW — Change or delete my review comment
Pencil ("Edit review comment") next to **your own** review comment → edit → **Change**. To delete it, empty the field → **Change**; it then no longer counts as a review for Auto Close (the old text stays in the change history). Only until the language is closed. "The review comments were changed in the meantime": reload the page and edit again.

### G-8-REVIEWTAB — Correct texts in the Review tab
**Goal:** "Read the issue as published and fix mistakes on the spot."
**Who:** full users.
**Steps:** blog page → tab **Review** → click a text → edit → **Save** / **Cancel**. Or **Mark Auto Translation OK**.

**Good to know:**
- A click on a link opens the editor, it does **not** follow the link. Use right click / the context menu, or the article page.
- **Mark Auto Translation OK** appears only while DeepL is the last author. It confirms the text as it is saved: once you change the text the button is grey, use **Save** instead (that also clears the mark) or **Cancel**. It is refused if somebody else changed the text meanwhile (reload).
- Articles with `no translation` are not shown here.

### G-8-LINKCHECK — Confirm a link that can't be checked
**Goal:** "This site blocks robots; I checked it and it works."
**Who:** full users.
**Steps:** card **Links to check** on the article or blog page ("Links: all ok" if nothing to do) → open the link → **Exists** or **Missing**; **Undo** takes it back; **All checked links** → G-13-CHECKEDLINKS.

**Good to know:**
- Results: ok, broken ("not found"), blocked ("can't be checked automatically", e.g. 403), unreachable ("temporarily unreachable").
- Your answer counts for **every article** with that link, for a time the admins set (default 180 days). **Missing** makes it show as broken.
- No link marks at all can mean the check request failed, not "all fine". Reload.

---

## 9. Closing and publishing

### G-9-CLOSE — Close my language (or mark it exported)
**Goal:** "My language is reviewed and published; lock it."
**Who:** full users.
**Steps:** blog page → **Close WNxxx(XX)** → confirm "Close WNxxx (XX)?" → status "Close XX". Some languages first show **Did Export (XX)** → confirm "Mark WNxxx (XX) as exported?" → red box "Blog is exported, please do the last Review in WordPress" → later **Close**.

**Good to know:**
- Close appears only after the review started.
- The button needs **no** minimum number of reviews. How many reviews your language needs is a team rule; see the wiki.
- **Did Export** already locks the texts. Which languages use it is set by the admins.
- Closing locks your texts and, for every article that does not say `no translation` in your language, **title, category and blog for every team**. Don't close while others still move articles. New or moved articles later get `no translation` in your language.
- How and where to publish (which export, who publishes): your team decides this; see the wiki.

### G-9-BLOCKED — Why my language can't be closed
**Goal:** "The Close button is grey — what is missing?"
**Who:** full users.
**Steps:** read the list under the button ("Close is blocked:") → find the articles: start page badge "not written" for your language, or the **Overview** with "hide written articles" → fix → reload → **Close**.
- "N articles are not written yet. Write a text or "no translation", or give it a category." = no text and not `no translation`, or category `-- no category yet --`. Unpublished articles don't count.
- "Anchor "#wn…" points to …" = a broken caption footnote in the Picture article (G-6-PICTURE).

The message does not name the articles.

### G-9-AUTOCLOSE — "Auto Close could not close …"
**Goal:** "Why was my reviewed language not closed?"
**Who:** full users.
**Steps:** read the yellow box on the blog page (same reasons as G-9-BLOCKED) → fix → the next check in the window (G-1-AUTO) closes it; after the window ended: **Close** by hand.

**Good to know:** the box appears only when Auto Close is due, the language has enough reviews and something blocks it; the language channel gets one message. **Too few reviews shows nothing** outside the admin page ("1 review: XX"). Exported languages are left to the team.

### G-9-EXPORT — Export / download the issue
**Goal:** "I need the finished issue for publishing."
**Who:** full users, desktop.
**Steps:** blog page → download menu → "Export by language" (per export format and language), "Export all languages" (only once a language is closed; lists the closed ones), "Download the matching headers."; or the preview per language (**Edit** goes back).

**Good to know:** a warning triangle = unwritten articles in that language. Admins set the export formats. Publishing steps are a team process: see the wiki.

### G-9-UNDOAUTO — Undo an automatic close
**Goal:** "Our language / the whole blog was closed, but we need a change."
**Who:** full users.
**Steps:** language: **[Manage WNxxx]** → **Reopen**. Whole blog: **[Manage WNxxx]** → type the reason into **Reason for reopening** → **Reopen blog**. The reason is shown under the status until the blog is closed again.

**Good to know:** Auto Blog Close closes a blog once enough newer blogs are in edit (default 2) and every active language is closed or untouched (default 14 days). Nobody is told.

### G-9-REOPEN — Reopen, delete reviews, copy texts
**Goal:** "We closed too early" / "start the review again" / "fill BR from PT".
**Who:** full users.
**Steps:** blog page → **[Manage WNxxx]** → language table → column "Special" (on a phone: the block of the language, one below the other):
- **Reopen** (language closed): type the reason into **Reason for the correction** first (required), no confirmation. Starts a **correction**: the blog page shows who reopened it and why (**Add reason** adds another problem), the start page and blog list show a wrench, Auto Close leaves it alone, and the blog can't be closed meanwhile. Resets the export state; a review that was only started is dropped, real review comments stay. **Close correction (XX)** lists the reasons and closes it again; all corrections stay listed under "Corrections" in the blog details.
- **Delete Review** (not closed, review exists): removes all review entries after a confirmation. Auto Review Start may start it again.
- **Copy From XX** or **Set empty articles to no translation** (not closed, no review yet, only where the admins set a source language): fills only **empty** texts, no confirmation.

**Good to know:** this is the way out of every lock: **Reopen with a reason → change → Close correction**. Ask the team of that language first. It also works in a closed blog: there the reopened language and title/collection/category become editable, nothing else.

---

## 10. Why can't I …?

### G-10-LOCKS — The three locks
**Goal:** "The field is grey / the select offers nothing — why?"
**Who:** full users.
Three locks look the same:
1. **Text of language XX** is read-only when XX is **closed or exported** in this blog. Other languages stay editable.
2. **Title, blog, category, position, collection** are read-only as soon as **any** closed or exported language does not say `no translation` in this article, or the blog is closed — unless a language of the blog is reopened for a correction (G-9-REOPEN).
3. **Everything** is locked when the whole blog is **closed** (Close blog or Auto Blog Close), except a language reopened for a correction.

**Steps:** look at the language badges (black font = closed) and the blog status → ask that team → reopen (G-9-REOPEN) or reopen the blog (G-9-UNDOAUTO) → change → close again. Articles in Future, TBC and Trash are never locked. The review does **not** lock anything.

Answers below: reason · how to see it · who fixes it · kind (domain = the situation, config = admin setting, technical = service or bug).

**W-01 — Why can't I edit the text of my language?** Your language is closed or exported in this blog, or the whole blog is closed. See: black font on your badge, status "Close XX"/"Export XX". Fix: any full user reopens (G-9-REOPEN). Domain.

**W-02 — Why can't I change category, blog, title, position or the unpublish reason?** A language is closed or exported and this article does not say `no translation` in it (an empty text counts too), or the blog is closed (G-10-LOCKS). See: black-font badges. Fix: any full user reopens those languages, changes, closes again. Domain.

**W-03 — Why is the blog I want not in the Blog list?** The list offers open blogs, Future, the current blog, and only edit blogs where **your first language** (phone: your phone language) is not closed. Closed blogs never appear. Fix: switch your first language (G-0-LANGPAIR) if the target is still open for another team, or a full user reopens the language or the blog. Domain.

**W-04 — Why can't I move an article to Trash?** Trash is offered only after the article was **saved** as `--unpublished--` with a reason. Fix: you, in two saves (G-4-UNPUBLISH). Domain.

**W-05 — Why is TBC not offered in the Blog field?** Moving an article into TBC is not possible on normal installations (only one old installation offered it). Use Future, or set the right blog. Nobody can change this without a software change. Config (built into the software).

**W-06 — Why does Save say "… can not be edited. Blog is already exported." (409)?** The field is locked (W-01/W-02). You opened the page before the language was closed. It says "exported" also when the language is only closed. Fix: any full user reopens. Domain.

**W-07 — Why does Save say "was changed in the meantime", "already changed in DB" or "Version Number Differs"?** Someone saved the same article after you opened it, or you clicked twice. Nothing was saved. Fix: you (G-7-CONFLICT). Domain.

**W-08 — Why did Save not save my picture article?** The image check failed: the message at the field says why (path must start with `/` and exist). If no message shows, the check request failed: reload, retry. Fix: you. Domain / technical.

**W-09 — Why does the inline editor say "not saved – please reload the page"?** Usually the language is closed (the editor opens anyway), sometimes an expired login or no connection. A reload helps only for the last two; without connection press **Save** again. If the text was changed meanwhile, the editor says who did it and shows the saved text: **Save my text** (only if you changed it yourself), **Load saved text** or **Copy my text, load saved text**. Fix: any full user reopens the language. Domain (known UI weakness).

**W-10 — Why is there no "Translate XX->YY" entry?** The target is not empty, is locked, or not shown in your language pair; or no service is ticked in your profile (menu only says "Configure your Translation services"). Fix: you (empty + Save + reload, tick a service, add the language). "Translate into many" may be switched off by the admins. Domain / config.

**W-11 — Why did the translation put an error sentence into my text?** DeepL failed (no key, credit used up, DeepL down) and OSMBC writes the error into the field as if it were the translation. Don't save it. Fix: an admin (key, DeepL plan); you can use another service or translate by hand. Technical, known problem.

**W-12 — Why does "DeeplTranslator Online" say done but nothing changed?** This service only opens deepl.com in a new tab (a popup blocker may stop it). Copy the result back yourself. Fix: you (allow popups, or use "Deepl Translator API"). By design.

**W-13 — Why is there no First Draft, or why did it fail (red ✗)?** Missing: you are not enabled (admins), the text is not empty or locked, or the link is not in the **saved** collection. Failed: the page can't be read, or the AI service failed; the reason is in the tooltip and may be raw text. Fix: you (save the link, other link); an admin (enable, key, credit). Config / technical.

**W-14 — Why is "no translation to rest" missing?** The button hides while anything is unsaved, when no unlocked language is empty, and when no language has a text yet. Fix: you (write and save the text of your language first). Domain.

**W-15 — Why does nothing happen when I click Add Comment, a vote or the envelope?** Empty comment, or the request failed (login expired, too many requests). OSMBC shows no error. Fix: you (reload, retry). Technical.

**W-16 — Why can't I edit someone's comment?** Only the writer can edit a comment or review comment. Nobody can delete an article comment; a review comment can be deleted by its writer until the language is closed (G-8-EDITREVIEW). Ask the writer, or add a new comment. By design.

**W-17 — Why is there no "ready for review" button?** The blog is still **open** (collecting), or the review already started (then you see the review card / Close), or the language is closed. Fix: wait for edit mode (or a full user sets status `edit`). Domain.

**W-18 — Why does "ready for review" hang at "wait ..."?** Usually osmcal.org (calendar) did not answer; any other error looks the same. A notification may already be out. Fix: you (reload, check the review card, try later). Technical.

**W-19 — Why is there no review card / Start Personal Review?** The review of your language has not started yet, or the language is closed. Fix: start the review (G-8-READY) or reopen. Domain.

**W-20 — Why can't I finish my review / why is the blue Review button grey?** The **Review** button in your review card (after **Start Personal Review**) stays grey until you type a review comment into the text box above it; then it turns active. Someone who typed first can click it, you can't yet. This is the most common reason when "the review button is not active". Not to be confused with the blue **Set … ready for review** button (W-17). Fix: you. Domain.

**W-21 — Why is Close grey ("Close is blocked")?** Articles are not written (no text, not `no translation`, or `-- no category yet --`) or a caption anchor is broken. Fix: the language team (G-9-BLOCKED). Domain.

**W-22 — Why do I see "Did Export" instead of Close?** Your language is set up (by the admins) to be marked exported before closing. Click **Did Export** after exporting; then Close appears. Config.

**W-23 — Why is there Close but no "ready for review" (or the reverse)?** Close appears only after the review started; "ready for review" only before. So you see one or the other. Domain.

**W-24 — Why was my language not closed automatically?** Too few reviews by different people (shown only on the admin page), something blocks it (yellow box), it got ready only after the end of the check window (G-1-AUTO), it is exported (left to the team), Auto Close is off, or the check failed. Fix: the team (second review, fix the problem) or close by hand. Domain / config.

**W-25 — Why did the review not start automatically, or start too early?** Not started: an article is unwritten, machine texts are not accepted on your installation, the step is off, or it failed (e.g. osmcal down). Too early: every article counted as written, including unchecked machine texts. Fix: the team; Delete Review (G-8-UNDOAUTOREVIEW). Domain / config.

**W-26 — Why did Auto Translate skip my language?** Your language is not "active" (your team closed none of the last blogs), the text was not empty, it already ran for this blog, or DeepL failed ("Problem with translation" comments; not retried). Fix: an admin (settings, DeepL); translate by hand. Domain / config / technical.

**W-27 — Why is everything in the issue locked although we were not done?** The whole blog was closed: by **Close blog** (one confirmation, no check of the languages) or by Auto Blog Close (old blog, languages idle). Fix: any full user presses **Reopen blog** with a reason (G-9-UNDOAUTO). Domain.

**W-28 — Why is there no Translate Blog menu, or why did it translate nothing?** The admins enable it only for some users. The dialog has no row for a closed or exported language or for a pair your team did not configure, and no **Translate** button if there is nothing to translate (the source text is missing or the target has a text already) or if your profile has no service that works here ("DeeplTranslator Online" does not). Fix: an admin; you (choose "Deepl Translator API" in your profile). Config / domain.

**W-29 — Why can't I copy texts from another language?** **Copy From** exists only where the admins set a source for your language, and only before the review started and while not closed. If it fails half-way, some articles are copied. Fix: an admin (setting); any full user (reopen, delete review). Config / domain.

**W-30 — Why is there no export menu / "Export all languages"?** The export menu is desktop only. "Export all languages" appears once at least one language is closed. Formats are set by the admins. Fix: you (desktop, close first); an admin. Domain / config.

**W-31 — Why are articles missing from the blog view?** A view filter of yours hides them: the yellow box at the top names it; click ✕. Or they are further down under "Future Articles". Fix: you. Domain.

**W-32 — Why are Search / OK grey on the collect page?** Search needs 2 characters, OK a title of 6 characters. Fix: you. Domain.

**W-33 — Why is the title "Something is wrong with url"?** OSMBC could not read the page title (site refuses robots, slow, wrong address). Type the title and remove "Please Review URL: …" from the collection. Fix: you. Technical.

**W-34 — Why is "My Empty Collections" always empty?** Known problem in the software. Use the start page badges ("not written" in your language) instead; tell an admin. Technical.

**W-35 — Why did my Mattermost link not arrive?** Collecting from Mattermost was removed (G-2-MATTERMOST); the command creates nothing any more. Collect the link in OSMBC (G-2-COLLECT). Software.

**W-36 — Why are link marks or the link card missing?** The link check request failed (reload), or you are a guest (guests' links are never checked). Fix: you (reload). Technical / by design.

**W-37 — Why do I (guest) get "has not enough access rights" or "not allowed for guests"?** Guests may open only their own submissions and articles where a comment mentions them; no blog pages, lists, search, history, admin. Fix: any full user gives full access (G-0-FULLACCESS) or mentions you. Domain.

**W-38 — Why are fields and menus missing for me as a guest?** Guests can't choose or change the issue or category, translate, vote, see history or use "no translation to rest", and see only their own comments and those mentioning them. Translation and language menus are not shown to guests. By design.

**W-39 — Why can't I log in, or why am I logged out?** A failed OSM login returns silently to the login page (retry, delete cookies). "has no access rights. Please contact …" = account blocked (ask a full user). "User … does not exist" = guest creation is off (admin). A login loop can be a duplicate account (admin). Long idle time ends the session. Domain / config / technical.

**W-40 — Why is my access still guest?** Nobody set you to `full` yet (it is only possible after you logged in once; if you have not logged in for a long time, log out and in again first), or an admin setting overrides the stored access. Reload after the change. Fix: any full user; an admin for the override. Domain / config.

**W-41 — Why can't I change my OSM name, or another user's e-mail or public profile?** The OSM name is fixed after the first login. E-mail and Public Profile can only be changed by that user. By design.

**W-42 — Why do I get no mails or Mattermost messages?** E-mail not confirmed (red bar), **Notify via** without Mail, your own name not ticked in **Mail for mentions**, **Mattermost User** missing, or the mail/Mattermost server failed (no error shown). Fix: you; an admin for server problems. Domain / technical.

**W-43 — Why does the e-mail link say "No Validation pending"?** You clicked it twice: the first click worked. "Wrong Validation Code" = use the newest mail. "Wrong User" = log in as yourself. Fix: you. Domain.

**W-44 — Why does OSMBC send me back to the login page after I logged in at OpenStreetMap?** OSMBC refused the login: the OSMBC user with your OSM name belongs to a different OSM account (someone had this name before you and renamed). OSMBC does not hand an account over by its name. Fix: an admin (the server log names the reason). Domain.

**W-45 — Why does switching language or a view option do nothing?** The request failed silently. Reload, retry. Technical.

**W-46 — Why is a function missing on my phone?** Some functions are desktop only (G-0-PHONE). Use the browser's "desktop site" setting or a computer. By design.

**W-47 — Why is there no wiki, no Edit button, or "not enough access rights for this page"?** The wiki is not set up, you are not in its read or write list (admins), or the page is marked for full users only. Fix: an admin; a wiki writer for the page mark. Config / domain.

**W-48 — Why was my wiki save refused?** Someone saved the page in between (both texts are shown; merge and save), the page name is invalid (a-z, 0-9, `_`, `-`, `/` for folders), the target exists, or the image is too large (default 5 MB). Fix: you. Domain.

**W-49 — Why do I get "Too many requests" or a timeout error?** Too many requests from your address in a short time (images count too; users behind one proxy share a count), or the database was busy ("timeout exceeded when trying to connect"). Wait, reload; if it repeats, tell an admin. Config / technical.

**W-50 — Why can't I open the First Draft prompt, or why did my config save fail?** The prompt is only for users enabled for First Draft ("First Draft is not enabled for …"). A YAML error is refused with a parser message (line/column), though the history may show the change. Fix: an admin (enable); you (fix the YAML). Config / domain.

**W-51 — Why is the calendar stuck at "Data will be recieved ..."?** osmcal.org did not answer. Reload later and click **(Re)Generate Calendar** again. Nobody can fix it while osmcal is down. Technical.

**W-52 — Why can't I read the linked page inside OSMBC?** The site refuses automatic readers or is too slow ("Request failed with status code 403"). Open it in your browser. Technical.

**W-53 — Why did empty texts become "no translation" after I moved an article?** You moved it into a blog where those languages were already closed or exported. Nobody can write there any more, so OSMBC marks them as not published. To write such a language, reopen it first. Domain.

**W-54 — Can I move an article to another blog after closing started?** Only if no closed or exported language of the **current** blog locks it (W-02), and only to a blog in the list (W-03). Else reopen first. In the target, closed languages get `no translation` (W-53). Domain.

**W-55 — Why are country flag and town empty for some events in the calendar?** OSMBC could not look up the place: Nominatim (the OSM place search) did not answer in time, or asked to slow down (then OSMBC waits an hour). Online events have no place and are always empty there. A yellow hint below the field or an `OSMCAL` comment names the missing events. Fix: you, click **(Re)Generate Calendar** later and save. Technical.

**W-56 — Why do I see a grey figure instead of a profile picture?** The person has no picture on OpenStreetMap, has not logged in since OSMBC started taking pictures from the login, or is a service user (`OSMCAL`, `ClaudeAI`, DeepL). A changed picture appears after the person's next login. Fix: nobody. Technical.

**W-57 — Why does Save say "The title is too long" (or collection, markdownXX, comment)?** The longest possible: title 500 characters, collection 10,000, a text 100,000, a comment 20,000. Nothing was saved and nothing cut. Fix: you (go back in the browser, shorten the text or spread it over two articles, save again). An older article with a longer text can still be saved as long as that text is not changed. Built into the software.

**W-58 — Why do I see "Unexpected error, the server log has the details"?** A bug in OSMBC hit your request; other users are not affected. Part of what you did may be saved: reload the page and check. Fix: tell an admin what you clicked and when. Technical.

---

## 11. Guests and submissions

### G-11-SUBMIT — Submit a news link as a guest
**Goal:** "I want to suggest a news item."
**Who:** guests.
**Steps:** menu **Submit a link** (or the button on the start page) → paste the link (or several links that belong together, each one is checked) → **Search** ("Search for your link first: maybe it was already submitted.") → **Submission** (the links, and in one or two sentences what is special about the news), **Title** → **Submit**.

**Good to know:** a guest doesn't choose the issue or category: every submission waits until an editor takes it into an issue or declines it with a comment. The search lists what was already submitted with its state; only own submissions (and those mentioning the guest) are links. What the team accepts: see the wiki. The hint below the field is set by the admins and may be missing.

### G-11-MYLINKS — What happened to my links
Start page (Home) → **Your submissions**: every submission with its state: "Waiting for the editors", "Taken for WNxxx", "Kept for a later issue" or "Not taken" with the reason. A declined submission also has a comment from the editor on the article page.

### G-11-REVIEW — Check guest submissions (full users)
**Goal:** "Take a guest's link into the issue, or decline it."
**Who:** full users.
**Steps:** menu **Guest Articles** (the number = submissions waiting; the entry is only there while some wait) → per submission: choose the issue (open blogs and blogs in edit) and the category → **Accept**; or choose a reason, write a comment for the guest → **Deny**.

**Good to know:**
- New guest submissions always land in **Guest**, never directly in an issue; guests can't choose the issue or category.
- **Deny** sets the article to `--unpublished--` with the reason and adds your comment as `@guest …`; the guest sees it on the article page and the state "Not taken" on their start page. The article stays in Guest (find it under Search → **Guest (all)**).
- A question first: open the article (title link) and comment with `@name`; the comment field is already filled with `@name ` for open guest submissions (left as is, saving adds no comment). The submission stays in the list until accepted or denied.
- Votes (e.g. thumbs up / down) stand right of "Submitted by": click votes, a second click takes the vote back. They only show the editors' opinion, **Accept** and **Deny** still decide; an accepted submission keeps its votes. No votes in the list: the admins have not switched any on for it.
- Notifications about new submissions: "New Submissions" `only by guests` (G-0-NOTIFY).

### G-11-ANSWER — Answer a comment on my submission
Inbox or mail link → article → comment box → **Add Comment**. Guests see only their own comments and those mentioning them. **Editors:** mention the guest (`@name`) so they can see and answer; a mention also opens the article to the guest.

### G-11-GUESTTEXT — Write the text of my submission
As G-3-WRITE → **Save**. Guests can't translate, vote, see history or change the blog. Editors can be notified ("Text Changes by Guests", G-0-NOTIFY).

### G-11-GUESTVIEW — Try the guest view / log out (full users)
Own profile → **Switch to guest mode temporarily** (badge "User is testing guest mode"); back with **Switch back to full** on the guest profile. If another editor saves your profile meanwhile, you stay guest and need full access again (G-13-GIVEACCESS). **logout user** is only on your own profile (as a guest: **Log out**).

---

## 12. Team knowledge (wiki)

### G-12-READ — Read and search the wiki
**Goal:** "Where are our rules?"
**Who:** users allowed by the admins (usually full users).
**Steps:** menu **Help** → wiki entry → index (pages per folder) → page; **Search the wiki** (names and texts).

**Good to know:** the wiki holds the team rules. Some pages are older than the current screens: for clicks, trust this guide. Pages marked "only full users" are hidden from guests.

### G-12-EDIT — Create or edit a page, insert an image
Index → folder + **New page name** → **New page** (or a link to a missing page → **Create this page**); page → **Edit** → Markdown with Preview, **Insert image**, "What did you change? (optional)" → **Save**. Names: a-z, 0-9, `_`, `-`; `folder/name` makes a folder. Only users with write access.

### G-12-HISTORY — History and restore
**History** → **Changes** (diff) / **View** → **Restore this version** (makes a new change; writers only).

### G-12-MOVE — Move, rename, delete a page
Page → **More** → **Move / rename** or **Delete** → confirm. Links to the old name are **not** updated. A deleted page keeps its history and can be restored.

---

## 13. Occasional and admin tasks

### G-13-BLOGDETAIL — Edit the blog details
**[Manage WNxxx]** shows the status with one button per possible step: **Start edit** (open → edit), **Back to collecting** (edit → open), **Close blog** (edit → closed), **Reopen blog** (closed → edit, needs a reason), **Move to trash**, **Restore from trash** (back to the status before). Close, back to collecting and trash ask first. The categories show as a table (order = heading order). **Edit** → Name, period, **Team (XX)** (overrides the automatic team line) → **OK**. A new name may contain letters, digits, spaces and `- _ . ( )`, must not start with `IN` and must not be used yet; start and end must be dates. Categories rarely change: open **Change categories (advanced, rarely needed)** below the table and edit the YAML. A category used by articles of the blog can't be removed or renamed (EN is the name the articles store); `-- no category yet --` and `--unpublished--` stay. Closing locks everything; **Reopen blog** undoes it. **View WNxxx** (next to **Edit**) goes back to the blog page, e.g. after reopening a language to correct an article.

### G-13-STAT — Blog statistics
**[Statistic]** → counts per user and field; a number opens those articles. A user appears for a language only with enough activity (3 collection changes, 2 text changes or 1 review).

### G-13-CREATEBLOG — Create a blog by hand
Rarely needed: Auto Edit creates the next blog. Admin page **Tools** → **Create Blog** (or on a user page **UserLists** → **Create Blog**) → **Create Blog**. **Every click creates one more blog.** The page text "every tuesday" is outdated.

### G-13-OTHERPROFILE — Another editor's profile
Click a name → profile with OSM links, heatmap, history. Any full user can change another user's fields except e-mail, OSM name (after login) and Public Profile.

### G-13-ADMINPAGE — The admin page
Start page "Admin View" (desktop; on phones the admin page has no link). Left: configurations with **What each configuration does**, **Checked Links**, **First Draft Prompt (Claude)** (if allowed). Right: "Upcoming automatic actions", "Long Absent", "DeeplUsage" (may show "undefined" or "request failed"), "Last Changes". Open to every full user; who changes things is a team agreement.

### G-13-CONFIG — Edit a configuration
Admin page → config link → edit (YAML or text; help on the page) → **OK**; errors and warnings show after **OK**. Examples: votes, help menu, category descriptions, flags, notification channels. Ask your admins before changing team-wide settings.

### G-13-USERLISTS — Find users
**UserLists** (admin pages, desktop user pages) → **List Active**, **List Guest**, **List Full Users in Guest Mode**, **List Denied**, **List All**, **Who Is Online** → 100 per page, search by OSM name, author name or Mattermost name → click a name.

### G-13-CHANGELOG — Search the change history
**[changes]** links (blog page, article on small screens) → filters user, blog, table, Object Id, property, date → **Filter**. Newest first, 150 per page: **Next »** shows older ones. Date `2026-11` = that month; other text = prefix, `%` as wildcard (e.g. `WN29%`); `>…` / `GE:…` compare. Example: user + table `article` + property `markdownBR` = all BR texts of one person.

### G-13-GIVEACCESS — Give someone full access (or block)
The person logs in once → **UserLists** → **List Guest** (or search) → profile → **Access** `full` (or `denied` to block) → **Save**. If `full` is not offered ("Full access is not possible yet"), OSMBC does not know the OpenStreetMap user id yet: ask the person to log out and log in again, then set it. A renamed OSM user is a new account. Don't use the name `autocreate`; duplicate names are refused. The team's onboarding steps (chat invite, channels): see the wiki.

### G-13-PROMPT — Change the First Draft prompt
Admin page → **First Draft Prompt (Claude)** → edit → **OK**. Only for users enabled for First Draft. The page names the model and effort in use; they are set by the server admin in the configuration file.

### G-13-CHECKEDLINKS — All checked links
Admin page **Checked Links** (or **All checked links** in the card) → search url or user, **Show** (all, open, missing, exists, answered, expired) → **Filter** → **Exists** / **Missing** / **Undo** per link. Long lists show only the most recent; expired answers get the badge "expired".

---

## Glossary

- **Blog / issue / WNxxx**: one weekly edition; "blog" in the UI means issue. TBC, Future, Guest and Trash are blogs too, but no issues: they hold articles outside an issue (the start page says so below "Welcome to OSMBC").
- **open**: blog status: collecting links.
- **edit**: blog status: collecting is over; texts are written, translated, reviewed per language.
- **closed**: blog status: finished, everything locked.
- **Review XX / Export XX / Close XX**: state of language XX in an edit blog.
- **Ready for review**: button "Set WNxxx(XX) ready for review": writing is done, reviewers may start; fills the calendar.
- **Personal Review**: one reviewer's session: Start Personal Review → read and correct → comment → Review.
- **Review comment**: a reviewer's note on a language; counts as one review.
- **Did Export (XX)**: marks a language exported (for languages reviewed outside OSMBC); locks its texts.
- **Close (language)**: marks a language finished; locks its texts and, for articles with text in it, title/category/blog.
- **Close blog**: closes the whole issue (blog list or Manage WNxxx), after a confirmation.
- **Reopen blog**: undoes a blog close, with a reason (Manage WNxxx).
- **Reopen**: undoes a language close for a correction, with a reason (Manage WNxxx).
- **Correction** (wrench): a language reopened after it was closed; closed again with **Close correction (XX)**.
- **Delete Review**: removes all review entries of a language.
- **Copy From XX**: fills empty texts of a language from another language, where the admins set it up.
- **Manage WNxxx**: link at the bottom of the blog page: language table and blog settings.
- **TBC**: "to be collected": holding area for links sent in from outside, to be sorted into an issue.
- **Future**: holding area for articles for a later issue; shown as "Future Articles" in blog views.
- **Guest** (blog): guest submissions waiting for an editor's Accept or Deny (G-11-REVIEW).
- **Trash** (article): thrown-away articles; reachable only after unpublishing.
- **No Blog**: list of articles without any blog.
- **Article**: one news item with title, collection, category, texts, comments.
- **Collect**: menu: search a link first, then create an article.
- **Collection / Submission**: the article's source field with links and notes; not published.
- **Title**: internal working title; not published.
- **Markdown**: text format of article texts; live preview below the field.
- **`^text^`**: superscript, e.g. footnote marks `^[1]^`.
- **no translation / `-`**: "this article is not published in this language"; counts as done.
- **no translation to rest**: button: sets all empty shown languages to `no translation`; only once some language has a text.
- **Category**: section of the issue; list stored per blog; description shown under the select.
- **`-- no category yet --`**: placeholder category; counts as not written.
- **`--unpublished--`**: category for articles that must not be published; needs a reason.
- **Unpublish reason**: `old`, `duplicate`, `not relevant`, `merged into`, `reported earlier` (+ optional reference).
- **"Links of this article are already used in N other articles"**: possible duplicate; the hint jumps to the list of these articles.
- **Predecessor**: position of an article in its category ("First" or after another article).
- **Picture (lead picture)**: the article holding the issue's lead image and caption; checked on Save.
- **Feature image**: the image in the Picture article; a relative path starting with `/`.
- **Caption anchor**: footnote link in the caption to `#wn<issue>_<article id>`.
- **Upcoming Events / calendar**: article filled from osmcal.org.
- **Language pair**: first (left) and second (right) language on desktop; the first drives blog field, menu bar, Inbox.
- **Language set**: a saved language list; choosing it makes it your language list.
- **Active language**: a language used in open/edit blogs (for Auto Translate: its team closed one of the last blogs).
- **Main language**: profile field **Language**.
- **Mobile mode / mobile language**: on narrow screens OSMBC shows one language, chosen in the pill at the top right.
- **Language badge**: coloured label per language: green written, light blue empty, grey no translation, black font closed.
- **Translation link / "+ translated"**: link to an automatic translation of a foreign-language source page.
- **Language flag**: small flag marking a link in another language; desktop only.
- **Deepl Translator API**: machine translation inside OSMBC (needs the installation's DeepL key).
- **DeeplTranslator Online**: only opens deepl.com; you copy the result back.
- **Translate into many**: one click translates into several empty languages.
- **Translate Blog**: menu entry and dialog: machine-translates all empty texts of a language (enabled users only).
- **Machine translation / "auto" badge**: text whose last author is DeepL (`deeplPro API Call`), not yet checked.
- **Mark Auto Translation OK**: confirms an unedited machine translation as checked.
- **First Draft / ClaudeAI**: Claude writes a first text from the linked page; saved as user `ClaudeAI` (where enabled).
- **Auto Edit**: automatic switch of the open blog to edit and creation of the next blog.
- **Auto Translate**: automatic DeepL translation of empty texts of active languages.
- **Auto Review Start**: automatic review start once every article is written.
- **Auto Close**: automatic language close after enough reviews, if nothing blocks it.
- **Auto Blog Close**: automatic close of an old blog when newer blogs are in edit and its languages are closed or idle.
- **Next Automatic Action**: start page line with the next planned automatic step.
- **Thread**: the comments of an article; open or solved.
- **Mention `@name` / `@DE` / `@all`**: addresses a user, a language team, everybody; exact spelling.
- **`#solved` / `#open` / Mark as solved**: solves / reopens the thread; a new comment reopens it.
- **Inbox (direct / indirect mention)**: unread comments: `@you` / your languages or `@all`.
- **Mark as read (envelope)**: marks this and all earlier comments read.
- **Vote**: admin-configured buttons to show an opinion on an article.
- **Guest / full / denied**: access levels: new login and link submitter / editor / blocked.
- **Author for Blog**: your name in the issue's author list (`anonymous` hides you).
- **Link check: ok / broken / blocked / unreachable**: automatic result per link; blocked = the site refuses robots.
- **Links to check / Exists / Missing / Undo**: card where editors confirm links by hand.
- **Options / view filters**: per-user switches that hide articles in blog views.
- **[changes] / History**: change log of an article, a blog, or everything.
- **Unsaved badge / save bar / last Version**: red mark for unsaved changes; phone save bar; button that discards unsaved changes.
- **"was changed in the meantime"** / **"already changed in DB"**: someone saved in between; nothing saved.
- **Admin page**: team-wide configurations; open to every full user.
- **Wiki**: built-in team wiki (where set up).
