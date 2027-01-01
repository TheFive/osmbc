



import _debug from "debug";
import async from "async";
import should from "should";
import nock from "nock";
import sinon from "sinon";


import testutil from "./testutil.js";
import mockdate from "mockdate";

import articleModule from "../model/article.js";
import configModule from "../model/config.js";
import logModule from "../model/logModule.js";
import blogModule from "../model/blog.js";
import messageCenter from "../notification/messageCenter.js";
import pgMap from "../model/pgMap.js";
import db from "../model/db.js";
const debug = _debug("OSMBC:test:article.test");


// set Test Standard to ignore prototypes for should
should.config.checkProtoEql = false;









describe("model/article", function() {
  const testUser = { OSMUser: "user" };
  before(function (bddone) {
    // nock all slack messages
    nock("https://missingmattermost.example.com/")
      .post(/\/services\/.*/)
      .times(999)
      .reply(200, "ok");
    messageCenter.initialise();

    testutil.clearDB(bddone);
  });
  after(function (bddone) {
    nock.cleanAll();
    bddone();
  });
  describe("Article Constructor", function() {
    it("should create an Article object", function(bddone) {
      const article = articleModule.create({ oid: "Test" });
      should(article.oid).eql("Test");
      should(typeof (article)).eql("object");
      should(article instanceof articleModule.Class).be.True();
      return bddone();
    });
  });
  describe("getCommentMention", function() {
    /* eslint-disable mocha/no-synchronous-tests */
    function createArticleWithComment(comment1, comment2) {
      const article = articleModule.create({ markdown: "test" });
      article.commentList = [];
      article.commentList.push({ user: "User", timestamp: new Date(), text: comment1 });
      if (comment2) article.commentList.push({ user: "User", timestamp: new Date(), text: comment2 });
      return article;
    }
    it("should select language in correct case", function() {
      const a = createArticleWithComment("@DE should to something", "Comment for @ES");
      should(a.getCommentMention("User", "DE")).eql("language");
      should(a.getCommentMention("User", "ES")).eql("language");
      should(a.getCommentMention("User", "AT", "ES")).eql("language");
      should(a.getCommentMention("User", "AT", "DE")).eql("language");
    });
    it("should select language in different case", function() {
      const a = createArticleWithComment("should to something @de", "Comment for @es or What");
      should(a.getCommentMention("User", "DE")).eql("language");
      should(a.getCommentMention("User", "ES")).eql("language");
      should(a.getCommentMention("User", "AT", "ES")).eql("language");
      should(a.getCommentMention("User", "AT", "DE")).eql("language");
    });
    it("should select user in different case", function() {
      const a = createArticleWithComment("should to something @user", "Comment for @es or What");
      should(a.getCommentMention("User", "DE")).eql("user");
      should(a.getCommentMention("User", "ES")).eql("user");
      should(a.getCommentMention("User", "AT", "ES")).eql("user");
      should(a.getCommentMention("User", "AT", "DE")).eql("user");
    });
    it("should not select language if its part of user name", function() {
      const a = createArticleWithComment("should to something @escadoni", "Test more");
      should(a.getCommentMention("escadoni", "ES")).eql("user");
      should(a.getCommentMention("User", "ES")).eql("other");
    });

    it("should not select language if a mixed case user name starts with it (#986)", function() {
      const a = createArticleWithComment("@derFred please check");
      should(a.getCommentMention("Other", "DE")).eql("other");
      should(a.isMentioned("DE")).be.false();
      should(a.isMentioned("derFred")).be.true();
    });
    it("should match user names with regex characters literally", function() {
      const a = createArticleWithComment("ping @a.b(c please");
      should(a.isMentioned("a.b(c")).be.true();
      should(a.isMentioned("axb(c")).be.false();
    });
    it("should select user with space", function() {
      const a = createArticleWithComment("should to something @user name", "Test more");
      should(a.getCommentMention("user name", "ES")).eql("user");
    });
    it("should not select language if user is at the end", function() {
      const a = createArticleWithComment("should to something @user");
      should(a.getCommentMention("user", "DE")).eql("user");
    });
    it("should select all", function() {
      const a = createArticleWithComment("should to something @all");
      should(a.getCommentMention("user", "DE")).eql("language");
    });
    /* eslint-enable mocha/no-synchronous-tests */
  });
  describe("createNewArticle", function() {
    it("should createNewArticle with prototype", function(bddone) {
      articleModule.createNewArticle({ blog: "test", markdownDE: "**" }, function (err, result) {
        should.not.exist(err);
        const id = result.id;
        testutil.getJsonWithId("article", id, function(err, result) {
          should.not.exist(err);
          should(result.blog).equal("test");
          should(result.markdownDE).equal("**");
          bddone();
        });
      });
    });
    it("should createNewArticle without prototype", function(bddone) {
      articleModule.createNewArticle(function (err, result) {
        should.not.exist(err);
        const id = result.id;
        testutil.getJsonWithId("article", id, function(err) {
          should.not.exist(err);
          bddone();
        });
      });
    });
    it("should create no New Article with ID", function(bddone) {
      articleModule.createNewArticle({ id: 2, blog: "test", markdownDE: "**" }, function (err) {
        bddone();
        should.exist(err);
        should(err.message).eql("adfadf");
      });
    });
  });
  describe("save", function() {
    it("should do save with a Promise", async function () {
      // Generate an article for test
      const newArticle = await articleModule.createNewArticle({ markdownDE: "markdown", blog: "TEST" });
      const id = newArticle.id;

      // get a second copy of the article (use Database for Copy)
      const alternativeArticle = await articleModule.findById(id);

      newArticle.blog = "TESTNEW";
      await newArticle.save();
      alternativeArticle.blog = "TESTALTERNATIVE";
      try {
        await alternativeArticle.save();
      } catch (err) {
        should(err).eql(new Error("Version Number Differs"));
      }
    });
    it("should report a conflict, if version number differs", function (bddone) {
      // Generate an article for test
      let newArticle;
      articleModule.createNewArticle({ markdownDE: "markdown", blog: "TEST" }, function(err, result) {
        should.not.exist(err);
        newArticle = result;
        const id = result.id;

        // get a second copy of the article (use Database for Copy)
        articleModule.findById(id, function(err, result) {
          should.not.exist(err);
          const alternativeArticle = result;
          newArticle.blog = "TESTNEW";


          newArticle.save(function(err) {
            should.not.exist(err);
            alternativeArticle.blog = "TESTALTERNATIVE";

            alternativeArticle.save(function(err) {
              // debug(err);
              should.exist(err);
              should(err).eql(Error("Version Number Differs"));
              bddone();
            });
          });
        });
      });
    });
    it("should keep the intern reference to a blog (_blog)", function (bddone) {
      // Generate an article for test
      articleModule.createNewArticle({ markdownDE: "markdown", blog: "TEST" }, function(err, result) {
        should.not.exist(err);
        const id = result.id;

        // get a second copy of the article (use Database for Copy)
        articleModule.findById(id, function(err, result) {
          should.not.exist(err);
          result.blog = "TESTNEW";
          result._blog = { name: "TESTNEW" };
          result._derivedInfo = 42;


          result.save(function(err) {
            should.not.exist(err);
            should(result).eql({
              id: id,
              markdownDE: "markdown",
              blog: "TESTNEW",
              version: 2,
              _blog: { name: "TESTNEW" }
            });
            bddone();
          });
        });
      });
    });
  });
  describe("setNoTranslationForEmpty", function() {
    const user = { OSMUser: "test", langArray: ["DE"] };
    let article;
    beforeEach(async function () {
      await testutil.clearDB();
      article = await articleModule.createNewArticle({ blog: "TEST", markdownDE: "", markdownEN: "text", markdownES: "   " });
    });
    it("[ART-07] should set every empty language, keep texts, whatever the user's main language", function (bddone) {
      article.setNoTranslationForEmpty(user, ["DE", "EN", "ES", "FR"], function (err) {
        should.not.exist(err);
        articleModule.findById(article.id, function (err, result) {
          should.not.exist(err);
          should(result.markdownDE).eql("no translation");
          should(result.markdownEN).eql("text");
          should(result.markdownES).eql("no translation");
          should(result.markdownFR).eql("no translation");
          bddone();
        });
      });
    });
    it("[ART-07.E5] should keep a text written after the page was opened", function (bddone) {
      article.setAndSave({ OSMUser: "other" }, { version: article.version, markdownFR: "new text" }, function (err) {
        should.not.exist(err);
        articleModule.findById(article.id, function (err, fresh) {
          should.not.exist(err);
          fresh.setNoTranslationForEmpty(user, ["FR"], function (err) {
            should.not.exist(err);
            articleModule.findById(article.id, function (err, result) {
              should.not.exist(err);
              should(result.markdownFR).eql("new text");
              bddone();
            });
          });
        });
      });
    });
    it("[ART-07.E6] should answer 400 for an unknown language", function (bddone) {
      article.setNoTranslationForEmpty(user, ["EN", "XX"], function (err) {
        should(err.status).eql(400);
        should(err.message).eql("Unknown language >XX<");
        bddone();
      });
    });
    it("[ART-07.E6] should answer 400 when the languages are not a list", function (bddone) {
      article.setNoTranslationForEmpty(user, { EN: true }, function (err) {
        should(err.status).eql(400);
        bddone();
      });
    });
    it("[ART-07.E8] should answer 400 and save nothing when no language has a text", async function () {
      const empty = await articleModule.createNewArticle({ blog: "TEST", markdownDE: " ", markdownEN: "no translation" });
      const error = await new Promise((resolve) => empty.setNoTranslationForEmpty(user, ["DE", "EN", "ES"], resolve));
      should(error.status).eql(400);
      should(error.message).startWith("No language has a text yet.");
      const result = await articleModule.findById(empty.id);
      should(result.version).eql(empty.version);
      should(result.markdownDE).eql(" ");
      should(result.markdownES).be.undefined();
    });
  });
  describe("setAndSave", function() {
    beforeEach(function (bddone) {
      // the blogs the articles below move to; the tests count the history
      // entries of the article only, so the blogs' entries are dropped
      async.series([
        (cb) => testutil.importData({ clear: true, blog: ["Reference", "TESTNEW", "TESTALTERNATIVE"].map((name) => ({ name: name, status: "edit" })) }, cb),
        (cb) => db.query("delete from changes;", cb),
        (cb) => db.query("ALTER SEQUENCE changes_id_seq RESTART WITH 1;", cb)
      ], (err) => bddone(err));
    });
    it("should set only the one Value in the database", function (bddone) {
      let newArticle;
      articleModule.createNewArticle({ markdownDE: "markdown", blog: "TEST" }, function(err, result) {
        should.not.exist(err);
        newArticle = result;
        const id = result.id;
        newArticle.markdownDE = "This Value will not be logged";
        newArticle.setAndSave(testUser, { version: 1, blog: "Reference", collection: "text", categoryEN: "Imports" }, function(err) {
          should.not.exist(err);
          testutil.getJsonWithId("article", id, function(err, result) {
            should.not.exist(err);
            delete result._meta;
            should(result).eql({ id: id, markdownDE: "This Value will not be logged", blog: "Reference", collection: "text", categoryEN: "Imports", version: 2 });
            logModule.find({}, { column: "property" }, function (err, result) {
              should.not.exist(err);
              should.exist(result);
              should(result.length).equal(3);
              const r0id = result[0].id;
              const r1id = result[1].id;
              const r2id = result[2].id;
              // var r3id = result[3].id;
              const t0 = result[0].timestamp;
              const t1 = result[1].timestamp;
              const t2 = result[2].timestamp;
              // var t3 = result[3].timestamp;
              const now = new Date();
              const t0diff = ((new Date(t0)).getTime() - now.getTime());
              const t1diff = ((new Date(t1)).getTime() - now.getTime());
              const t2diff = ((new Date(t2)).getTime() - now.getTime());
              //   var t3diff = ((new Date(t3)).getTime()-now.getTime());

              // The Value for comparison should be small, but not to small
              // for the test machine.
              should(t0diff).be.below(10);
              should(t1diff).be.below(10);
              should(t2diff).be.below(10);
              //  should(t3diff).be.below(10);
              should(result[0]).eql({ id: r0id, timestamp: t0, blog: "Reference", oid: id, user: "user", table: "article", property: "blog", from: "TEST", to: "Reference" });
              should(result[1]).eql({ id: r1id, timestamp: t1, blog: "Reference", oid: id, user: "user", table: "article", property: "categoryEN", to: "Imports" });
              should(result[2]).eql({ id: r2id, timestamp: t2, blog: "Reference", oid: id, user: "user", table: "article", property: "collection", to: "text" });
              //   should(result[3]).eql({id:r3id,timestamp:t3,oid:id,user:"user",table:"article",property:"collection",to:"text"});
              bddone();
            });
          });
        });
      });
    });
    it("should trim markdown Values", function (bddone) {
      let newArticle;
      articleModule.createNewArticle({ markdownDE: "markdown" }, function(err, result) {
        should.not.exist(err);
        newArticle = result;
        const id = result.id;
        newArticle.setAndSave(testUser, { version: "1", markdownDE: "  to be trimmed " }, function(err) {
          should.not.exist(err);
          testutil.getJsonWithId("article", id, function(err, result) {
            should.not.exist(err);
            delete result._meta;
            should(result).eql({ id: id, markdownDE: "to be trimmed", version: 2 });
            bddone();
          });
        });
      });
    });
    it("should ignore unchanged Values", function (bddone) {
      let newArticle;
      articleModule.createNewArticle({ markdownDE: "markdown", blog: "TEST" }, function(err, result) {
        should.not.exist(err);
        newArticle = result;
        const id = result.id;
        let empty;
        const changeValues = {};
        changeValues.markdownDE = newArticle.markdownDE;
        changeValues.blog = empty;
        changeValues.version = "1";
        newArticle.setAndSave(testUser, changeValues, function(err) {
          should.not.exist(err);
          testutil.getJsonWithId("article", id, function(err, result) {
            should.not.exist(err);
            delete result._meta;
            should(result).eql({ id: id, markdownDE: "markdown", blog: "TEST", version: 2 });
            logModule.find({}, { column: "property" }, function (err, result) {
              should.not.exist(err);
              should.exist(result);
              should(result.length).equal(0);
              bddone();
            });
          });
        });
      });
    });
    it("should delete markdown with spaces", function (bddone) {
      let newArticle;
      articleModule.createNewArticle({ markdownDE: "markdown", blog: "TEST" }, function(err, result) {
        should.not.exist(err);
        newArticle = result;
        const id = result.id;
        let empty;
        const changeValues = {};
        changeValues.markdownDE = " ";
        changeValues.blog = empty;
        changeValues.version = "1";
        newArticle.setAndSave(testUser, changeValues, function(err) {
          should.not.exist(err);
          testutil.getJsonWithId("article", id, function(err, result) {
            should.not.exist(err);
            delete result._meta;
            should(result).eql({ id: id, markdownDE: "", blog: "TEST", version: 2 });
            logModule.find({}, { column: "property" }, function (err, result) {
              should.not.exist(err);
              should.exist(result);
              should(result.length).equal(1);
              bddone();
            });
          });
        });
      });
    });
    it("should report a conflict, if version number differs", function (bddone) {
      // Generate an article for test
      let newArticle;
      debug("Create a new Article");
      articleModule.createNewArticle({ markdownDE: "markdown", blog: "TEST" }, function testSetAndSaveCreateNewArticleCB(err, result) {
        should.not.exist(err);
        newArticle = result;
        const id = result.id;

        // get a second copy of the article (use Database for Copy)
        debug("Search for article to have two versions of it");
        articleModule.findById(id, function testSetAndSaveFindByIDCB(err, result) {
          should.not.exist(err);
          const alternativeArticle = result;

          newArticle.setAndSave({ OSMUser: "TEST" }, { version: "1", blog: "TESTNEW" }, function(err) {
            should.not.exist(err);
            alternativeArticle.setAndSave({ OSMUser: "TEST" }, { version: "1", blog: "TESTALTERNATIVE" }, function(err) {
              // debug(err);
              // should.exist(err);
              should(err).eql(Error("Version Number Differs"));
              // wait a little bit before
              // as logging looks not to be synchronous.
              setTimeout(function() {
                logModule.find({}, function(err, result) {
                  should.not.exist(err);
                  should(result.length).equal(2);
                  articleModule.findById(id, function(err, result) {
                    should.not.exist(err);
                    should(result.blog).equal("TESTNEW");
                    bddone();
                  });
                });
              }, 500);
            });
          });
        });
      });
    });
    it("should report a conflict, no version or olddata is given", function (bddone) {
      // Generate an article for test
      let newArticle;
      debug("Create a new Article");
      articleModule.createNewArticle({ markdownDE: "markdown", blog: "TEST" }, function testSetAndSaveCreateNewArticleCB(err, result) {
        should.not.exist(err);
        newArticle = result;
        newArticle.setAndSave({ OSMUser: "test" }, { markdownDE: "Hallo" }, function(err) {
          should(err.message).eql("No Version and no History Value for <markdownDE> given");
          bddone();
        });
      });
    });
    it("should set a Value with comparing history Value", function (bddone) {
      // Generate an article for test
      let newArticle;
      debug("Create a new Article");
      articleModule.createNewArticle({ markdownDE: "markdown", blog: "TEST" }, function testSetAndSaveCreateNewArticleCB(err, result) {
        should.not.exist(err);
        newArticle = result;
        newArticle.setAndSave({ OSMUser: "test" }, { markdownDE: "Hallo", old: { markdownDE: "markdown" } }, function(err) {
          should.not.exist(err);
          articleModule.findById(newArticle.id, function(err, result) {
            should.not.exist(err);
            should(result).eql({ _blog: null, markdownDE: "Hallo", version: 2, blog: "TEST", id: newArticle.id });
            bddone();
          });
        });
      });
    });
    it("should set a Value with comparing history Value ignoring \r\n \n differences", function (bddone) {
      // Generate an article for test
      let newArticle;
      debug("Create a new Article");
      articleModule.createNewArticle({ markdownDE: "markdown\n", blog: "TEST" }, function testSetAndSaveCreateNewArticleCB(err, result) {
        should.not.exist(err);
        newArticle = result;
        newArticle.setAndSave({ OSMUser: "test" }, { markdownDE: "Hallo", old: { markdownDE: "markdown\r\n" } }, function(err) {
          should.not.exist(err);
          articleModule.findById(newArticle.id, function(err, result) {
            should.not.exist(err);
            should(result).eql({ _blog: null, markdownDE: "Hallo", version: 2, blog: "TEST", id: newArticle.id });
            bddone();
          });
        });
      });
    });
    it("should report error when old value wrong", function (bddone) {
      // Generate an article for test
      let newArticle;
      articleModule.createNewArticle({ markdownDE: "markdown", blog: "TEST" }, function testSetAndSaveCreateNewArticleCB(err, result) {
        should.not.exist(err);
        newArticle = result;
        articleModule.findById(newArticle.id, function(err, result) {
          should.not.exist(err);
          result.setAndSave({ OSMUser: "test" }, { markdownDE: "test", version: 1 }, function (err) {
            should.not.exist(err);
            articleModule.findById(newArticle.id, function(err, result) {
              should.not.exist(err);
              result.setAndSave({ OSMUser: "test" }, { markdownDE: "Hallo", old: { markdownDE: "markdown" } }, function(err) {
                should(err.message).eql("Field markdownDE already changed in DB");
                bddone();
              });
            });
          });
        });
      });
    });
    it("should report error when blog is closed", function (bddone) {
      // Generate an article for test
      let newArticle;
      async.auto({
        blog: blogModule.createNewBlog.bind(null, { OSMUser: "TheFive" }, { name: "TEST", exportedEN: true }),
        article: articleModule.createNewArticle.bind(null, { markdownDE: "markdown", blog: "TEST" })

      },
      function testSetAndSaveCreateNewArticleCB(err, result) {
        should.not.exist(err);
        newArticle = result.article;
        articleModule.findById(newArticle.id, function(err, result) {
          should.not.exist(err);
          result.setAndSave({ OSMUser: "test" }, { markdownEN: "test", version: 1 }, function (err) {
            should.exist(err);
            should(err.message).eql("markdownEN can not be edited. Blog is already exported.");
            bddone();
          });
        });
      });
    });
    it("should not report error when blog is closed, but markdown is undefined", function (bddone) {
      // Generate an article for test
      let newArticle;
      async.auto({
        blog: blogModule.createNewBlog.bind(null, { OSMUser: "TheFive" }, { name: "TEST", exportedEN: true }),
        article: articleModule.createNewArticle.bind(null, { markdownDE: "markdown", blog: "TEST" })

      },
      function testSetAndSaveCreateNewArticleCB(err, result) {
        should.not.exist(err);
        newArticle = result.article;
        articleModule.findById(newArticle.id, function(err, result) {
          should.not.exist(err);
          let b;
          result.setAndSave({ OSMUser: "test" }, { markdownEN: b, markdownDE: "hallo", version: 1 }, function (err) {
            should.not.exist(err);
            bddone();
          });
        });
      });
    });
    it("should set comment to solved if article is unpublished", function (bddone) {
      // Generate an article for test
      let newArticle;
      articleModule.createNewArticle({ markdownDE: "markdown", blog: "TEST" }, function testSetAndSaveCreateNewArticleCB(err, result) {
        should.not.exist(err);
        newArticle = result;
        articleModule.findById(newArticle.id, function(err, result) {
          should.not.exist(err);
          result.setAndSave({ OSMUser: "test" }, { categoryEN: "--unpublished--", unpublishReason: "duplicate", version: 1 }, function (err) {
            should.not.exist(err);
            articleModule.findById(newArticle.id, function(err, result) {
              should.not.exist(err);
              should(result.commentStatus).eql("solved");
              should(result.commentList[0].text).eql("#solved because set to --unpublished--.\n\nReason: duplicate");
              bddone();
            });
          });
        });
      });
    });
    it("should fail if something is set to unpublished without reason", function (bddone) {
      // Generate an article for test
      let newArticle;
      articleModule.createNewArticle({ markdownDE: "markdown", blog: "TEST" }, function testSetAndSaveCreateNewArticleCB(err, result) {
        should.not.exist(err);
        newArticle = result;
        articleModule.findById(newArticle.id, function(err, result) {
          should.not.exist(err);
          result.setAndSave({ OSMUser: "test" }, { categoryEN: "--unpublished--", version: 1 }, function (err) {
            should.exist(err);
            should(err.message).eql("Missing reason for unpublishing article.");
            bddone();
          });
        });
      });
    });
  });
  describe("setAndSave with a comment (#914)", function() {
    const user = { OSMUser: "commenter" };
    function setAndSave(article, data) {
      return new Promise((resolve) => article.setAndSave(user, data, (err) => resolve(err)));
    }
    function load(id) {
      return new Promise((resolve, reject) => articleModule.findById(id, (err, a) => err ? reject(err) : resolve(a)));
    }
    async function newArticle(blog, props) {
      await new Promise((resolve, reject) => testutil.importData({ initialise: true, blog: [blog] }, (err) => err ? reject(err) : resolve()));
      return new Promise((resolve, reject) => articleModule.createNewArticle(Object.assign({ blog: blog.name, markdownDE: "text" }, props), (err, a) => err ? reject(err) : resolve(a)));
    }

    it("should store the comment and the changes with one save", async function () {
      const created = await newArticle({ name: "WN1" });
      const article = await load(created.id);
      should.not.exist(await setAndSave(article, { title: "new title", addComment: "please check", version: article.version }));
      const stored = await load(created.id);
      should(stored.title).eql("new title");
      should(stored.version).eql(created.version + 1);
      should(stored.commentList).have.length(1);
      should(stored.commentList[0]).have.properties({ user: "commenter", text: "please check" });
      should(stored.commentRead).eql({ commenter: 0 });
      should(stored.commentStatus).eql("open");
    });
    it("should store a comment without other changes", async function () {
      const created = await newArticle({ name: "WN1" });
      const article = await load(created.id);
      should.not.exist(await setAndSave(article, { addComment: "only a comment", old: {} }));
      should((await load(created.id)).commentList).have.length(1);
    });
    it("should store no comment when the unpublish reason is missing", async function () {
      const created = await newArticle({ name: "WN1" });
      const article = await load(created.id);
      const err = await setAndSave(article, { categoryEN: "--unpublished--", addComment: "lost?", version: article.version });
      should(err.message).eql("Missing reason for unpublishing article.");
      const stored = await load(created.id);
      should.not.exist(stored.commentList);
      should(stored.version).eql(created.version);
    });
    it("should store no comment on a version conflict", async function () {
      const created = await newArticle({ name: "WN1" });
      const article = await load(created.id);
      const err = await setAndSave(article, { title: "x", addComment: "lost?", version: article.version + 1 });
      should(err.message).eql("Version Number Differs");
      should.not.exist((await load(created.id)).commentList);
    });
    it("should store no unpublish comment when the change is not allowed", async function () {
      const created = await newArticle({ name: "WN1", exportedEN: true }, { categoryEN: "Mapping" });
      const article = await load(created.id);
      const err = await setAndSave(article, { categoryEN: "--unpublished--", unpublishReason: "old", version: article.version });
      should(err.message).eql("categoryEN can not be edited. Blog is already exported.");
      should.not.exist((await load(created.id)).commentList);
    });
    it("should store the own comment before the unpublish comment", async function () {
      const created = await newArticle({ name: "WN1" });
      const article = await load(created.id);
      should.not.exist(await setAndSave(article, { categoryEN: "--unpublished--", unpublishReason: "duplicate", addComment: "same as the other one", version: article.version }));
      const stored = await load(created.id);
      should(stored.commentList.map((c) => c.text)).eql(["same as the other one", "#solved because set to --unpublished--.\n\nReason: duplicate"]);
      should(stored.commentStatus).eql("solved");
      should(stored.version).eql(created.version + 1);
    });
  });
  describe("setAndSave into a blog with closed languages (#1133)", function() {
    beforeEach(function (bddone) {
      testutil.importData({
        clear: true,
        blog: [{ name: "WN1", status: "edit", closeEN: true, exportedFR: true },
          { name: "WN2", status: "edit" }]
      }, bddone);
    });
    function reload(id, cb) {
      testutil.getJsonWithId("article", id, cb);
    }
    it("should set no translation for closed and exported languages of a new article", function (bddone) {
      articleModule.createNewArticle(function(err, article) {
        should.not.exist(err);
        article.setAndSave(testUser, { version: article.version, blog: "WN1", title: "new", markdownDE: "Text" }, function(err) {
          should.not.exist(err);
          reload(article.id, function(err, result) {
            should.not.exist(err);
            should(result.markdownDE).eql("Text");
            should(result.markdownEN).eql("no translation");
            should(result.markdownFR).eql("no translation");
            should(result.markdownES).be.undefined();
            bddone();
          });
        });
      });
    });
    it("should keep a text written in a closed language", function (bddone) {
      articleModule.createNewArticle(function(err, article) {
        should.not.exist(err);
        article.setAndSave(testUser, { version: article.version, blog: "WN1", markdownEN: "English" }, function(err) {
          should.not.exist(err);
          reload(article.id, function(err, result) {
            should.not.exist(err);
            should(result.markdownEN).eql("English");
            should(result.markdownFR).eql("no translation");
            bddone();
          });
        });
      });
    });
    it("should set no translation when an article is moved into the blog", function (bddone) {
      articleModule.createNewArticle({ blog: "WN2", markdownDE: "Text", markdownEN: "  " }, function(err, article) {
        should.not.exist(err);
        article.setAndSave(testUser, { version: article.version, blog: "WN1" }, function(err) {
          should.not.exist(err);
          reload(article.id, function(err, result) {
            should.not.exist(err);
            should(result.blog).eql("WN1");
            should(result.markdownEN).eql("no translation");
            should(result.markdownFR).eql("no translation");
            should(result.markdownES).be.undefined();
            logModule.find({ oid: article.id, property: "markdownEN" }, function(err, logs) {
              should.not.exist(err);
              should(logs.length).eql(1);
              should(logs[0].to).eql("no translation");
              should(logs[0].user).eql("user");
              bddone();
            });
          });
        });
      });
    });
    it("should change nothing for a blog without closed languages", function (bddone) {
      articleModule.createNewArticle(function(err, article) {
        should.not.exist(err);
        article.setAndSave(testUser, { version: article.version, blog: "WN2", title: "new" }, function(err) {
          should.not.exist(err);
          reload(article.id, function(err, result) {
            should.not.exist(err);
            should(result.markdownEN).be.undefined();
            should(result.markdownFR).be.undefined();
            bddone();
          });
        });
      });
    });
  });
  // The article page offers blog, category, position and unpublish reason
  // as choices; a hand-made request with another value is refused in the
  // model too. Blog sync (setAndSaveFromSync) copies values of another
  // instance and is not checked.
  describe("choices the page offers", function() {
    const editor = { OSMUser: "Editor", access: "full" };
    const save = (article, data, method = "setAndSave") => new Promise((resolve) => article[method](editor, Object.assign({ version: article.version }, data), (err) => resolve(err || null)));
    beforeEach(async function() {
      await testutil.importData({
        clear: true,
        blog: [{ name: "WN1", status: "open" }, { name: "WN2", status: "edit" }, { name: "WN3", status: "closed" },
          { name: "WN4", status: "trash" }, { name: "WNexported", status: "edit", exportedEN: true }],
        article: [
          { id: 1, blog: "WN1", categoryEN: "Mapping", title: "to change", predecessorId: "2" },
          { id: 2, blog: "WN1", categoryEN: "Mapping", title: "other article in WN1" },
          { id: 3, blog: "WN2", categoryEN: "Mapping", title: "article in WN2" },
          { id: 4, blog: "WNexported", categoryEN: "Mapping", title: "exported", markdownEN: "text" },
          { id: 5, blog: "WN1", categoryEN: "Old Category", title: "category from an older list" },
          { id: 6, blog: "WN1", categoryEN: "Mapping", title: "third article in WN1" }
        ]
      });
    });
    const refused = [
      { id: "ART-05.E8", change: { blog: "WN3" }, status: 409, message: "Blog WN3 is closed, articles can not be moved there." },
      { id: "ART-05.E8", change: { blog: "WN4" }, status: 409, message: "Blog WN4 is trash, articles can not be moved there." },
      { id: "ART-05.E8", change: { blog: "NoSuchBlog" }, status: 400, message: "Unknown blog >NoSuchBlog<." },
      { id: "ART-05.E8", change: { blog: "Guest" }, status: 409, message: "Articles can not be moved into the guest submissions." },
      { id: "ART-05.E9", change: { categoryEN: "Invented" }, status: 400, message: "Unknown category >Invented<." },
      { id: "ART-05.E10", change: { predecessorId: "999" }, status: 400, message: "Unknown predecessor >999<." },
      { id: "ART-05.E10", change: { predecessorId: "abc" }, status: 400, message: "Unknown predecessor >abc<." },
      { id: "ART-05.E10", change: { predecessorId: "3" }, status: 400, message: "Unknown predecessor >3<." },
      { id: "ART-05.E10", change: { predecessorId: "1" }, status: 400, message: "Unknown predecessor >1<." },
      { id: "ART-06.E6", change: { unpublishReason: "invented" }, status: 400, message: "Unknown reason >invented<." },
      { id: "ART-02.E12", change: { markdownXX: "text" }, status: 400, message: "Unknown language >XX<" }
    ];
    for (const c of refused) {
      it(`[${c.id}] should refuse ${JSON.stringify(c.change)} with ${c.status}`, async function() {
        const article = await articleModule.findById(1);
        should(await save(article, c.change)).have.properties({ status: c.status, message: c.message });
        should(await articleModule.findById(1)).have.properties({ blog: "WN1", categoryEN: "Mapping", version: article.version });
      });
    }
    const accepted = [
      { change: { blog: "WN2" } }, { change: { blog: "Future" } }, { change: { blog: "TBC" } },
      { change: { categoryEN: "Community" } }, { change: { categoryEN: "--unpublished--", unpublishReason: "old" } },
      { change: { predecessorId: "0" } }, { change: { predecessorId: "6" } }, { change: { predecessorId: "" } }
    ];
    for (const c of accepted) {
      it(`[ART-05] should save ${JSON.stringify(c.change)}`, async function() {
        const article = await articleModule.findById(1);
        should(await save(article, c.change)).be.null();
        should(await articleModule.findById(1)).have.properties(c.change);
      });
    }
    it("[ART-05.E9] should keep a category no longer in the list when another field changes", async function() {
      const article = await articleModule.findById(5);
      should(await save(article, { title: "new title", categoryEN: "Old Category" })).be.null();
      should(await articleModule.findById(5)).have.properties({ title: "new title", categoryEN: "Old Category" });
    });
    it("[R-LOCK.11] should refuse a new unpublish reason when the main fields are locked", async function() {
      const article = await articleModule.findById(4);
      should(await save(article, { unpublishReason: "old" })).have.properties({ status: 409 });
    });
    it("should let the blog sync write values of another instance", async function() {
      const article = await articleModule.findById(1);
      should(await save(article, { categoryEN: "Category of another instance", unpublishReason: "superseded by rebuild" }, "setAndSaveFromSync")).be.null();
    });
    it("[ART-02.E12] should refuse an unknown language for the blog sync too", async function() {
      const article = await articleModule.findById(1);
      should(await save(article, { markdownXX: "text" }, "setAndSaveFromSync")).have.properties({ status: 400 });
    });
    it("[ART-02.E12] should refuse an unknown language in reviewChanges", async function() {
      const article = await articleModule.findById(1);
      const err = await new Promise((resolve) => article.reviewChanges(editor, { markdownXX: "" }, (err) => resolve(err || null)));
      should(err).have.properties({ status: 400, message: "Unknown language >XX<" });
    });
  });
  // Refusals carry the status the user gets (docs/architecture.md
  // "Checking input: in the model"): 400 for bad input, 409 for a request
  // the article's current state does not allow. Nothing is stored.
  describe("refusals with a status", function() {
    const editor = { OSMUser: "Editor", access: "full" };
    const call = (object, method, ...args) => new Promise((resolve) => object[method](...args, (err) => resolve(err || null)));
    const reload = (id) => articleModule.findById(id);
    let article;
    beforeEach(async function() {
      await testutil.importData({
        clear: true,
        blog: [{ name: "WN1", status: "open" }, { name: "WNexported", status: "edit", exportedEN: true }],
        article: [
          { id: 1, blog: "WN1", categoryEN: "Mapping", title: "Published", commentList: [{ user: "Editor", text: "first" }] },
          { id: 2, blog: "WNexported", categoryEN: "Mapping", title: "Exported", markdownEN: "text" }
        ]
      });
      article = await reload(1);
    });
    it("[ART-20.E2] should refuse an outdated version with 409", async function() {
      const err = await call(article, "setAndSave", editor, { version: article.version + 1, title: "new" });
      should(err).have.properties({ message: "Version Number Differs", status: 409 });
      should((await reload(1)).title).eql("Published");
    });
    it("[ART-02.E8] should refuse a change without version and old value with 400", async function() {
      const err = await call(article, "setAndSave", editor, { title: "new" });
      should(err).have.property("status", 400);
    });
    it("[ART-06.E1] should refuse unpublishing without a reason with 400", async function() {
      const err = await call(article, "setAndSave", editor, { version: article.version, categoryEN: "--unpublished--" });
      should(err).have.properties({ message: "Missing reason for unpublishing article.", status: 400 });
      should((await reload(1)).categoryEN).eql("Mapping");
    });
    it("[R-BLOGFIELD.7, ART-06.E2] should refuse moving a published article to trash with 409", async function() {
      const err = await call(article, "setAndSave", editor, { version: article.version, blog: "Trash", unpublishReason: "duplicate" });
      should(err).have.properties({ message: "Only unpublished articles can be moved to trash.", status: 409 });
      should((await reload(1)).blog).eql("WN1");
    });
    it("[R-BLOGFIELD.7] should move an unpublished article to trash", async function() {
      let err = await call(article, "setAndSave", editor, { version: article.version, categoryEN: "--unpublished--", unpublishReason: "duplicate" });
      should(err).be.null();
      article = await reload(1);
      err = await call(article, "setAndSave", editor, { version: article.version, blog: "Trash" });
      should(err).be.null();
      should((await reload(1)).blog).eql("Trash");
    });
    it("[R-LOCK.10] should refuse a text of an exported language with 409", async function() {
      const exported = await reload(2);
      const err = await call(exported, "setAndSave", editor, { version: exported.version, markdownEN: "changed" });
      should(err).have.properties({ message: "markdownEN can not be edited. Blog is already exported.", status: 409 });
      should((await reload(2)).markdownEN).eql("text");
    });
    it("should refuse copying an article twice into the same blog with 409", async function() {
      should(await call(article, "copyToBlog", "WNexported", [])).be.null();
      const err = await call(article, "copyToBlog", "WNexported", []);
      should(err).have.property("status", 409);
      should(err.message).match(/already copied to <WNexported>/);
    });
    for (const index of [-1, 1, "1", "abc", "", 0.5]) {
      it(`[ART-09.E3] should refuse editing comment number ${JSON.stringify(index)} with 400`, async function() {
        const err = await call(article, "editComment", editor, index, "changed");
        should(err).have.properties({ message: "There is no comment with this number.", status: 400 });
        should((await reload(1)).commentList[0].text).eql("first");
      });
    }
    it("should edit a comment given by a number string from the request", async function() {
      should(await call(article, "editComment", editor, "0", "changed")).be.null();
      should((await reload(1)).commentList[0].text).eql("changed");
    });
    for (const index of [-2, "-2", "abc", "", null]) {
      it(`[ART-09.E4] should refuse marking comments read up to ${JSON.stringify(index)} with 400`, async function() {
        const err = await call(article, "markCommentRead", editor, index);
        should(err).have.property("status", 400);
      });
    }
    it("[ART-09.E4] should mark all comments read for an index past the last one", async function() {
      should(await call(article, "markCommentRead", editor, "7")).be.null();
      should((await reload(1)).commentRead).eql({ Editor: 0 });
    });
  });
  describe("findById with a database error", function() {
    afterEach(function() { sinon.restore(); });
    it("should call the callback only once, with the error", function(bddone) {
      sinon.stub(pgMap, "findById").callsFake(function(id, module, callback) {
        callback(new Error("db down"));
      });
      const calls = [];
      articleModule.findById(1, function(...args) { calls.push(args); });
      setImmediate(function() {
        should(calls.length).eql(1);
        should(calls[0][0].message).eql("db down");
        bddone();
      });
    });
  });
  describe("findFunctions", function() {
    let idToFindLater;
    before(function (bddone) {
      // Initialise some Test Data for the find functions
      async.series([
        testutil.clearDB,
        function c1(cb) { articleModule.createNewArticle({ blog: "WN1's", markdownDE: "test1", collection: "col1", category: "catA" }, cb); },
        function c1(cb) { articleModule.createNewArticle({ blog: "WN1", markdownDE: "test1", collection: "col1", category: "catA" }, cb); },
        function c2(cb) { articleModule.createNewArticle({ blog: "WN1", markdownDE: "test2", collection: "col2", category: "catB" }, cb); },
        function c3(cb) {
          articleModule.createNewArticle({ blog: "WN2", markdownDE: "test3", collection: "col3", category: "catA" },
            function(err, result) {
              should.not.exist(err);
              idToFindLater = result.id;
              cb(err);
            });
        }

      ], function(err) {
        should.not.exist(err);
        bddone();
      });
    });
    describe("find", function() {
      it("should find multiple objects with sort", function(bddone) {
        articleModule.find({ blog: "WN1" }, { column: "collection" }, function(err, result) {
          should.not.exist(err);
          should.exist(result);
          should(result.length).equal(2);
          delete result[0]._meta;
          delete result[0].id;
          delete result[1]._meta;
          delete result[1].id;
          should(result[0]).eql({ blog: "WN1", markdownDE: "test1", collection: "col1", category: "catA", version: 1 });
          should(result[1]).eql({ blog: "WN1", markdownDE: "test2", collection: "col2", category: "catB", version: 1 });
          bddone();
        });
      });
    });
    describe("findOne", function() {
      it("should findOne object with sort", function(bddone) {
        articleModule.findOne({ blog: "WN1" }, { column: "collection" }, function(err, result) {
          should.not.exist(err);
          should.exist(result);
          delete result._meta;
          delete result.id;
          should(result).eql({ blog: "WN1", markdownDE: "test1", collection: "col1", category: "catA", version: 1 });
          bddone();
        });
      });
      it("should findOne object with an apostrophe", function(bddone) {
        articleModule.findOne({ blog: "WN1's" }, { column: "collection" }, function(err, result) {
          should.not.exist(err);
          should.exist(result);
          delete result._meta;
          delete result.id;
          should(result).eql({ blog: "WN1's", markdownDE: "test1", collection: "col1", category: "catA", version: 1 });
          bddone();
        });
      });
    });
    describe("findById", function() {
      it("should find saved Object", function(bddone) {
        articleModule.findById(idToFindLater, function(err, result) {
          should.not.exist(err);
          should.exist(result);
          delete result._meta;
          delete result.id;
          should(result).eql({ _blog: null, blog: "WN2", markdownDE: "test3", collection: "col3", category: "catA", version: 1 });
          bddone();
        });
      });
    });
  });
  // "My Empty Collections": articles the user collected that still need
  // their text in the user's language. Every article has a category, so
  // each one is left out for exactly the reason in its title.
  describe("findEmptyUserCollectedArticles", function() {
    const collected = (oid, blog, user = "test") => ({ blog, property: "collection", user, oid, table: "article" });
    before(function (bddone) {
      testutil.importData({
        clear: true,
        blog: [{ name: "WNexportedDE", exportedDE: true, status: "edit" },
          { name: "WNclosed", status: "closed" },
          { name: "WN2", status: "open" }],
        article: [
          { id: 1, blog: "WN2", categoryEN: "Mapping", title: "empty" },
          { id: 2, blog: "WN2", categoryEN: "Mapping", title: "empty text", markdownDE: "" },
          { id: 3, blog: "WN2", categoryEN: "Mapping", title: "DE written", markdownDE: "Text" },
          { id: 4, blog: "WNexportedDE", categoryEN: "Mapping", title: "DE exported" },
          { id: 5, blog: "WNclosed", categoryEN: "Mapping", title: "blog closed" },
          { id: 6, blog: "WN2", categoryEN: "Mapping", title: "collected by another user" },
          { id: 7, blog: "WN2", categoryEN: "Mapping", title: "only text changed by the user" },
          { id: 8, blog: "Trash", categoryEN: "Mapping", title: "in trash" },
          { id: 9, blog: "WN2", categoryEN: "--unpublished--", title: "unpublished" }],
        change: [collected(1, "WN2"), collected(1, "WN2"),
          collected(2, "WN2"),
          collected(3, "WN2"),
          collected(4, "WNexportedDE"),
          collected(5, "WNclosed"),
          collected(6, "WN2", "test2"),
          { blog: "WN2", property: "markdownDE", user: "test", oid: 7, table: "article" },
          collected(8, "WN2"),
          collected(9, "WN2")]
      }, bddone);
    });
    function titles(lang) {
      return new Promise((resolve, reject) => articleModule.findEmptyUserCollectedArticles(lang, "test", (err, result) => {
        if (err) return reject(err);
        resolve(result.map((a) => a.title).sort());
      }));
    }
    it("should list only articles without text in the language, once each (DE)", async function() {
      should(await titles("DE")).eql(["empty", "empty text"]);
    });
    it("should leave out nothing language specific for another language (EN)", async function() {
      should(await titles("EN")).eql(["DE exported", "DE written", "empty", "empty text"]);
    });
  });
  describe("category states", function() {
    it("should tell an unpublished article", function() {
      should(articleModule.create({ categoryEN: "--unpublished--" }).isUnpublished()).be.true();
      should(articleModule.create({ categoryEN: "Mapping" }).isUnpublished()).be.false();
    });
    it("should tell an article without category", function() {
      should(articleModule.create({}).hasNoCategoryYet()).be.true();
      should(articleModule.create({ categoryEN: "-- no category yet --" }).hasNoCategoryYet()).be.true();
      should(articleModule.create({ categoryEN: "Mapping" }).hasNoCategoryYet()).be.false();
    });
    it("should explain the unpublish reason in words", function() {
      should(articleModule.create({ unpublishReason: "duplicate" }).unpublishReasonText()).eql("already submitted (duplicate)");
      should(articleModule.create({ unpublishReason: "own words" }).unpublishReasonText()).eql("own words");
      should(articleModule.create({}).unpublishReasonText()).eql("");
    });
  });
  describe("displayTitle", function() {
    let article;
    it("should return title first", function(bddone) {
      article = articleModule.create({ title: "Titel", markdownDE: "markdown" });
      should(article.displayTitle()).equal("Titel");

      article = articleModule.create({ title: "Very Long Title", markdownDE: "markdown" });
      should(article.displayTitle(10)).equal("Very Long ...");
      bddone();
    });
    it("should return markdown second", function(bddone) {
      article = articleModule.create({ markdownDE: "markdown", collection: "col", category: "CAT" });
      should(article.displayTitle()).equal("col");

      article = articleModule.create({ title: "", markdownDE: "markdown", collection: "col", category: "CAT" });
      should(article.displayTitle()).equal("col");

      article = articleModule.create({ title: "", markdownDE: "* This is more markdown text to test the default limit of charachter", collection: "col", category: "CAT" });
      should(article.displayTitle()).equal("col");
      bddone();
    });
    it("should return collection third", function(bddone) {
      article = articleModule.create({ markdownDE: "", collection: "col", category: "CAT" });
      should(article.displayTitle()).equal("col");

      article = articleModule.create({ title: "", collection: "col", category: "CAT" });
      should(article.displayTitle()).equal("col");

      article = articleModule.create({ collection: "Extrem shortening", category: "CAT" });
      should(article.displayTitle(2)).equal("Ex...");
      bddone();
    });
  });
  describe("calculateLinks", function() {
    let article;
    let link;
    it("should collect one link from collection", function(bddone) {
      article = articleModule.create({ collection: "https://www.google.de" });
      link = article.calculateLinks();
      should(link).eql(["https://www.google.de"]);

      article = articleModule.create({ collection: "Forum Article is good: https://forum.openstreetmap.org/thisIsALink?id=200" });
      link = article.calculateLinks();
      should(link).eql(["https://forum.openstreetmap.org/thisIsALink?id=200"]);
      return bddone();
    });
    it("should collect Multiple Links from markdown and collection without doubling", function(bddone) {
      article = articleModule.create(
        {
          collection: "Forum Article is good: https://forum.openstreetmap.org/thisIsALink?id=200 \
              but be aware of https://bing.de/subpage/relation and of ftp://test.de/collection  ",
          markdownDE: "The [Forum Article](https://forum.openstreetmap.org/thisIsALink?id=200) \
                     reads nice, but have a look to [this](https://bing.de/subpage/relation) \
                     and [that](ftp://test.de) and was wrote [by](https://www.openstreetmap.org/user/Josh%20Glenn%20xuid0/)"
        });
      link = article.calculateLinks();
      should(link).eql(["https://forum.openstreetmap.org/thisIsALink?id=200",
        "https://bing.de/subpage/relation",
        "https://www.openstreetmap.org/user/Josh%20Glenn%20xuid0"
      ]);
      return bddone();
    });
  });
  describe("remove", function() {
    let idToFindLater;
    before(function (bddone) {
      // Initialise some Test Data for the find functions
      async.series([
        testutil.clearDB,
        function c1(cb) { articleModule.createNewArticle({ blog: "WN1", markdownDE: "test1", collection: "col1", category: "catA" }, cb); },
        function c2(cb) { articleModule.createNewArticle({ blog: "WN1", markdownDE: "test2", collection: "col2", category: "catB" }, cb); },
        function c3(cb) {
          articleModule.createNewArticle({ blog: "WN2", markdownDE: "test3", collection: "col3", category: "catA" },
            function(err, result) {
              should.not.exist(err);
              idToFindLater = result.id;
              cb(err);
            });
        }

      ], function(err) {
        should.not.exist(err);
        bddone();
      });
    });
    it("should remove one article", function(bddone) {
      articleModule.findById(idToFindLater, function(err, article) {
        should.not.exist(err);
        should.exist(article);
        article.remove(function(err) {
          should.not.exist(err);
          articleModule.find({}, function(err, result) {
            should.not.exist(err);
            should.exist(result);
            should(result.length).equal(2);
            bddone();
          });
        });
      });
    });
  });
  describe("calculateUsedLinks", function() {
    let idToFindLater;
    before(function (bddone) {
      // Initialise some Test Data for the find functions
      async.series([
        testutil.clearDB,
        function c1(cb) { articleModule.createNewArticle({ blog: "WN1", markdownDE: "test1 some [ping](https://link.to/hallo)", collection: "col1 https://link.to/hallo", categoryEN: "catA" }, cb); },
        function c02(cb) { articleModule.createNewArticle({ blog: "Trash", markdownDE: "test1 some [ping](https://link.to/hallo)", collection: "col1 https://link.to/hallo", categoryEN: "catA" }, cb); },
        function c01(cb) { articleModule.createNewArticle({ blog: "WN1", markdownDE: "test1 some [ping](https://link.to/hallo)", collection: "col1 https://link.to/hallo", categoryEN: "--unpublished--" }, cb); },
        function c2(cb) { articleModule.createNewArticle({ blog: "WN1", markdownDE: "test1 some [ping](https://link.to/hallo) https://www.osm.de/12345", collection: "https://www.osm.de/12345", categoryEN: "catB" }, cb); },
        function c2(cb) { articleModule.createNewArticle({ blog: "WN1", markdownDE: "test1 some [google](https://www.google.de)", collection: "https://www.osm.de/12345", categoryEN: "catB" }, cb); },
        function c3(cb) {
          articleModule.createNewArticle({ blog: "WN2", markdownDE: "test1 some [ping](https://link.to/hallo)", collection: "col3 https://www.google.de", categoryEN: "catA" },
            function(err, result) {
              should.not.exist(err);
              idToFindLater = result.id;
              cb(err);
            });
        }

      ], function(err) {
        should.not.exist(err);
        bddone();
      }
      );
    });
    it("should display the other Articles Links", function(bddone) {
      articleModule.findById(idToFindLater, function(err, article) {
        should.not.exist(err);
        article.calculateUsedLinks(function(err, result) {
          should.not.exist(err);
          should.exist(result);
          should(result.count).equal(3);
          should(result["https://link.to/hallo"].length).equal(2);
          should(result["https://www.google.de"].length).equal(1);

          bddone();
        });
      });
    });
    it("should display the other Articles Links and ignore Standards", function(bddone) {
      articleModule.findById(idToFindLater, function(err, article) {
        should.not.exist(err);
        article.calculateUsedLinks({ ignoreStandard: true }, function(err, result) {
          should.not.exist(err);
          should.exist(result);
          should(result.count).equal(2);
          should(result["https://link.to/hallo"].length).equal(2);
          should.not.exist(result["https://www.google.de"]);

          bddone();
        });
      });
    });
  });
  describe("findReferencesFor with general links", function() {
    const user = { OSMUser: "TheFive", access: "full" };
    const site = "https://site.example.org";
    let article;
    before(async function() {
      await testutil.clearDB();
      await articleModule.createNewArticle({ blog: "WN1", title: "Other", collection: `${site}/ ${site}/news`, categoryEN: "catA" });
      article = await articleModule.createNewArticle({ blog: "WN2", title: "This", collection: `${site}/ and ${site}/news`, categoryEN: "catA" });
    });
    afterEach(function() {
      sinon.restore();
    });
    // the links that count as used elsewhere with this "Not a Duplicate Link"
    async function usedLinks(list) {
      sinon.restore();
      const getConfig = sinon.stub(configModule, "getConfig");
      getConfig.withArgs("ignoreforsearch").returns(list);
      getConfig.callThrough();
      const references = await new Promise((resolve, reject) =>
        article.findReferencesFor(user, (err, result) => err ? reject(err) : resolve(result)));
      return Object.keys(references).filter((key) => key !== "count").sort();
    }
    it("[ART-11] should count every link without a list", async function() {
      should(await usedLinks([])).eql([site, `${site}/news`]);
    });
    it("[ART-11.E2] should leave out a listed link, as list or as one text", async function() {
      should(await usedLinks([`${site}/news`])).eql([site]);
      should(await usedLinks(`https://a.example.org ${site}/news`)).eql([site]);
    });
    it("[ART-11.E2] should ignore http/https and the slash at the end", async function() {
      should(await usedLinks([`${site}/`, "http://site.example.org/news/"])).eql([]);
    });
    it("[ART-11.E2] should count a link that is only the start of a listed one", async function() {
      should(await usedLinks(`${site}/news`)).eql([site]);
      should(await usedLinks([`${site}/news/today`])).eql([site, `${site}/news`]);
    });
    it("[ART-11] should count every link with a broken or empty list", async function() {
      should(await usedLinks({ error: "YAML convert error" })).eql([site, `${site}/news`]);
      should(await usedLinks(null)).eql([site, `${site}/news`]);
    });
  });
  describe("fullTextSearch", function() {
    before(async function () {
      // Initialise some Test Data for the find functions
      await testutil.clearDB();
      await articleModule.createNewArticle({ blog: "1", markdownDE: "test1", collection: "Try this link https://www.test.at/link ?", category: "catA" });
      await articleModule.createNewArticle({ blog: "5", markdownDE: "[test](https://www.abc.net.au/news/2016-02-24/cyclone-winston-entire-villages-wiped-out-on-fiji's-koro-island/7195842)", collection: "text", category: "catA" });
      await articleModule.createNewArticle({ blog: "2", markdownEN: "See more special [here](https://www.test.at/link)", collection: "col1", category: "catA" });
      await articleModule.createNewArticle({ blog: "3", markdownDE: "test2", collection: "https://www.test.at/link", category: "catB" });
      await articleModule.createNewArticle({ blog: "4", markdownDE: "test3", collection: "https://simple.link/where", category: "catA" });
      await articleModule.createNewArticle({ blog: "5", markdownDE: "linktest1", collection: "https://simple.link/whereisit", category: "catA" });
      await articleModule.createNewArticle({ blog: "5", markdownDE: "linktest2", collection: "https://simple.link/whereisit/", category: "catA" });
      await articleModule.createNewArticle({ blog: "5", markdownDE: "linktest3", collection: "https://simple.link/whereisit", category: "catA" });
      await articleModule.createNewArticle({ blog: "5", markdownDE: "linktest4", collection: "https://simple.link/whereisit/", category: "catA" });
      await articleModule.createNewArticle({ blog: "5", markdownDE: "linktest5", markdownEN: "[link](https://simple.link/whereisit/)", category: "catA" });
      await articleModule.createNewArticle({ blog: "5", markdownDE: "linktest6 to short", markdownEN: "[link](https://simple.link/whereisi)", category: "catA" });
      await articleModule.createNewArticle({ blog: "5", markdownDE: "linktest7 to short", markdownEN: "[link](https://simple.link/whereisi)", category: "catA" });
    });
    it("should find the simple link", async function() {
      const result = await articleModule.fullTextSearch("https://simple.link/where", { column: "blog" });
      should(result.flatMap(x => x.markdownDE)).deepEqual(["test3"]);
    });
    it("should find the other link 3 times", async function() {
      const result = await articleModule.fullTextSearch("https://www.test.at/link", { column: "blog" });
      should(result.flatMap(x => x.blog)).deepEqual(["1", "2", "3"]);
    });
    it("should search links with apostroph in it", async function() {
      const result = await articleModule.fullTextSearch("https://www.abc.net.au/news/2016-02-24/cyclone-winston-entire-villages-wiped-out-on-fiji's-koro-island/7195842", { column: "blog" });
      should(result.flatMap(x => x.blog)).deepEqual(["5"]);
    });
    it("should search links independent from httpS or closing /", async function() {
      let result = await articleModule.fullTextSearch("https://simple.link/whereisit", { column: "blog" });
      should(result.flatMap(x => x.markdownDE)).deepEqual(["linktest1", "linktest2", "linktest3", "linktest4", "linktest5"]);

      result = await articleModule.fullTextSearch("https://simple.link/whereisit/", { column: "blog" });
      should(result.flatMap(x => x.markdownDE)).deepEqual(["linktest1", "linktest2", "linktest3", "linktest4", "linktest5"]);

      result = await articleModule.fullTextSearch("https://simple.link/whereisit", { column: "blog" });
      should(result.flatMap(x => x.markdownDE)).deepEqual(["linktest1", "linktest2", "linktest3", "linktest4", "linktest5"]);

      result = await articleModule.fullTextSearch("https://simple.link/whereisit/", { column: "blog" });
      should(result.flatMap(x => x.markdownDE)).deepEqual(["linktest1", "linktest2", "linktest3", "linktest4", "linktest5"]);
    });
  });
  describe("comments", function() {
    before(function (bddone) {
      mockdate.set(new Date("2016-05-25T20:00"));


      bddone();
    });
    after(function(bddone) {
      mockdate.reset();
      bddone();
    });
    it("should add a comment", function(bddone) {
      const timestamp = new Date();
      const timestampIso = timestamp.toISOString();
      const dataBefore = {
        clear: true,
        article: [{ blog: "WN1", collection: "something", title: "test" }]
      };
      const dataAfter = {
        article: [{
          blog: "WN1",
          collection: "something",
          title: "test",
          id: "1",
          version: 2,
          commentList: [{ user: "Test", timestamp: timestampIso, text: "a comment" }],
          commentStatus: "open",
          commentRead: { Test: 0 }
        }],
        change: [{ blog: "WN1", oid: 1, table: "article", from: "", to: "a comment", user: "Test", timestamp: timestampIso }]
      };
      const testFunction = function testFunction(cb) {
        articleModule.findById(1, function(err, article) {
          should.not.exist(err);
          should.exist(article);
          article.addCommentFunction({ OSMUser: "Test" }, "a comment", cb);
        });
      };
      testutil.doATest(dataBefore, testFunction, dataAfter, bddone);
    });
    it("should add a comment with article link", function(bddone) {
      const timestamp = new Date();
      const timestampIso = timestamp.toISOString();
      const dataBefore = {
        clear: true,
        article: [{ blog: "WN1", collection: "something", title: "test" }]
      };
      const dataAfter = {
        article: [{
          blog: "WN1",
          collection: "something",
          title: "test",
          id: "1",
          version: 2,
          commentList: [{ user: "Test", timestamp: timestampIso, text: "a comment #99" }],
          commentStatus: "open",
          commentRead: { Test: 0 }
        }],
        change: [{ blog: "WN1", oid: 1, table: "article", from: "", to: "a comment #99", user: "Test", timestamp: timestampIso }]
      };
      const testFunction = function testFunction(cb) {
        articleModule.findById(1, function(err, article) {
          should.not.exist(err);
          should.exist(article);
          article.addCommentFunction({ OSMUser: "Test" }, "a comment #99", cb);
        });
      };
      testutil.doATest(dataBefore, testFunction, dataAfter, bddone);
    });
    it("should not add a empty comment", function(bddone) {
      const dataBefore = {
        clear: true,
        article: [{ blog: "WN1", collection: "something", title: "test" }]
      };
      const dataAfter = {
        article: [{ blog: "WN1", collection: "something", title: "test" }],
        change: []
      };
      const testFunction = function testFunction(cb) {
        articleModule.findById(1, function(err, article) {
          should.not.exist(err);
          should.exist(article);
          article.addCommentFunction({ OSMUser: "" }, "", function checkErr(err) {
            should.exist(err);
            should(err).have.properties({ message: "Empty Comment Added", status: 400 });
            cb();
          });
        });
      };
      testutil.doATest(dataBefore, testFunction, dataAfter, bddone);
    });
    it("should add a second comment", function(bddone) {
      const timestamp = new Date();
      const timestampIso = new Date().toISOString();
      const dataBefore = {
        clear: true,
        article: [{
          blog: "WN1",
          collection: "something",
          title: "test",
          commentList: [{ user: "Test", timestamp: timestamp, text: "a comment" }],
          commentRead: { Test: 0 }
        }]
      };
      const dataAfter = {
        article: [{
          blog: "WN1",
          collection: "something",
          title: "test",
          commentList: [{ user: "Test", timestamp: timestampIso, text: "a comment" },
            { user: "Test2", timestamp: timestampIso, text: "a second comment" }],
          commentRead: { Test: 0, Test2: 1 }
        }
        ],
        change: [{ blog: "WN1", oid: 1, table: "article", from: "", to: "a second comment", user: "Test2", timestamp: timestampIso }]
      };
      const testFunction = function testFunction(cb) {
        articleModule.findById(1, function(err, article) {
          should.not.exist(err);
          article.addCommentFunction({ OSMUser: "Test2" }, "a second comment", cb);
        });
      };
      testutil.doATest(dataBefore, testFunction, dataAfter, bddone);
    });
    it("should edit a comment", function(bddone) {
      const timestamp = new Date();
      const timestamp2 = new Date();
      timestamp2.setTime(timestamp2.getTime());
      const dataBefore = {
        clear: true,
        article: [{
          blog: "WN1",
          collection: "something",
          title: "test",
          commentList: [{ user: "Test", timestamp: timestamp, text: "a comment" }]
        }]
      };
      const dataAfter = {
        article: [{
          blog: "WN1",
          collection: "something",
          title: "test",
          commentList: [{
            user: "Test",
            timestamp: timestamp.toISOString(),
            editstamp: timestamp2.toISOString(),
            text: "a changed comment"
          }]
        }],
        change: [{ blog: "WN1", oid: 1, table: "article", property: "comment0", from: "a comment", to: "a changed comment", user: "Test", timestamp: timestamp2.toISOString() }]
      };
      const testFunction = function testFunction(cb) {
        articleModule.findById(1, function(err, article) {
          should.not.exist(err);
          article.editComment({ OSMUser: "Test" }, 0, "a changed comment", cb);
        });
      };
      testutil.doATest(dataBefore, testFunction, dataAfter, bddone);
    });
    it("should edit a comment with article link", function(bddone) {
      const timestamp = new Date();
      const timestamp2 = new Date();
      timestamp2.setTime(timestamp2.getTime());
      const dataBefore = {
        clear: true,
        article: [{
          blog: "WN1",
          collection: "something",
          title: "test",
          commentList: [{ user: "Test", timestamp: timestamp, text: "a comment" }]
        }]
      };
      const dataAfter = {
        article: [{
          blog: "WN1",
          collection: "something",
          title: "test",
          commentList: [{
            user: "Test",
            timestamp: timestamp.toISOString(),
            editstamp: timestamp2.toISOString(),
            text: "a comment #99"
          }]
        }],
        change: [{ blog: "WN1", oid: 1, table: "article", property: "comment0", from: "a comment", to: "a comment #99", user: "Test", timestamp: timestamp2.toISOString() }]
      };
      const testFunction = function testFunction(cb) {
        articleModule.findById(1, function(err, article) {
          should.not.exist(err);
          article.editComment({ OSMUser: "Test" }, 0, "a comment #99", cb);
        });
      };
      testutil.doATest(dataBefore, testFunction, dataAfter, bddone);
    });
    it("should mark a comment as read", function(bddone) {
      const timestamp = new Date();
      const timestamp2 = new Date();
      timestamp2.setTime(timestamp2.getTime() + 200);
      const dataBefore = {
        clear: true,
        article: [{
          blog: "WN1",
          collection: "something",
          title: "test",
          commentList: [{ user: "Test", timestamp: timestamp, text: "a comment" }, { user: "Test", timestamp: timestamp, text: "a second comment" }]
        }]
      };
      const dataAfter = {
        article: [{
          blog: "WN1",
          collection: "something",
          title: "test",
          commentList: [{
            user: "Test",
            timestamp: timestamp.toISOString(),
            text: "a comment"
          }, {
            user: "Test",
            timestamp: timestamp.toISOString(),
            text: "a second comment"
          }],
          commentRead: { Test: 1 }
        }]
      };
      const testFunction = function testFunction(cb) {
        articleModule.findById(1, function(err, article) {
          should.not.exist(err);
          article.markCommentRead({ OSMUser: "Test" }, 1, cb);
        });
      };
      testutil.doATest(dataBefore, testFunction, dataAfter, bddone);
    });
    it("should not edit a comment with blank", function(bddone) {
      const timestamp = new Date();
      const timestamp2 = new Date();
      timestamp2.setTime(timestamp2.getTime() + 200);
      const dataBefore = {
        clear: true,
        article: [{
          blog: "WN1",
          collection: "something",
          title: "test",
          commentList: [{ user: "Test", timestamp: timestamp, text: "a comment" }]
        }]
      };
      const dataAfter = {
        article: [{
          blog: "WN1",
          collection: "something",
          title: "test",
          commentList: [{
            user: "Test",
            timestamp: timestamp.toISOString(),
            text: "a comment"
          }]
        }],
        change: []
      };
      const testFunction = function testFunction(cb) {
        articleModule.findById(1, function(err, article) {
          should.not.exist(err);
          article.editComment({ OSMUser: "Test" }, 0, " ", function checkErr(err) {
            should.exist(err);
            should(err).have.properties({ message: "Empty Comment Added", status: 400 });
            cb();
          }
          );
        });
      };
      testutil.doATest(dataBefore, testFunction, dataAfter, bddone);
    });
    it("should allow only user wrote a comment to edit a comment", function(bddone) {
      const timestamp = new Date();
      const timestampIso = timestamp.toISOString();
      const dataBefore = {
        clear: true,
        article: [{
          blog: "WN1",
          collection: "something",
          title: "test",
          commentList: [{ user: "Test", timestamp: timestamp, text: "a comment" }]
        }]
      };
      const dataAfter = {
        article: [{
          blog: "WN1",
          collection: "something",
          title: "test",
          commentList: [{ user: "Test", timestamp: timestampIso, text: "a comment" }]
        }]
      };
      const testFunction = function testFunction(cb) {
        articleModule.findById(1, function(err, article) {
          should.not.exist(err);
          article.editComment({ OSMUser: "Test2" }, 0, "a changed comment", function (err) {
            const e = new Error("Only the writer is allowed to change a comment");
            e.status = 409;
            should(err).eql(e);
            return cb();
          });
        });
      };
      testutil.doATest(dataBefore, testFunction, dataAfter, bddone);
    });
  });
  describe("votes", function() {
    before(function (bddone) {
      mockdate.set(new Date("2016-05-25T20:00"));

      bddone();
    });
    after(function(bddone) {
      mockdate.reset();
      bddone();
    });
    it("should add a vote", function(bddone) {
      const dataBefore = {
        clear: true,
        article: [{ blog: "WN1", collection: "something", title: "test" }]
      };
      const dataAfter = {
        article: [{
          blog: "WN1",
          collection: "something",
          title: "test",
          id: "1",
          version: 2,
          votes: { pro: ["Test"] }
        }]
      };
      const testFunction = function testFunction(cb) {
        articleModule.findById(1, function(err, article) {
          should.not.exist(err);
          should.exist(article);
          article.setVote({ OSMUser: "Test" }, "pro", cb);
        });
      };
      testutil.doATest(dataBefore, testFunction, dataAfter, bddone);
    });
    it("should not add a already set vote", function(bddone) {
      const dataBefore = {
        clear: true,
        article: [{ blog: "WN1", collection: "something", title: "test", votes: { pro: ["Test"] } }]
      };
      const dataAfter = {
        article: [{
          blog: "WN1",
          collection: "something",
          title: "test",
          votes: { pro: ["Test"] }
        }]
      };
      const testFunction = function testFunction(cb) {
        articleModule.findById(1, function(err, article) {
          should.not.exist(err);
          should.exist(article);
          article.setVote({ OSMUser: "Test" }, "pro", cb);
        });
      };
      testutil.doATest(dataBefore, testFunction, dataAfter, bddone);
    });
    it("should unset a vote", function(bddone) {
      const dataBefore = {
        clear: true,
        article: [{
          blog: "WN1",
          collection: "something",
          title: "test",
          votes: { pro: ["Test"] }
        }]
      };
      const dataAfter = {
        article: [{
          blog: "WN1",
          collection: "something",
          title: "test",
          id: "1",
          version: 2,
          votes: { pro: [] }
        }]
      };
      const testFunction = function testFunction(cb) {
        articleModule.findById(1, function(err, article) {
          should.not.exist(err);
          should.exist(article);
          article.unsetVote({ OSMUser: "Test" }, "pro", cb);
        });
      };
      testutil.doATest(dataBefore, testFunction, dataAfter, bddone);
    });
    it("should not unset a unset vote", function(bddone) {
      const dataBefore = {
        clear: true,
        article: [{
          blog: "WN1",
          collection: "something",
          title: "test",
          votes: { pro: ["Test"] }
        }]
      };
      const dataAfter = {
        article: [{
          blog: "WN1",
          collection: "something",
          title: "test",
          votes: { pro: ["Test"] }
        }]
      };
      const testFunction = function testFunction(cb) {
        articleModule.findById(1, function(err, article) {
          should.not.exist(err);
          should.exist(article);
          article.unsetVote({ OSMUser: "Test" }, "fav", cb);
        });
      };
      testutil.doATest(dataBefore, testFunction, dataAfter, bddone);
    });

    it("[ART-10.E5] should refuse a vote name that is not configured", function(bddone) {
      testutil.importData({ clear: true, article: [{ blog: "WN1", collection: "something", title: "test" }] }, function(err) {
        should.not.exist(err);
        articleModule.findById(1, function(err, article) {
          should.not.exist(err);
          article.setVote({ OSMUser: "Test" }, "invented", function(err) {
            should(err).have.properties({ status: 400, message: "Unknown vote >invented<." });
            article.unsetVote({ OSMUser: "Test" }, "invented", function(err) {
              should(err).have.properties({ status: 400 });
              articleModule.findById(1, function(err, reloaded) {
                should.not.exist(err);
                should(reloaded.votes).be.undefined();
                bddone();
              });
            });
          });
        });
      });
    });
  });
  // What an editor may still change in an article, by the state of its
  // blog (Article.isChangeAllowed). The article page shows locked fields
  // readonly (routes.article.locks.test.js), setAndSave refuses them.
  describe("isChangeAllowed", function() {
    const MAIN_FIELDS = ["title", "blog", "predecessorId", "collection", "categoryEN", "unpublishReason", "unpublishReference"];
    const correctionDE = [{ lang: "DE", reasons: [{ text: "typo", user: "a" }], openedBy: "a", openedAt: "2026-12-01" }];
    // case ID of docs/use-cases.md, blog state, article texts, then what may change: the main fields
    // (all of MAIN_FIELDS) and the texts DE / EN
    const cases = [
      { id: "R-LOCK.1", state: "nothing closed", blog: { status: "edit" }, main: true, DE: true, EN: true },
      { id: "R-LOCK.2", state: "EN exported", blog: { status: "edit", exportedEN: true }, main: false, DE: true, EN: false },
      { id: "R-LOCK.3", state: "EN closed", blog: { status: "edit", closeEN: true }, main: false, DE: true, EN: false },
      { id: "R-LOCK.4", state: "blog closed", blog: { status: "closed" }, main: false, DE: false, EN: false },
      { id: "R-LOCK.5", state: "blog closed, DE reopened for a correction", blog: { status: "closed", corrections: correctionDE }, main: true, DE: true, EN: false },
      // "no translation" in the closed language does not lock the main fields
      { id: "R-LOCK.6", state: "EN closed, article has no translation in EN", blog: { status: "edit", closeEN: true }, article: { markdownEN: "no translation" }, main: true, DE: true, EN: false }
    ];
    for (const c of cases) {
      it(`[${c.id}] should lock what a blog with ${c.state} does not allow`, function() {
        const blog = blogModule.create(Object.assign({ name: "blog" }, c.blog));
        const article = articleModule.create(Object.assign({ blog: "blog", _blog: blog }, c.article));
        const allowed = {};
        for (const field of [...MAIN_FIELDS, "markdownDE", "markdownEN"]) allowed[field] = article.isChangeAllowed(field);
        const expected = { markdownDE: c.DE, markdownEN: c.EN };
        for (const field of MAIN_FIELDS) expected[field] = c.main;
        should(allowed).eql(expected);
      });
    }
    it("[R-LOCK.7] should allow everything for an article without blog record (special blogs)", function() {
      const article = articleModule.create({ blog: "Future", _blog: null });
      for (const field of [...MAIN_FIELDS, "markdownDE"]) should(article.isChangeAllowed(field)).be.true(field);
    });
  });
  describe("isMarkdown", function() {
    it("should not accept numbers and empty string as markdown", function(bddone) {
      should(articleModule.isMarkdown(5)).is.False();
      should(articleModule.isMarkdown(null)).is.False();
      should(articleModule.isMarkdown("")).is.False();
      bddone();
    });
    it("should not accept no translation as markdown", function(bddone) {
      should(articleModule.isMarkdown("no translation")).is.False();
      bddone();
    });
    it("should  accept markdown", function(bddone) {
      should(articleModule.isMarkdown("adsfas")).is.True();
      bddone();
    });
  });
  describe("derived values from the change log", function() {
    const deepl = "deeplPro API Call";
    let a, b, c;
    function log(oid, property, user, minute, table) {
      return logModule.log({ table: table || "article", oid: oid, blog: "DERIVED", property: property, user: user, to: "x", timestamp: "2026-11-20T10:" + String(minute).padStart(2, "0") + ":00.000Z" });
    }
    beforeEach(async function () {
      await testutil.clearDB();
      a = await articleModule.createNewArticle({ blog: "DERIVED", markdownDE: "DE", markdownEN: "EN", collection: "c" });
      b = await articleModule.createNewArticle({ blog: "DERIVED", markdownDE: "DE" });
      c = await articleModule.createNewArticle({ blog: "DERIVED", markdownEN: "EN" });
      await log(a.id, "collection", "bob", 1);
      await log(a.id, "markdownDE", deepl, 2);
      await log(a.id, "markdownDE", "alice", 3);
      await log(a.id, "markdownDE", deepl, 4);
      await log(a.id, "collection", "alice", 5);
      await log(a.id, "markdownEN", "alice", 6);
      await log(a.id, "markdownEN", deepl, 7);
      await log(a.id, "markdownEN", "carol", 8);
      // same oid in another table must not count
      await log(a.id, "markdownDE", "blogUser", 9, "blog");
      await log(c.id, "markdownEN", deepl, 10);
    });
    function checkDerived() {
      should(a.author).eql({ collection: "alice,bob", markdownDE: deepl + ",alice", markdownEN: "carol," + deepl + ",alice" });
      should(a._lastChange).eql({ collection: "2026-11-20T10:05:00.000Z", markdownDE: "2026-11-20T10:04:00.000Z", markdownEN: "2026-11-20T10:08:00.000Z" });
      should(a.isTranslatedAutomated("DE")).be.true();
      should(a.isTranslatedAutomated("EN")).be.false();
      should(b.author).be.undefined();
      should(b._lastChange).be.undefined();
      should(b.isTranslatedAutomated("DE")).be.false();
      should(c.author).eql({ markdownEN: deepl });
      should(c.isTranslatedAutomated("EN")).be.true();

      should(a.getCollectors()).eql(["alice", "bob"]);
      should(a.getEditors("DE")).eql([deepl, "alice"]);
      should(a.isCollectedBy("bob")).be.true();
      should(a.isCollectedBy("carol")).be.false();
      should(b.getCollectors()).eql([]);
      should(b.getEditors("DE")).eql([]);
      should(c.getCollectors()).eql([]);
    }
    it("should calculate authors and last changes per article", async function () {
      for (const article of [a, b, c]) {
        await new Promise((resolve, reject) => article.calculateDerivedFromChanges((err) => err ? reject(err) : resolve()));
      }
      checkDerived();
    });
    it("should calculate authors and last changes for a list with one query", async function () {
      await new Promise((resolve, reject) => articleModule.calculateDerivedFromChangesForList([a, b, c], (err) => err ? reject(err) : resolve()));
      checkDerived();
    });
    it("should count automated translations of a blog", async function () {
      await blogModule.createNewBlog(testUser, { name: "DERIVED", status: "edit" }, true);
      const blog = await blogModule.findOne({ name: "DERIVED" });
      await new Promise((resolve, reject) => blog.calculateDerived(testUser, (err) => err ? reject(err) : resolve()));
      should(blog.getAutoTranslate("DE")).eql(1);
      should(blog.getAutoTranslate("EN")).eql(1);
      should(blog.getUnEdited("DE")).eql(1);
      should(blog.getUnEdited("EN")).eql(1);
    });
  });
  describe("inbox mentions of a blog (#986)", function() {
    it("should not count a mixed case user name as language mention", async function () {
      await testutil.clearDB();
      await articleModule.createNewArticle({
        blog: "MENTIONS",
        commentStatus: "open",
        commentList: [{ user: "x", timestamp: "2026-11-20T10:00:00.000Z", text: "@derFred please check" }]
      });
      await articleModule.createNewArticle({
        blog: "MENTIONS",
        commentStatus: "open",
        commentList: [{ user: "x", timestamp: "2026-11-20T10:00:00.000Z", text: "@de please check" }]
      });
      await blogModule.createNewBlog(testUser, { name: "MENTIONS", status: "edit" }, true);
      const blog = await blogModule.findOne({ name: "MENTIONS" });
      const reader = { OSMUser: "reader", langArray: ["DE", "EN"] };
      await new Promise((resolve, reject) => blog.calculateDerived(reader, (err) => err ? reject(err) : resolve()));
      should(blog._userMention.length).eql(0);
      const de = blog._languageMentions.find((g) => g.lang === "DE").articles;
      should(de.length).eql(1);
      should(de[0].commentList[0].text).eql("@de please check");
    });
  });
  describe("setAndSave keeps the automated translation marker (#1187)", function() {
    const deepl = { OSMUser: "deeplPro API Call" };
    const editor = { OSMUser: "editor" };
    let article;
    function setAndSave(user, data) {
      return new Promise((resolve, reject) => article.setAndSave(user, data, (err) => err ? reject(err) : resolve()));
    }
    async function reload() {
      article = await articleModule.findById(article.id);
      await new Promise((resolve, reject) => article.calculateDerivedFromChanges((err) => err ? reject(err) : resolve()));
    }
    beforeEach(async function () {
      await testutil.clearDB();
      article = await articleModule.createNewArticle({ blog: "MARK", categoryEN: "Mapping", markdownDE: "Zeile 1\nZeile 2" });
      // like "Translate whole blog": the service text has \n line breaks
      await setAndSave(deepl, { markdownEN: "Line 1\nLine 2", old: { markdownEN: "" } });
      await reload();
      should(article.isTranslatedAutomated("EN")).be.true();
    });
    it("should keep it when only the category changes (browser sends \\r\\n)", async function () {
      await setAndSave(editor, { version: article.version, categoryEN: "Software", markdownDE: "Zeile 1\r\nZeile 2", markdownEN: "Line 1\r\nLine 2" });
      await reload();
      should(article.categoryEN).eql("Software");
      should(article.markdownEN).eql("Line 1\nLine 2");
      should(article.isTranslatedAutomated("EN")).be.true();
    });
    it("should keep it when another language changes (#1018)", async function () {
      await setAndSave(editor, { version: article.version, markdownDE: "Zeile 1\r\nZeile 2 korrigiert", markdownEN: "Line 1\r\nLine 2" });
      await reload();
      should(article.markdownDE).eql("Zeile 1\nZeile 2 korrigiert");
      should(article.isTranslatedAutomated("EN")).be.true();
    });
    it("should not log a change for a text stored with \\r\\n before #1187", async function () {
      await setAndSave(editor, { version: article.version, markdownDE: "Alt 1\r\nAlt 2" });
      // simulate an old row: write \r\n directly, bypassing the normalisation
      article.markdownDE = "Alt 1\r\nAlt 2";
      await new Promise((resolve, reject) => article.save((err) => err ? reject(err) : resolve()));
      await reload();
      const before = await logModule.find({ oid: article.id, property: "markdownDE" });
      should(before.length).be.above(0);
      await setAndSave(deepl, { version: article.version, markdownDE: "Alt 1\r\nAlt 2 " });
      const after = await logModule.find({ oid: article.id, property: "markdownDE" });
      should(after.length).eql(before.length);
    });
    it("should drop it when the translated text itself changes", async function () {
      await setAndSave(editor, { version: article.version, markdownEN: "Line 1\r\nLine 2 edited" });
      await reload();
      should(article.isTranslatedAutomated("EN")).be.false();
    });
  });
  describe("Copy Articles", function() {
    before(function (bddone) {
      testutil.importData({
        clear: true,
        blog: [{ name: "WN1", exportedDE: true, status: "edit" },
          { name: "WNclosed", status: "closed" },
          { name: "WN2", status: "open" },
          { name: "CopyToBlog", status: "open" },
          { name: "CopyToClosedES", status: "edit", closeES: true, exportedEN: true }],
        article: [{ blog: "WN1", title: "first", id: 1 },
          { blog: "WN2", title: "second", categoryEN: "cat", markdownEN: "ENMarkdown", markdownDE: "DEMarkdown", markdownES: "ESMarkdown", id: 2 },
          { blog: "WNclosed", title: "third", id: 3 },
          { blog: "WN1", title: "forth", id: 4 },
          { blog: "WrongBlog", title: "fifth", categoryEN: "cat", id: 5 }],
        change: [{ blog: "WN1", property: "collection", user: "test", oid: 1, table: "article" },
          { blog: "WN2", property: "collection", user: "test", oid: 2, table: "article" },
          { blog: "WN2", property: "collection", user: "test", oid: 2, table: "article" },
          { blog: "WN2", property: "collection", user: "test", oid: 2, table: "article" },
          { blog: "WNclosed", property: "collection", user: "test", oid: 3, table: "article" },
          { blog: "WN2", property: "collection", user: "test2", oid: 4, table: "article" },
          { blog: "WrongBlog", property: "markdownDE", user: "test", oid: 5, table: "article" }]
      }, bddone);
    });
    it("should copy an article to another blog", function(bddone) {
      articleModule.findById(2, function(err, article) {
        should.not.exist(err);
        article.copyToBlog("CopyToBlog", ["DE", "EN"], function(err) {
          should.not.exist(err);
          articleModule.findOne({ blog: "CopyToBlog" }, function(err, article) {
            should.not.exist(err);
            should(article).eql({
              id: "6",
              categoryEN: "cat",
              title: "second",
              originArticleId: "2",
              blog: "CopyToBlog",
              markdownDE: "Former Text:\n\nDEMarkdown",
              markdownEN: "Former Text:\n\nENMarkdown",
              version: 1
            });
            bddone();
          });
        });
      });
    });
    it("should set no translation for empty closed languages of the target blog", function(bddone) {
      articleModule.findById(2, function(err, article) {
        should.not.exist(err);
        article.copyToBlog("CopyToClosedES", ["DE"], function(err) {
          should.not.exist(err);
          articleModule.findOne({ blog: "CopyToClosedES" }, function(err, copy) {
            should.not.exist(err);
            should(copy.markdownDE).eql("Former Text:\n\nDEMarkdown");
            should(copy.markdownEN).eql("no translation");
            should(copy.markdownES).eql("no translation");
            should(copy.markdownFR).be.undefined();
            bddone();
          });
        });
      });
    });
  });
});
