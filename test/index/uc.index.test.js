

import testutil from "../testutil.js";
import config from "../../config.js";
import should from "should";
import nock from "nock";

import userModule from "../../model/user.js";
import articleModule from "../../model/article.js";
import blogModule from "../../model/blog.js";

import initialiseModules from "../../util/initialise.js";
import MainPage from "../../test/PageObjectModel/mainPage.js";
import AdminPage from "../../test/PageObjectModel/adminPage.js";

import mockdate from "mockdate";

import { By, until } from "selenium-webdriver";


import util from "../../util/util.js";
const osmbcLink = util.osmbcLink;


describe("uc/index", function() {
  this.timeout(12000);
  beforeEach(async function() {
    mockdate.set(new Date("2016-05-25T20:00"));

    nock("https://missingmattermost.example.com/")
      .post(/\/services\/.*/)
      .times(999)
      .reply(200, "ok");
    await testutil.clearDB();
    await initialiseModules();
    await userModule.createNewUser({ OSMUser: "TheFive", access: "full", language: "DE", email: "a@b.c" });
    await userModule.createNewUser({ OSMUser: "OldUser", access: "full", lang: "EN", email: "d@e.f", lastAccess: "2016-02-25T20:00" });
    await userModule.createNewUser({ OSMUser: "OldUserAway", access: "denied", email: "g@h.i", lastAccess: "2016-02-25T20:00" });
    testutil.startServerSync();

    // browser = await testutil.getNewBrowser("TheFive");
    await articleModule.createNewArticle({ blog: "blog", collection: "test", markdownEN: "test" });
    await blogModule.createNewBlog({ OSMUser: "test" }, { name: "blog", status: "edit" });
  });

  afterEach(function(bddone) {
    mockdate.reset();
    testutil.stopServer(bddone);
  });

  describe("Known User", function() {
    let driver;
    beforeEach(async function() {
      driver = await testutil.getNewDriver("TheFive");
    });
    afterEach(async function() {
      await testutil.safeQuit(driver);
    });
    describe("Homepage", function() {
      it("should find welcome text on Homepage", async function() {
        const mainPage = new MainPage(driver);
        await mainPage.assertPage();
        should(await mainPage.getFirstHeader()).eql("Welcome to OSMBC");
      });
    });
    describe("Admin Homepage", function() {
      it("should show it", async function() {
        nock("https://api.deepl.com",
          {
            headers: {
              accept: "application/json, text/plain, */*",
              authorization: "DeepL-Auth-Key APIKEY",
              "user-agent": "axios/1.6.2",
              "accept-encoding": "gzip, compress, deflate, br"
            }
          })
          .get("/v2/usage")
          .reply(200, { character_count: 10, character_limit: 100 });

        const mainPage = new MainPage(driver);
        await mainPage.assertPage();
        await mainPage.clickLinkToAdminPage();

        const adminPage = new AdminPage(driver);
        await adminPage.assertPage();
        should(await adminPage.getFirstHeader()).eql("Configuration");
        should(await adminPage.isFirstHeaderBelowNavbar()).be.true();

        await testutil.expectHtml(driver, "index", "admin_home");
      });
    });
    describe("Not Defined Page", function() {
      it("should throw an error message", async function() {
        try {
          await driver.get(osmbcLink("/notdefined.html"));
        } catch (err) {
          should(err.message).eql("Server returned status code 404 from http://localhost:" + config.getServerPort() + "/notdefined.html");
        }
        const header = await driver.findElement(By.xpath("//h1"));
        should(await header.getText()).eql("Page Not Found /notdefined.html");
      });
    });
    describe("LanguageSetter", function() {
      it("should set the language", async function() {
        await driver.get(osmbcLink("/osmbc"));

        await (await driver.findElement(By.id("language"))).click();
        const langEnMenu = await driver.findElement(By.id("lang_EN"));
        await (langEnMenu).click();
        // wait for manue to get stale
        await driver.wait(until.stalenessOf(langEnMenu), 2000);

        await (await driver.findElement(By.id("language"))).click();

        const langDeMenu = await driver.findElement(By.id("lang_DE"));
        await langDeMenu.click();
        // the snapshot is the page after the reload, not the one before
        await driver.wait(until.stalenessOf(langDeMenu), 2000);

        await testutil.expectHtml(driver, "index", "switchedToEnglishAndGerman");
      });
      it("should set the language both equal", async function() {
        await driver.get(osmbcLink("/osmbc"));

        await (await driver.findElement(By.id("language"))).click();
        const langEnMenu = await driver.findElement(By.id("lang_EN"));
        await (langEnMenu).click();
        // wait for manue to get stale
        await driver.wait(until.stalenessOf(langEnMenu), 2000);

        await (await driver.findElement(By.id("language"))).click();
        try {
          await driver.findElement(By.id("lang_EN"));
        } catch (err) {
          should(err.message).containEql('no such element: Unable to locate element: {\"method\":\"css selector\",\"selector\":\"*[id=\"lang_EN\"]\"}');
        }


        await testutil.expectHtml(driver, "index", "switchedToEnglishAndEnglish");
      });
      it("[USR-01] should store a language set", async function() {
        await driver.get(osmbcLink("/osmbc"));
        await (await driver.findElement(By.id("language"))).click();
        const langEnMenu = await driver.findElement(By.id("lang_EN"));
        await (langEnMenu).click();
        // wait for manue to get stale
        await driver.wait(until.stalenessOf(langEnMenu), 2000);


        // test has to be optimised, as two languages are now longer supported in index
        await (await driver.findElement(By.id("language2"))).click();
        await (await driver.findElement(By.id("newSetToBeSaved"))).sendKeys("A Name To Save");
        const saveNewSetButton = await driver.findElement(By.id("saveNewSet"));
        await (saveNewSetButton).click();
        // wait for manue to get stale
        await driver.wait(until.stalenessOf(saveNewSetButton), 2000);


        const user = await userModule.findOne({ OSMUser: "TheFive" });
        should(user.getActiveLanguageSet()).eql("A Name To Save");
        should(user.getLanguages()).deepEqual(["EN"]);

        await testutil.expectHtml(driver, "index", "savedANewLanguageSet");

        // another language unmarks the set, choosing it brings its languages back
        await (await driver.findElement(By.id("language"))).click();
        const langDeMenu = await driver.findElement(By.id("lang_DE"));
        await langDeMenu.click();
        await driver.wait(until.stalenessOf(langDeMenu), 2000);
        should(await driver.findElements(By.id("activeLanguageSet"))).have.length(0);

        await (await driver.findElement(By.id("language"))).click();
        const setEntry = await driver.findElement(By.css("[data-langset='A Name To Save'][data-langset-action='set']"));
        await setEntry.click();
        await driver.wait(until.stalenessOf(setEntry), 2000);
        should((await userModule.findOne({ OSMUser: "TheFive" })).langArray).eql(["EN"]);
        should(await (await driver.findElement(By.id("activeLanguageSet"))).getText()).eql("A Name To Save");
      });
    });
  });
  describe("Unkown User", function() {
    let driver;

    afterEach(async function() {
      await testutil.safeQuit(driver);
    });
    it("should throw an error if user not exits", async function() {
      driver = await testutil.getNewDriver("TheFiveNotExist");
      await driver.get(osmbcLink("/osmbc"));
      await (await driver).findElement(By.id("guestSubmitLink"));
      const user = await userModule.findOne({ OSMUser: "TheFiveNotExist" });
      should(user).eql({
        OSMUser: "TheFiveNotExist",
        access: "guest",
        id: "4",
        lastAccess: "2016-05-25T18:00:00.000Z",
        mdWeeklyAuthor: "anonymous",
        version: 1
      });
    });
    it("should throw an error if user is denied", async function() {
      driver = null;
      try {
        driver = await testutil.getNewDriver("OldUserAway");

        await driver.get(osmbcLink("/osmbc"));
      } catch (err) {
        // ignore error, expect is a 403 error, but the
        // browser html has to be tested
      }



      // await errorPage.assertPage();
      // should(await errorPage.getErrorText()).eql("OSM User &gt;OldUserAway&lt; has no access rights");
      await testutil.expectHtml(driver, "index", "denied user");
    });
  });
});
