import should from "should";
import nock from "nock";
import { promisify } from "util";

import testutil from "../testutil.js";
import OsmbcApp from "../PageObjectModel/osmbcApp.js";

describe("uc/blog list with pages", function() {
  this.timeout(30000);

  before(async function() {
    nock("https://missingmattermost.example.com/").post(/\/services\/.*/).times(999).reply(200, "ok");
    await testutil.clearDB();
    const blog = [];
    for (let i = 100; i < 160; i++) blog.push({ name: "WN" + i, status: (i === 105) ? "edit" : "closed", endDate: "2016-01-01T00:00:00.000Z" });
    await promisify(testutil.importData)({ clear: true, blog: blog, user: [{ OSMUser: "TheFive", access: "full", langArray: ["DE", "EN"], email: "a@b.c" }] });
    testutil.startServerSync();
  });
  after(function() {
    nock.cleanAll();
    testutil.stopServer();
  });

  for (const device of ["desktop", "phone"]) {
    describe("on a " + device, function() {
      let driver;
      before(async function() {
        driver = await testutil.getNewDriver("TheFive", (device === "phone") ? { device: "phone" } : undefined);
      });
      after(async function() {
        await testutil.safeQuit(driver);
      });

      it("[BLOG-15.1] should page to the older blogs and back", async function() {
        const app = new OsmbcApp(driver);
        await app.openBlogListPage();
        const page = app.getBlogListPage();
        const newest = await page.getBlogNames();
        should([newest.length, newest[0], newest[49]]).eql([50, "WN159", "WN110"]);
        if (device === "phone") {
          should(await page.hasHorizontalScroll()).be.False();
          should(await page.tapTargetsTooSmall("#nextPage")).eql([]);
        }
        await page.clickNextPage();
        should((await page.getBlogNames())[0]).eql("WN109");
        await page.clickPreviousPage();
        should(await page.getBlogNames()).eql(newest);
      });
    });
  }

  it("[BLOG-15.1] should stay on the page after closing a blog", async function() {
    const driver = await testutil.getNewDriver("TheFive");
    try {
      const app = new OsmbcApp(driver);
      await app.openBlogListPage();
      const page = app.getBlogListPage();
      await page.clickNextPage();
      await page.clickCloseBlog("WN105");
      should((await page.getBlogNames())[0]).eql("WN109");
      should(await page.hasCloseBlogButton()).be.False();
    } finally {
      await testutil.safeQuit(driver);
    }
  });
});
