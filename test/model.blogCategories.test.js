import should from "should";
import nock from "nock";

import testutil from "./testutil.js";

import blogModule from "../model/blog.js";
import logModule from "../model/logModule.js";
import { checkCategoryList, checkRemovedCategories } from "../model/blogCategories.js";

const user = { OSMUser: "TheFive" };
const NO_CAT = { EN: "-- no category yet --", DE: "-- noch keine Kategorie --" };
const UNPUB = { EN: "--unpublished--" };
const MAPPING = { EN: "Mapping", DE: "Kartierung" };
const COMMUNITY = { EN: "Community", DE: "Community" };
const START = [NO_CAT, MAPPING, COMMUNITY, UNPUB];

function readBlog() {
  return new Promise((resolve, reject) => blogModule.findOne({ name: "WN300" }, (err, blog) => err ? reject(err) : resolve(blog)));
}

function change(blog, categories) {
  return new Promise((resolve) => blog.changeCategories(user, categories, (err) => resolve(err || null)));
}

describe("model/blogCategories", function() {
  before(function(bddone) {
    nock("https://missingmattermost.example.com/").post(/\/services\/.*/).times(999).reply(200, "ok");
    testutil.clearDB(bddone);
  });
  after(function() {
    nock.cleanAll();
  });

  describe("checkCategoryList", function() {
    it("should accept a list of names per language", function() {
      should(checkCategoryList(START, START)).be.null();
    });
    it("should refuse what is no list of categories", function() {
      should(checkCategoryList("Mapping", START).status).eql(400);
      should(checkCategoryList([], START).status).eql(400);
      should(checkCategoryList(["Mapping"], START).message).eql("Category 1 is not a list of names per language");
      should(checkCategoryList([{ DE: "Kartierung" }], START).message).eql("Category 1 has no EN name");
      should(checkCategoryList([{ EN: "Mapping", DE: 5 }], START).message).eql("Category 1 (Mapping) has no text for DE");
    });
    it("should refuse unknown languages, but keep the ones the blog already has", function() {
      should(checkCategoryList([NO_CAT, UNPUB, { EN: "Mapping", XX: "x" }], START).message)
        .eql("Category 3 (Mapping) has the unknown language >XX<");
      const old = [NO_CAT, UNPUB, { EN: "Mapping", XX: "x" }];
      should(checkCategoryList(old, old)).be.null();
    });
    it("should refuse a category listed twice", function() {
      should(checkCategoryList([NO_CAT, MAPPING, MAPPING, UNPUB], START).message).eql("Category Mapping is listed twice");
    });
    it("should keep the workflow categories", function() {
      should(checkCategoryList([NO_CAT, MAPPING], START).message)
        .eql("Category --unpublished-- is needed by the workflow and can't be removed");
      // old blogs without them stay editable
      should(checkCategoryList([MAPPING, COMMUNITY], [MAPPING])).be.null();
    });
  });

  describe("checkRemovedCategories", function() {
    it("should refuse to remove or rename a category in use", function() {
      const err = checkRemovedCategories(START, [NO_CAT, { EN: "Mapping news" }, COMMUNITY, UNPUB], ["Mapping"]);
      should(err.status).eql(409);
      should(err.message).eql("Category in use by articles of this blog, can't be removed or renamed: Mapping");
    });
    it("should allow to remove a category nobody uses", function() {
      should(checkRemovedCategories(START, [NO_CAT, MAPPING, UNPUB], ["Mapping"])).be.null();
    });
  });

  describe("Blog.changeCategories", function() {
    beforeEach(function(bddone) {
      testutil.importData({
        clear: true,
        blog: [{ name: "WN300", status: "edit", categories: START }],
        article: [{ blog: "WN300", categoryEN: "Mapping", title: "a" }]
      }, bddone);
    });
    it("should save a new order and a new category and log it", async function() {
      const blog = await readBlog();
      const changed = [NO_CAT, COMMUNITY, MAPPING, { EN: "Software", DE: "Software" }, UNPUB];
      should(await change(blog, changed)).be.null();
      should((await readBlog()).categories.map((c) => c.EN))
        .eql(["-- no category yet --", "Community", "Mapping", "Software", "--unpublished--"]);
      const logs = await new Promise((resolve, reject) => logModule.find({ blog: "WN300", property: "categories" }, (err, l) => err ? reject(err) : resolve(l)));
      should(logs.length).eql(1);
    });
    it("should refuse to drop a category with articles", async function() {
      const blog = await readBlog();
      const err = await change(blog, [NO_CAT, COMMUNITY, UNPUB]);
      should(err.status).eql(409);
      should((await readBlog()).categories.length).eql(4);
    });
    it("should refuse a broken list", async function() {
      const blog = await readBlog();
      const err = await change(blog, [{ DE: "Kartierung" }]);
      should(err.status).eql(400);
    });
    it("should not log an unchanged list", async function() {
      const blog = await readBlog();
      should(await change(blog, JSON.parse(JSON.stringify(START)))).be.null();
      const logs = await new Promise((resolve, reject) => logModule.find({ blog: "WN300", property: "categories" }, (err, l) => err ? reject(err) : resolve(l)));
      should(logs.length).eql(0);
    });
  });
});
