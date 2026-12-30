


import should from "should";
import sinon from "sinon";
import nock from "nock";
import fs from "fs";
import path from "path";
import mockdate from "mockdate";
import config from "../config.js";


import testutil from "./testutil.js";

import articleModule from "../model/article.js";
import blogModule from "../model/blog.js";
import userModule from "../model/user.js";

import { MailReceiverForTestOnly, initialiseMailReceiver } from "../notification/mailReceiver.js";
import { convert } from "html-to-text";

import messageCenter from "../notification/messageCenter.js";




messageCenter.initialise();
const logFile = path.join(config.getDirName(), "maillogTest.log");


// Footer of a notification mail: the setting that caused it and the way
// to switch it off. label null = mail to a guest mentioned by name.
const PROFILE_URL = "https://localhost:35043/usert/self";
function reasonFooter(label, detail) {
  const link = "<a href=\"" + PROFILE_URL + "\">click here</a>";
  let text;
  if (label === null) {
    text = "You get this mail because you were mentioned in a comment. To stop mails from OSMBC, " + link + " to open your OSMBC profile and delete your email address.";
  } else {
    text = "You get this mail because of your OSMBC setting \"" + label + "\"" + (detail ? " (" + detail + ")" : "") + ". " +
      "To stop these mails, " + link + " to open your OSMBC profile and change the setting \"" + label + "\".";
  }
  return "<hr><p class=\"osmbc-mail-reason\">" + text + "</p>";
}
// a setting without a field in the profile (only "Blog Status Change")
function withHiddenReason(mail, label) {
  const footer = "<hr><p class=\"osmbc-mail-reason\">You get this mail because of your OSMBC setting \"" + label + "\". " +
    "This setting is not shown in the profile; to stop these mails, ask an OSMBC admin.</p>";
  return Object.assign({}, mail, { html: mail.html + footer, text: mail.text + "\n\n" + convert(footer) });
}
function withReason(mail, label, detail) {
  const footer = reasonFooter(label, detail);
  return Object.assign({}, mail, { html: mail.html + footer, text: mail.text + "\n\n" + convert(footer) });
}

