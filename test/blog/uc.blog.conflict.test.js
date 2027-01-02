import should from "should";
import nock from "nock";

import testutil from "../testutil.js";
import userModule from "../../model/user.js";
import articleModule from "../../model/article.js";
import blogModule from "../../model/blog.js";
import util from "../../util/util.js";
import BlogPage from "../PageObjectModel/blogPage.js";
import ArticlePage from "../PageObjectModel/articlePage.js";

const osmbcLink = util.osmbcLink;

describe("uc/blog inline editor conflicts", function() {
  this.timeout(30000);
  let driver;
  let blogPage;
  let articleId;

  beforeEach(async function() {
    nock("https://missingmattermost.example.com/").post(/\/services\/.*/).times(999).reply(200, "ok");
    testutil.startServerSync();
    await testutil.clearDB();
    await userModule.createNewUser({ OSMUser: "TheFive", access: "full", langArray: ["DE", "EN"], email: "a@b.c" });
    await blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN1", status: "edit" });
    const article = await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Title", markdownDE: "Alt" });
    articleId = article.id;
  });
  afterEach(async function() {
    nock.cleanAll();
    await testutil.safeQuit(driver);
    testutil.stopServer();
  });

  const storedText = async () => (await articleModule.findById(articleId)).markdownDE;

  async function changeAs(OSMUser, from, to) {
    const article = await articleModule.findById(articleId);
    await new Promise((resolve, reject) => article.setAndSave({ OSMUser }, { markdownDE: to, old: { markdownDE: from } }, (err) => err ? reject(err) : resolve()));
  }
  async function openBlog(view, options) {
    driver = await testutil.getNewDriver("TheFive", options);
    blogPage = new BlogPage(driver);
    await driver.get(osmbcLink("/blog/WN1/" + view));
  }

  describe("on a phone", function() {
    beforeEach(async function() {
      await openBlog("review", { device: "phone" });
    });

    it("[BLOG-02] should go on saving after an answer of the server got lost", async function() {
      await blogPage.openInlineEditor(articleId);
      await blogPage.loseNextSaveAnswer();
      await blogPage.typeInlineText(articleId, " eins");
      await blogPage.tapInlineSave(articleId);
      await driver.wait(async () => (await blogPage.getInlineState(articleId)).badge?.startsWith("not saved"), 5000);
      should(await storedText()).eql("Alt eins");

      await blogPage.typeInlineText(articleId, " zwei");
      await blogPage.tapInlineSave(articleId);
      await blogPage.waitForInlineSaved();
      should(await storedText()).eql("Alt eins zwei");
      should(await blogPage.getInlineConflict(articleId)).be.null();
    });
    it("[BLOG-02] should take the same stored text as saved", async function() {
      await changeAs("derFred", "Alt", "Alt eins");
      await blogPage.openInlineEditor(articleId);
      await blogPage.typeInlineText(articleId, " eins");
      await blogPage.tapInlineSave(articleId);
      await blogPage.waitForInlineSaved();
      should(await blogPage.getInlineConflict(articleId)).be.null();
    });
    it("[BLOG-02] should offer to save my text over my own earlier change", async function() {
      await changeAs("TheFive", "Alt", "Im Artikel");
      await blogPage.openInlineEditor(articleId);
      await blogPage.typeInlineText(articleId, " neu");
      await blogPage.tapInlineSave(articleId);
      const conflict = await blogPage.waitForInlineConflict(articleId);
      should(conflict.text).match(/^Not saved: you changed this text today at \d+:\d\d/);
      should(conflict.saved).eql("Im Artikel");
      should(conflict.buttons).eql(["Load saved text", "Save my text"]);
      should(await blogPage.getInlineText(articleId)).eql("Alt neu");
      const buttons = "[data-inline-conflict-action]";
      should(await blogPage.hasHorizontalScroll()).be.False();
      should(await blogPage.tapTargetsTooSmall(buttons)).eql([]);
      should(await blogPage.tapTargetsTooClose(buttons)).eql([]);

      await blogPage.tapInlineConflictAction("save");
      await blogPage.waitForInlineSaved();
      should(await storedText()).eql("Alt neu");
    });
    it("[BLOG-02] should name somebody else and not offer to overwrite the text", async function() {
      await changeAs("derFred", "Alt", "<i>Von</i> derFred");
      await blogPage.openInlineEditor(articleId);
      await blogPage.typeInlineText(articleId, " neu");
      await blogPage.tapInlineSave(articleId);
      const conflict = await blogPage.waitForInlineConflict(articleId);
      should(conflict.text).startWith("Not saved: derFred changed this text today at ");
      should(conflict.saved).eql("<i>Von</i> derFred");
      should(conflict.buttons).eql(["Copy my text, load saved text"]);

      await blogPage.tapInlineConflictAction("copy");
      await driver.wait(async () => (await blogPage.getInlineConflict(articleId)) === null, 3000);
      should(await blogPage.getInlineText(articleId)).eql("<i>Von</i> derFred");
      await blogPage.typeInlineText(articleId, " neu");
      await blogPage.tapInlineSave(articleId);
      await blogPage.waitForInlineSaved();
      should(await storedText()).eql("<i>Von</i> derFred neu");
    });
    it("[BLOG-02] should show the stored text after Cancel in a conflict", async function() {
      await changeAs("derFred", "Alt", "Von derFred");
      await blogPage.openInlineEditor(articleId);
      await blogPage.typeInlineText(articleId, " neu");
      await blogPage.tapInlineSave(articleId);
      await blogPage.waitForInlineConflict(articleId);
      await blogPage.tapInlineCancel(articleId);
      should(await blogPage.getArticleText(articleId)).eql("Von derFred");
      should(await blogPage.getInlineConflict(articleId)).be.null();
      should(await storedText()).eql("Von derFred");
    });
    it("[BLOG-02] should show the current text when coming back from the saved article", async function() {
      await driver.get(osmbcLink("/article/" + articleId));
      const articlePage = new ArticlePage(driver);
      await articlePage.fillMarkdownInput("DE", "Alt im Artikel");
      await articlePage.clickSaveBar();
      should(await storedText()).eql("Alt im Artikel");

      await blogPage.goBackToBlogInBrowser();
      await blogPage.waitForArticleText(articleId, "Alt im Artikel");
      await blogPage.openInlineEditor(articleId);
      await blogPage.typeInlineText(articleId, " neu");
      await blogPage.tapInlineSave(articleId);
      await blogPage.waitForInlineSaved();
      should(await storedText()).eql("Alt im Artikel neu");
    });
  });

  it("[BLOG-03] should show the conflict in the column of the text", async function() {
    await openBlog("full");
    await changeAs("TheFive", "Alt", "Im Artikel");
    await blogPage.openInlineEditor(articleId, "l");
    await blogPage.typeInlineTextInColumn(articleId, "l", " neu");
    await blogPage.tapInlineSave(articleId, "l");
    should((await blogPage.waitForInlineConflict(articleId, "l")).saved).eql("Im Artikel");
    await blogPage.tapInlineConflictAction("load");
    should(await blogPage.getInlineText(articleId, "l")).eql("Im Artikel");
    should(await blogPage.getInlineState(articleId, "l")).eql({ badge: null, coloured: false });
  });
});
