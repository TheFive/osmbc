import should from "should";
import nock from "nock";

import testutil from "../testutil.js";
import userModule from "../../model/user.js";
import articleModule from "../../model/article.js";
import blogModule from "../../model/blog.js";
import util from "../../util/util.js";
import Page from "../PageObjectModel/page.js";
import OsmbcApp from "../PageObjectModel/osmbcApp.js";
import BlogDetailPage from "../PageObjectModel/blogDetailPage.js";

// Wide tables on a phone: the page stays as wide as the screen.
describe("uc/tables on a phone", function() {
  this.timeout(30000);
  let driver;

  before(async function() {
    nock("https://missingmattermost.example.com/").post(/\/services\/.*/).times(999).reply(200, "ok");
    await testutil.clearDB();
    testutil.startServerSync();
    await userModule.createNewUser({ OSMUser: "TheFive", access: "full", langArray: ["DE", "EN"], email: "a@b.c" });
    const review = [{ user: "TheFive", text: "startreview", timestamp: new Date().toISOString() },
      { user: "AnotherEditor", text: "fine", timestamp: new Date().toISOString() }];
    // a new blog brings two articles without text (picture, calendar)
    await blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN1", status: "edit", reviewCommentDE: review });
    await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "A title of normal length", collection: "https://www.example.org/a/long/link", markdownDE: "Text", markdownEN: "Text" });
    await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Another title", markdownDE: "Text" });
    driver = await testutil.getNewDriver("TheFive", { device: "phone" });
  });
  after(async function() {
    nock.cleanAll();
    await testutil.safeQuit(driver);
    testutil.stopServer();
  });

  for (const path of ["/usert/list", "/article/list?blog=WN1", "/blog/list", "/changes/log?blog=WN1"]) {
    it(`[tech] should scroll the table and not the page: ${path}`, async function() {
      await driver.get(util.osmbcLink(path));
      should(await new Page(driver).hasHorizontalScroll()).be.False();
    });
  }

  it("[BLOG-12] should show one block per language on the Manage page, with every button in sight", async function() {
    await new OsmbcApp(driver).openBlogDetailPage("WN1");
    const page = new BlogDetailPage(driver);
    should(await page.hasHorizontalScroll()).be.False();
    const cards = await page.getLanguageCards();
    const de = cards.find((c) => c.text.startsWith("DE"));
    const en = cards.find((c) => c.text.startsWith("EN"));
    should(de.text).startWith("DE 1 review Download Review started by TheFive").and.containEql("Reviewed by AnotherEditor");
    should(de.buttons).eql(["Download", "Delete Review", "Did Export (DE)"]);
    should(en.text).startWith("EN 3 articles not written Download");
    should(en.buttons).eql(["Download", "Set WN1(EN) ready for review"]);
    should(cards.every((c) => c.allInSight)).be.True();
  });

  it("[BLOG-12] should delete the reviews from the block of the language", async function() {
    await new OsmbcApp(driver).openBlogDetailPage("WN1");
    const page = new BlogDetailPage(driver);
    await page.deleteReviews("DE");
    const de = (await page.getLanguageCards()).find((c) => c.text.startsWith("DE"));
    should(de.text).startWith("DE 2 articles not written");
    should(de.buttons).containEql("Set WN1(DE) ready for review").and.not.containEql("Delete Review");
  });
});
