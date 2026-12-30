



import nock from "nock";
import should from "should";
import sinon from "sinon";
import fs from "fs";
import path from "path";
import HttpStatus from "http-status-codes";
import mockdate from "mockdate";


import config from "../config.js";
import initialiseModules from "../util/initialise.js";
import blogModule from "../model/blog.js";
import userModule from "../model/user.js";




import testutil from "../test/testutil.js";



const baseLink = "http:///localhost:" + config.getServerPort() + config.htmlRoot();




describe("routes/blog", function() {
  this.timeout(30000);

  after(function (bddone) {
    nock.cleanAll();
    testutil.stopServer();
    mockdate.reset();
    bddone();
  });

  before(async function () {
    await testutil.clearDB();
    await initialiseModules();
    testutil.startServerSync();
  });

  beforeEach(function (bddone) {
    // Clear DB Contents for each test
    mockdate.set(new Date("2016-05-25T20:00:00Z"));

    nock("https://missingmattermost.example.com/")
      .post(/\/services\/.*/)
      .times(999)
      .reply(200, "ok");
    testutil.importData(
      {
        blog: [{ name: "WN333", status: "edit" },
          { name: "secondblog", status: "edit", reviewCommentDE: [{ text: "first review", user: "TestUser" }] }],
        user: [{ OSMUser: "TestUser", access: "full" },
          { OSMUser: "TestUserDenied", access: "denied" },
          { OSMUser: "Hallo", access: "full" }
        ],
        article: [
          { blog: "WN333", markdownDE: "* Dies ist ein kleiner Testartikel.", category: "Mapping" },
          {
            blog: "BLOG",
            title: "BLOG",
            markdownDE: "* Dies ist ein grosser Testartikel.",
            category: "Keine",
            commentList: [{ user: "Hallo", text: "comment" }]
          }],
        clear: true
      }, bddone);
  });
  afterEach(function (bddone) {
    return bddone();
  });





  describe("unknown blog", function () {
    const requests = [
      ["get", "/blog/WN9999"],
      ["get", "/blog/WN9999/stat"],
      ["get", "/blog/WN9999/preview"],
      ["get", "/blog/WN9999/Review"],
      ["get", "/blog/edit/WN9999"],
      ["post", "/blog/edit/WN9999"],
      ["post", "/blog/WN9999/setLangStatus"],
      ["post", "/blog/WN9999/setStatus"],
      ["post", "/blog/WN9999/setReviewComment"]
    ];
    for (const [method, path] of requests) {
      it(`should answer ${method.toUpperCase()} ${path} with 404`, async function () {
        const client = testutil.getWrappedAxiosClient();
        await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
        const body = await client[method](baseLink + path, { lang: "DE", action: "startreview", text: "x" });
        should(body.status).eql(HttpStatus.NOT_FOUND);
        should(body.data).containEql("Blog &gt;WN9999&lt; does not exist");
      });
    }
    it("should check the access rights first",
      testutil.checkUrlWithUser({
        url: baseLink + "/blog/WN9999",
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
  });
  describe("route GET /blog/edit/:blog_id", function () {
    const url = baseLink + "/blog/edit/WN333";
    it("should only redirect for edit=false", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const errorSpy = sinon.spy(config.logger, "error");
      try {
        const body = await client.get(url + "?edit=false");
        should(body.status).eql(HttpStatus.MOVED_TEMPORARILY);
        should(body.headers.location).eql("/blog/edit/WN333");
        // the page was rendered into the already sent redirect before
        await new Promise((resolve) => setTimeout(resolve, 200));
        should(errorSpy.called).be.false();
      } finally {
        errorSpy.restore();
      }
    });
    it("should allow full user", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(url);
      body.data.should.containEql("<h1>WN333</h1>");
      body.data.should.containEql("<p>Categories</p>");
      body.data.should.containEql("id=\"categoryTable\"");
      body.data.should.not.containEql("<pre>");
    });
    it("should deny denied access user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should deny non existing user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserNonExisting< has not enough access rights"
      }));
  });
  describe("route GET /blog/edit/:blog_id with current alias", function () {
    beforeEach(function(bddone) {
      testutil.importData({
        clear: false,
        blog: [
          { name: "BLOG", status: "edit", startDate: "2025-01-20T00:00:00.000Z", endDate: "2025-01-26T23:59:59.000Z" },
          { name: "WN999", status: "edit", startDate: "2024-12-23T00:00:00.000Z", endDate: "2024-12-29T23:59:59.000Z" },
          { name: "WN1000", status: "edit", startDate: "2024-12-30T00:00:00.000Z", endDate: "2025-01-05T23:59:59.000Z" },
          { name: "WN1001", status: "open", startDate: "2025-01-06T00:00:00.000Z", endDate: "2025-01-12T23:59:59.000Z" }
        ]
      }, bddone);
    });

    it("should resolve mixed-case current to the latest edit blog by startDate", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(baseLink + "/blog/edit/CuRrEnT");

      body.data.should.containEql("<h1>WN1000</h1>");
      body.data.should.not.containEql("<h1>BLOG</h1>");
      body.data.should.not.containEql("<h1>WN1001</h1>");
    });
  });
  describe("route POST /blog/edit/:blog_id", function () {
    const url = baseLink + "/blog/edit/WN333";
    const form = { name: "WNNew" };
    it("should post data on edit blog", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, form);

      body.data.should.containEql("<h1>WNNew</h1>");
      const blog = await blogModule.findById(1);
      should(blog.name).eql("WNNew");
      should(blog.status).eql("edit");
    });
    it("should change the categories through the YAML field", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const yaml = "- EN: \"-- no category yet --\"\n- EN: Mapping\n  DE: Kartierung\n- EN: \"--unpublished--\"\n";
      await client.post(url, { name: "WN333", categories_yaml: yaml });
      const blog = await blogModule.findById(1);
      should(blog.categories).eql([{ EN: "-- no category yet --" }, { EN: "Mapping", DE: "Kartierung" }, { EN: "--unpublished--" }]);
    });
    it("should refuse categories that are no YAML or no list", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const before = (await blogModule.findById(1)).categories;
      let body = await client.post(url, { name: "WN333", categories_yaml: "- EN: [unclosed" });
      should(body.status).eql(HttpStatus.BAD_REQUEST);
      body.data.should.containEql("Categories are not valid YAML");
      body = await client.post(url, { name: "WN333", categories_yaml: "just text" });
      should(body.status).eql(HttpStatus.BAD_REQUEST);
      body.data.should.containEql("Categories must be a list of categories");
      should((await blogModule.findById(1)).categories).eql(before);
    });
    it("should keep the categories when the form has no YAML field", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const before = (await blogModule.findById(1)).categories;
      await client.post(url, { name: "WN333" });
      should((await blogModule.findById(1)).categories).eql(before);
    });
    it("should ignore a status sent by the form (pages opened before the status buttons)", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      await client.post(url, { name: "WNNew", status: "closed" });

      const blog = await blogModule.findById(1);
      should(blog.name).eql("WNNew");
      should(blog.status).eql("edit");
    });
    it("should have no status field in the form, but status buttons on the page", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      let body = await client.get(baseLink + "/blog/edit/WN333?edit=true");
      body.data.should.not.containEql("name=\"status\"");

      body = await client.get(baseLink + "/blog/edit/WN333");
      body.data.should.containEql("id=\"blogStatus_closeBlog_WN333\"");
      body.data.should.containEql("id=\"blogStatus_backToCollect_WN333\"");
      body.data.should.containEql("id=\"blogStatus_trashBlog_WN333\"");
      body.data.should.not.containEql("id=\"blogStatus_reopenBlog_WN333\"");
    });
    it("should deny denied access user",
      testutil.checkPostUrlWithUser({
        url: url,
        form: form,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should deny non existing user",
      testutil.checkPostUrlWithUser({
        url: url,
        form: form,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserNonExisting< has not enough access rights"
      }));
  });
  describe("manual teamString override", function () {
    beforeEach(function (bddone) {
      testutil.importData({
        clear: false,
        blog: [
          { name: "WN999", status: "edit" }
        ]
      }, bddone);
    });

    it("shows an existing teamStringDE override on a modern issue", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });

      const blog = await blogModule.findOne({ name: "WN999" });
      blog.teamStringDE = "Persisted override for WN999";
      await blog.save();

      const body = await client.get(baseLink + "/blog/edit/WN999?edit=true");
      body.data.should.containEql("teamStringDE");
      body.data.should.containEql("Persisted override for WN999");
    });

    it("accepts a manual teamStringDE for a modern issue and createTeamString returns it verbatim", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      await client.post(baseLink + "/blog/edit/WN999", { teamStringDE: "Modern override for WN999" });

      const blog = await blogModule.findOne({ name: "WN999" });
      should(blog.teamStringDE).eql("Modern override for WN999");
      const result = await new Promise((resolve, reject) => blog.createTeamString("DE", (err, r) => err ? reject(err) : resolve(r)));
      should(result).eql("Modern override for WN999");
    });
  });
  describe("route POST /blog/:blog_id/setReviewComment", function () {
    const url = baseLink + "/blog/WN333/setReviewComment";
    const form = { lang: "EN", text: "Everything is fine" };

    it("should set a review comment", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, form, { headers: { Referer: baseLink + "/blog/WN333" } });

      // back on the blog page, which lists the review comment
      body.data.should.containEql("Everything is fine");
      const blog = await blogModule.findOne({ name: "WN333" });
      should(blog.reviewCommentEN).eql([{
        text: "Everything is fine",
        timestamp: "2016-05-25T20:00:00.000Z",
        user: "TestUser"
      }]);
    });
    it("should keep a status command typed as comment a comment", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      await client.post(url, { lang: "EN", text: "first review" });
      await client.post(url, { lang: "EN", text: "deleteallreviews" });
      await client.post(url, { lang: "EN", text: "markexported" });

      const blog = await blogModule.findOne({ name: "WN333" });
      should(blog.reviewCommentEN.map(c => c.text)).eql(["first review", "deleteallreviews", "markexported"]);
      should(blog.exportedEN).be.undefined();
    });
    it("[BLOG-06.1] should offer frequent own comments only while the own review is running", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const page = async () => (await client.get(baseLink + "/blog/WN333/overview?left_lang=EN")).data;
      const list = "data-review-suggestions=\"EN\"";
      await userModule.findOne({ OSMUser: "TestUser" }).then((user) => {
        user.langArray = ["EN"];
        return user.save();
      });

      await client.post(url, { lang: "EN", text: "fix <links>" });
      await client.post(url, { lang: "EN", action: "startpersonalreview" });
      should(await page()).not.containEql(list);

      await client.post(url, { lang: "EN", action: "comment", text: "fix <links>" });
      should(await page()).not.containEql(list);

      await client.post(url, { lang: "EN", action: "startpersonalreview" });
      const body = await page();
      should(body).containEql(list);
      should(body).containEql("<option value=\"fix &lt;links&gt;\">fix &lt;links&gt;</option>");
    });
    it("[BLOG-06.E1] should refuse a marker text as comment", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, { lang: "EN", text: "startreview" });

      should(body.status).eql(HttpStatus.BAD_REQUEST);
      const blog = await blogModule.findOne({ name: "WN333" });
      should(blog.reviewCommentEN).be.undefined();
    });
    it("should start a personal review, end it with a comment, or stop it", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const texts = async () => (await blogModule.findOne({ name: "WN333" })).reviewCommentEN.map(c => c.text);

      await client.post(url, { lang: "EN", action: "startpersonalreview" });
      await client.post(url, { lang: "EN", action: "startpersonalreview" });
      should(await texts()).eql(["reviewing..."]);
      await client.post(url, { lang: "EN", action: "comment", text: "looks good" });
      should(await texts()).eql(["looks good"]);

      await client.post(url, { lang: "EN", action: "startpersonalreview" });
      should(await texts()).eql(["looks good", "reviewing..."]);
      await client.post(url, { lang: "EN", action: "stoppersonalreview", text: "typed, then stopped" });
      await client.post(url, { lang: "EN", action: "stoppersonalreview" });
      should(await texts()).eql(["looks good"]);
    });
    it("should keep the button values as plain comments", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      await client.post(url, { lang: "EN", action: "comment", text: "delete" });
      await client.post(url, { lang: "EN", text: "stoppersonalreview" });

      const blog = await blogModule.findOne({ name: "WN333" });
      should(blog.reviewCommentEN.map(c => c.text)).eql(["delete", "stoppersonalreview"]);
    });
    it("should refuse an unknown action", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, { lang: "EN", action: "deleteallreviews", text: "x" });

      should(body.status).eql(HttpStatus.BAD_REQUEST);
      should(body.data).containEql("Unknown action &gt;deleteallreviews&lt;");
      const blog = await blogModule.findOne({ name: "WN333" });
      should(blog.reviewCommentEN).be.undefined();
    });
    it("should deny denied access user",
      testutil.checkPostUrlWithUser({
        url: url,
        form: form,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should deny non existing user",
      testutil.checkPostUrlWithUser({
        url: url,
        form: form,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserNonExisting< has not enough access rights"
      }));
  });
  describe("route POST /blog/:blog_id/editReviewComment/:index", function () {
    const url = baseLink + "/blog/secondblog/editReviewComment/0";
    const form = { lang: "DE", text: "New Comment" };
    it("should edit an existing comment", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, form);

      should(body.data).eql("Found. Redirecting to /osmbc");
      should(body.status).eql(302);
      const blog = await blogModule.findById(2);

      should(blog.reviewCommentDE).eql([{
        text: "New Comment",
        user: "TestUser",
        editstamp: "2016-05-25T20:00:00.000Z"
      }]);
    });
    it("[BLOG-07.E1] should not allow other users to edit comment", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "Hallo", password: "Hallo" });
      const body = await client.post(url, form);

      should(body.status).eql(HttpStatus.FORBIDDEN);
      body.data.should.containEql("is not allowed to change review");
      const blog = await blogModule.findById(2);
      should(blog.reviewCommentDE).eql([{
        text: "first review",
        user: "TestUser"
      }]);
    });
    it("[BLOG-07.E4] should refuse a comment number that does not exist", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(baseLink + "/blog/secondblog/editReviewComment/1", form);


      body.data.should.containEql("There is no review comment with this number.");
      should(body.status).eql(HttpStatus.BAD_REQUEST);
    });
    it("[BLOG-07.E5] should refuse the edit of a page that shows an older text", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, { ...form, old_text: "an older text" });

      should(body.status).eql(HttpStatus.CONFLICT);
      should((await blogModule.findById(2)).reviewCommentDE[0].text).eql("first review");
    });
    it("should deny denied access user",
      testutil.checkPostUrlWithUser({
        url: url,
        form: form,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should deny non existing user",
      testutil.checkPostUrlWithUser({
        url: url,
        form: form,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserNonExisting< has not enough access rights"
      }));
  });
  describe("route GET /blog/:blog_id?tab=Full", function () {
    async function fullView(langArray) {
      await testutil.importData({
        blog: [{ name: "WN335", status: "edit" }],
        article: [{ blog: "WN335", title: "x", markdownDE: "* Text", categoryEN: "Mapping" }]
      });
      const user = await userModule.findOne({ OSMUser: "TestUser" });
      user.langArray = langArray;
      await user.save();
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const page = await client.get(baseLink + "/blog/WN335?tab=Full");
      should(page.status).eql(200);
      return page.data;
    }
    it("should show no second category heading with one language (#1193)", async function () {
      const html = await fullView(["DE"]);
      should(html.match(/>Mapping<\/h2>/g).length).eql(1);
      should(html.includes("undefined</h2>")).be.false();
    });
    it("should show the category heading in both languages", async function () {
      const html = await fullView(["DE", "EN"]);
      should(html.match(/>Mapping<\/h2>/g).length).eql(2);
      should(html.includes("undefined</h2>")).be.false();
    });
  });
  describe("route POST /blog/:blog_id/setStatus", function () {
    const url = baseLink + "/blog/WN333/setStatus";
    async function login() {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 0, validateStatus: () => true });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      return client;
    }
    it("should close the blog and redirect back", async function () {
      const client = await login();
      const response = await client.post(url, { action: "closeBlog" }, { headers: { Referer: baseLink + "/blog/list" } });
      should(response.status).eql(HttpStatus.MOVED_TEMPORARILY);
      should((await blogModule.findOne({ name: "WN333" })).status).eql("closed");
    });
    it("should reopen a closed blog with a reason only", async function () {
      const client = await login();
      await client.post(url, { action: "closeBlog" });
      let response = await client.post(url, { action: "reopenBlog", reason: "" });
      should(response.status).eql(HttpStatus.BAD_REQUEST);
      should((await blogModule.findOne({ name: "WN333" })).status).eql("closed");
      response = await client.post(url, { action: "reopenBlog", reason: "Wrong title" });
      should(response.status).eql(HttpStatus.MOVED_TEMPORARILY);
      const blog = await blogModule.findOne({ name: "WN333" });
      should(blog.status).eql("edit");
      should(blog.statusReason).eql("Wrong title");
    });
    it("should refuse an action that does not fit the status with 409", async function () {
      const client = await login();
      const response = await client.post(url, { action: "restoreBlog" });
      should(response.status).eql(HttpStatus.CONFLICT);
      should((await blogModule.findOne({ name: "WN333" })).status).eql("edit");
    });
    it("should refuse an unknown action with 400", async function () {
      const client = await login();
      const response = await client.post(url, { action: "constructor" });
      should(response.status).eql(HttpStatus.BAD_REQUEST);
    });
    it("should no longer change the status with GET ?setStatus=", async function () {
      const client = await login();
      const response = await client.get(baseLink + "/blog/WN333?setStatus=closed");
      should(response.status).eql(HttpStatus.BAD_REQUEST);
      should((await blogModule.findOne({ name: "WN333" })).status).eql("edit");
    });
    it("should deny denied access user",
      testutil.checkPostUrlWithUser({
        url: url,
        form: { action: "closeBlog" },
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
  });
  describe("route POST /blog/:blog_id/setLangStatus", function () {
    const url = baseLink + "/blog/WN333/setLangStatus";
    const form =  { lang: "DE", action: "startreview" };
    it("should a start a review process", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, form, { headers: { referer: "https://coming_from.somewhere" } });


      should(body.data).eql("OK");
      should(body.status).eql(200);
      const blog = await blogModule.findOne({ name: "WN333" });
      should(blog.reviewCommentDE).eql([{
        text: "startreview",
        timestamp: "2016-05-25T20:00:00.000Z",
        user: "TestUser"
      }]);
    });
    it("should mark as exported", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, { lang: "EN", action: "markexported" }, { headers: { referer: "https://coming_from.somewhere" } });


      should(body.status).eql(200);
      should(body.data).eql("OK");
      const blog = await blogModule.findOne({ name: "WN333" });
      should(blog.exportedEN).eql(true);
    });
    it("should not clear review when starting a review process", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, { lang: "EN", action: "startreview" }, { headers: { referer: "https://coming_from.somewhere" } });

      should(body.status).eql(200);
      should(body.data).eql("OK");
      const blog = await blogModule.findOne({ name: "secondblog" });
      should(blog.reviewCommentDE).eql([{ text: "first review", user: "TestUser" }]);
    });
    it("should  clear review when deleting a review process", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(baseLink + "/blog/secondblog/setLangStatus", { lang: "DE", action: "deleteallreviews" }, { headers: { referer: "https://coming_from.somewhere" } });

      should(body.status).eql(200);
      should(body.data).eql("OK");
      const blog = await blogModule.findOne({ name: "secondblog" });
      should(blog.reviewCommentDE).is.undefined();
    });
    it("should close a language", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, { lang: "DE", action: "closelang" }, { headers: { referrer: baseLink + "/blog/WN333" } });


      should(body.status).eql(200);
      should(body.data).eql("OK");

      const blog = await blogModule.findOne({ name: "WN333" });
      should(blog.closeDE).eql(true);
    });
    it("should refuse to close a language with an article not written (#1137)", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      // the WN333 article has no English text
      const body = await client.post(url, { lang: "EN", action: "closelang" }, { headers: { referrer: baseLink + "/blog/WN333" } });

      should(body.status).eql(409);
      should(body.data).eql("WN333 (EN) can not be closed: 1 article is not written yet. Write a text or \"no translation\", or give it a category.");
      const blog = await blogModule.findOne({ name: "WN333" });
      should(blog.closeEN).be.undefined();
    });
    for (const action of ["startreview", "markexported", "deleteallreviews", "closelang", "editlang"]) {
      for (const lang of ["XX", undefined]) {
        it(`should refuse ${action} for the language ${lang}`, async function () {
          const client = testutil.getWrappedAxiosClient();
          await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
          const before = await blogModule.findOne({ name: "WN333" });
          const body = await client.post(url, { lang: lang, action: action, reason: "a reason" });

          should(body.status).eql(HttpStatus.BAD_REQUEST);
          // a 400 comes as text for the page script
          should(body.data).containEql(`Unknown language >${lang}<`);
          const blog = await blogModule.findOne({ name: "WN333" });
          should(blog).eql(before);
        });
      }
    }
    it("should refuse an unknown action", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, { lang: "DE", action: "startreviewX" });

      should(body.status).eql(HttpStatus.BAD_REQUEST);
      should(body.data).containEql("Unknown action &gt;startreviewX&lt;");
    });
    it("should show the close button blocked while an article is not written", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      await client.post(url, { lang: "EN", action: "startreview" });
      const page = await client.get(baseLink + "/blog/WN333?tab=Review");
      should(page.status).eql(200);
      page.data.should.containEql("Close is blocked:");
      page.data.should.containEql("1 article is not written yet. Write a text or &quot;no translation&quot;, or give it a category.");
    });
    it("should show why Auto Close could not close a reviewed language (#1130)", async function () {
      const originalGetValue = config.getValue;
      config.getValue = function(key, subkey, options) {
        if (key === "Transition") return { enabled: true, AutoLanguageClose: { enabled: true, delayDays: 3 } };
        return originalGetValue.call(config, key, subkey, options);
      };
      try {
        const reviews = [{ user: "A", text: "ok", timestamp: "2016-05-20T10:00:00Z" }, { user: "B", text: "ok", timestamp: "2016-05-20T10:00:00Z" }];
        // due since 2016-05-04, the English text is missing
        await testutil.importData({
          blog: [{ name: "WN334", status: "edit", endDate: "2016-05-01T00:00:00Z", reviewCommentEN: reviews }],
          article: [{ blog: "WN334", title: "x", markdownDE: "Text", categoryEN: "Mapping" }]
        });
        const client = testutil.getWrappedAxiosClient();
        await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
        const page = await client.get(baseLink + "/blog/WN334?tab=Review");
        page.data.should.containEql("Auto Close could not close WN334 (EN):");
        page.data.should.containEql("1 article is not written yet.");

        // not due yet: no banner
        config.getValue = function(key, subkey, options) {
          if (key === "Transition") return { enabled: true, AutoLanguageClose: { enabled: true, delayDays: 30 } };
          return originalGetValue.call(config, key, subkey, options);
        };
        const notDue = await client.get(baseLink + "/blog/WN334?tab=Review");
        notDue.data.should.not.containEql("Auto Close could not close");
      } finally {
        config.getValue = originalGetValue;
      }
    });
    it("should reopen a language for a correction with a reason", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const closed = await blogModule.findOne({ name: "WN333" });
      closed.closeDE = true;
      closed.exportedDE = true;
      await closed.save();

      let body = await client.post(url, { lang: "DE", action: "editlang", reason: " " });
      should(body.status).eql(HttpStatus.BAD_REQUEST);
      should(body.data).eql("Please give a reason");
      should((await blogModule.findOne({ name: "WN333" })).closeDE).be.true();

      body = await client.post(url, { lang: "DE", action: "editlang", reason: "Link in article wrong" }, { headers: { referrer: baseLink + "/blog/WN333" } });
      should(body.status).eql(200);
      should(body.data).eql("OK");

      const blog = await blogModule.findOne({ name: "WN333" });
      should(blog.closeDE).eql(false);
      should(blog.exportedDE).eql(false);
      should(blog.getOpenCorrection("DE").reasons.map((r) => r.text)).eql(["Link in article wrong"]);

      body = await client.post(url, { lang: "DE", action: "addcorrectionreason", reason: "Picture missing" });
      should(body.data).eql("OK");
      should((await blogModule.findOne({ name: "WN333" })).getOpenCorrection("DE").reasons.map((r) => r.text)).eql(["Link in article wrong", "Picture missing"]);

      // status tab: every language, with the correction history
      const page = await client.get(baseLink + "/blog/edit/WN333");
      page.data.should.containEql("DE was reopened for a correction by TestUser");
      page.data.should.containEql("id=\"correctionHistory\"");
      page.data.should.containEql("Picture missing");
    });
    it("should refuse a further reason without an open correction", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, { lang: "DE", action: "addcorrectionreason", reason: "x" });
      should(body.status).eql(HttpStatus.CONFLICT);
      should(body.data).eql("WN333 (DE) has no open correction");
    });
    it("should deny denied access user",
      testutil.checkPostUrlWithUser({
        url: url,
        form: form,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should deny non existing user",
      testutil.checkPostUrlWithUser({
        url: url,
        form: form,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserNonExisting< has not enough access rights"
      }));
  });
  describe("route POST /blog/:blog_id/copy/:lang/:lang", function () {
    const url = baseLink + "/blog/WN333/copy/DE/EN";
    const form =  {};
    it("should call copy", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, form);

      should(body.status).eql(302);
      should(body.data).eql("Found. Redirecting to /osmbc");
    });





    it("should deny denied access user",
      testutil.checkPostUrlWithUser({
        url: url,
        form: form,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should deny non existing user",
      testutil.checkPostUrlWithUser({
        url: url,
        form: form,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserNonExisting< has not enough access rights"
      }));
  });
  describe("route POST /blog/create", function () {
    const url = baseLink + "/blog/create";
    it("[BLOG-16] should create a new blog", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url);
      body.data.should.containEql("<td><a href=\"/blog/WN334\">WN334</a></td>");
    });

    it("should deny denied access user",
      testutil.checkPostUrlWithUser({
        url: url,
        form: {},
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should deny non existing user",
      testutil.checkPostUrlWithUser({
        url: url,
        form: {},
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserNonExisting< has not enough access rights"
      }));
  });
  describe("route GET /blog/list", function () {
    const url = baseLink + "/blog/list";
    it("should get the list", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(url);

      body.data.should.containEql("<td><a href=\"/blog/WN333\">WN333</a></td>");
    });
    it("should deny denied access user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should deny non existing user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserNonExisting< has not enough access rights"
      }));
  });
  describe("route GET /blog/list with pages", function () {
    beforeEach(function(bddone) {
      const blog = [{ name: "Help me", status: "help" }];
      for (let i = 100; i < 220; i++) blog.push({ name: "WN" + i, status: (i < 215) ? "closed" : "edit" });
      const article = [{ blog: "WN214", categoryEN: "Mapping", markdownDE: "Text" }, { blog: "WN214", categoryEN: "Mapping" }];
      testutil.importData({ blog: blog, article: article, user: [{ OSMUser: "TestUser", access: "full" }], clear: true }, bddone);
    });
    async function listPage(query) {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      return (await client.get(baseLink + "/blog/list" + query)).data;
    }
    const shownBlogs = (body) => [...body.matchAll(/<td><a href="[^"]*">([^<]*)<\/a><\/td>/g)].map((m) => m[1]);

    it("[BLOG-15.1] should show the newest 50 blogs of the status and a link to the next page", async function () {
      const body = await listPage("?status=closed");
      should(body).containEql("Page 1 of 3 (115 blogs)");
      const names = shownBlogs(body);
      should(names.length).eql(50);
      should([names[0], names[49]]).eql(["WN214", "WN165"]);
      should(body).containEql('id="nextPage" href="/blog/list?status=closed&amp;page=2"');
      should(body).not.containEql('id="previousPage"');
    });
    it("[BLOG-15.1] should show the rest on the last page, also for a page number that is too high", async function () {
      for (const page of ["3", "99"]) {
        const body = await listPage("?status=closed&page=" + page);
        should(shownBlogs(body)[0]).eql("WN114");
        should(shownBlogs(body).length).eql(15);
        should(body).not.containEql('id="nextPage"');
      }
    });
    it("[BLOG-15.1] should show the first page for an invalid page number, and no paging for a short list", async function () {
      should(await listPage("?page=abc")).containEql("Page 1 of 3 (120 blogs)");
      should(await listPage("?status=edit")).not.containEql("Page 1");
    });
    it("[BLOG-15.2] should show a help blog only when asked for", async function () {
      should(await listPage("?page=3")).not.containEql("Help me");
      should(shownBlogs(await listPage("?status=help"))).eql(["Help me"]);
    });
  });
  describe("route GET /blog/:blog_id", function () {
    const url = baseLink + "/blog/WN333";
    it("should get the blog", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(url);

      body.data.should.containEql('<h1><span class="d-none d-md-block">Weekly </span>WN333<span class="d-none d-md-block"> (edit)</span></h1>');
    });
    it("should deny denied access user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should deny non existing user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserNonExisting< has not enough access rights"
      }));
  });
  describe("Translate Blog", function () {
    const url = baseLink + "/blog/WN444";
    async function login(name) {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5, validateStatus: () => true });
      await client.post(baseLink + "/login", { username: name, password: name });
      return client;
    }
    beforeEach(function (bddone) {
      testutil.importData({
        blog: [{ name: "WN444", status: "edit", closeEN: true }],
        article: [{ blog: "WN444", title: "a", markdownEN: "Text" }],
        user: [{ OSMUser: "TheFive", access: "full", langArray: ["DE", "EN"], translationServices: ["deeplPro", "deepl"] },
          { OSMUser: "TestUser", access: "full", langArray: ["DE", "EN"], translationServices: ["deeplPro"] },
          { OSMUser: "TestUserNonExisting", access: "guest" }],
        clear: true
      }, bddone);
    });
    it("[BLOG-11.E2] should not offer a translation into a closed language", async function () {
      const offer = (await (await login("TheFive")).get(url + "/translations")).data;
      should(offer.sources).eql([{ from: "EN", pairs: [{ from: "EN", to: "DE", count: 1, run: null }] }]);
      should(offer.locked).eql(["EN"]);
    });
    it("[BLOG-11] should offer only services that work for a whole blog", async function () {
      const body = (await (await login("TheFive")).get(url)).data;
      body.should.containEql("Service: deeplPro");
    });
    it("[BLOG-11.E1] should not show the entry to users the config does not name", async function () {
      const body = (await (await login("TestUser")).get(url)).data;
      body.should.containEql("WN444");
      body.should.not.containEql("Translate Blog");
    });
    it("[BLOG-11] [BLOG-11.1] should start the translation and tell state and result afterwards", async function () {
      const client = await login("TheFive");
      should((await client.post(url + "/translate/copy/EN/DE")).status).eql(HttpStatus.ACCEPTED);
      let pair;
      for (let i = 0; i < 50 && pair?.run?.state !== "done"; i++) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        pair = (await client.get(url + "/translations")).data.sources[0].pairs[0];
      }
      should(pair).have.properties({ from: "EN", to: "DE", count: 0 });
      should(pair.run).have.properties({ state: "done", user: "TheFive", service: "copy", translated: 1, failed: 0 });
      new Date(pair.run.finishedAt).getTime().should.be.approximately(Date.now(), 10000);
    });
    it("[BLOG-11.E1] should not tell the state to users the config does not name", async function () {
      const answer = await (await login("TestUser")).get(url + "/translations");
      should(answer.status).eql(HttpStatus.FORBIDDEN);
    });
    it("[BLOG-11.E2] should answer a closed target with a readable text", async function () {
      const answer = await (await login("TheFive")).post(url + "/translate/copy/DE/EN");
      should(answer.status).eql(HttpStatus.CONFLICT);
      should(answer.data).eql("EN can not be edited");
    });
    it("[BLOG-11.E4] should refuse an unknown service", async function () {
      const answer = await (await login("TheFive")).post(url + "/translate/deepl/EN/DE");
      should(answer.status).eql(HttpStatus.BAD_REQUEST);
    });
  });
  describe("route GET /blog/:blog_id/stat", function () {
    const url = baseLink + "/blog/WN333/stat";
    it("should get the blog", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(url);


      body.data.should.containEql("<h1>Blog Statistics for WN333</h1>");
    });
    it("should deny denied access user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should deny non existing user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserNonExisting< has not enough access rights"
      }));
  });
  describe("route GET /blog/:blog_id/preview", function () {
    const url = baseLink + "/blog/WN333/preview";
    it("should deny denied access user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should deny non existing user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserNonExisting< has not enough access rights"
      }));
    it("should throw an error, if blog is not existing", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(baseLink + "/blog/WN999");

      should(body.status).eql(404);
      body.data.should.containEql('<h1 id="errorTitle">Blog &gt;WN999&lt; does not exist</h1>');
    });
    it("should call next if blog exists twice", async function () {
      await blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN333" });
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(baseLink + "/blog/WN333/preview?lang=DE");

      should(body.status).eql(500);
      body.data.should.containEql("Blog &gt;WN333&lt; exists twice, internal id of first: 1");
    });
    it("should give an error for a blog preview with empty articles", async function () {
      await blogModule.createNewBlog({ OSMUser: "test" }, {
        name: "WN334",
        startDate: "2015-12-12T00:00:00",
        endDate: "2015-12-13T00:00:00"
      });

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(baseLink + "/blog/WN334/preview?lang=DE");

      should(body.data).containEql("<p>12.12.2015-13.12.2015</p>\n" +
              "<p> Warning: This export contains empty Articles </p>");
    });
    it("should give an error for a blog preview with empty articles  in markdown", async function () {
      await blogModule.createNewBlog({ OSMUser: "test" }, {
        name: "WN334",
        startDate: "2015-12-12T00:00:00",
        endDate: "2015-12-13T00:00:00"
      });

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(baseLink + "/blog/WN334/preview?lang=DE&renderer=hugo&download=true");

      should(body.data).containEql("12.12.2015-13.12.2015");
      should(body.data).containEql("Warning: This export contains empty Articles");
    });

    it("should call next if blog id not exist", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(baseLink + "/blog/WN999/preview?lang=DE");

      should(body.status).eql(404);
    });
    it("should get a preview in the html format", async function () {
      await testutil.importData("data/views.blog.export.1.json");

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "USER1", password: "USER1" });
      const body = await client.get(baseLink + "/blog/BLOG/preview?lang=DE&download=true");

      const file = path.resolve(config.getDirName(), "test", "data", "views.blog.export.1.html");
      const expectation = fs.readFileSync(file, "UTF8");
      testutil.expectTextFile(body.data, "data", "views.blog.export.1", "html");
    });
    it("should get a header preview", async function () {
      await testutil.importData("data/views.blog.export.1.json");

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "USER1", password: "USER1" });
      const body = await client.get(baseLink + "/blog/BLOG/previewHeader");

      should(body.data).eql("[:de]Wochennotiz OG[:en]weeklyOSM OG[:fr]hebdoOSM OG[:es]semanarioOSM OG[:]");
    });
    it("should get a preview in the markdown format ", async function () {
      await testutil.importData(path.resolve(config.getDirName(), "test", "data", "views.blog.export.1.json"));

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "USER1", password: "USER1" });
      const body = await client.get(baseLink + "/blog/BLOG/preview?lang=DE&renderer=hugo&download=true");

      testutil.expectTextFile(body.data, "data", "views.blog.export.1", "md");
    });

    it("should get a markdown preview when renderer=markdown is provided", async function () {
      await testutil.importData(path.resolve(config.getDirName(), "test", "data", "views.blog.export.1.json"));

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "USER1", password: "USER1" });
      const body = await client.get(baseLink + "/blog/BLOG/preview?lang=DE&renderer=markdown&download=true");

      should(body.data).containEql("## OpenStreetMap Foundation");
      should(body.data).containEql("* Paul Norman veröffentlicht das");
      should(body.data).not.containEql("+++");
    });

    it("should use renderer=html for html export", async function () {
      await testutil.importData("data/views.blog.export.1.json");

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "USER1", password: "USER1" });
      const body = await client.get(baseLink + "/blog/BLOG/preview?lang=DE&renderer=html&download=true");

      testutil.expectTextFile(body.data, "data", "views.blog.export.1", "html");
    });

    it("should return an error for unsupported renderer type", async function () {
      await testutil.importData("data/views.blog.export.1.json");

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "USER1", password: "USER1" });

      const body = await client.get(baseLink + "/blog/BLOG/preview?lang=DE&renderer=pdf", {
        validateStatus: () => true
      });

      should(body.status).eql(500);
      should(body.data).containEql("Unknown renderer type");
    });

    it("should download markdown multi export as zip for lang=ALL", async function () {
      await testutil.importData(path.resolve(config.getDirName(), "test", "data", "views.blog.export.1.json"));

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "USER1", password: "USER1" });
      const body = await client.get(baseLink + "/blog/BLOG/preview?lang=ALL&renderer=hugo&download=true", { responseType: "arraybuffer" });

      should(body.status).eql(200);
      should(body.headers["content-type"]).match(/application\/(zip|octet-stream)/);
      if (body.headers["content-disposition"]) {
        should(body.headers["content-disposition"]).containEql(".zip");
      }

      const zipBuffer = Buffer.from(body.data);
      zipBuffer.subarray(0, 2).toString("binary").should.eql("PK");

      const zipText = zipBuffer.toString("latin1");
      zipText.should.containEql("de/archives/0000.md");
      zipText.should.containEql("en/archives/0000.md");
    });

    it("should download plain markdown multi export as zip for lang=ALL", async function () {
      await testutil.importData(path.resolve(config.getDirName(), "test", "data", "views.blog.export.1.json"));

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "USER1", password: "USER1" });
      const body = await client.get(baseLink + "/blog/BLOG/preview?lang=ALL&renderer=markdown&download=true", { responseType: "arraybuffer" });

      should(body.status).eql(200);
      should(body.headers["content-type"]).match(/application\/(zip|octet-stream)/);

      const zipBuffer = Buffer.from(body.data);
      zipBuffer.subarray(0, 2).toString("binary").should.eql("PK");

      const zipText = zipBuffer.toString("latin1");
      zipText.should.containEql("de-0000.md");
      zipText.should.containEql("en-0000.md");
    });

    it("should support exportProfile=HugoDownload for Hugo export", async function () {
      await testutil.importData(path.resolve(config.getDirName(), "test", "data", "views.blog.export.1.json"));

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "USER1", password: "USER1" });
      const body = await client.get(baseLink + "/blog/BLOG/preview?lang=ALL&exportProfile=HugoDownload&download=true", { responseType: "arraybuffer" });

      should(body.status).eql(200);
      should(body.headers["content-type"]).match(/application\/(zip|octet-stream)/);

      const zipBuffer = Buffer.from(body.data);
      zipBuffer.subarray(0, 2).toString("binary").should.eql("PK");

      const zipText = zipBuffer.toString("latin1");
      zipText.should.containEql("de/archives/0000.md");
    });

    it("should support exportProfile=MarkdownDownload for markdown export", async function () {
      await testutil.importData(path.resolve(config.getDirName(), "test", "data", "views.blog.export.1.json"));

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "USER1", password: "USER1" });
      const body = await client.get(baseLink + "/blog/BLOG/preview?lang=ALL&exportProfile=MarkdownDownload&download=true", { responseType: "arraybuffer" });

      should(body.status).eql(200);
      should(body.headers["content-type"]).match(/application\/(zip|octet-stream)/);

      const zipBuffer = Buffer.from(body.data);
      zipBuffer.subarray(0, 2).toString("binary").should.eql("PK");

      const zipText = zipBuffer.toString("latin1");
      zipText.should.containEql("de-0000.md");
    });

    it("should support exportProfile=OsmbcDownload for inline HTML", async function () {
      await testutil.importData(path.resolve(config.getDirName(), "test", "data", "views.blog.export.1.json"));

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "USER1", password: "USER1" });
      const body = await client.get(baseLink + "/blog/BLOG/preview?lang=DE&exportProfile=OsmbcDownload&download=true");

      testutil.expectTextFile(body.data, "data", "views.blog.export.1", "html");
    });

    it("should return an error for unknown exportProfile", async function () {
      await testutil.importData("data/views.blog.export.1.json");

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "USER1", password: "USER1" });

      const body = await client.get(baseLink + "/blog/BLOG/preview?lang=DE&exportProfile=UnknownProfile", {
        validateStatus: () => true
      });

      should(body.status).eql(500);
      should(body.data).containEql("Unknown export profile");
    });
  });


  describe("route GET /blog/:blog_id/:tab", function () {
    const url = baseLink + "/blog/WN333/full";
    it("should get full tab", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 5 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(url);

      body.data.should.containEql('<h1><span class="d-none d-md-block">Weekly </span>WN333<span class="d-none d-md-block"> (edit)</span></h1>');
    });

    it("should deny denied access user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should deny non existing user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserNonExisting< has not enough access rights"
      }));
  });
});


