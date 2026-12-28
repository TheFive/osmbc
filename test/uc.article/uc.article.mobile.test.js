import should from "should";
import nock from "nock";

import testutil from "../testutil.js";
import userModule from "../../model/user.js";
import articleModule from "../../model/article.js";
import blogModule from "../../model/blog.js";
import util from "../../util/util.js";
import ArticlePage from "../PageObjectModel/articlePage.js";
import firstDraft from "../../model/firstDraft.js";
import logModule from "../../model/logModule.js";
import sinon from "sinon";

const osmbcLink = util.osmbcLink;

const maxTimer = 30000;

// Article view: Save must be reachable where the user is writing (X2).
describe("uc.article save bar", function() {
  this.timeout(maxTimer);
  let driver;
  let articleId;

  beforeEach(async function() {
    nock("https://missingmattermost.example.com/")
      .post(/\/services\/.*/)
      .times(999)
      .reply(200, "ok");
    testutil.startServerSync();
    await testutil.clearDB();
    await userModule.createNewUser({ OSMUser: "TheFive", access: "full", langArray: ["DE", "EN"], email: "a@b.c" });
    await blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN1", status: "edit" });
    const article = await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Title", markdownDE: "Text DE" });
    articleId = article.id;
  });
  afterEach(async function() {
    nock.cleanAll();
    await testutil.safeQuit(driver);
    testutil.stopServer();
  });

  it("should keep Save at the bottom of a phone screen while writing", async function() {
    driver = await testutil.getNewDriver("TheFive", { device: "phone" });
    const articlePage = new ArticlePage(driver);
    await articlePage.open(osmbcLink("/article/" + articleId));
    // the page must not be wider than the phone (language columns, X8)
    should(await articlePage.hasHorizontalScroll()).be.False();
    // one Save only: the buttons at the top are replaced by the bar,
    // and the bar appears only when something is changed
    should(await articlePage.isTopSaveShown()).be.False();
    should(await articlePage.isSaveBarShown()).be.False();

    // mobile mode shows one language (the user's main language DE);
    // its text field is far below the top of the form
    await articlePage.appendMarkdownInput("DE", " more");
    should(await articlePage.isSaveBarShown()).be.True();
    should(await articlePage.isSaveBarAtBottomOfScreen()).be.True();

    // the click fails if the bar is covered or outside the screen
    await articlePage.clickSaveBar();
    should((await articleModule.findById(articleId)).markdownDE).eql("Text DE more");
  });
  describe("text from the phone keyboard without key events", function() {
    // word suggestions, autocorrect, long press paste, dictation
    it("should show Save and the preview for the markdown", async function() {
      driver = await testutil.getNewDriver("TheFive", { device: "phone" });
      const articlePage = new ArticlePage(driver);
      await articlePage.open(osmbcLink("/article/" + articleId));
      await articlePage.appendWithPhoneKeyboard("markdownDE", " suggested");
      should(await articlePage.isSaveBarShown()).be.True();
      should(await articlePage.getPreviewText("DE")).containEql("Text DE suggested");
      await articlePage.clickSaveBar();
      should((await articleModule.findById(articleId)).markdownDE).eql("Text DE suggested");
    });
    it("should show Save and the link for the collection", async function() {
      driver = await testutil.getNewDriver("TheFive", { device: "phone" });
      const articlePage = new ArticlePage(driver);
      await articlePage.open(osmbcLink("/article/" + articleId));
      await articlePage.appendWithPhoneKeyboard("collection", "https://example.com/pasted");
      should(await articlePage.isSaveBarShown()).be.True();
      should(await articlePage.getCollectionLinksText()).containEql("example.com/pasted");
    });
    it("should show Save for the title", async function() {
      driver = await testutil.getNewDriver("TheFive", { device: "phone" });
      const articlePage = new ArticlePage(driver);
      await articlePage.open(osmbcLink("/article/" + articleId));
      await articlePage.appendWithPhoneKeyboard("title", " suggested");
      should(await articlePage.isSaveBarShown()).be.True();
    });
  });
  it("should insert a collection link and its translation link by tapping (X7)", async function() {
    const linked = await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Title", markdownDE: "Text DE", collection: "https://example.com/news" });
    driver = await testutil.getNewDriver("TheFive", { device: "phone" });
    const articlePage = new ArticlePage(driver);
    await articlePage.open(osmbcLink("/article/" + linked.id));
    // select "Text": the link is put around it
    await articlePage.setMarkdownSelection("DE", 0, 4);
    await articlePage.clickInsertLink();
    should(await articlePage.getMarkdownInput("DE")).eql("[Text](https://example.com/news) DE");

    await articlePage.setMarkdownSelection("DE", "end");
    await articlePage.clickInsertTranslatedLink();
    should(await articlePage.getMarkdownInput("DE"))
      .eql("[Text](https://example.com/news) DE:??-s: >   [:DE-t:](https://example-com.translate.goog/news?_x_tr_sl=auto&_x_tr_tl=DE)");
    should(await articlePage.isSaveBarShown()).be.True();
  });
  it("should keep long collection links within a phone screen, with tap-sized buttons (X10)", async function() {
    const longLink = "https://example.com/a/rather/long/path/to/some/news/article-about-mapping?id=12345";
    // a second article with the same link: the link is marked as doublette
    await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Other", collection: longLink });
    const linked = await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Title", markdownDE: "Text DE", collection: longLink + "\nhttps://example.com/news" });
    driver = await testutil.getNewDriver("TheFive", { device: "phone" });
    const articlePage = new ArticlePage(driver);
    await articlePage.open(osmbcLink("/article/" + linked.id));
    should(await articlePage.isMobileMode()).be.True();
    // the link check appends its result to the links: the widest state
    await articlePage.waitForBackgroundRequests();
    should((await articlePage.getValueFromLinkArea(longLink)).warning).be.True();
    should(await articlePage.hasHorizontalScroll()).be.False();
    should(await articlePage.tapTargetsTooSmall("#linkArea button, .navbar-toggler, .osmbc-text-link")).eql([]);
    // the flags are desktop only
    should(await articlePage.isLanguageFlagsShown()).be.False();
    // the other link actions are in a menu (translated pages may carry a link check result)
    const entries = await articlePage.openLinkMenu();
    should(entries.slice(0, 2)).eql(["Readable text", "Page content"]);
    should(entries.slice(2).map(e => e.split(" #")[0])).eql(["Translated page (DE)", "Translated page (EN)"]);
  });
  it("should keep the vote buttons apart and vote by tapping (X10)", async function() {
    driver = await testutil.getNewDriver("TheFive", { device: "phone" });
    const articlePage = new ArticlePage(driver);
    await articlePage.open(osmbcLink("/article/" + articleId));
    should(await articlePage.tapTargetsTooSmall("#voteButtons button")).eql([]);
    should(await articlePage.tapTargetsTooClose("#voteButtons button, #predecessorId")).eql([]);
    await articlePage.clickTopVote(0);
    const votes = (await articleModule.findById(articleId)).votes;
    should(Object.values(votes).some(users => users.includes("TheFive"))).be.True("vote not stored");
    // redrawn: still apart
    should(await articlePage.tapTargetsTooClose("#voteButtons button")).eql([]);
  });
  describe("blog, category and predecessor as text", function() {
    async function openArticle(data) {
      const article = await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Second", markdownDE: "Text DE", ...data });
      driver = await testutil.getNewDriver("TheFive", { device: "phone" });
      const articlePage = new ArticlePage(driver);
      await articlePage.open(osmbcLink("/article/" + article.id));
      return { article, articlePage };
    }
    it("[ART-05.E11] should show the fields after a tap on the pencil and store the change", async function() {
      const { article, articlePage } = await openArticle({ predecessorId: articleId });
      should(await articlePage.getPlacementText()).eql(["WN1 (Edit)", "Mapping", "Predecessor: Title"]);
      should(await articlePage.arePlacementFieldsShown()).be.False();
      should(await articlePage.isSaveBarShown()).be.False();

      await articlePage.clickEditPlacement();
      should(await articlePage.getPlacementText()).be.null();
      await articlePage.selectCategory("Community");
      await articlePage.clickSaveBar();
      should((await articleModule.findById(article.id)).categoryEN).eql("Community");
    });
    it("[ART-05.E11] should keep the values when only the text is saved", async function() {
      const { article, articlePage } = await openArticle({ predecessorId: articleId });
      await articlePage.appendMarkdownInput("DE", " more");
      await articlePage.clickSaveBar();
      const saved = await articleModule.findById(article.id);
      should(saved.markdownDE).eql("Text DE more");
      should(saved.blog).eql("WN1");
      should(saved.categoryEN).eql("Mapping");
      should(saved.predecessorId).eql(articleId);
    });
    it("[ART-05.E12] should show the fields at once without a category", async function() {
      const { articlePage } = await openArticle({ categoryEN: "-- no category yet --" });
      should(await articlePage.getPlacementText()).be.null();
      should(await articlePage.arePlacementFieldsShown()).be.True();
      should(await articlePage.isCategoryMarkedMissing()).be.True();
    });
    it("[ART-01.E5] should link the articles of a special blog", async function() {
      const { articlePage } = await openArticle({ blog: "Future" });
      should(await articlePage.getPlacementText()).eql(["Future", "Mapping", "Predecessor: None"]);
      should(await articlePage.tapTargetsTooClose(articlePage.getFormControlSelector())).eql([]);
      await articlePage.clickPlacementBlog();
      should(await driver.getCurrentUrl()).containEql("Future");
    });
  });
  describe("form rows", function() {
    let linkedId;
    beforeEach(async function() {
      const collection = "https://example.com/news";
      await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Other", collection });
      linkedId = (await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Title", markdownDE: "Text DE", collection })).id;
    });
    for (const device of ["phone", "smallPhone"]) {
      it("[tech] should keep fields, votes and duplicates tap-sized and apart on " + device, async function() {
        driver = await testutil.getNewDriver("TheFive", { device });
        const articlePage = new ArticlePage(driver);
        await articlePage.open(osmbcLink("/article/" + linkedId));
        const controls = articlePage.getFormControlSelector();
        should(await articlePage.tapTargetsTooSmall(controls)).eql([]);
        should(await articlePage.tapTargetsTooClose(controls)).eql([]);
        await articlePage.clickEditPlacement();
        should(await articlePage.tapTargetsTooSmall(controls)).eql([]);
        should(await articlePage.tapTargetsTooClose(controls)).eql([]);
        // the hint is hidden on phones (X12) and leaves no gap
        should(await articlePage.getCategoryHintHeight()).eql(0);
        should(await articlePage.hasHorizontalScroll()).be.False();
      });
    }
    for (const device of ["phone", undefined]) {
      it("[ART-11] should warn of a used link and jump to the list on " + (device || "desktop"), async function() {
        driver = await testutil.getNewDriver("TheFive", { device });
        const articlePage = new ArticlePage(driver);
        await articlePage.open(osmbcLink("/article/" + linkedId));
        should(await articlePage.getDuplicateWarning()).eql("Links of this article are already used in 1 other article");
        // the result of the link check moves the list
        await articlePage.waitForBackgroundRequests();
        await articlePage.clickDuplicateWarning();
        await articlePage.waitForDuplicateListInView();
      });
    }
    it("[tech] should keep the fields apart, and Save from last Version, on the desktop", async function() {
      driver = await testutil.getNewDriver("TheFive");
      const articlePage = new ArticlePage(driver);
      await articlePage.open(osmbcLink("/article/" + linkedId));
      should(await articlePage.isTopSaveShown()).be.True();
      should(await articlePage.tapTargetsTooClose(articlePage.getFormControlSelector())).eql([]);
    });
  });
  it("should keep the comment actions tap-sized and apart (X10)", async function() {
    const now = new Date().toISOString();
    // the first comment is read (commentRead 0), the second is not
    const commented = await articleModule.createNewArticle({
      blog: "WN1", categoryEN: "Mapping", title: "Title", markdownDE: "Text DE",
      commentList: [{ user: "TheFive", text: "first", timestamp: now }, { user: "Other", text: "second", timestamp: now }],
      commentRead: { TheFive: 0 }
    });
    driver = await testutil.getNewDriver("TheFive", { device: "phone" });
    const articlePage = new ArticlePage(driver);
    await articlePage.open(osmbcLink("/article/" + commented.id));
    should(await articlePage.countUnreadComments()).eql(1);
    const actions = "#commentArea button";
    should(await articlePage.tapTargetsTooSmall(actions)).eql([]);
    should(await articlePage.tapTargetsTooClose(actions)).eql([]);

    await articlePage.clickMarkFirstUnreadCommentRead();
    should(await articlePage.countUnreadComments()).eql(0);
    await articlePage.tapAddComment("third");
    should((await articleModule.findById(commented.id)).commentList.map(c => c.text)).eql(["first", "second", "third"]);
  });
  it("should grow the comment fields with their text", async function() {
    const lines = Array(12).fill("Eine Zeile Kommentar").join("\n");
    const commented = await articleModule.createNewArticle({
      blog: "WN1", categoryEN: "Mapping", title: "Title", markdownDE: "Text DE",
      commentList: [{ user: "TheFive", text: lines, timestamp: new Date().toISOString() }]
    });
    driver = await testutil.getNewDriver("TheFive", { device: "phone" });
    const articlePage = new ArticlePage(driver);
    await articlePage.open(osmbcLink("/article/" + commented.id));
    await articlePage.typeCommentText(lines);
    should(await articlePage.isTextFullyShown("comment")).be.True();
    // the edit form comes with the redrawn comment area
    await articlePage.openEditComment(0);
    should(await articlePage.isTextFullyShown("editComment")).be.True();
  });
  it("should hide the hint texts on a phone (X12)", async function() {
    driver = await testutil.getNewDriver("TheFive", { device: "phone" });
    const articlePage = new ArticlePage(driver);
    await articlePage.open(osmbcLink("/article/" + articleId));
    should(await articlePage.getShownHelpTexts()).eql([]);
  });
  describe("First Draft", function() {
    let draftArticle;
    beforeEach(async function() {
      // only users in FirstDraftConfig.visibleFor (config.test.yaml) see it
      await userModule.createNewUser({ OSMUser: "TestUser", access: "full", langArray: ["DE", "EN"], email: "t@b.c" });
      draftArticle = await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Party", collection: "https://news.example.org/party" });
      firstDraft.fortestonly.setClient({ beta: { messages: { create: sinon.stub().resolves({ model: "claude-sonnet-5-5", stop_reason: "end_turn", content: [{ type: "text", text: "Die Bonner Gruppe hat Bänke kartiert." }] }) } } });
      nock("https://news.example.org").get("/party")
        .reply(200, "<html><body><article><p>The Bonn group mapped all benches in the city park, forty people joined.</p></article></body></html>", { "Content-Type": "text/html" });
    });
    afterEach(function() {
      firstDraft.fortestonly.setClient(null);
      sinon.restore();
    });
    it("[ART-18] should offer First Draft at the empty text field on a phone", async function() {
      driver = await testutil.getNewDriver("TestUser", { device: "phone" });
      const articlePage = new ArticlePage(driver);
      await articlePage.open(osmbcLink("/article/" + draftArticle.id));
      should(await articlePage.isFirstDraftMenuShown()).be.False();
      should(await articlePage.getFirstDraftButtons()).eql(["DE https://news.example.org/party"]);
      should(await articlePage.tapTargetsTooSmall("button.firstDraftItem")).eql([]);
      should(await articlePage.hasHorizontalScroll()).be.False();
      await articlePage.tapFirstDraft("DE");
      should(await articlePage.getMarkdown("DE")).eql("Die Bonner Gruppe hat Bänke kartiert.");
      should(await articlePage.getDraftModel("DE")).eql("Draft by Claude Sonnet 5.5");
      // saved as ClaudeAI (#1185): nothing unsaved on the page
      should((await articleModule.findById(draftArticle.id)).markdownDE).eql("Die Bonner Gruppe hat Bänke kartiert.");
      should(await articlePage.isSaveBarShown()).be.False();

      // the editor's change is a normal save on top of the draft
      await articlePage.fillMarkdownInput("DE", "Die Bonner Gruppe hat alle Bänke kartiert.");
      await articlePage.clickSaveBar();
      should((await articleModule.findById(draftArticle.id)).markdownDE).eql("Die Bonner Gruppe hat alle Bänke kartiert.");
      const changes = await logModule.find({ table: "article", oid: draftArticle.id, property: "markdownDE" }, { column: "id" });
      should(changes.map((c) => c.user)).eql(["ClaudeAI", "TestUser"]);
    });
    it("should keep the First Draft menu on a desktop", async function() {
      driver = await testutil.getNewDriver("TestUser");
      const articlePage = new ArticlePage(driver);
      await articlePage.open(osmbcLink("/article/" + draftArticle.id));
      should(await articlePage.isFirstDraftMenuShown()).be.True();
      should(await articlePage.getFirstDraftButtons()).eql([]);
    });
  });
  it("should not show the insert buttons on a desktop", async function() {
    const linked = await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Title", markdownDE: "Text DE", collection: "https://example.com/news" });
    driver = await testutil.getNewDriver("TheFive");
    const articlePage = new ArticlePage(driver);
    await articlePage.open(osmbcLink("/article/" + linked.id));
    should(await articlePage.isMobileMode()).be.False();
    should(await articlePage.isInsertLinkShown()).be.False();
  });
  it("should insert a dropped text where it is dropped, not at the cursor", async function() {
    driver = await testutil.getNewDriver("TheFive");
    const articlePage = new ArticlePage(driver);
    await articlePage.open(osmbcLink("/article/" + articleId));
    // the cursor stays at the start, the dragged translation link lands at
    // the end of the text
    const dropped = ":??-s: >   [:DE-t:](https://example-com.translate.goog/news?_x_tr_sl=auto&_x_tr_tl=DE)";
    await articlePage.dropIntoMarkdown("DE", "https://example.com/news", "https://example.com/news" + dropped);
    should(await articlePage.getMarkdown("DE")).eql("https://example.com/news" + dropped);

    // a dropped url still becomes a markdown link
    await articlePage.dropIntoMarkdown("DE", "See  here", "See https://example.com/news here");
    should(await articlePage.getMarkdown("DE")).eql("See [](https://example.com/news) here");
  });
  it("should not show the bar on a desktop", async function() {
    driver = await testutil.getNewDriver("TheFive");
    const articlePage = new ArticlePage(driver);
    await articlePage.open(osmbcLink("/article/" + articleId));
    should(await articlePage.isSaveBarShown()).be.False();
    should(await articlePage.isTopSaveShown()).be.True();
  });
});
