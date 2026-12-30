

import async from "async";
import should from "should";


import testutil from "../test/testutil.js";

import layout from "../routes/layout.js";
import userModule from "../model/user.js";
import navbarBlogs from "../model/navbarBlogs.js";




describe("routes/layout", function() {
  before(function(bddone) {
    testutil.startServerSync();
    async.series([
      testutil.clearDB
    ], bddone);
  });
  after(function(bddone) {
    testutil.stopServer();
    bddone();
  });
  async function layoutFor(user, cookie) {
    const req = { query: {}, session: {}, headers: { cookie }, user: userModule.create(user) };
    const res = {};
    await new Promise((resolve, reject) => layout.prepareRenderLayout(req, res, (err) => (err) ? reject(err) : resolve()));
    return res.rendervar.layout;
  }
  const phone = "osmbc_view=mobile";

  it("[USR-01.1] should initialise all layout variables, the main language is always offered", async function() {
    const l = await layoutFor({ OSMUser: "u", access: "full", language: "DE" });
    should(typeof l.user).eql("object");
    should(Array.isArray(l.listOfOpenBlog)).be.True();
    should(Array.isArray(l.listOfEditBlog)).be.True();
    should(Array.isArray(l.listOfReviewBlog)).be.True();
    should(l.activeLanguages).eql(["DE"]);
    should(l.usedLanguages).eql([]);
  });
  describe("languages of the page", function() {
    before(async function() {
      await testutil.importData({
        clear: true,
        blog: [{ name: "WN1", status: "edit", reviewCommentDE: [{ user: "a", text: "ok" }], closeDE: true },
          { name: "WN2", status: "edit", reviewCommentEN: [{ user: "a", text: "ok" }] }]
      });
      navbarBlogs.invalidate();
    });
    after(function() {
      navbarBlogs.invalidate();
    });
    const editor = { OSMUser: "u", access: "full", langArray: ["DE", "ES"], mobileLang: "EN" };
    const names = (list) => list.map((blog) => blog.name);

    it("[USR-06] should follow the phone language on phones", async function() {
      const l = await layoutFor(editor, phone);
      should(l.workingLanguages).eql(["EN"]);
      should(names(l.listOfEditBlog)).eql(["WN1"]);
      should(names(l.listOfReviewBlog)).eql(["WN2"]);
      should(l.mobileLanguages).containDeep(["DE", "EN", "ES"]);
    });
    it("[USR-01] should follow the first displayed language on a desktop", async function() {
      const l = await layoutFor(editor);
      should(l.workingLanguages).eql(["DE", "ES"]);
      should(names(l.listOfEditBlog)).eql(["WN2"]);
      should(names(l.listOfReviewBlog)).eql([]);
    });
    it("[USR-06] should count mentions of all the user's languages on phones too", async function() {
      should((await layoutFor(editor, phone)).inboxLanguages).eql(["DE", "ES"]);
    });
    it("[USR-01.2] should show guests their main language on every device", async function() {
      const guest = { OSMUser: "g", access: "guest", language: "FR", langArray: ["DE", "EN"], mobileLang: "ES" };
      should((await layoutFor(guest)).workingLanguages).eql(["FR"]);
      should((await layoutFor(guest, phone)).workingLanguages).eql(["FR"]);
    });
  });
});
