import should from "should";
import nock from "nock";

import testutil from "../testutil.js";
import userModule from "../../model/user.js";
import articleModule from "../../model/article.js";
import blogModule from "../../model/blog.js";
import OsmbcApp from "../PageObjectModel/osmbcApp.js";
import ArticlePage from "../PageObjectModel/articlePage.js";
import UserPage from "../PageObjectModel/userPage.js";

const maxTimer = 30000;

// Guests write in one language, the main language of their profile. The
// button at the top right shows it and leads to the profile.
describe("uc/language of guests", function() {
  this.timeout(maxTimer);
  let driver;
  let article;

  beforeEach(async function() {
    nock("https://missingmattermost.example.com/")
      .post(/\/services\/.*/)
      .times(999)
      .reply(200, "ok");
    testutil.startServerSync();
    await testutil.clearDB();
    // lists and phone languages of guests are leftovers and do not count
    await userModule.createNewUser({ OSMUser: "GuestUser", access: "guest", language: "ES", langArray: ["DE", "EN"], mobileLang: "FR", email: "a@b.c" });
    await blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN1", status: "open" });
    article = await articleModule.createNewArticle({ blog: "Guest", title: "My link", collection: "https://example.com/a", firstCollector: "GuestUser" });
  });
  afterEach(async function() {
    nock.cleanAll();
    await testutil.safeQuit(driver);
    testutil.stopServer();
  });

  for (const [screen, options] of [["a desktop", undefined], ["a phone", { device: "phone" }]]) {
    it("[USR-01.2] should lead to the profile and follow the language chosen there on " + screen, async function() {
      driver = await testutil.getNewDriver("GuestUser", options);
      const app = new OsmbcApp(driver);
      const articlePage = new ArticlePage(driver);
      const userPage = new UserPage(driver);

      await app.openArticlePage(article.id);
      should(await articlePage.getGuestLanguage()).eql("ES");
      should(await articlePage.isMarkdownShown("ES")).be.True();

      await articlePage.clickGuestLanguage();
      await driver.wait(() => userPage.isLanguageFieldInView(), 3000, "field Language not shown");
      if (options) should(await userPage.hasHorizontalScroll()).be.False();
      await userPage.selectPrimaryLanguage("DE");
      await userPage.clickSave();

      await app.openArticlePage(article.id);
      should(await articlePage.getGuestLanguage()).eql("DE");
      should(await articlePage.isMarkdownShown("DE")).be.True();
    });
  }
});
