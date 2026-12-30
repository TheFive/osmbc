import should from "should";

import testutil from "./testutil.js";
import initialiseModules from "../util/initialise.js";
import articleModule from "../model/article.js";
import { MAX_LENGTH, checkArticleTypes, checkArticleLengths, checkCommentText } from "../model/articleFields.js";

const user = { OSMUser: "TestUser", access: "full" };

describe("model/articleFields", function() {
  describe("checks", function() {
    it("[ART-02.E13] should refuse every value that is no text", function() {
      for (const value of [{ a: 1 }, ["a", "b"], 5, true, null]) {
        for (const field of ["title", "collection", "markdownDE", "unpublishReason", "categoryEN", "addComment"]) {
          should(checkArticleTypes({ [field]: value })?.status).eql(400, field + " " + JSON.stringify(value));
          should(checkArticleTypes({ old: { [field]: value } })?.status).eql(400, "old " + field);
        }
      }
      should(checkArticleTypes({ title: "a", collection: "", markdownDE: undefined, version: 1 })).be.null();
    });
    it("[ART-02.E14] should accept the highest length and refuse one character more", function() {
      const fields = { title: 500, collection: 10000, markdownDE: 100000 };
      for (const [field, max] of Object.entries(fields)) {
        should(checkArticleLengths({}, { [field]: "x".repeat(max) })).be.null();
        const error = checkArticleLengths({}, { [field]: "x".repeat(max + 1) });
        should(error.status).eql(400);
        should(error.message).containEql(field).and.containEql(String(max)).and.containEql(String(max + 1));
      }
    });
    it("[ART-02.E14] should count a line break of a form as one character", function() {
      should(checkArticleLengths({}, { title: "\r\n".repeat(500) })).be.null();
    });
    it("[ART-08.E9] should check type and length of a comment", function() {
      should(checkCommentText("x".repeat(MAX_LENGTH.comment))).be.null();
      should(checkCommentText("x".repeat(20001)).status).eql(400);
      for (const value of [undefined, null, ["a"], { a: 1 }]) should(checkCommentText(value).status).eql(400);
    });
  });
  describe("saving", function() {
    before(async function() {
      await testutil.clearDB();
      await initialiseModules();
    });
    beforeEach(function(bddone) {
      testutil.importData({
        clear: true,
        user: [user],
        blog: [{ name: "WN1", status: "open" }],
        article: [{ blog: "WN1", title: "t".repeat(600), collection: "short", commentList: [{ user: "TestUser", text: "old" }] }]
      }, bddone);
    });
    // calls a method with callback, gives { err, article (from the database) }
    async function change(method, ...args) {
      const article = await articleModule.findById("1");
      const err = await new Promise((resolve) => article[method](user, ...args, (e) => resolve(e ?? null)));
      return { err, article: await articleModule.findById("1") };
    }

    it("[ART-02.E13] should store nothing if a value is no text", async function() {
      const { err, article } = await change("setAndSave", { version: 1, collection: { a: 1 }, categoryEN: "Mapping" });
      should(err.status).eql(400);
      should(article.collection).eql("short");
      should(article.categoryEN).not.eql("Mapping");
    });
    it("[ART-02.E13] should check the types of the blog sync too", async function() {
      const { err } = await change("setAndSaveFromSync", { version: 1, collection: 5 });
      should(err.status).eql(400);
    });
    it("[ART-02.E14] should store nothing if a text is too long", async function() {
      const { err, article } = await change("setAndSave", { version: 1, collection: "x".repeat(10001), markdownDE: "Text" });
      should(err.status).eql(400);
      should(article.collection).eql("short");
      should.not.exist(article.markdownDE);
    });
    it("[ART-02.E14] should keep an older, longer title while other fields change", async function() {
      const { err, article } = await change("setAndSave", { version: 1, title: "t".repeat(600), collection: "new" });
      should(err).be.null();
      should(article.title.length).eql(600);
      should(article.collection).eql("new");
    });
    it("[ART-02.E14] should let the blog sync copy a longer text", async function() {
      const { err, article } = await change("setAndSaveFromSync", { version: 1, collection: "x".repeat(10001) });
      should(err).be.null();
      should(article.collection.length).eql(10001);
    });
    it("[ART-08.E9] should refuse a comment that is too long, also together with a save", async function() {
      const long = "x".repeat(20001);
      const results = [await change("addCommentFunction", long), await change("editComment", 0, long),
        await change("setAndSave", { version: 1, collection: "new", addComment: long })];
      for (const { err, article } of results) {
        should(err.status).eql(400);
        should(article.commentList.map((c) => c.text)).eql(["old"]);
        should(article.collection).eql("short");
      }
    });
  });
});
