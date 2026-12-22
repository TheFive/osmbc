// The article page shows what Article.isChangeAllowed locks (table in
// model.article.test.js) as readonly fields, and the blog select offers
// only blogs the article may move to.
import should from "should";
import nock from "nock";
import HttpStatus from "http-status-codes";
import { JSDOM } from "jsdom";
import config from "../config.js";
import initialiseModules from "../util/initialise.js";

import testutil from "./testutil.js";

const baseLink = "http://localhost:" + config.getServerPort() + config.htmlRoot();

describe("router/article locks on the page", function() {
  this.timeout(this.timeout() * 10);

  const ARTICLE = { inEdit: 1, unpublished: 2, enClosed: 3, blogClosed: 4 };

  before(async function () {
    await testutil.clearDB();
    await initialiseModules();
    testutil.startServerSync();
    nock("https://missingmattermost.example.com/")
      .post(/\/services\/.*/)
      .times(999)
      .reply(HttpStatus.OK, "ok");
    await new Promise((resolve, reject) => testutil.importData({
      blog: [{ name: "WN1", status: "open" },
        { name: "WN2", status: "edit" },
        { name: "WN3", status: "edit", closeEN: true },
        { name: "WN4", status: "closed" }],
      user: [{ OSMUser: "TestUser", access: "full", languageCount: "two", langArray: ["DE", "EN"] }],
      article: [
        { blog: "WN2", title: "in edit", categoryEN: "Mapping", markdownDE: "text", markdownEN: "text" },
        { blog: "WN2", title: "unpublished", categoryEN: "--unpublished--", unpublishReason: "other" },
        { blog: "WN3", title: "EN closed", categoryEN: "Mapping", markdownDE: "text", markdownEN: "text" },
        { blog: "WN4", title: "blog closed", categoryEN: "Mapping", markdownDE: "text", markdownEN: "text" }],
      clear: true
    }, (err) => err ? reject(err) : resolve()));
  });

  after(function () {
    nock.cleanAll();
    testutil.stopServer();
  });

  async function openArticlePage(id) {
    const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
    await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
    const page = await client.get(baseLink + "/article/" + id);
    return new JSDOM(page.data).window.document;
  }
  function readonlyFields(doc) {
    const result = {};
    for (const field of ["title", "collection", "markdownDE", "markdownEN"]) {
      should(doc.querySelectorAll("#" + field).length).eql(1, field + " on the page");
      result[field] = doc.querySelector("#" + field).hasAttribute("readonly");
    }
    return result;
  }
  // blog name -> "selected" | "selectable" | "disabled"
  function blogOptions(doc) {
    const result = {};
    for (const option of doc.querySelectorAll("#blog option")) {
      let state = "selectable";
      if (option.hasAttribute("selected")) state = "selected";
      else if (option.hasAttribute("disabled")) state = "disabled";
      result[option.getAttribute("value")] = state;
    }
    return result;
  }

  it("[R-LOCK.1, R-BLOGFIELD.1, R-BLOGFIELD.2, R-BLOGFIELD.6] should leave every field editable while nothing is closed", async function() {
    const page = await openArticlePage(ARTICLE.inEdit);
    should(readonlyFields(page)).eql({ title: false, collection: false, markdownDE: false, markdownEN: false });
    should(blogOptions(page)).eql({ WN1: "selectable", WN2: "selected", WN3: "selectable", Future: "selectable" });
  });
  it("[R-LOCK.3, R-LOCK.8, R-LOCK.9, R-BLOGFIELD.11] should lock the main fields and the closed language when a language is closed", async function() {
    const page = await openArticlePage(ARTICLE.enClosed);
    should(readonlyFields(page)).eql({ title: true, collection: true, markdownDE: false, markdownEN: true });
    should(blogOptions(page)).eql({ WN1: "disabled", WN2: "disabled", WN3: "selected", Future: "disabled" });
  });
  it("[R-LOCK.4, R-LOCK.8, R-LOCK.9, R-BLOGFIELD.5, R-BLOGFIELD.10] should lock every field of an article in a closed blog", async function() {
    const page = await openArticlePage(ARTICLE.blogClosed);
    should(readonlyFields(page)).eql({ title: true, collection: true, markdownDE: true, markdownEN: true });
    // a closed blog is never offered as a target, only shown as the current one
    should(blogOptions(page)).eql({ WN1: "disabled", WN2: "disabled", WN3: "disabled", Future: "disabled", WN4: "selected" });
  });
  it("[R-LOCK.11] should offer only the current unpublish reason while the main fields are locked", async function() {
    const locked = await openArticlePage(ARTICLE.enClosed);
    should(locked.querySelector("#unpublishReference").hasAttribute("readonly")).be.true();
    should([...locked.querySelectorAll("#unpublishReason option:not([disabled])")].map((o) => o.getAttribute("value"))).eql([""]);
    const open = await openArticlePage(ARTICLE.inEdit);
    should(open.querySelector("#unpublishReference").hasAttribute("readonly")).be.false();
    should(open.querySelectorAll("#unpublishReason option[disabled]").length).eql(0);
  });
  it("[R-BLOGFIELD.7] should offer Trash only for an unpublished article", async function() {
    const page = await openArticlePage(ARTICLE.unpublished);
    should(blogOptions(page)).eql({ WN1: "selectable", WN2: "selected", WN3: "selectable", Future: "selectable", Trash: "selectable" });
  });
});
