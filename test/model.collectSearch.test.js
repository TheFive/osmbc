import should from "should";
import sinon from "sinon";

import testutil from "./testutil.js";
import initialiseModules from "../util/initialise.js";
import articleModule from "../model/article.js";
import configModule from "../model/config.js";
import { searchForCollect } from "../model/collectSearch.js";

const velorki = `https://www.openstreetmap.org/user/SteffenRmr/diary/409857
Website: https://velorki.com
Web planner: https://app.velorki.com
Wiki page: https://wiki.openstreetmap.org/wiki/Velorki
Source: https://github.com/orkitec/velorki`;

describe("model/collectSearch", function() {
  before(async function() {
    await testutil.clearDB();
    await initialiseModules();
    await testutil.importData({
      clear: true,
      article: [
        { blog: "WN1", title: "Diary", collection: "https://www.openstreetmap.org/user/SteffenRmr/diary/409857" },
        { blog: "WN3", title: "Site and source", collection: "http://velorki.com/ https://github.com/orkitec/velorki" },
        { blog: "WN2", title: "Source", collection: "https://github.com/orkitec/velorki" },
        { blog: "Trash", title: "Start page", collection: "https://www.openstreetmap.org" }
      ]
    });
  });
  afterEach(function() {
    sinon.restore();
  });

  function setGeneralLinks(value) {
    const getConfig = sinon.stub(configModule, "getConfig");
    getConfig.withArgs("ignoreforsearch").returns(value);
    getConfig.callThrough();
  }
  // link -> titles of the found articles, or "not checked"
  async function resultPerLink(text) {
    const { links } = await searchForCollect(text);
    return Object.fromEntries(links.map((l) => [l.link, l.checked ? l.articles.map((a) => a.title) : "not checked"]));
  }
  // the full text search finds a bare host in every link of that host
  const allOfOsmOrg = ["Diary", "Start page"];
  const titles = (articles) => articles.map((a) => a.title);

  it("[COL-01] should search every link of a pasted text", async function() {
    should(await resultPerLink(velorki)).eql({
      "https://www.openstreetmap.org/user/SteffenRmr/diary/409857": ["Diary"],
      "https://velorki.com": ["Site and source"],
      "https://app.velorki.com": [],
      "https://wiki.openstreetmap.org/wiki/Velorki": [],
      "https://github.com/orkitec/velorki": ["Site and source", "Source"]
    });
  });
  it("[COL-01] should give an article found by several links once, newest blog first", async function() {
    const found = await searchForCollect(velorki);
    should(titles(found.articles)).eql(["Site and source", "Source", "Diary"]);
    should(found.url).eql("https://www.openstreetmap.org/user/SteffenRmr/diary/409857");
  });
  it("should search the same link only once", async function() {
    const same = "https://velorki.com http://velorki.com/ https://velorki.com";
    should(await resultPerLink(same)).eql({ "https://velorki.com": ["Site and source"] });
  });

  describe("links of the config ignoreforsearch", function() {
    const text = "https://www.openstreetmap.org/ https://github.com https://velorki.com";

    it("[COL-01] should not search a link of the list", async function() {
      setGeneralLinks(["https://www.openstreetmap.org", "https://github.com/"]);
      should(await resultPerLink(text)).eql({
        "https://www.openstreetmap.org": "not checked",
        "https://github.com": "not checked",
        "https://velorki.com": ["Site and source"]
      });
    });
    it("should read the lines without a dash, which YAML makes one text", async function() {
      setGeneralLinks("http://www.openstreetmap.org/ https://github.com");
      const result = await resultPerLink(text);
      should(result["https://www.openstreetmap.org"]).eql("not checked");
      should(result["https://github.com"]).eql("not checked");
    });
    it("should search a link that is only the start of a listed one", async function() {
      setGeneralLinks("https://github.com/valhalla https://velorki.com/news");
      const result = await resultPerLink(text);
      should(result["https://github.com"]).eql(["Site and source", "Source"]);
      should(result["https://velorki.com"]).eql(["Site and source"]);
    });
    it("should search all links with a broken or empty config", async function() {
      for (const value of [{ error: "YAML convert error" }, [], null]) {
        setGeneralLinks(value);
        should((await resultPerLink(text))["https://www.openstreetmap.org"].toSorted()).eql(allOfOsmOrg);
        sinon.restore();
      }
    });
  });

  describe("everything else is one search", function() {
    it("should search one link, also with a line break behind it", async function() {
      for (const text of ["https://velorki.com", " https://velorki.com\r\n"]) {
        const found = await searchForCollect(text);
        should(found.links).eql([]);
        should(titles(found.articles)).eql(["Site and source"]);
        should(found.url).eql("https://velorki.com");
      }
    });
    it("should search one link even if it is in the config, as before", async function() {
      setGeneralLinks(["https://www.openstreetmap.org"]);
      const found = await searchForCollect("https://www.openstreetmap.org");
      should(titles(found.articles).toSorted()).eql(allOfOsmOrg);
    });
    it("should search words", async function() {
      const found = await searchForCollect("Site\nsource");
      should(found.links).eql([]);
      should(titles(found.articles)).eql(["Site and source"]);
      should(found.url).eql(null);
    });
  });
  it("should search the link of a text with notes in further lines", async function() {
    const found = await searchForCollect("https://velorki.com\nSeen in the forum");
    should(titles(found.articles)).eql(["Site and source"]);
    should(found.url).eql("https://velorki.com");
  });
  it("should join the lines of a text without a link by one space", async function() {
    const search = sinon.stub(articleModule, "fullTextSearch").resolves([]);
    await searchForCollect("  two  words \r\n \n\t more \n");
    should(search.firstCall.args[0]).eql("two  words more");
  });

  describe("a text made to be slow", function() {
    // far more than an address can hold; a slow pattern needs minutes for it
    const many = 300000;
    beforeEach(function() {
      sinon.stub(articleModule, "fullTextSearch").resolves([]);
    });

    it("[tech] should read links with very many slashes at once", async function() {
      const link = "http://a.example/" + "/".repeat(many) + "x";
      const { links } = await searchForCollect(link + " http://b.example/");
      should(links.length).eql(2);
    });

    it("[tech] should read words with very many spaces at once", async function() {
      const { links } = await searchForCollect("a" + " ".repeat(many) + "b");
      should(links).eql([]);
    });
  });

  it("should refuse a search that is no text", async function() {
    await should(searchForCollect(["a", "b"])).be.rejectedWith({ status: 400 });
  });
});
