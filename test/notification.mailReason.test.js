import should from "should";

import {
  commentMailReason, articleMailReason, languageStatusMailReason,
  blogStatusMailReason, mailFooterHtml
} from "../notification/mailReason.js";

const PROFILE = "https://osmbc.example.org/usert/self";

describe("notification/mailReason", function() {
  describe("commentMailReason", function() {
    const article = { commentList: [{ user: "Writer", text: "First @DE" }, { user: "Other", text: "new text" }] };

    it("[USR-07.7] should name Mail All Comments first", function() {
      const reason = commentMailReason({ OSMUser: "A", access: "full", mailAllComment: "true", mailComment: ["A"] }, article, "hi @A");
      should(reason.label).eql("Mail All Comments");
    });
    it("[USR-07.7] should name the mention found in the comment", function() {
      const reason = commentMailReason({ OSMUser: "A", access: "full", mailComment: ["DE", "A"], mailCommentGeneral: "true" }, article, "for @A");
      should(reason.label).eql("Mail for mentions");
      should(reason.detail).eql("@A");
    });
    it("[USR-07.7] should name Thread Mentioning for a mention elsewhere in the thread", function() {
      const reason = commentMailReason({ OSMUser: "A", access: "full", mailComment: ["DE"], mailCommentGeneral: "true" }, article, "new text");
      should(reason.label).eql("Thread Mentioning");
      should(reason.detail).eql("@DE");
    });
    it("[USR-07.7] should name Thread Mentioning for a user who wrote in the thread", function() {
      const reason = commentMailReason({ OSMUser: "Writer", access: "full", mailComment: ["Writer"], mailCommentGeneral: "true" }, article, "new text");
      should(reason.label).eql("Thread Mentioning");
      should(reason.detail).eql("@Writer");
    });
    it("[USR-07.7] should ignore the thread without Thread Mentioning", function() {
      should(commentMailReason({ OSMUser: "A", access: "full", mailComment: ["DE"] }, article, "new text")).be.null();
    });
    it("[USR-07.7] should accept a single name stored as string", function() {
      should(commentMailReason({ OSMUser: "A", access: "full", mailComment: "A" }, article, "for @A").detail).eql("@A");
      should(commentMailReason({ OSMUser: "A", access: "full", mailComment: "A" }, article, "for @B")).be.null();
    });
    it("[USR-07.E1] should mail a guest only when mentioned by name", function() {
      const guest = { OSMUser: "Visitor", access: "guest", mailAllComment: "true", mailComment: ["DE"] };
      should(commentMailReason(guest, article, "for @DE")).be.null();
      should(commentMailReason(guest, article, "for @Visitor").guestMention).be.True();
    });
  });

  describe("articleMailReason", function() {
    const none = { newSubmission: false, collectionChange: false, textLangs: [], byGuest: false };
    it("[USR-07.7] should name the setting of the change", function() {
      const user = { access: "full", notifyNewCollection: "all", notifyCollectionChange: "all", notifyGuestTextChange: "true" };
      should(articleMailReason(user, Object.assign({}, none, { newSubmission: true })).label).eql("New Submissions");
      should(articleMailReason(user, Object.assign({}, none, { collectionChange: true })).label).eql("Changed Collections");
      should(articleMailReason(user, Object.assign({}, none, { textLangs: ["DE"], byGuest: true })).label).eql("Text Changes by Guests");
      should(articleMailReason(user, Object.assign({}, none, { textLangs: ["DE"] }))).be.null();
    });
    it("[USR-07.E1] should never mail a guest about article changes", function() {
      should(articleMailReason({ access: "guest", notifyNewCollection: "all" }, Object.assign({}, none, { newSubmission: true }))).be.null();
    });
  });

  describe("status reasons", function() {
    it("[USR-07.7] should name Mail Change in Review Status for a chosen language only", function() {
      const user = { access: "full", mailBlogLanguageStatusChange: ["DE"] };
      should(languageStatusMailReason(user, "DE").label).eql("Mail Change in Review Status");
      should(languageStatusMailReason(user, "EN")).be.null();
      should(languageStatusMailReason({ access: "guest", mailBlogLanguageStatusChange: ["DE"] }, "DE")).be.null();
    });
    it("[USR-07.7] should mark the blog status setting as not in the profile", function() {
      should(blogStatusMailReason({ access: "full", mailBlogStatusChange: "true" }).inProfile).be.False();
      should(blogStatusMailReason({ access: "full" })).be.null();
      should(blogStatusMailReason({ access: "guest", mailBlogStatusChange: "true" })).be.null();
    });
  });

  describe("mailFooterHtml", function() {
    it("[USR-07.7] should name the setting and link the profile", function() {
      const reason = { label: "Mail for mentions", detail: "@DE", inProfile: true };
      should(mailFooterHtml(reason, PROFILE)).eql("<hr><p class=\"osmbc-mail-reason\">You get this mail because of your OSMBC setting \"Mail for mentions\" (@DE). " +
        "To stop these mails, <a href=\"" + PROFILE + "\">click here</a> to open your OSMBC profile and change the setting \"Mail for mentions\".</p>");
    });
    it("[USR-07.7] should tell a guest to delete the email address", function() {
      should(mailFooterHtml({ guestMention: true }, PROFILE)).containEql("delete your email address");
    });
    it("[USR-07.7] should escape the mentioned name", function() {
      should(mailFooterHtml({ label: "Mail for mentions", detail: "@<b>x</b>", inProfile: true }, PROFILE)).containEql("(@&lt;b&gt;x&lt;/b&gt;)");
    });
    it("[USR-07.7] should add nothing without a reason", function() {
      should(mailFooterHtml(null, PROFILE)).eql("");
    });
  });
});