describe("notification/mailReceiver", function() {
  function mailResultsEqual(mailChecker, expectedMails) {
    should(mailChecker.callCount).eql(expectedMails.length);
    for (let k = 0; k < mailChecker.callCount; k++) {
      const result = mailChecker.getCall(k).args[0];
      expectedMails = expectedMails.filter((item) => {
        for (const key in item) {
          if (item[key] !== result[key]) {
            return true;
          }
        }
        return false;
      });
    }
    should(expectedMails.length).eql(0);
  }
  before(function (bddone) {
    testutil.clearDB(bddone);
    nock("https://missingmattermost.example.com/")
      .post(/\/services\/.*/)
      .times(999)
      .reply(200, "ok");
  });

  after(function (bddone) {
    nock.cleanAll();
    bddone();
  });

  describe("articles", function() {
    let mailChecker;
    afterEach(function (bddone) {
      mailChecker.restore();
      bddone();
    });

    beforeEach(function (bddone) {
      if (fs.existsSync(logFile)) fs.unlinkSync(logFile);
      mailChecker = sinon.stub(MailReceiverForTestOnly.transporter, "sendMail")
        .callsFake(function(obj, doit) { return doit(null, { response: "t" }); });
      testutil.importData({
        clear: true,
        blog: [{ name: "WN789", status: "open" }],
        user: [{ OSMUser: "UserNewCollection", email: "UserNewCollection@mail.bc", access: "full", mailNewCollection: "true" },
          { OSMUser: "UserAllComment", email: "UserAllComment@mail.bc", access: "full", mailAllComment: "true" },
          { OSMUser: "UserMailDeUser3", email: "UserMailDeUser3@mail.bc", access: "full", mailComment: ["DE", "UserMailDeUser3"] },
          { OSMUser: "UserMailDeUser3General", email: "UserMailDeUser3General@mail.bc", access: "full", mailCommentGeneral: "true", mailComment: ["DE", "UserMailDeUser3General"] },
          { OSMUser: "User4", email: "user4@mail.bc", access: "full", mailComment: ["User4"] },
          { OSMUser: "User5", access: "full", mailAllComment: "true" },
          { OSMUser: "User6", access: "full", mailBlogStatusChange: "true" },
          { OSMUser: "UserGuest", access: "guest", email: "user@guest.tol" },
          { OSMUser: "forename surname", access: "full", email: "forename.surname@mail.com", mailComment: ["forename surname"] }]
      }, bddone);
    });
    it("[USR-07.1] should send out mail, when collecting article", function (bddone) {
      articleModule.createNewArticle(function(err, article) {
        should.not.exist(err);
        article.setAndSave({ OSMUser: "testuser" }, { version: 1, blog: "WN789", collection: "newtext", title: "Test Title" }, function(err) {
          should.not.exist(err);
          should(mailChecker.callCount).eql(1);
          should(mailChecker.calledOnce).be.True();
          const result = mailChecker.getCall(0).args[0];
          const expectedMail = '<h2>Change in article of WN789</h2><p>Article <a href="https://localhost:35043/article/1">Test Title</a> was changed by testuser </p><h3>Blog was added</h3><p>WN789</p><h3>Collection was added</h3><p>newtext</p><h3>Title was added</h3><p>Test Title</p>';
          should(result).eql(withReason(
            {
              from: "noreply@gmail.com",
              to: "UserNewCollection@mail.bc",
              subject: "[TESTBC] WN789 added: Test Title",
              html: expectedMail,
              text: "CHANGE IN ARTICLE OF WN789\n\nArticle Test Title [https://localhost:35043/article/1] was changed by testuser\n\n\nBLOG WAS ADDED\n\nWN789\n\n\nCOLLECTION WAS ADDED\n\nnewtext\n\n\nTITLE WAS ADDED\n\nTest Title"
            }, "New Submissions"));
          bddone();
        });
      });
    });
    it("[USR-07.6] should send out mail, when adding a comment", function (bddone) {
      articleModule.createNewArticle({ blog: "WN278", title: "To Add A Comment" }, function(err, article) {
        should.not.exist(err);
        article.addCommentFunction({ OSMUser: "testuser" }, "Information for none", function(err) {
          should.not.exist(err);
          should(mailChecker.callCount).eql(1);
          // First Mail Check
          const result = mailChecker.getCall(0).args[0];
          const expectedMail = {
            html: '<h2>Change in article of WN278</h2><p>Article <a href="https://localhost:35043/article/1">To Add A Comment</a> was changed by testuser </p><h3>comment was added</h3><p>Information for none</p>',
            text: "CHANGE IN ARTICLE OF WN278\n\nArticle To Add A Comment [https://localhost:35043/article/1] was changed by\ntestuser\n\n\nCOMMENT WAS ADDED\n\nInformation for none",
            from: "noreply@gmail.com",
            to: "UserAllComment@mail.bc",
            subject: "[TESTBC] WN278 comment: To Add A Comment"
          };
          should(result).eql(withReason(expectedMail, "Mail All Comments"));
          bddone();
        });
      });
    });

    it("[USR-07.6] should send out mail, when adding a comment for a user", function (bddone) {
      articleModule.createNewArticle({ blog: "WN278", title: "To Add A Comment" }, function(err, article) {
        should.not.exist(err);
        article.addCommentFunction({ OSMUser: "testuser" }, "Information for @User4 and @EN", function(err) {
          should.not.exist(err);
          should(mailChecker.callCount).eql(2);
          // First Mail Check

          const expectedMail = {
            html: '<h2>Change in article of WN278</h2><p>Article <a href="https://localhost:35043/article/1">To Add A Comment</a> was changed by testuser </p><h3>comment was added</h3><p>Information for @User4 and @EN</p>',
            text: "CHANGE IN ARTICLE OF WN278\n\nArticle To Add A Comment [https://localhost:35043/article/1] was changed by\ntestuser\n\n\nCOMMENT WAS ADDED\n\nInformation for @User4 and @EN",
            from: "noreply@gmail.com",
            to: "UserAllComment@mail.bc",
            subject: "[TESTBC] WN278 comment: To Add A Comment"
          };
          let result = mailChecker.getCall(0).args[0];
          should(result).eql(withReason(expectedMail, "Mail All Comments"));

          result = mailChecker.getCall(1).args[0];
          expectedMail.to = "user4@mail.bc";
          should(result).eql(withReason(expectedMail, "Mail for mentions", "@User4"));
          bddone();
        });
      });
    });
    it("[USR-07.6] should send out mail, when adding a comment for a user with space in name", function (bddone) {
      articleModule.createNewArticle({ blog: "WN278", title: "To Add A Comment" }, function(err, article) {
        should.not.exist(err);
        article.addCommentFunction({ OSMUser: "testuser" }, "Information for @forename surname and @EN", function(err) {
          should.not.exist(err);
          const expectedMail = [withReason({
            html: '<h2>Change in article of WN278</h2><p>Article <a href="https://localhost:35043/article/1">To Add A Comment</a> was changed by testuser </p><h3>comment was added</h3><p>Information for @forename surname and @EN</p>',
            text: "CHANGE IN ARTICLE OF WN278\n\nArticle To Add A Comment [https://localhost:35043/article/1] was changed by\ntestuser\n\n\nCOMMENT WAS ADDED\n\nInformation for @forename surname and @EN",
            from: "noreply@gmail.com",
            to: "UserAllComment@mail.bc",
            subject: "[TESTBC] WN278 comment: To Add A Comment"
          }, "Mail All Comments"),
          withReason({
            html: '<h2>Change in article of WN278</h2><p>Article <a href="https://localhost:35043/article/1">To Add A Comment</a> was changed by testuser </p><h3>comment was added</h3><p>Information for @forename surname and @EN</p>',
            text: "CHANGE IN ARTICLE OF WN278\n\nArticle To Add A Comment [https://localhost:35043/article/1] was changed by\ntestuser\n\n\nCOMMENT WAS ADDED\n\nInformation for @forename surname and @EN",
            from: "noreply@gmail.com",
            to: "forename.surname@mail.com",
            subject: "[TESTBC] WN278 comment: To Add A Comment"
          }, "Mail for mentions", "@forename surname")];
          mailResultsEqual(mailChecker, expectedMail);
          bddone();
        });
      });
    });
    it("[USR-07.6] should send out mail, when adding a comment for a guest user", function (bddone) {
      articleModule.createNewArticle({ blog: "WN278", title: "To Add A Comment" }, function(err, article) {
        should.not.exist(err);
        article.addCommentFunction({ OSMUser: "testuser" }, "Information for @userguest", function(err) {
          should.not.exist(err);
          should(mailChecker.callCount).eql(2);
          // First Mail Check

          const expectedMail = [withReason({
            html: '<h2>Change in article of WN278</h2><p>Article <a href="https://localhost:35043/article/1">To Add A Comment</a> was changed by testuser </p><h3>comment was added</h3><p>Information for @userguest</p>',
            text: "CHANGE IN ARTICLE OF WN278\n\nArticle To Add A Comment [https://localhost:35043/article/1] was changed by\ntestuser\n\n\nCOMMENT WAS ADDED\n\nInformation for @userguest",
            from: "noreply@gmail.com",
            to: "UserAllComment@mail.bc",
            subject: "[TESTBC] WN278 comment: To Add A Comment"
          }, "Mail All Comments"),
          withReason({
            html: '<h2>Change in article of WN278</h2><p>Article <a href="https://localhost:35043/article/1">To Add A Comment</a> was changed by testuser </p><h3>comment was added</h3><p>Information for @userguest</p>',
            text: "CHANGE IN ARTICLE OF WN278\n\nArticle To Add A Comment [https://localhost:35043/article/1] was changed by\ntestuser\n\n\nCOMMENT WAS ADDED\n\nInformation for @userguest",
            from: "noreply@gmail.com",
            to: "user@guest.tol",
            subject: "[TESTBC] WN278 comment: To Add A Comment"
          }, null)];
          mailResultsEqual(mailChecker, expectedMail);
          bddone();
        });
      });
    });

    it("[USR-07.6] should send out mail, when adding a comment in general Mode (by mention)", function (bddone) {
      articleModule.createNewArticle({ blog: "WN278", title: "To Add A Comment", commentList: [{ user: "test", text: "@UserMailDeUser3General" }] }, function(err, article) {
        should.not.exist(err);
        article.addCommentFunction({ OSMUser: "testuser" }, "Information for none", function(err) {
          should.not.exist(err);

          const expectedMail = [withReason({
            html: '<h2>Change in article of WN278</h2><p>Article <a href="https://localhost:35043/article/1">To Add A Comment</a> was changed by testuser </p><h3>comment was added</h3><p>Information for none</p>',
            text: "CHANGE IN ARTICLE OF WN278\n\nArticle To Add A Comment [https://localhost:35043/article/1] was changed by\ntestuser\n\n\nCOMMENT WAS ADDED\n\nInformation for none",
            from: "noreply@gmail.com",
            to: "UserAllComment@mail.bc",
            subject: "[TESTBC] WN278 comment: To Add A Comment"
          }, "Mail All Comments"),
          withReason({
            html: '<h2>Change in article of WN278</h2><p>Article <a href="https://localhost:35043/article/1">To Add A Comment</a> was changed by testuser </p><h3>comment was added</h3><p>Information for none</p>',
            text: "CHANGE IN ARTICLE OF WN278\n\nArticle To Add A Comment [https://localhost:35043/article/1] was changed by\ntestuser\n\n\nCOMMENT WAS ADDED\n\nInformation for none",
            from: "noreply@gmail.com",
            to: "UserMailDeUser3General@mail.bc",
            subject: "[TESTBC] WN278 comment: To Add A Comment"
          }, "Thread Mentioning", "@UserMailDeUser3General")];
          mailResultsEqual(mailChecker, expectedMail);

          bddone();
        });
      });
    });
    it("[USR-07.6] should send out mail, when adding a comment in general Mode (by participation)", function (bddone) {
      articleModule.createNewArticle({ blog: "WN278", title: "To Add A Comment", commentList: [{ user: "UserMailDeUser3General", text: "First Comment text" }] }, function(err, article) {
        should.not.exist(err);
        article.addCommentFunction({ OSMUser: "testuser" }, "Information for none", function(err) {
          should.not.exist(err);
          const expectedMail = [
            withReason({
              from: "noreply@gmail.com",
              to: "UserAllComment@mail.bc",
              subject: "[TESTBC] WN278 comment: To Add A Comment",
              html: '<h2>Change in article of WN278</h2><p>Article <a href="https://localhost:35043/article/1">To Add A Comment</a> was changed by testuser </p><h3>comment was added</h3><p>Information for none</p>',
              text: "CHANGE IN ARTICLE OF WN278\n\nArticle To Add A Comment [https://localhost:35043/article/1] was changed by\ntestuser\n\n\nCOMMENT WAS ADDED\n\nInformation for none"
            }, "Mail All Comments"),
            withReason({
              from: "noreply@gmail.com",
              to: "UserMailDeUser3General@mail.bc",
              subject: "[TESTBC] WN278 comment: To Add A Comment",
              html: '<h2>Change in article of WN278</h2><p>Article <a href="https://localhost:35043/article/1">To Add A Comment</a> was changed by testuser </p><h3>comment was added</h3><p>Information for none</p>',
              text: "CHANGE IN ARTICLE OF WN278\n\nArticle To Add A Comment [https://localhost:35043/article/1] was changed by\ntestuser\n\n\nCOMMENT WAS ADDED\n\nInformation for none"
            }, "Thread Mentioning", "@UserMailDeUser3General")
          ];
          mailResultsEqual(mailChecker, expectedMail);
          bddone();
        });
      });
    });
    it("[USR-07.6] should send out mail, when changing a comment", function (bddone) {
      articleModule.createNewArticle({ blog: "WN278", title: "To Add A Comment" }, function(err, article) {
        should.not.exist(err);
        article.addCommentFunction({ OSMUser: "testuser" }, "Information for none", function(err) {
          should.not.exist(err);
          article.editComment({ OSMUser: "testuser" }, 0, "Information for @UserMailDeUser3", function(err) {
            should.not.exist(err);

            const expectedMails =
            [
              withReason({
                from: "noreply@gmail.com",
                to: "UserAllComment@mail.bc",
                subject: "[TESTBC] WN278 comment: To Add A Comment",
                html: '<h2>Change in article of WN278</h2><p>Article <a href="https://localhost:35043/article/1">To Add A Comment</a> was changed by testuser </p><h3>comment was added</h3><p>Information for none</p>',
                text: "CHANGE IN ARTICLE OF WN278\n\nArticle To Add A Comment [https://localhost:35043/article/1] was changed by\ntestuser\n\n\nCOMMENT WAS ADDED\n\nInformation for none"
              }, "Mail All Comments"),
              withReason({
                from: "noreply@gmail.com",
                to: "UserAllComment@mail.bc",
                subject: "[TESTBC] WN278 comment: To Add A Comment",
                html: "<h2>Change in article of WN278</h2><p>Article <a href=\"https://localhost:35043/article/1\">To Add A Comment</a> was changed by testuser </p><h3>comment was changed</h3><p>Information for @UserMailDeUser3</p>",
                text: "CHANGE IN ARTICLE OF WN278\n\nArticle To Add A Comment [https://localhost:35043/article/1] was changed by\ntestuser\n\n\nCOMMENT WAS CHANGED\n\nInformation for @UserMailDeUser3"
              }, "Mail All Comments"),
              withReason({
                from: "noreply@gmail.com",
                to: "UserMailDeUser3@mail.bc",
                subject: "[TESTBC] WN278 comment: To Add A Comment",
                html: "<h2>Change in article of WN278</h2><p>Article <a href=\"https://localhost:35043/article/1\">To Add A Comment</a> was changed by testuser </p><h3>comment was changed</h3><p>Information for @UserMailDeUser3</p>",
                text: "CHANGE IN ARTICLE OF WN278\n\nArticle To Add A Comment [https://localhost:35043/article/1] was changed by\ntestuser\n\n\nCOMMENT WAS CHANGED\n\nInformation for @UserMailDeUser3"
              }, "Mail for mentions", "@UserMailDeUser3")
            ];
            mailResultsEqual(mailChecker, expectedMails);

            bddone();
          });
        });
      });
    });
    it("[USR-07.6] should send a mail for an edited comment by Thread Mentioning, like for a new one", function (bddone) {
      articleModule.createNewArticle({ blog: "WN278", title: "Thread", commentList: [{ user: "UserMailDeUser3General", text: "First Comment text" }] }, function(err, article) {
        should.not.exist(err);
        article.addCommentFunction({ OSMUser: "testuser" }, "Information for none", function(err) {
          should.not.exist(err);
          mailChecker.resetHistory();
          article.editComment({ OSMUser: "testuser" }, 1, "Information changed", function(err) {
            should.not.exist(err);
            const mail = {
              from: "noreply@gmail.com",
              subject: "[TESTBC] WN278 comment: Thread",
              html: "<h2>Change in article of WN278</h2><p>Article <a href=\"https://localhost:35043/article/1\">Thread</a> was changed by testuser </p><h3>comment was changed</h3><p>Information changed</p>",
              text: "CHANGE IN ARTICLE OF WN278\n\nArticle Thread [https://localhost:35043/article/1] was changed by testuser\n\n\nCOMMENT WAS CHANGED\n\nInformation changed"
            };
            mailResultsEqual(mailChecker, [
              withReason(Object.assign({ to: "UserAllComment@mail.bc" }, mail), "Mail All Comments"),
              withReason(Object.assign({ to: "UserMailDeUser3General@mail.bc" }, mail), "Thread Mentioning", "@UserMailDeUser3General")
            ]);
            bddone();
          });
        });
      });
    });
  });
  describe("blogs", function() {
    let oldtransporter;
    let mailChecker;
    afterEach(function (bddone) {
      MailReceiverForTestOnly.transporter.sendMail = oldtransporter;
      mockdate.reset();
      bddone();
    });

    beforeEach(function (bddone) {
      mockdate.set(new Date("2016-05-25T20:00:00Z"));
      oldtransporter = MailReceiverForTestOnly.transporter.sendMail;
      mailChecker = sinon.spy(function(obj, doit) { return doit(null, { response: "t" }); });
      MailReceiverForTestOnly.transporter.sendMail = mailChecker;
      testutil.importData({
        clear: true,
        user: [{ OSMUser: "User1", email: "user1@mail.bc", access: "full", mailBlogStatusChange: "true" },
          { OSMUser: "User2", email: "user2@mail.bc", access: "full", mailBlogStatusChange: "true" },
          { OSMUser: "User3", email: "user3@mail.bc", access: "full", mailBlogLanguageStatusChange: ["EN", "ES"] },
          { OSMUser: "User4", email: "user4@mail.bc", access: "full" },
          { OSMUser: "User5", access: "full", mailBlogStatusChange: "true" }]
      }, bddone);
    });
    it("should send out mail when creating a blog", function (bddone) {
      blogModule.createNewBlog({ OSMUser: "testuser" }, function(err) {
        should.not.exist(err);

        const expectedMails = [withHiddenReason({
          from: "noreply@gmail.com",
          subject: "[TESTBC] WN251 was created",
          html: '<h2>Blog WN251 changed.</h2><p>Blog <a href="https://localhost:35043/blog/WN251">WN251</a> was changed by testuser</p><table id=\"valuetable\"><tr><th>Key</th><th>Value</th></tr><tr><td>name</td><td>WN251</td></tr><tr><td>status</td><td>open</td></tr><tr><td>startDate</td><td>2016-05-26T20:00:00.000Z</td></tr><tr><td>endDate</td><td>2016-06-01T20:00:00.000Z</td></tr></table>',
          text: "BLOG WN251 CHANGED.\n\nBlog WN251 [https://localhost:35043/blog/WN251] was changed by testuser\n\nKEY         VALUE\nname        WN251\nstatus      open\nstartDate   2016-05-26T20:00:00.000Z\nendDate     2016-06-01T20:00:00.000Z"
        }, "Blog Status Change"), withHiddenReason({
          from: "noreply@gmail.com",
          subject: "[TESTBC] WN251 was created",
          html: '<h2>Blog WN251 changed.</h2><p>Blog <a href="https://localhost:35043/blog/WN251">WN251</a> was changed by testuser</p><table id=\"valuetable\"><tr><th>Key</th><th>Value</th></tr><tr><td>name</td><td>WN251</td></tr><tr><td>status</td><td>open</td></tr><tr><td>startDate</td><td>2016-05-26T20:00:00.000Z</td></tr><tr><td>endDate</td><td>2016-06-01T20:00:00.000Z</td></tr></table>',
          text: "BLOG WN251 CHANGED.\n\nBlog WN251 [https://localhost:35043/blog/WN251] was changed by testuser\n\nKEY         VALUE\nname        WN251\nstatus      open\nstartDate   2016-05-26T20:00:00.000Z\nendDate     2016-06-01T20:00:00.000Z"
        }, "Blog Status Change")];

        mailResultsEqual(mailChecker, expectedMails);
        bddone();
      });
    });
    it("should send out mail when change blog status", function (bddone) {
      blogModule.createNewBlog({ OSMUser: "testuser" }, function(err, blog) {
        should.not.exist(err);
        // reset sinon spy:
        const mailChecker = sinon.spy(function(obj, doit) { return doit(null, { response: "t" }); });
        MailReceiverForTestOnly.transporter.sendMail = mailChecker;
        blog.setAndSaveIncludingState({ OSMUser: "testuser" }, { status: "edit" }, function(err) {
          should.not.exist(err);

          const expectedResults = [withHiddenReason({
            from: "noreply@gmail.com",
            subject: "[TESTBC] WN251 changed status to edit",
            html: '<h2>Blog WN251 changed.</h2><p>Blog <a href="https://localhost:35043/blog/WN251">WN251</a> was changed by testuser</p><table id=\"valuetable\"><tr><th>Key</th><th>Value</th></tr><tr><td>status</td><td>edit</td></tr></table>',
            text: "BLOG WN251 CHANGED.\n\nBlog WN251 [https://localhost:35043/blog/WN251] was changed by testuser\n\nKEY      VALUE\nstatus   edit"
          }, "Blog Status Change"), withHiddenReason({
            from: "noreply@gmail.com",
            subject: "[TESTBC] WN251 changed status to edit",
            html: '<h2>Blog WN251 changed.</h2><p>Blog <a href="https://localhost:35043/blog/WN251">WN251</a> was changed by testuser</p><table id=\"valuetable\"><tr><th>Key</th><th>Value</th></tr><tr><td>status</td><td>edit</td></tr></table>',
            text: "BLOG WN251 CHANGED.\n\nBlog WN251 [https://localhost:35043/blog/WN251] was changed by testuser\n\nKEY      VALUE\nstatus   edit"
          }, "Blog Status Change")];

          mailResultsEqual(mailChecker, expectedResults);

          bddone();
        });
      });
    });
    it("should send out mail when review status is set", function (bddone) {
      blogModule.createNewBlog({ OSMUser: "testuser" }, { name: "blog", status: "edit" }, function(err, blog) {
        should.not.exist(err);
        // reset sinon spy:
        const mailChecker = sinon.spy(function(obj, doit) { return doit(null, { response: "t" }); });
        MailReceiverForTestOnly.transporter.sendMail = mailChecker;
        blog.addReviewComment("ES", { OSMUser: "testuser" }, "I have reviewed", function(err) {
          should.not.exist(err);

          const expectedMail = '<h2>blog (ES) was reviewed by testuser</h2><p><span>Issue </span><a href="https://localhost:35043/blog/blog">blog</a><span> was changed by testuser</span></p><p>Review comment:</p><p>I have reviewed</p>';
          const expectedText = "BLOG (ES) WAS REVIEWED BY TESTUSER\n\nIssue blog [https://localhost:35043/blog/blog] was changed by testuser\n\nReview comment:\n\nI have reviewed";
          mailResultsEqual(mailChecker, [withReason({
            from: "noreply@gmail.com",
            to: "user3@mail.bc",
            subject: "[TESTBC] blog(ES) has been reviewed by user testuser",
            html: expectedMail,
            text: expectedText
          }, "Mail Change in Review Status", "ES")]);

          bddone();
        });
      });
    });
    for (const [text, action, shown] of [["better", "changed", "Review comment: better"], ["", "deleted", "Deleted review comment: good"]]) {
      it("[BLOG-07] should send out mail when a review comment is " + action, async function () {
        const user = { OSMUser: "testuser" };
        const blog = await blogModule.createNewBlog(user, { name: "blog", status: "edit", reviewCommentES: [{ user: "testuser", text: "good" }] });
        const mailChecker = sinon.spy(function(obj, doit) { return doit(null, { response: "t" }); });
        MailReceiverForTestOnly.transporter.sendMail = mailChecker;
        await new Promise((resolve, reject) => blog.editReviewComment("ES", user, 0, { text: text }, (err) => err ? reject(err) : resolve()));

        // mails are fire and forget, the template is rendered later
        for (let i = 0; i < 100 && !mailChecker.called; i++) await new Promise((resolve) => setTimeout(resolve, 10));
        const mail = mailChecker.firstCall.args[0];
        should(mail.subject).eql("[TESTBC] blog(ES) review comment " + action + " by user testuser");
        should(mail.text.replace(/\s+/g, " ")).containEql(shown);
      });
    }
    it("[BLOG-06] should mail a comment that reads like a status as a comment", async function () {
      const user = { OSMUser: "testuser" };
      const blog = await blogModule.createNewBlog(user, { name: "blog", status: "edit" });
      const mailChecker = sinon.spy(function(obj, doit) { return doit(null, { response: "t" }); });
      MailReceiverForTestOnly.transporter.sendMail = mailChecker;
      await new Promise((resolve, reject) => blog.addReviewComment("ES", user, "markexported", (err) => err ? reject(err) : resolve()));

      for (let i = 0; i < 100 && !mailChecker.called; i++) await new Promise((resolve) => setTimeout(resolve, 10));
      const text = mailChecker.firstCall.args[0].text.replace(/\s+/g, " ");
      should(text).containEql("Review comment: markexported");
      should(text).not.containEql("REVIEW FINISHED");
    });
    it("should send out mail when review is marked as exported", function (bddone) {
      blogModule.createNewBlog({ OSMUser: "testuser" }, { name: "blog", status: "edit" }, function(err, blog) {
        should.not.exist(err);
        // reset sinon spy:
        const mailChecker = sinon.spy(function(obj, doit) { return doit(null, { response: "t" }); });
        MailReceiverForTestOnly.transporter.sendMail = mailChecker;
        blog.markExported("ES", { OSMUser: "testuser" }, function(err) {
          should.not.exist(err);
          const expectedMail = '<h2>blog (ES): review finished.</h2><p><span>testuser has finished the review of issue </span><a href="https://localhost:35043/blog/blog">blog</a></p>';
          const expectedText = "BLOG (ES): REVIEW FINISHED.\n\ntestuser has finished the review of issue blog\n[https://localhost:35043/blog/blog]";

          mailResultsEqual(mailChecker, [withReason({
            from: "noreply@gmail.com",
            to: "user3@mail.bc",
            subject: "[TESTBC] blog(ES) is exported to WordPress",
            html: expectedMail,
            text: expectedText
          }, "Mail Change in Review Status", "ES")]);
          bddone();
        });
      });
    });
    it("should send out mail when blog is closed", function (bddone) {
      blogModule.createNewBlog({ OSMUser: "testuser" }, { name: "blog", status: "edit" }, true, function(err, blog) {
        should.not.exist(err);
        // reset sinon spy:
        const mailChecker = sinon.spy(function(obj, doit) { return doit(null, { response: "t" }); });
        MailReceiverForTestOnly.transporter.sendMail = mailChecker;
        blog.closeLanguage("ES", { OSMUser: "testuser" }, function(err) {
          should.not.exist(err);
          const expectedMail = '<h2>blog was closed for ES.</h2><p>Issue <a href=\"https://localhost:35043/blog/blog\">blog</a>(ES) was closed by testuser.</p>';
          const expectedText = "BLOG WAS CLOSED FOR ES.\n\nIssue blog [https://localhost:35043/blog/blog](ES) was closed by testuser.";

          mailResultsEqual(mailChecker, [withReason({
            from: "noreply@gmail.com",
            to: "user3@mail.bc",
            subject: "[TESTBC] blog(ES) has been closed by user testuser",
            html: expectedMail,
            text: expectedText
          }, "Mail Change in Review Status", "ES")]);
          bddone();
        });
      });
    });
  });
  describe("users", function() {
    let oldtransporter;
    beforeEach(function (bddone) {
      oldtransporter = MailReceiverForTestOnly.transporter.sendMail;
      const mailChecker = sinon.spy(function(obj, doit) { return doit(null, { response: "t" }); });
      MailReceiverForTestOnly.transporter.sendMail = mailChecker;
      testutil.importData({
        clear: true,
        user: [{ OSMUser: "WelcomeMe", email: "none" },
          { OSMUser: "InviteYou", email: "invite@mail.org" }]
      }, bddone);
    });
    afterEach(function (bddone) {
      MailReceiverForTestOnly.transporter.sendMail = oldtransporter;
      bddone();
    });
    it("should send out an email when changing email", function (bddone) {
      const mailChecker =  sinon.spy(function(obj, doit) { return doit(null, { response: "t" }); });
      MailReceiverForTestOnly.transporter.sendMail = mailChecker;

      userModule.findOne({ OSMUser: "WelcomeMe" }, function(err, user) {
        should.not.exist(err);
        // First set a new EMail Adress for the WecomeMe user, by InviteYou.
        user.setAndSave({ OSMUser: "WelcomeMe" }, { email: "WelcomeMe@newemail.org" }, function (err) {
          should.not.exist(err);
          setTimeout(function () {
            should(typeof (mailChecker)).eql("function");
            should(mailChecker.called).be.True();
            const result = mailChecker.getCall(0).args[0];
            const code = user.emailValidationKey;
            const expectedMail = '<h2>Welcome </h2><p>You have entered your email address in OSMBC.</p><p>If you would like to use this email address for OSMBC click on this link: <a href="https://localhost:35043/usert/1?validation=' + code + '">LINK TO VALIDATE YOUR EMAIL</a>. This will lead you to your user settings.</p><p>If you would like to check your User Settings without accepting the new email go to <a href="https://localhost:35043/usert/1">User Settings</a>.</p><p>OSMBC has a wide range of email settings, read the descriptions carefully so that your mailbox does not overflow.</p><p>Thanks for supporting weeklyOSM & Wochennotiz.</p><p>Have fun with OSMBC. </p><p>Christoph (TheFive).</p>';

            const expectedText = "WELCOME\n\nYou have entered your email address in OSMBC.\n\nIf you would like to use this email address for OSMBC click on this link: LINK\nTO VALIDATE YOUR EMAIL\n[https://localhost:35043/usert/1?validation=" + code + "].\nThis will lead you to your user settings.\n\nIf you would like to check your User Settings without accepting the new email go\nto User Settings [https://localhost:35043/usert/1].\n\nOSMBC has a wide range of email settings, read the descriptions carefully so\nthat your mailbox does not overflow.\n\nThanks for supporting weeklyOSM & Wochennotiz.\n\nHave fun with OSMBC.\n\nChristoph (TheFive).";

            should(result.html).eql(expectedMail);
            should(result.text).eql(expectedText);
            should(mailChecker.getCall(0).args[0]).eql(
              {
                from: "noreply@gmail.com",
                to: "WelcomeMe@newemail.org",
                subject: "[TESTBC] Welcome to OSMBC",
                html: expectedMail,
                text: expectedText
              });

            // Email is send out, now check email Verification first with wrong code
            user.validateEmail({ OSMUser: "WelcomeMe" }, "wrong code", function(err) {
              const expectedErr = new Error("Wrong Validation Code for EMail for user >WelcomeMe<");
              expectedErr.status = 409;
              should(expectedErr).eql(err);

              user.validateEmail({ OSMUser: "Not Me" }, code, function(err) {
                const expectedErr = new Error("Wrong User: expected >WelcomeMe< given >Not Me<");
                expectedErr.status = 409;
                should(err).eql(expectedErr);
                // and now with correct code
                user.validateEmail({ OSMUser: "WelcomeMe" }, code, function(err) {
                  should.not.exist(err);
                  should(user.email).eql("WelcomeMe@newemail.org");
                  should.not.exist(user.emailValidationKey);
                  bddone();
                });
              });
            });
          }, 500);
        });
      });
    });
  });
  describe("article notifications by kind (#1170)", function() {
    let mailChecker;
    const editor = { OSMUser: "Editor", access: "full" };
    const guest = { OSMUser: "Visitor", access: "guest" };
    beforeEach(function (bddone) {
      mailChecker = sinon.stub(MailReceiverForTestOnly.transporter, "sendMail")
        .callsFake(function(obj, doit) { return doit(null, { response: "t" }); });
      // only the users of this block receive mails
      initialiseMailReceiver([]);
      testutil.importData({
        clear: true,
        blog: [{ name: "WN1", status: "open" }],
        user: [{ OSMUser: "AllNew", email: "allnew@mail.bc", access: "full", notifyNewCollection: "all", notifyCollectionChange: "off" },
          { OSMUser: "GuestWatcher", email: "guestwatcher@mail.bc", access: "full", notifyNewCollection: "guest", notifyCollectionChange: "guest", notifyGuestTextChange: "true" },
          { OSMUser: "EditorWatcher", email: "editorwatcher@mail.bc", access: "full", notifyNewCollection: "editor", notifyCollectionChange: "off" },
          { OSMUser: "OnlyMattermost", email: "onlymattermost@mail.bc", access: "full", notifyNewCollection: "all", notifyVia: "mattermost" },
          { OSMUser: "Visitor", email: "visitor@mail.bc", access: "guest", notifyNewCollection: "all" }]
      }, bddone);
    });
    afterEach(function (bddone) {
      mailChecker.restore();
      bddone();
    });
    function recipients() {
      return mailChecker.getCalls().map(c => c.args[0].to).sort();
    }
    function collect(user, cb) {
      articleModule.createNewArticle(function(err, article) {
        should.not.exist(err);
        article.setAndSave(user, { version: article.version, blog: "WN1", collection: "https://example.com", title: "T" }, function(err) {
          should.not.exist(err);
          cb(article);
        });
      });
    }
    it("[USR-07.1] should mail an editor's submission to users who want all submissions", function (bddone) {
      collect(editor, function() {
        should(recipients()).eql(["allnew@mail.bc", "editorwatcher@mail.bc"]);
        should(mailChecker.getCall(0).args[0].subject).eql("[TESTBC] WN1 added: T");
        bddone();
      });
    });
    it("[USR-07.5] should mail a guest's submission also to users who want guest submissions, marked as guest", function (bddone) {
      collect(guest, function() {
        should(recipients()).eql(["allnew@mail.bc", "guestwatcher@mail.bc"]);
        // a guest's submission waits in the guest blog for the editors
        should(mailChecker.getCall(0).args[0].subject).eql("[TESTBC] Guest added: T (guest Visitor)");
        bddone();
      });
    });
    it("[USR-07.2] should keep a changed collection apart from a submission", function (bddone) {
      collect(editor, function(article) {
        mailChecker.resetHistory();
        article.setAndSave(editor, { version: article.version, collection: "https://example.com/other" }, function(err) {
          should.not.exist(err);
          should(recipients()).eql([]);
          article.setAndSave(guest, { version: article.version, collection: "https://example.com/third" }, function(err) {
            should.not.exist(err);
            should(recipients()).eql(["guestwatcher@mail.bc"]);
            bddone();
          });
        });
      });
    });
    it("[USR-07.2] should name collection and text and show both before and now", function (bddone) {
      collect(editor, function(article) {
        mailChecker.resetHistory();
        article.setAndSave(guest, { version: article.version, collection: "https://example.com/new", markdownDE: "Neu" }, function(err) {
          should.not.exist(err);
          should(recipients()).eql(["guestwatcher@mail.bc"]);
          const mail = mailChecker.getCall(0).args[0];
          should(mail.subject).eql("[TESTBC] WN1 collection and text (DE) changed: T (guest Visitor)");
          should(mail.html).containEql("<h3>Collection was changed</h3><p><b>Before: </b>https://example.com</p><p><b>Now: </b>https://example.com/new</p>");
          should(mail.html).containEql("<h3>Text (DE) was added</h3><p>Neu</p>");
          bddone();
        });
      });
    });
    it("[USR-07.5] should mail text changes of guests only", function (bddone) {
      collect(editor, function(article) {
        mailChecker.resetHistory();
        article.setAndSave(editor, { version: article.version, markdownDE: "Text vom Editor" }, function(err) {
          should.not.exist(err);
          should(recipients()).eql([]);
          article.setAndSave(guest, { version: article.version, markdownDE: "Text vom Gast" }, function(err) {
            should.not.exist(err);
            should(recipients()).eql(["guestwatcher@mail.bc"]);
            should(mailChecker.getCall(0).args[0].subject).eql("[TESTBC] WN1 text (DE) changed: T (guest Visitor)");
            bddone();
          });
        });
      });
    });
  });
});
