import should from "should";
import nock from "nock";
import { By, Key } from "selenium-webdriver";

import testutil from "../testutil.js";
import { cmdCtrl } from "../PageObjectModel/page.js";
import userModule from "../../model/user.js";
import articleModule from "../../model/article.js";
import blogModule from "../../model/blog.js";
import util from "../../util/util.js";
import BlogPage from "../PageObjectModel/blogPage.js";
import BlogListPage from "../PageObjectModel/blogListPage.js";

const osmbcLink = util.osmbcLink;

const maxTimer = 30000;

// Inline editor in the blog overview: the most used way to write on a phone.
describe("uc/blog mobile inline editor", function() {
  this.timeout(maxTimer);
  let driver;
  let articleId;

  async function openEditor() {
    await driver.get(osmbcLink("/blog/WN1/overview"));
    // marker survives only if the page is not reloaded
    await driver.executeScript("window.noReloadMarker = true;");
    await new BlogPage(driver).openInlineEditor(articleId);
    const field = await driver.findElement(By.id("markdown" + articleId));
    should(await field.isDisplayed()).be.True();
    return field;
  }

  async function waitForStatus(text, id = articleId) {
    await driver.wait(async function() {
      const status = await driver.findElements(By.id("saveStatus" + id));
      return status.length > 0 && (await status[0].getText()) === text;
    }, 5000, "status '" + text + "' not shown");
  }

  // select all and overwrite: unlike clear(), this does not fire "change"
  async function replaceText(field, text, ...keys) {
    await field.sendKeys(Key.chord(cmdCtrl, "a"), text, ...keys);
  }

  async function storedMarkdown() {
    const article = await articleModule.findById(articleId);
    return article.markdownDE;
  }

  beforeEach(async function() {
    nock("https://missingmattermost.example.com/")
      .post(/\/services\/.*/)
      .times(999)
      .reply(200, "ok");
    testutil.startServerSync();
    await testutil.clearDB();
    await userModule.createNewUser({ OSMUser: "TheFive", access: "full", langArray: ["DE", "EN"], email: "a@b.c" });
    await blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN1", status: "edit" });
    const article = await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Title", markdownDE: "Alter Text" });
    articleId = article.id;
  });
  afterEach(async function() {
    nock.cleanAll();
    await testutil.safeQuit(driver);
    testutil.stopServer();
  });

  describe("on a phone", function() {
    beforeEach(async function() {
      driver = await testutil.getNewDriver("TheFive", { device: "phone" });
    });
    it("should keep the review buttons tap-sized and apart (X10)", async function() {
      const now = new Date().toISOString();
      // review started: an own review comment, and the own review running
      await blogModule.createNewBlog({ OSMUser: "test" }, {
        name: "WN2", status: "edit",
        reviewCommentDE: [{ user: "TheFive", text: "first half ok", timestamp: now }, { user: "TheFive", text: "reviewing...", timestamp: now }]
      });
      const blogPage = new BlogPage(driver);
      await driver.get(osmbcLink("/blog/WN2/overview"));
      should(await blogPage.hasHorizontalScroll()).be.False();
      const buttons = "#reviewButtonDE, #reviewButtonCancelDE, [data-edit-review]";
      should(await blogPage.tapTargetsTooSmall(buttons)).eql([]);
      should(await blogPage.tapTargetsTooClose(buttons)).eql([]);
      await blogPage.clickEditReviewComment("DE", 0);
      should(await blogPage.tapTargetsTooSmall("#reviewButtonDE0")).eql([]);

      await blogPage.clickStopReview("DE");
      const texts = (await blogModule.findOne({ name: "WN2" })).reviewCommentDE.map(c => c.text);
      should(texts).not.containEql("reviewing...");
    });
    it("[BLOG-06.1] should fill the review comment from the own frequent comments", async function() {
      const day = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString();
      const own = (text, n) => ({ user: "TheFive", text: text, timestamp: day(n) });
      await blogModule.createNewBlog({ OSMUser: "test" }, {
        name: "WN2", status: "edit",
        reviewCommentDE: [own("fix links", 9), own("fix links", 8), own("fix links", 7), own("typos", 6), own("typos", 5), own("reviewing...", 0)]
      });
      const blogPage = new BlogPage(driver);
      await driver.get(osmbcLink("/blog/WN2/overview"));
      should(await blogPage.getFrequentReviewComments("DE")).eql(["fix links", "typos"]);
      should(await blogPage.isReviewButtonEnabled("DE")).be.False();
      should(await blogPage.hasHorizontalScroll()).be.False();
      const controls = "[data-review-suggestions], #reviewButtonDE, #reviewButtonCancelDE";
      should(await blogPage.tapTargetsTooSmall(controls)).eql([]);
      should(await blogPage.tapTargetsTooClose(controls)).eql([]);
      should(await blogPage.chooseFrequentReviewComment("DE", "fix links")).eql("fix links");
      should(await blogPage.isReviewButtonEnabled("DE")).be.True();
      should(await blogPage.chooseFrequentReviewComment("DE", "typos")).eql("fix links\ntypos");
      await blogPage.clickStoreReviewText("DE");
      const texts = (await blogModule.findOne({ name: "WN2" })).reviewCommentDE.map(c => c.text.replace(/\r\n/g, "\n"));
      should(texts.at(-1)).eql("fix links\ntypos");
    });
    it("[BLOG-07] [BLOG-07.1] should change an own review comment, then delete it", async function() {
      await blogModule.createNewBlog({ OSMUser: "test" }, {
        name: "WN2", status: "edit",
        reviewCommentDE: [{ user: "TheFive", text: "first\nhalf ok", timestamp: new Date().toISOString() }]
      });
      const texts = async () => (await blogModule.findOne({ name: "WN2" })).reviewCommentDE.map(c => c.text);
      const blogPage = new BlogPage(driver);
      await driver.get(osmbcLink("/blog/WN2/overview"));
      await blogPage.clickEditReviewComment("DE", 0);
      await blogPage.changeReviewComment("DE", 0, "all ok");
      should(await texts()).eql(["all ok"]);

      await blogPage.clickEditReviewComment("DE", 0);
      await blogPage.changeReviewComment("DE", 0, "");
      should(await texts()).eql([]);
    });
    it("should list the blogs for the mobile language only (X10)", async function() {
      const blogListPage = new BlogListPage(driver);
      await driver.get(osmbcLink("/blog/list"));
      should(await blogListPage.getLanguageColumns()).eql(["DE"]);
      should(await blogListPage.hasCloseBlogButton()).be.False();
      should(await blogListPage.hasHorizontalScroll()).be.False();
      should(await blogListPage.tapTargetsTooSmall("table td a", { width: 32 })).eql([]);
    });
    it("should hide the optional overview columns", async function() {
      await driver.get(osmbcLink("/blog/WN1/overview"));
      should(new Set(await overviewCellDisplays())).eql(new Set(["none"]));
    });
    it("should keep rows and tabs tap-sized and open the article from its row (X10)", async function() {
      const blogPage = new BlogPage(driver);
      for (const view of ["overview", "review", "full"]) {
        await driver.get(osmbcLink("/blog/WN1/" + view));
        should(await blogPage.hasHorizontalScroll()).be.False();
        should(await blogPage.tapTargetsTooSmall(".osmbc-inline-edit, .osmbc-article-open, .nav-tabs .nav-link, .osmbc-text-link")).eql([]);
        // export is desktop only
        should(await blogPage.isExportMenuShown()).be.False();
      }
      await blogPage.clickOpenArticle(articleId);
      await driver.wait(async () => (await driver.getCurrentUrl()).endsWith("/article/" + articleId), 5000, "article not opened");
    });
    it("should wrap a long word in the article text instead of scrolling sideways", async function() {
      const longWord = "https://wiki.openstreetmap.org/wiki/Pennsylvania/Quadrant_routes_ref:penndot_quadrant_route";
      await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: longWord, markdownDE: "Siehe " + longWord });
      const blogPage = new BlogPage(driver);
      for (const view of ["overview", "review", "full"]) {
        await driver.get(osmbcLink("/blog/WN1/" + view));
        should(await blogPage.hasHorizontalScroll()).be.False(view);
      }
    });
    it("should grow the inline text field with its text", async function() {
      const article = await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Long", markdownDE: Array(15).fill("Eine Zeile Text").join("\n") });
      const blogPage = new BlogPage(driver);
      for (const view of ["overview", "review"]) {
        await driver.get(osmbcLink("/blog/WN1/" + view));
        await blogPage.openInlineEditor(article.id);
        should(await blogPage.isTextFullyShown("markdown" + article.id)).be.True(view + " on open");
        await blogPage.typeInlineText(article.id, "\nnoch eine\nund noch eine\nund noch eine");
        should(await blogPage.isTextFullyShown("markdown" + article.id)).be.True(view + " while typing");
      }
    });
    it("should grow the review comment fields with their text", async function() {
      const now = new Date().toISOString();
      const lines = Array(10).fill("Eine Zeile Review").join("\n");
      await blogModule.createNewBlog({ OSMUser: "test" }, {
        name: "WN2", status: "edit",
        reviewCommentDE: [{ user: "TheFive", text: lines, timestamp: now }, { user: "TheFive", text: "reviewing...", timestamp: now }]
      });
      const blogPage = new BlogPage(driver);
      await driver.get(osmbcLink("/blog/WN2/overview"));
      await blogPage.typeReviewText("DE", lines);
      should(await blogPage.isTextFullyShown("reviewCommentDE")).be.True();
      await blogPage.clickEditReviewComment("DE", 0);
      should(await blogPage.isTextFullyShown("reviewCommentDE0")).be.True();
    });
    it("should show the chosen votes and vote by tapping", async function() {
      const blogPage = new BlogPage(driver);
      for (const view of ["overview", "review"]) {
        await driver.get(osmbcLink("/blog/WN1/" + view));
        await blogPage.clickShowVoteCheckbox("pro");
        should(await blogPage.tapTargetsTooSmall("#vote_pro_" + articleId)).eql([]);
        should(await blogPage.hasHorizontalScroll()).be.False(view);
      }
      await blogPage.tapVoteLabel(articleId, "pro");
      should((await articleModule.findById(articleId)).votes.pro).eql(["TheFive"]);
    });
    it("should save with the Save button without reloading the page", async function() {
      const field = await openEditor();
      await replaceText(field, "Neuer Text");

      // click fails if the button is covered or outside the page
      await driver.findElement(By.id("inlineSave" + articleId)).click();

      await waitForStatus("saved");
      should(await field.isDisplayed()).be.False();
      should(await driver.executeScript("return window.noReloadMarker === true;")).be.True();
      should(await storedMarkdown()).eql("Neuer Text");
    });
    it("[BLOG-02] should mark the text as unsaved while typing, until it is saved (#717)", async function() {
      const blogPage = new BlogPage(driver);
      await openEditor();
      should(await blogPage.getInlineState(articleId)).eql({ badge: null, coloured: false });
      await blogPage.typeInlineText(articleId, "!");
      should(await blogPage.getInlineState(articleId)).eql({ badge: "unsaved", coloured: true });
      should(await storedMarkdown()).eql("Alter Text");

      await blogPage.tapInlineSave(articleId);
      await waitForStatus("saved");
      should(await blogPage.getInlineState(articleId)).eql({ badge: "saved", coloured: false });
    });
    it("[BLOG-02] should drop the unsaved mark when the change is undone or cancelled (#717)", async function() {
      const blogPage = new BlogPage(driver);
      await openEditor();
      await blogPage.typeInlineText(articleId, "!");
      await blogPage.typeInlineText(articleId, Key.BACK_SPACE);
      should(await blogPage.getInlineState(articleId)).eql({ badge: null, coloured: false });

      await blogPage.typeInlineText(articleId, "!");
      await blogPage.tapInlineCancel(articleId);
      should(await blogPage.getInlineState(articleId)).eql({ badge: null, coloured: false });
    });
    it("[BLOG-02] should keep the message of a failed save while typing on (#717)", async function() {
      const blogPage = new BlogPage(driver);
      const failed = { badge: "not saved – please reload the page", coloured: true };
      await openEditor();
      const blog = await blogModule.findOne({ name: "WN1" });
      blog.closeDE = true;
      await blog.save();
      await blogPage.typeInlineText(articleId, "!");
      await blogPage.tapInlineSave(articleId);
      await waitForStatus(failed.badge);
      await blogPage.typeInlineText(articleId, "!");
      should(await blogPage.getInlineState(articleId)).eql(failed);
    });
    it("should drop the auto translation marker after saving the text (#1175)", async function() {
      const article = await articleModule.findById(articleId);
      await new Promise((resolve, reject) => article.setAndSave({ OSMUser: "deeplPro API Call" }, { markdownDE: "Maschinentext", old: { markdownDE: "Alter Text" } }, (err) => (err ? reject(err) : resolve())));
      const blogPage = new BlogPage(driver);
      await driver.get(osmbcLink("/blog/WN1/review"));
      should(await blogPage.isMarkedAutoTranslated(articleId)).be.True();

      await blogPage.openInlineEditor(articleId);
      await blogPage.typeInlineText(articleId, " Korrigiert.");
      await blogPage.tapInlineSave(articleId);
      await waitForStatus("saved");

      should(await blogPage.isMarkedAutoTranslated(articleId)).be.False();
      should(await storedMarkdown()).eql("Maschinentext Korrigiert.");
    });
    for (const { view, column } of [{ view: "review", column: "" }, { view: "full", column: "l" }]) {
      it(`[BLOG-08] should offer Mark Auto Translation OK for the unchanged text only (${view})`, async function() {
        const article = await articleModule.findById(articleId);
        await new Promise((resolve, reject) => article.setAndSave({ OSMUser: "deeplPro API Call" }, { markdownDE: "Maschinentext", old: { markdownDE: "Alter Text" } }, (err) => (err ? reject(err) : resolve())));
        const blogPage = new BlogPage(driver);
        await driver.get(osmbcLink("/blog/WN1/" + view));
        await blogPage.openInlineEditor(articleId, column);
        should(await blogPage.getAutoTranslationOkState(articleId, column)).eql("enabled");

        await blogPage.typeInlineTextInColumn(articleId, column, "x");
        should(await blogPage.getAutoTranslationOkState(articleId, column)).eql("disabled");
        await blogPage.typeInlineTextInColumn(articleId, column, Key.BACK_SPACE);
        should(await blogPage.getAutoTranslationOkState(articleId, column)).eql("enabled");

        await blogPage.tapAutoTranslationOk(articleId, column);
        await blogPage.assertPage();
        should(await storedMarkdown()).eql("Maschinentext");
        await blogPage.openInlineEditor(articleId, column);
        should(await blogPage.getAutoTranslationOkState(articleId, column)).eql("missing");
      });
      it(`[BLOG-08] should offer Mark Auto Translation OK again after Cancel, no more after Save (${view})`, async function() {
        const article = await articleModule.findById(articleId);
        await new Promise((resolve, reject) => article.setAndSave({ OSMUser: "deeplPro API Call" }, { markdownDE: "Maschinentext", old: { markdownDE: "Alter Text" } }, (err) => (err ? reject(err) : resolve())));
        const blogPage = new BlogPage(driver);
        await driver.get(osmbcLink("/blog/WN1/" + view));
        await blogPage.openInlineEditor(articleId, column);
        await blogPage.typeInlineTextInColumn(articleId, column, " Verworfen.");
        await blogPage.tapInlineCancel(articleId, column);
        await blogPage.openInlineEditor(articleId, column);
        should(await blogPage.getAutoTranslationOkState(articleId, column)).eql("enabled");

        await blogPage.typeInlineTextInColumn(articleId, column, " Korrigiert.");
        await blogPage.tapInlineSave(articleId, column);
        await blogPage.waitForInlineSaved();
        should(await blogPage.getAutoTranslationOkState(articleId, column)).eql("missing");
        should(await storedMarkdown()).eql("Maschinentext Korrigiert.");
      });
    }
    it("should discard the change with Cancel", async function() {
      const field = await openEditor();
      await replaceText(field, "Verworfener Text");

      await driver.findElement(By.id("inlineCancel" + articleId)).click();

      should(await field.isDisplayed()).be.False();
      should(await field.getAttribute("value")).eql("Alter Text");
      // give a wrongly triggered background save the chance to arrive
      await driver.sleep(500);
      should(await storedMarkdown()).eql("Alter Text");
    });
    it("should keep the title of an article without text on Cancel", async function() {
      const empty = await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Nur ein Titel" });
      const blogPage = new BlogPage(driver);
      await driver.get(osmbcLink("/blog/WN1/review"));
      should(await blogPage.getArticleText(empty.id)).containEql("Nur ein Titel");

      await blogPage.openInlineEditor(empty.id);
      await blogPage.tapInlineCancel(empty.id);

      should(await blogPage.getArticleText(empty.id)).containEql("Nur ein Titel");
    });
    describe("in a long issue", function() {
      let last;
      beforeEach(async function() {
        for (let i = 0; i < 12; i++) {
          last = await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "T" + i, markdownDE: ("Ein langer Satz " + i + ". ").repeat(12) });
        }
      });
      it("should show the article at the top and flash it after Save and Cancel", async function() {
        const blogPage = new BlogPage(driver);
        await driver.get(osmbcLink("/blog/WN1/review"));
        await blogPage.openInlineEditor(last.id);
        await blogPage.typeInlineText(last.id, " Neu.");
        await blogPage.tapInlineSave(last.id);
        await waitForStatus("saved", last.id);
        let pos = await blogPage.getArticlePosition(last.id);
        should(pos.flash).eql("saved");
        should(Math.abs(pos.belowNavbar)).be.below(3);

        await blogPage.openInlineEditor(last.id);
        await blogPage.tapInlineCancel(last.id);
        pos = await blogPage.getArticlePosition(last.id);
        should(pos.flash).eql("cancelled");
        should(Math.abs(pos.belowNavbar)).be.below(3);
      });
      it("should bring back to the top with the button", async function() {
        const blogPage = new BlogPage(driver);
        await driver.get(osmbcLink("/blog/WN1/review"));
        should(await blogPage.isBackToTopShown()).be.False();
        await blogPage.scrollToEnd();
        should(await blogPage.isBackToTopShown()).be.True();
        should(await blogPage.tapBackToTop()).eql(0);
      });
    });
    it("should offer Open Editor instead of Save while an article has no text", async function() {
      const empty = await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Nur ein Titel" });
      const blogPage = new BlogPage(driver);
      await driver.get(osmbcLink("/blog/WN1/review"));
      await blogPage.openInlineEditor(empty.id);
      should(await blogPage.getInlineSaveLabel(empty.id)).eql("Open Editor");

      await blogPage.typeInlineText(empty.id, "Erster Satz");
      should(await blogPage.getInlineSaveLabel(empty.id)).eql("Save");
      await blogPage.typeInlineText(empty.id, Key.chord(cmdCtrl, "a"), Key.BACK_SPACE);
      should(await blogPage.getInlineSaveLabel(empty.id)).eql("Open Editor");

      await blogPage.clickInlineOpenEditor(empty.id);
      should(await driver.getCurrentUrl()).endWith("/article/" + empty.id);
    });
    it("should show comment icons, votes and open button in one line", async function() {
      const article = await articleModule.createNewArticle({
        blog: "WN1", categoryEN: "Mapping", title: "Mit Kommentar", markdownDE: "Text",
        commentList: [{ user: "test", text: "@DE bitte prüfen", timestamp: new Date().toISOString() }]
      });
      const user = await userModule.findOne({ OSMUser: "TheFive" });
      await new Promise((resolve, reject) => user.setAndSave({ OSMUser: "TheFive" }, { OSMUser: "TheFive", option: { review: { showMail: "true", showVote_pro: "true" } } }, err => err ? reject(err) : resolve()));
      const blogPage = new BlogPage(driver);
      await driver.get(osmbcLink("/blog/WN1/review"));

      const [comments, votes, open] = await blogPage.getArticleBarCentres(article.id);
      should(Math.abs(comments - open)).be.below(3);
      should(Math.abs(votes - open)).be.below(3);
      should(await blogPage.getCommentLink(article.id)).endWith("/article/" + article.id + "#commentArea");
    });
    it("should warn about a predecessor link that does not work", async function() {
      const article = await articleModule.createNewArticle({
        blog: "WN1", categoryEN: "Mapping", title: "Nach einem anderen", markdownDE: "Text", predecessorId: "999999"
      });
      const blogPage = new BlogPage(driver);
      await driver.get(osmbcLink("/blog/WN1/review"));
      should(await blogPage.isPredecessorWarningShown(article.id)).be.True();
      should(await blogPage.isPredecessorWarningShown(articleId)).be.False();
    });
  });
  // cells hidden on phones must still be table cells on a desktop (X6)
  async function overviewCellDisplays() {
    return driver.executeScript("return Array.from(document.querySelectorAll('td.d-md-table-cell')).map(td => getComputedStyle(td).display);");
  }

  describe("on a desktop", function() {
    beforeEach(async function() {
      driver = await testutil.getNewDriver("TheFive");
    });
    it("[BLOG-06.1] should fill the review comment from the own frequent comments", async function() {
      const day = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString();
      const own = (text, n) => ({ user: "TheFive", text: text, timestamp: day(n) });
      await blogModule.createNewBlog({ OSMUser: "test" }, {
        name: "WN2", status: "edit",
        reviewCommentDE: [own("fix links", 9), own("fix links", 8), own("fix links", 7), own("typos", 6), own("typos", 5), own("reviewing...", 0)]
      });
      const blogPage = new BlogPage(driver);
      await driver.get(osmbcLink("/blog/WN2/overview"));
      should(await blogPage.getFrequentReviewComments("DE")).eql(["fix links", "typos"]);
      should(await blogPage.isReviewButtonEnabled("DE")).be.False();
      should(await blogPage.chooseFrequentReviewComment("DE", "fix links")).eql("fix links");
      should(await blogPage.isReviewButtonEnabled("DE")).be.True();
      should(await blogPage.chooseFrequentReviewComment("DE", "typos")).eql("fix links\ntypos");
      await blogPage.clickStoreReviewText("DE");
      const texts = (await blogModule.findOne({ name: "WN2" })).reviewCommentDE.map(c => c.text.replace(/\r\n/g, "\n"));
      should(texts.at(-1)).eql("fix links\ntypos");
    });
    it("should show the optional overview columns as table cells", async function() {
      await driver.get(osmbcLink("/blog/WN1/overview"));
      const displays = await overviewCellDisplays();
      should(displays.length).be.above(0);
      should(new Set(displays)).eql(new Set(["table-cell"]));
    });
    it("[BLOG-02] should save again after typing on (#717)", async function() {
      const blogPage = new BlogPage(driver);
      await openEditor();
      await blogPage.typeInlineText(articleId, " eins", Key.TAB);
      await waitForStatus("saved");
      await blogPage.typeInlineText(articleId, " zwei");
      should(await blogPage.getInlineState(articleId)).eql({ badge: "unsaved", coloured: true });
      await blogPage.tapInlineSave(articleId);
      await waitForStatus("saved");
      should(await storedMarkdown()).eql("Alter Text eins zwei");
    });
    it("[BLOG-02] should save the first text of an article and go on typing (#717)", async function() {
      const empty = await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Ohne Text" });
      const blogPage = new BlogPage(driver);
      await driver.get(osmbcLink("/blog/WN1/overview"));
      await blogPage.openInlineEditor(empty.id);
      await blogPage.typeInlineText(empty.id, "asdf", Key.TAB);
      await waitForStatus("saved", empty.id);
      await blogPage.typeInlineText(empty.id, " sdfa");
      await blogPage.tapInlineSave(empty.id);
      await waitForStatus("saved", empty.id);
      should((await articleModule.findById(empty.id)).markdownDE).eql("asdf sdfa");
    });
    it("[BLOG-02] should save again after a text that ended with a space (#717)", async function() {
      const blogPage = new BlogPage(driver);
      await openEditor();
      await blogPage.typeInlineText(articleId, " eins ", Key.TAB);
      await waitForStatus("saved");
      should(await blogPage.getInlineState(articleId)).eql({ badge: "saved", coloured: false });
      await blogPage.typeInlineText(articleId, "zwei");
      await blogPage.tapInlineSave(articleId);
      await waitForStatus("saved");
      should(await storedMarkdown()).eql("Alter Text eins zwei");
    });
    it("[BLOG-03] should mark only the changed language as unsaved in the full view (#717)", async function() {
      const blogPage = new BlogPage(driver);
      await driver.get(osmbcLink("/blog/WN1/full"));
      await blogPage.openInlineEditor(articleId, "r");
      await blogPage.typeInlineTextInColumn(articleId, "r", "New text");
      should(await blogPage.getInlineState(articleId, "r")).eql({ badge: "unsaved", coloured: true });
      should(await blogPage.getInlineState(articleId, "l")).eql({ badge: null, coloured: false });
    });
    it("should still save when leaving the text field, without reloading", async function() {
      const field = await openEditor();
      await replaceText(field, "Text vom Desktop", Key.TAB);

      await waitForStatus("saved");
      should(await driver.executeScript("return window.noReloadMarker === true;")).be.True();
      should(await storedMarkdown()).eql("Text vom Desktop");
    });
    it("should ask before closing a language and keep it open on Cancel", async function() {
      // reviewed and exported: Close is shown (without the empty default articles, they block close, #1137)
      await blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN2", status: "edit", exportedDE: true, reviewCommentDE: [{ user: "TheFive", text: "ok", timestamp: new Date().toISOString() }] }, true);
      await driver.get(osmbcLink("/blog/WN2/overview"));
      await new BlogPage(driver).clickCloseAndCancel("WN2", "DE");
      should((await blogModule.findOne({ name: "WN2" })).closeDE).not.be.True();
    });
  });
});
