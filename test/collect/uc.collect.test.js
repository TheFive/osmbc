



import nock from "nock";
import mockdate from "mockdate";
import should from "should";
import testutil from "../testutil.js";
import userModule from "../../model/user.js";
import articleModule from "../../model/article.js";
import blogModule from "../../model/blog.js";
import configModule from "../../model/config.js";


import util from "../../util/util.js";
import SearchAndCollectPage from "../PageObjectModel/searchAndCollectPage.js";

import { By, until } from "selenium-webdriver";
const osmbcLink = util.osmbcLink;


describe("uc/collect", function() {
  this.timeout(120000);
  let driver = null;
  before(async function() {
    mockdate.set(new Date("2016-05-25T19:00:00Z"));
    nock("https://missingmattermost.example.com/")
      .post(/\/services\/.*/)
      .times(999)
      .reply(200, "ok");
  });
  after(async function() {
    mockdate.reset();
    nock.cleanAll();
  });

  beforeEach(async function() {
    await testutil.clearDB();
    await userModule.createNewUser({ OSMUser: "TheFive", access: "full", language: "DE", langArray: ["DE", "EN"], email: "a@b.c" });
    await blogModule.createNewBlog({ OSMUser: "test", email: "d@e.f" }, { name: "blog", status: "edit" });
    await articleModule.createNewArticle({
      blog: "blog",
      collection: "http://www.test.dä/holla",
      markdownDE: "[Text](http://www.test.dä/holla) lorem ipsum dolores.",
      markdownEN: "[Text](http://www.test.dä/holla) lerom upsim deloros."
    });
    await articleModule.createNewArticle({
      blog: "blog",
      collection: "http://www.tst.äd/holla",
      markdownDE: "[Text](http://www.tst.äd/holla) ist eine gute Referenz."
    });
    await articleModule.createNewArticle({ blog: "blog", collection: "Link1: http://www.test.dä/holla and other" });
    testutil.startServerSync();
    driver = await testutil.getNewDriver("TheFive");
  });
  afterEach(async function() {
    await testutil.safeQuit(driver);
    await testutil.stopServer();
  });

  describe("Menu Fuctions", function() {
    it("should call search with test", async function() {
      this.timeout(6000);
      await driver.get(osmbcLink("/article/search"));
      await (await driver.findElement(By.id("searchField"))).sendKeys("http://www.test.dä/holla");
      await (await driver.findElement(By.name("SearchNow"))).click();

      should(await (await driver.findElement(By.css("p[id='articleCounter']"))).getText()).eql("Displaying 2 of 2 results.");
    });
  });
  describe("Collect", function() {
    it("should search and store collected article", async function() {
      await driver.get(osmbcLink("/article/create"));
      await (driver.findElement(By.id("searchField"))).sendKeys("searchfor");
      await (await driver.findElement(By.name("SearchNow"))).click();

      await (driver.findElement(By.name("title"))).sendKeys("Test Title for Article");
      await (await driver.findElement(By.id("OK"))).click();
      // wait for page to be loaded use language 2 as indicator
      const deMarkdownEdit = await driver.findElement(By.css("textarea#markdownDE"));
      await driver.wait(until.elementIsVisible(deMarkdownEdit));

      await testutil.expectHtml(driver, "collect", "editPageAfterCollect");
    });
    it("[COL-01] should check several pasted links and collect all of them", async function() {
      const pasted = "https://news.example.org/diary\nWebsite: http://www.test.dä/holla\nMap: https://www.openstreetmap.org";
      nock("https://news.example.org").get("/diary").reply(200, "<html><head><title>Diary entry</title></head></html>");
      const collectPage = new SearchAndCollectPage(driver);
      await driver.get(osmbcLink("/article/create"));
      await collectPage.fillSearch(pasted);
      should(await collectPage.getSearchText()).eql(pasted);
      should(await collectPage.isSearchTextFullyVisible()).be.True();
      await collectPage.startSearchWithEnter();

      should(await collectPage.getSearchedLinks()).eql([
        { link: "https://news.example.org/diary", state: "new", articles: [] },
        { link: "http://www.test.dä/holla", state: "2 articles", articles: ["http://www.test.dä/holla", "Link1: http://www.test.dä/holla and other"] },
        { link: "https://www.openstreetmap.org", state: "not checked", articles: [] }
      ]);
      should((await collectPage.getFoundArticleTitles()).length).eql(2);
      should(await collectPage.getDuplicateHint()).startWith("The search found 2 articles above.");
      should(await collectPage.getTitle()).eql("Diary entry");
      should(await collectPage.getCollection()).eql(pasted);

      await collectPage.clickOK();
      const article = await articleModule.find({ title: "Diary entry" });
      should(article.map((a) => a.collection.replace(/\r\n/g, "\n"))).eql([pasted]);
    });
    it("[Q-SEC-05.7] should show the description of a category as text", async function() {
      const description = await configModule.getConfigObject("categorydescription");
      await description.setAndSave({ OSMUser: "TheFive" }, {
        version: description.version,
        yaml: "Imports: 'Imports <b>and</b> <img src=x onerror=\"window.attack=1\"> more'\n"
      });
      const collectPage = new SearchAndCollectPage(driver);
      await driver.get(osmbcLink("/article/create"));
      await collectPage.fillSearch("searchfor");
      await collectPage.startSearchWithEnter();
      await collectPage.selectCategory("Imports");
      should(await collectPage.getCategoryHint()).eql("Imports <b>and</b> <img src=x onerror=\"window.attack=1\"> more");
    });
    it("should search and find existing article", async function() {
      await driver.get(osmbcLink("/article/create"));
      nock("http://www.test.dä")
        .get("/holla")
        .reply(200, "<html><head><title>HTML Title for test</title></head><body>The content of the document......</body></html>");
      await (driver.findElement(By.id("searchField"))).sendKeys("http://www.test.dä/holla");
      await (await driver.findElement(By.name("SearchNow"))).click();
      await (driver.findElement(By.id("OK")));

      await testutil.expectHtml(driver, "collect", "foundAnArticle");
    });
  });
});


