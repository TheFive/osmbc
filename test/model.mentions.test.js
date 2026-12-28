import should from "should";

import { mentionsName, mentionsUser, loadKnownUserNames, flushKnownUserNames } from "../model/mentions.js";
import { commentMailReason } from "../notification/mailReason.js";
import articleModule from "../model/article.js";

describe("model/mentions", function() {
  beforeEach(function() {
    flushKnownUserNames();
    loadKnownUserNames([{ OSMUser: "Foo" }, { OSMUser: "Foo-Bar" }, { OSMUser: "foo bar" }, { OSMUser: "a@b.c" }, { OSMUser: "a" }, {}]);
  });
  after(flushKnownUserNames);

  it("[R-GUEST.2] should count a mention for the longest user name only", function() {
    should(mentionsUser("please ask @Foo-Bar", "Foo")).be.false();
    should(mentionsUser("please ask @Foo-Bar", "Foo-Bar")).be.true();
    should(mentionsUser("@FOO BAR: ok?", "Foo")).be.false();
    should(mentionsUser("@FOO BAR: ok?", "foo bar")).be.true();
    should(mentionsUser("@a@b.c hi", "a")).be.false();
  });
  it("[R-GUEST.2] should still find the shorter name where it is meant", function() {
    should(mentionsUser("@Foo, please look", "Foo")).be.true();
    should(mentionsUser("@Foo-Bar and @Foo", "Foo")).be.true();
    should(mentionsUser("@Foo-Barometer", "Foo")).be.true();
    should(mentionsUser("@Foo-Unknown", "Foo")).be.true();
  });
  it("[R-GUEST.2] should never count @all or a language for a user with that name", function() {
    should(mentionsUser("@all please check", "all")).be.false();
    should(mentionsUser("@DE please check", "de")).be.false();
    should(mentionsName("@DE please check", "DE")).be.true();
    should(mentionsName("@all please check", "all")).be.true();
  });
  it("[R-GUEST.2] should not open an article to a guest whose name is only the start of the mentioned one", function() {
    const article = articleModule.create({ firstCollector: "Editor", commentList: [{ user: "Editor", text: "ask @Foo-Bar" }] });
    should(article.isOpenForGuest("Foo")).be.false();
    should(article.isOpenForGuest("Foo-Bar")).be.true();
  });
  it("[USR-07] should send the comment mail only to the mentioned guest", function() {
    const article = articleModule.create({ commentList: [] });
    should(commentMailReason({ OSMUser: "Foo", access: "guest" }, article, "ask @Foo-Bar")).be.null();
    should(commentMailReason({ OSMUser: "Foo-Bar", access: "guest" }, article, "ask @Foo-Bar")).not.be.null();
  });
  it("[USR-07] should keep mails for a chosen language", function() {
    const user = { OSMUser: "Foo", access: "full", mailComment: ["DE", "Foo"] };
    should(commentMailReason(user, { commentList: [] }, "@DE please").detail).eql("@DE");
    should(commentMailReason(user, { commentList: [] }, "@Foo-Bar please")).be.null();
  });
});
