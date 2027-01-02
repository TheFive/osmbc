import should from "should";
import nock from "nock";

import testutil from "../testutil.js";
import userModule from "../../model/user.js";
import articleModule from "../../model/article.js";
import blogModule from "../../model/blog.js";
import util from "../../util/util.js";
import ArticlePage from "../PageObjectModel/articlePage.js";
import BlogPage from "../PageObjectModel/blogPage.js";
import ConflictPage from "../PageObjectModel/conflictPage.js";

const osmbcLink = util.osmbcLink;

describe("uc.article conflict page", function() {
  this.timeout(30000);
  let driver;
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

  async function changeAs(OSMUser, data, old) {
    const article = await articleModule.findById(articleId);
    await new Promise((resolve, reject) => article.setAndSave({ OSMUser }, { ...data, old }, (err) => err ? reject(err) : resolve()));
  }

  for (const device of ["desktop", "phone"]) {
    it(`[ART-20.E1] should show who changed the title, both values and what to do (${device})`, async function() {
      driver = await testutil.getNewDriver("TheFive", device === "phone" ? { device } : undefined);
      const articlePage = new ArticlePage(driver);
      await driver.get(osmbcLink("/article/" + articleId));
      await changeAs("derFred", { title: "<b>Other</b> title" }, { title: "Title" });
      await articlePage.fillTitleInput("My title");
      await articlePage.fillCommentInput("my comment");
      if (device === "phone") await articlePage.clickSaveBar();
      else await articlePage.clickSave();

      const conflictPage = new ConflictPage(driver);
      should(await conflictPage.getTitle()).eql("The title was changed in the meantime");
      should(await conflictPage.getWho()).match(/^derFred changed it today at \d+:\d\d.*\.\nYour change was not saved\.$/);
      should(await conflictPage.getSituation()).eql("merge");
      should(await conflictPage.getTodo()).match(/Copy your text[^]*Your comment was not saved either/);
      should(await conflictPage.getValues()).eql({ saved: "<b>Other</b> title", own: "My title" });
      should(await conflictPage.getUnsavedComment()).eql("my comment");
      should(await conflictPage.copyOwnValue()).eql("Copied");
      if (device === "phone") {
        should(await conflictPage.hasHorizontalScroll()).be.False();
        const buttons = "[data-copy-from], #conflictOpenArticle";
        should(await conflictPage.tapTargetsTooSmall(buttons)).eql([]);
        should(await conflictPage.tapTargetsTooClose(buttons)).eql([]);
      }

      await conflictPage.clickOpenArticle();
      should(await articlePage.getTitleInput()).eql("<b>Other</b> title");
    });
  }

  for (const { device, button } of [{ device: "desktop", button: "saveButton" }, { device: "phone", button: "saveButtonBar" }]) {
    it(`[ART-02.E15] should save once on a double click (${device})`, async function() {
      driver = await testutil.getNewDriver("TheFive", device === "phone" ? { device } : undefined);
      const articlePage = new ArticlePage(driver);
      await driver.get(osmbcLink("/article/" + articleId));
      await articlePage.fillTitleInput("My title");
      await articlePage.doubleClickSave(button);
      await articlePage.assertPage();
      should(await articlePage.getTitleInput()).eql("My title");
      should((await articleModule.findById(articleId)).title).eql("My title");
    });
  }
  it("[ART-02.E15] should allow to edit and save again after going back from a conflict", async function() {
    driver = await testutil.getNewDriver("TheFive");
    const articlePage = new ArticlePage(driver);
    await driver.get(osmbcLink("/article/" + articleId));
    await changeAs("derFred", { title: "Other title" }, { title: "Title" });
    await articlePage.fillTitleInput("My title");
    await articlePage.clickSave();
    const conflictPage = new ConflictPage(driver);
    should(await conflictPage.getSituation()).eql("merge");
    await conflictPage.goBackInBrowser();
    should(await articlePage.isSaveEnabled()).be.True();
    await articlePage.fillMarkdownInput("DE", "Text after going back");
    should(await articlePage.getMarkdownInput("DE")).eql("Text after going back");
  });

  it("[ART-20.E3] should lead back to the blog after Mark Auto Translation OK on a changed text", async function() {
    await changeAs("deeplPro API Call", { markdownDE: "Maschine" }, { markdownDE: "Alt" });
    driver = await testutil.getNewDriver("TheFive", { device: "phone" });
    const blogPage = new BlogPage(driver);
    await driver.get(osmbcLink("/blog/WN1/review"));
    await changeAs("derFred", { markdownDE: "Von Hand" }, { markdownDE: "Maschine" });
    await blogPage.openInlineEditor(articleId);
    await blogPage.tapAutoTranslationOk(articleId);

    const conflictPage = new ConflictPage(driver);
    should(await conflictPage.getTitle()).eql("The DE text was changed in the meantime");
    should(await conflictPage.getSituation()).eql("checked");
    await conflictPage.clickBackToBlog();
    should(await driver.getCurrentUrl()).endWith("/blog/WN1/review");
    should(await blogPage.getArticleText(articleId)).eql("Von Hand");
  });
});
