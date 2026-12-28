

import async from "async";
import should from "should";

import sinon from "sinon";

import testutil from "./testutil.js";

import userModule, { getAvatar, avatarTest, resetNewUsersIndexCheck } from "../model/user.js";
import { profileFromUserDetails } from "../routes/auth.js";
import { Parser } from "xml2js";
import db from "../model/db.js";
import nock from "nock";
import fs from "fs";
import path from "path";
import config from "../config.js";
import logModule from "../model/logModule.js";
import { MailReceiverForTestOnly } from "../notification/mailReceiver.js";






describe("model/user", function() {
  describe("language list", function() {
    it("[USR-01] should read all languages from the language list, without gaps", function() {
      const user = userModule.create({ OSMUser: "u", langArray: ["DE", null, "EN"] });
      should(user.getFirstLang()).eql("DE");
      should(user.getSecondLang()).eql("EN");
      should(user.getLang(2)).be.undefined();
      should(user.getLanguages()).eql(["DE", "EN"]);
    });
    it("[USR-01] should use the profile language without a list, else EN", function() {
      const profile = userModule.create({ OSMUser: "u", language: "CZ" });
      should(profile.getFirstLang()).eql("CZ");
      should(profile.getSecondLang()).be.null();
      should(profile.getLanguages()).eql(["CZ"]);
      should(userModule.create({ OSMUser: "v" }).getLanguages()).eql(["EN"]);
    });
    it("[USR-01] should drop doubles of an old list", function() {
      should(userModule.create({ langArray: ["DE", "EN", "DE"] }).getLanguages()).eql(["DE", "EN"]);
    });
    it("[USR-01.1] should offer the main language although it is neither active nor displayed", function() {
      const user = userModule.create({ language: "DE", langArray: ["EN", "FR"] });
      should(user.getMainLanguage()).eql("DE");
      should(user.getLanguages()).eql(["EN", "FR"]);
      const selectable = user.getSelectableLanguages(["EN", "FR", "XX"]);
      should(selectable.slice().sort()).eql(["DE", "EN", "FR"]);
      should(userModule.create({}).getSelectableLanguages(["EN"])).eql(["EN"]);
    });
    it("[USR-06] should work in the phone language on phones, in the first two languages else", function() {
      const user = userModule.create({ langArray: ["DE", "ES", "FR"], mobileLang: "EN" });
      should(user.getWorkingLanguages(true)).eql(["EN"]);
      should(user.getWorkingLanguages(false)).eql(["DE", "ES"]);
      should(userModule.create({ langArray: ["DE"] }).getWorkingLanguages(false)).eql(["DE"]);
      should(userModule.create({ langArray: ["DE", "ES"] }).getWorkingLanguages(true)).eql(["DE"]);
    });
    it("[USR-01.2] should give guests one language: the profile's, else what they chose before, else EN", function() {
      function languagesOf(fields) {
        const guest = userModule.create(Object.assign({ access: "guest" }, fields));
        should(guest.getMobileLang()).eql(guest.getFirstLang());
        should(guest.getSecondLang()).be.null();
        should(guest.getWorkingLanguages(true)).eql(guest.getWorkingLanguages(false));
        return guest.getLanguages();
      }
      should(languagesOf({ language: "ES", mobileLang: "FR", langArray: ["DE", "EN"] })).eql(["ES"]);
      should(languagesOf({ mobileLang: "FR", langArray: ["DE", "EN"] })).eql(["FR"]);
      should(languagesOf({ langArray: ["DE", "EN"] })).eql(["DE"]);
      should(languagesOf({})).eql(["EN"]);
    });
  });
  before(function (bddone) {
    testutil.clearDB(bddone);
  });
  describe("createNewUser", function() {
    it("should createNewUser with prototype", function(bddone) {
      userModule.createNewUser({ name: "user" }, function (err, result) {
        should.not.exist(err);
        const id = result.id;
        testutil.getJsonWithId("usert", id, function(err, result) {
          should.not.exist(err);
          should(result.name).equal("user");
          bddone();
        });
      });
    });
    it("should createNewUser without prototype", function(bddone) {
      userModule.createNewUser(function (err, result) {
        should.not.exist(err);
        const id = result.id;
        testutil.getJsonWithId("usert", id, function(err) {
          should.not.exist(err);
          bddone();
        });
      });
    });
    it("should create no New User with ID", function(bddone) {
      userModule.createNewUser({ id: 2, OSMUser: "me again" }, function (err) {
        should.exist(err);
        should(err.message).eql("user id exists");
        bddone();
      });
    });
    it("should create no New User with existing name", function(bddone) {
      userModule.createNewUser({ OSMUser: "TestUser" }, function (err) {
        should.not.exist(err);
        userModule.createNewUser({ OSMUser: "TestUser" }, function(err) {
          should.exist(err);
          should(err.message).eql("User >TestUser< already exists.");
          bddone();
        });
      });
    });
  });
  describe("findFunctions", function() {
    let idToFindLater;
    before(function (bddone) {
      // Initialise some Test Data for the find functions
      async.series([
        testutil.clearDB,
        function c1(cb) { userModule.createNewUser({ OSMUser: "TheFive", access: "full" }, cb); },
        function c2(cb) { userModule.createNewUser({ OSMUser: "Test", access: "denied" }, cb); },
        function c3(cb) {
          userModule.createNewUser({ OSMUser: "Test2", access: "full" },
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
        userModule.find({ access: "full" }, { column: "OSMUser" }, function(err, result) {
          should.not.exist(err);
          should.exist(result);
          should(result.length).equal(2);
          delete result[0]._meta;
          delete result[0].id;
          delete result[1]._meta;
          delete result[1].id;
          should(result[0]).eql({ OSMUser: "Test2", access: "full", version: 1 });
          should(result[1]).eql({ OSMUser: "TheFive", access: "full", version: 1 });
          bddone();
        });
      });
    });
    describe("findOne", function() {
      it("should findOne object with sort", function(bddone) {
        userModule.findOne({ OSMUser: "Test" }, function(err, result) {
          should.not.exist(err);
          should.exist(result);
          delete result._meta;
          delete result.id;
          should(result).eql({ OSMUser: "Test", access: "denied", version: 1 });
          bddone();
        });
      });
    });
    describe("findExact", function() {
      it("should find a user by the exact name", async function() {
        const result = await userModule.findExact("OSMUser", "Test");
        should(result.map((u) => u.OSMUser)).eql(["Test"]);
      });
      it("should never read the value as an operator (#1188)", async function() {
        for (const name of ["<U", ">A", "!=Test", "GE:A", "IN(TheFive)", "INGO", "%", "Test%"]) {
          should(await userModule.findExact("OSMUser", name)).eql([], name);
        }
      });
      it("should keep the value out of the slow-query log", async function() {
        const spy = sinon.spy(db, "query");
        try {
          await userModule.findExact("apiKey", "secret");
          should(spy.firstCall.args[1].hideInLog).be.true();
        } finally {
          spy.restore();
        }
      });
      it("should reject a value that is not a text", async function() {
        await should(userModule.findExact("OSMUser", ["Test"])).be.rejectedWith({ status: 400 });
      });
      it("should create a user whose name starts with an operator", async function() {
        await userModule.createNewUser({ OSMUser: "IN(TheFive)", access: "guest" });
        should((await userModule.findExact("OSMUser", "IN(TheFive)")).length).eql(1);
      });
    });
    describe("search", function() {
      function search(query, text) {
        return new Promise((resolve, reject) => userModule.search(query, { column: "OSMUser" }, text,
          (err, users) => err ? reject(err) : resolve(users.map(u => u.OSMUser))));
      }
      before(async function() {
        await userModule.createNewUser({ OSMUser: "NewMapper", access: "guest", SlackUser: "nm-chat" });
        await userModule.createNewUser({ OSMUser: "OldHand", access: "full", mdWeeklyAuthor: "[Mapper Max](https://example.org)" });
        await userModule.createNewUser({ OSMUser: "50%Mapper", access: "denied" });
      });
      it("should find a part of the OSM name, ignoring case", async function() {
        should(await search({}, "newmap")).eql(["NewMapper"]);
      });
      it("should find the blog author name and the Mattermost name", async function() {
        should(await search({}, " MAPPER ")).eql(["50%Mapper", "NewMapper", "OldHand"]);
        should(await search({}, "nm-chat")).eql(["NewMapper"]);
      });
      it("should combine the search with the filter", async function() {
        should(await search({ access: "full" }, "mapper")).eql(["OldHand"]);
        should(await search({ access: "guest" }, "mapper")).eql(["NewMapper"]);
      });
      it("should keep all users for an empty or missing text", async function() {
        const all = await search({});
        should(all.length).be.above(4);
        should(await search({}, "  ")).eql(all);
      });
      it("should read the text as plain text, not as an operator (#1188)", async function() {
        should(await search({}, "%")).eql(["50%Mapper"]);
        should(await search({}, "<")).eql([]);
        should(await search({}, "!=x")).eql([]);
      });
      it("should reject a text that is not a string or too long", async function() {
        await should(search({}, ["a", "b"])).be.rejectedWith({ status: 400 });
        await should(search({}, "x".repeat(101))).be.rejectedWith({ status: 400 });
      });
    });
    describe("findById", function() {
      it("should find saved Object", function(bddone) {
        userModule.findById(idToFindLater, function(err, result) {
          should.not.exist(err);
          should.exist(result);
          delete result._meta;
          delete result.id;
          should(result).eql({ OSMUser: "Test2", access: "full", version: 1 });
          bddone();
        });
      });
    });
  });
  describe("setAndSave", function() {
    let oldtransporter;
    beforeEach(function (bddone) {
      oldtransporter = MailReceiverForTestOnly.transporter.sendMail;
      MailReceiverForTestOnly.transporter.sendMail = sinon.spy(function(obj, doit) { return doit(null, { response: "t" }); });
      testutil.importData({
        clear: true,
        user: [{ OSMUser: "WelcomeMe", email: "none", lastAccess: (new Date()).toISOString() },
          { OSMUser: "InviteYou", email: "invite@mail.org" },
          { OSMUser: "DeniedUser", access: "denied", email: "this.is@mymail" }]
      }, bddone);
    });
    afterEach(function (bddone) {
      MailReceiverForTestOnly.transporter.sendMail = oldtransporter;
      bddone();
    });
    it("should set only the one Value in the database", function (bddone) {
      let newUser;
      userModule.createNewUser({ OSMUser: "Test", access: "full" }, function(err, result) {
        should.not.exist(err);
        newUser = result;
        const id = result.id;
        newUser.access = "not logged";
        newUser.setAndSave({ OSMUser: "user" }, { version: 1, OSMUser: "Test2", access: "not logged" }, function(err) {
          should.not.exist(err);
          testutil.getJsonWithId("usert", id, function(err, result) {
            should.not.exist(err);
            delete result._meta;
            should(result).eql({ id: id, access: "not logged", OSMUser: "Test2", version: 2 });
            logModule.find({}, { column: "property" }, function (err, result) {
              should.not.exist(err);
              should.exist(result);
              should(result.length).equal(1);
              const r0id = result[0].id;
              const t0 = result[0].timestamp;
              const now = new Date();
              const t0diff = ((new Date(t0)).getTime() - now.getTime());

              // The Value for comparison should be small, but not to small
              // for the test machine.
              should(t0diff).be.below(10);
              should(result[0]).eql({ id: r0id, timestamp: t0, oid: id, user: "user", table: "usert", property: "OSMUser", from: "Test", to: "Test2" });

              // There should be no mail
              should(MailReceiverForTestOnly.transporter.sendMail.called).be.False();
              bddone();
            });
          });
        });
      });
    });
    describe("access", function() {
      async function guestUser(fields) {
        return new Promise((resolve, reject) => userModule.createNewUser({ OSMUser: "Guest", access: "guest", ...fields },
          (err, result) => (err) ? reject(err) : resolve(result)));
      }
      function setAndSave(target, user, data) {
        return new Promise((resolve) => target.setAndSave(user, data, resolve));
      }
      it("should not let a guest make themselves a full user", async function () {
        const guest = await guestUser();
        const err = await setAndSave(guest, { OSMUser: "Guest", access: "guest" }, { access: "full" });
        should(err.status).eql(403);
        should((await userModule.findById(guest.id)).access).eql("guest");
      });
      it("[ADM-06] should let a full user give full access", async function () {
        const guest = await guestUser({ osmUserId: "42" });
        const err = await setAndSave(guest, { OSMUser: "Editor", access: "full" }, { access: "full" });
        should.not.exist(err);
        should((await userModule.findById(guest.id)).access).eql("full");
      });
      it("[ADM-06.E1] should refuse full access while the OSM user id is unknown", async function () {
        const guest = await guestUser({ lastAccess: "2026-01-01" });
        const err = await setAndSave(guest, { OSMUser: "Editor", access: "full" }, { access: "full" });
        should(err.status).eql(400);
        should(err.message).containEql("has to log in to OSMBC again first");
        should((await userModule.findById(guest.id)).access).eql("guest");
      });
      it("[ADM-06.E1] should still save other fields of a full user without OSM user id", async function () {
        const old = await guestUser({ access: "full" });
        const err = await setAndSave(old, { OSMUser: "Editor", access: "full" }, { OSMUser: "Guest", access: "full", color: "red" });
        should.not.exist(err);
        should((await userModule.findById(old.id)).color).eql("red");
      });
      function call(target, method) {
        return new Promise((resolve) => target[method](resolve));
      }
      async function accessChanges(user) {
        const changes = await new Promise((resolve, reject) => logModule.find({ table: "usert", oid: String(user.id), property: "access" }, { column: "id" },
          (err, result) => err ? reject(err) : resolve(result)));
        return changes.map((c) => c.user + ": " + c.from + " > " + c.to);
      }
      it("[USR-03] should log the switch to guest mode and back", async function () {
        const user = await guestUser({ access: "full", osmUserId: "42" });
        should.not.exist(await call(user, "startGuestMode"));
        should((await userModule.findById(user.id)).access).eql("guest");
        should.not.exist(await call(user, "endGuestMode"));
        const stored = await userModule.findById(user.id);
        should(stored.access).eql("full");
        should.not.exist(stored.temporaryGuest);
        should(await accessChanges(user)).eql(["Guest: full > guest", "Guest: guest > full"]);
      });
      it("[USR-03.E1] should end the guest mode when someone else sets the access, also to the shown value", async function () {
        const editor = { OSMUser: "Editor", access: "full" };
        for (const levels of [["guest"], ["denied", "guest"]]) {
          const user = await guestUser({ OSMUser: "Guest" + levels.length, access: "full", osmUserId: "4" + levels.length });
          await call(user, "startGuestMode");
          for (const access of levels) should.not.exist(await setAndSave(user, editor, { OSMUser: user.OSMUser, access: access }));
          const stored = await userModule.findById(user.id);
          should((await call(stored, "endGuestMode")).status).eql(403);
          should((await userModule.findById(user.id)).access).eql("guest");
        }
      });
      it("[USR-03] should keep the way back when users save their own profile", async function () {
        const user = await guestUser({ access: "full", osmUserId: "42" });
        await call(user, "startGuestMode");
        should.not.exist(await setAndSave(user, { OSMUser: "Guest", access: "guest" }, { OSMUser: "Guest", access: "guest", color: "red" }));
        should.not.exist(await call(await userModule.findById(user.id), "endGuestMode"));
      });
      it("[USR-03.E2] should refuse the guest mode without OSM user id", async function () {
        const user = await guestUser({ access: "full" });
        should((await call(user, "startGuestMode")).status).eql(400);
        should((await userModule.findById(user.id)).access).eql("full");
      });
      it("should refuse an unknown access level", async function () {
        const guest = await guestUser();
        const err = await setAndSave(guest, { OSMUser: "Editor", access: "full" }, { access: "admin" });
        should(err.status).eql(400);
        should((await userModule.findById(guest.id)).access).eql("guest");
      });
      it("should accept the unchanged access from a guest's own form", async function () {
        const guest = await guestUser();
        const err = await setAndSave(guest, { OSMUser: "Guest", access: "guest" }, { access: "guest", color: "red" });
        should.not.exist(err);
        should((await userModule.findById(guest.id)).color).eql("red");
      });
    });
    it("should ignore unchanged Values", function (bddone) {
      let newUser;
      userModule.createNewUser({ OSMUser: "Test", access: "full" }, function(err, result) {
        should.not.exist(err);
        newUser = result;
        const id = result.id;
        const changeValues = {};
        changeValues.OSMUser = newUser.OSMUser;
        changeValues.access = newUser.access;
        changeValues.version = 1;
        newUser.setAndSave({ OSMUser: "user" }, changeValues, function(err) {
          should.not.exist(err);
          testutil.getJsonWithId("usert", id, function(err, result) {
            should.not.exist(err);
            delete result._meta;
            should(result).eql({ id: id, OSMUser: "Test", access: "full", version: 2 });
            logModule.find({}, { column: "property" }, function (err, result) {
              should.not.exist(err);
              should.exist(result);
              should(result.length).equal(0);

              // There should be no mail
              should(MailReceiverForTestOnly.transporter.sendMail.called).be.False();
              bddone();
            });
          });
        });
      });
    });
    it("should trim OSM User Name", function (bddone) {
      let newUser;
      userModule.createNewUser({ OSMUser: "Test", access: "full" }, function(err, result) {
        should.not.exist(err);
        newUser = result;
        const id = result.id;
        const changeValues = {};
        changeValues.OSMUser = " Untrimmed Username ";
        changeValues.access = newUser.access;
        changeValues.version = 1;
        newUser.setAndSave({ OSMUser: "user" }, changeValues, function(err) {
          should.not.exist(err);
          testutil.getJsonWithId("usert", id, function(err, result) {
            should.not.exist(err);
            delete result._meta;
            should(result).eql({ id: id, OSMUser: "Untrimmed Username", access: "full", version: 2 });
            logModule.find({}, { column: "property" }, function (err, result) {
              should.not.exist(err);
              should.exist(result);
              should(result.length).equal(1);

              // There should be no mail
              should(MailReceiverForTestOnly.transporter.sendMail.called).be.False();
              bddone();
            });
          });
        });
      });
    });
    it("should fail when change email by another user", function (bddone) {
      userModule.findOne({ OSMUser: "WelcomeMe" }, function(err, user) {
        should.not.exist(err);
        // First set a new EMail Address for the WelcomeMe user, by InviteYou.
        user.setAndSave({ OSMUser: "InviteYou" }, { email: "WelcomeMe@newemail.org" }, function (err) {
          const expectedErr = new Error("The email address can only be changed by its user, after logging in.");
          expectedErr.status = 401;
          should(err).eql(expectedErr);
          bddone();
        });
      });
    });
    it("should fail when change email for denied user (no delete)", function (bddone) {
      userModule.findOne({ OSMUser: "DeniedUser" }, function(err, user) {
        should.not.exist(err);
        // First set a new EMail Address for the WelcomeMe user, by InviteYou.
        user.setAndSave({ OSMUser: "InviteYou" }, { email: "WelcomeMe@newemail.org" }, function (err) {
          const expectedErr = new Error("The email address can only be changed by its user, after logging in.");
          expectedErr.status = 401;
          should(err).eql(expectedErr);
          bddone();
        });
      });
    });
    it("should allow maildelete for denied users", function (bddone) {
      userModule.findOne({ OSMUser: "DeniedUser" }, function(err, user) {
        should.not.exist(err);
        // First set a new EMail Address for the WelcomeMe user, by InviteYou.
        user.setAndSave({ OSMUser: "InviteYou" }, { email: "none" }, function (err) {
          should.not.exist(err);
          userModule.findOne({ OSMUser: "DeniedUser" }, function(err, user) {
            should.not.exist(err);
            should(user.email).eql(undefined);
            bddone();
          });
        });
      });
    });
    it("should trim an email adress", function (bddone) {
      userModule.findOne({ OSMUser: "WelcomeMe" }, function(err, user) {
        should.not.exist(err);
        // First set a new EMail Address for the WelcomeMe user, by InviteYou.
        user.setAndSave({ OSMUser: "WelcomeMe" }, { email: " NewEmail@newemail.org ", OSMUser: "WelcomeMe" }, function (err) {
          should.not.exist(err);
          testutil.getJsonWithId("usert", user.id, function(err, result) {
            should.not.exist(err);
            should(result.emailInvalidation).eql("NewEmail@newemail.org");
            bddone();
          });
        });
      });
    });
    it("should fail when username is changed and user once logged in", function (bddone) {
      userModule.findOne({ OSMUser: "WelcomeMe" }, function(err, user) {
        should.not.exist(err);
        // First set a new EMail Address for the WelcomeMe user, by InviteYou.
        user.setAndSave({ OSMUser: "InviteYou" }, { OSMUser: "NameChange" }, function (err) {
          const expectedErr = new Error(">" + user.OSMUser + "< already has logged in, change in name not possible.");
          expectedErr.status = 403;
          should(err).eql(expectedErr);
          bddone();
        });
      });
    });
  });
  describe("language sets", function() {
    function newUser(data) {
      return new Promise((resolve, reject) => userModule.createNewUser(data, (err, u) => err ? reject(err) : resolve(u)));
    }
    function call(user, method, ...args) {
      return new Promise((resolve) => user[method](...args, (err) => resolve(err)));
    }
    async function reload(user) {
      return userModule.findById(user.id);
    }
    it("[USR-01] should save the current languages and services as a set", async function() {
      const user = await newUser({ OSMUser: "setSaver", langArray: ["ES", "FR"], translationServices: ["deepl"] });
      should.not.exist(await call(user, "saveLanguageSet", "  Iberia "));
      const stored = await reload(user);
      should(stored.languageSets).eql({ Iberia: { languages: ["ES", "FR"], translationServices: ["deepl"] } });
      should(stored.getActiveLanguageSet()).eql("Iberia");
    });
    it("[USR-01] should make a set the user's language list, first language included", async function() {
      const user = await newUser({
        OSMUser: "setApplier",
        langArray: ["DE", "EN"],
        translationServices: ["copy"],
        languageSets: { Iberia: { languages: ["ES", "FR"], translationServices: ["deepl"], translationServicesMany: ["deepl"] } }
      });
      should.not.exist(await call(user, "applyLanguageSet", "Iberia"));
      const stored = await reload(user);
      should(stored.getFirstLang()).eql("ES");
      should(stored.getSecondLang()).eql("FR");
      should(stored.getLanguages()).eql(["ES", "FR"]);
      should(stored.getTranslations()).eql(["deepl"]);
      should(stored.getActiveLanguageSet()).eql("Iberia");
    });
    it("[USR-01] should unmark the set once a language is changed, the set stays", function() {
      const user = userModule.create({ OSMUser: "u", langArray: ["ES", "EN"], languageSets: { Iberia: { languages: ["ES", "FR"] } } });
      should(user.getActiveLanguageSet()).be.null();
      should(user.getLanguageSets()).eql(["Iberia"]);
    });
    it("[USR-01] should skip unknown languages of a set", async function() {
      const user = await newUser({ OSMUser: "setOld", langArray: ["DE"], languageSets: { old: { languages: ["XX", "EN"] } } });
      should.not.exist(await call(user, "applyLanguageSet", "old"));
      should((await reload(user)).langArray).eql(["EN"]);
    });
    it("[USR-01] should refuse a set without a name (400)", async function() {
      const user = await newUser({ OSMUser: "setNoName", langArray: ["DE"] });
      const err = await call(user, "saveLanguageSet", "  ");
      should(err.status).eql(400);
      should.not.exist((await reload(user)).languageSets);
    });
    it("[USR-01] should refuse an unknown set (404) and a set without a known language (400)", async function() {
      const user = await newUser({ OSMUser: "setBroken", langArray: ["DE"], languageSets: { empty: {} } });
      should((await call(user, "applyLanguageSet", "missing")).status).eql(404);
      should((await call(user, "applyLanguageSet", "constructor")).status).eql(404);
      should((await call(user, "deleteLanguageSet", "missing")).status).eql(404);
      should((await call(user, "applyLanguageSet", "empty")).status).eql(400);
      should((await reload(user)).langArray).eql(["DE"]);
    });
    it("[USR-01] should add all active languages after the own ones", async function() {
      const user = await newUser({ OSMUser: "setAll", langArray: ["ES", "DE"], translationServices: ["deepl"] });
      should.not.exist(await call(user, "applyAllActiveLanguages", ["DE", "EN", "XX", "ES", "FR"]));
      const stored = await reload(user);
      should(stored.getLanguages()).eql(["ES", "DE", "EN", "FR"]);
      should(stored.getFirstLang()).eql("ES");
      should(stored.getTranslations()).eql(["deepl"]);
      should(stored.hasAllLanguages(["DE", "EN", "FR"])).be.true();
      should(stored.hasAllLanguages(["DE", "EN", "FR", "PT-PT"])).be.false();
      should(stored.hasAllLanguages([])).be.false();
    });
    it("[USR-01] should refuse all active languages when no language is active (400)", async function() {
      const user = await newUser({ OSMUser: "setAllEmpty", langArray: ["DE"] });
      should((await call(user, "applyAllActiveLanguages", [])).status).eql(400);
      should((await call(user, "applyAllActiveLanguages", ["XX"])).status).eql(400);
      should((await reload(user)).langArray).eql(["DE"]);
    });
    it("[USR-01] should delete a set and keep the languages", async function() {
      const user = await newUser({ OSMUser: "setDeleter", langArray: ["ES", "FR"], languageSets: { Iberia: { languages: ["ES", "FR"] } } });
      should.not.exist(await call(user, "deleteLanguageSet", "Iberia"));
      const stored = await reload(user);
      should(stored.languageSets).eql({});
      should(stored.langArray).eql(["ES", "FR"]);
    });
  });
  describe("choosing languages", function() {
    beforeEach(async function() {
      await testutil.clearDB();
    });
    async function userWith(fields) {
      return userModule.createNewUser(Object.assign({ OSMUser: "chooser", access: "full" }, fields));
    }
    async function call(user, method, ...args) {
      return new Promise((resolve) => user[method](...args, (err) => resolve(err)));
    }
    async function storedList(user) {
      return (await userModule.findById(user.id)).langArray;
    }
    for (const [what, position, lang, expected] of [
      ["replace the language at a position", 1, "FR", ["DE", "FR", "ES"]],
      ["replace the first language", 0, "FR", ["FR", "EN", "ES"]],
      ["add a language at the end", 3, "FR", ["DE", "EN", "ES", "FR"]],
      ["swap with the second language", 0, "EN", ["EN", "DE", "ES"]],
      ["swap from a later position", 2, "DE", ["ES", "EN", "DE"]],
      ["keep the list for the same language", 1, "EN", ["DE", "EN", "ES"]],
      ["keep the list when a displayed language is added again", 3, "DE", ["DE", "EN", "ES"]]
    ]) {
      it("[USR-01] should " + what, async function() {
        const user = await userWith({ langArray: ["DE", "EN", "ES"] });
        should.not.exist(await call(user, "setLanguageAt", position, lang));
        should(await storedList(user)).eql(expected);
      });
    }
    it("[USR-01] should start the list with the main language", async function() {
      const user = await userWith({ language: "DE" });
      should.not.exist(await call(user, "setLanguageAt", 1, "EN"));
      should(await storedList(user)).eql(["DE", "EN"]);
    });
    it("[USR-01] should close gaps of an old list", async function() {
      const user = await userWith({ langArray: ["DE", null, "EN"] });
      should.not.exist(await call(user, "setLanguageAt", 2, "FR"));
      should(await storedList(user)).eql(["DE", "EN", "FR"]);
    });
    it("[USR-01] should remove a language, the next ones move up", async function() {
      const user = await userWith({ langArray: ["DE", "EN", "ES"] });
      should.not.exist(await call(user, "removeLanguageAt", 0));
      should(await storedList(user)).eql(["EN", "ES"]);
    });
    it("[USR-01] should show the main language after the last language was removed", async function() {
      const user = await userWith({ language: "DE", langArray: ["ES"] });
      should.not.exist(await call(user, "removeLanguageAt", 0));
      should((await userModule.findById(user.id)).getLanguages()).eql(["DE"]);
    });
    it("[USR-01.E1] should refuse an unknown language (400)", async function() {
      const user = await userWith({ langArray: ["DE"] });
      for (const lang of ["XX", "constructor", "de", "", undefined, ["EN"]]) {
        should((await call(user, "setLanguageAt", 0, lang)).status).eql(400);
        should((await call(user, "setMobileLang", lang)).status).eql(400);
      }
      should(await storedList(user)).eql(["DE"]);
      should((await userModule.findById(user.id)).mobileLang).be.undefined();
    });
    it("[USR-01.E2] should refuse a position outside the list (400)", async function() {
      const user = await userWith({ langArray: ["DE", "EN"] });
      for (const position of [-1, 3, 0.5, "0", null, undefined]) {
        should((await call(user, "setLanguageAt", position, "FR")).status).eql(400);
      }
      for (const position of [-1, 2, null]) {
        should((await call(user, "removeLanguageAt", position)).status).eql(400);
      }
      should(await storedList(user)).eql(["DE", "EN"]);
    });
    it("[USR-06] should store the phone language apart from the list", async function() {
      const user = await userWith({ langArray: ["DE", "EN"] });
      should.not.exist(await call(user, "setMobileLang", "FR"));
      const stored = await userModule.findById(user.id);
      should(stored.getMobileLang()).eql("FR");
      should(stored.langArray).eql(["DE", "EN"]);
    });
    it("[USR-02.E1] should refuse an unknown main language, but keep an old one when saving (400)", async function() {
      const user = await userWith({ language: "XX" });
      const admin = { OSMUser: "chooser", access: "full" };
      should((await call(user, "setAndSave", admin, { OSMUser: "chooser", language: "YY" })).status).eql(400);
      should.not.exist(await call(user, "setAndSave", admin, { OSMUser: "chooser", language: "XX", color: "red" }));
      should.not.exist(await call(user, "setAndSave", admin, { OSMUser: "chooser", language: "DE" }));
      should((await userModule.findById(user.id)).language).eql("DE");
    });
  });
  describe("getLanguages", function() {
    it("should give the user's languages without an earlier getLang call", function() {
      const user = userModule.create({ OSMUser: "guest", langArray: ["DE", "EN"] });
      should(user.getLanguages()).eql(["DE", "EN"]);
    });
  });
  describe("avatars", function() {
    beforeEach(function() {
      avatarTest.flush();
    });
    afterEach(function() {
      avatarTest.flush();
    });
    it("should embed the placeholder as data URL, the same in the browser script", function() {
      // a request for /images/... can be answered by another site behind a proxy (production)
      should(avatarTest.placeholder).startWith("data:image/svg+xml;base64,");
      const svg = Buffer.from(avatarTest.placeholder.split(",")[1], "base64").toString();
      should(svg).eql(fs.readFileSync(path.join(config.getDirName(), "public", "osmbc-images", "avatar.svg"), "utf8"));
      const script = fs.readFileSync(path.join(config.getDirName(), "public", "javascripts", "osmbc_staff.js"), "utf8");
      should(script).containEql(`const avatarPlaceholder = "${avatarTest.placeholder}";`);
    });
    it("should show the stored avatars by name, else the placeholder, without asking OSM", function() {
      // nock blocks every request in tests, so any lookup would fail loudly
      userModule.loadAvatars([{ OSMUser: "Mapper", avatarUrl: "https://example.com/m.png" }, { OSMUser: "NoPicture" }]);
      should(getAvatar("Mapper")).eql("https://example.com/m.png");
      should(getAvatar("NoPicture")).eql(avatarTest.placeholder);
      should(getAvatar("OSMCAL")).eql(avatarTest.placeholder);
    });
    it("should show the own avatar of a user object", function() {
      const user = userModule.create({ OSMUser: "Mapper", avatarUrl: "https://example.com/own.png" });
      should(user.getAvatar()).eql("https://example.com/own.png");
    });
  });
  describe("loginByOsmProfile", function() {
    const login = (profile) => new Promise((resolve, reject) => userModule.loginByOsmProfile(profile,
      (err, name, reason) => err ? reject(err) : resolve({ name, reason })));
    beforeEach(async function() {
      await testutil.clearDB();
      avatarTest.flush();
    });
    afterEach(function() {
      avatarTest.flush();
    });
    it("should store OSM id, name and picture at the first login, without a new version", async function() {
      const user = await userModule.createNewUser({ OSMUser: "Mapper", access: "full" });
      const result = await login({ displayName: "Mapper", id: "42", avatarUrl: "https://example.com/p.png" });
      should(result.name).eql("Mapper");
      const reloaded = await userModule.findById(user.id);
      should(reloaded.osmUserId).eql("42");
      should(reloaded.osmDisplayName).eql("Mapper");
      should(reloaded.avatarUrl).eql("https://example.com/p.png");
      should(reloaded.version).eql(user.version);
      should(getAvatar("Mapper")).eql("https://example.com/p.png");
    });
    it("should log a user renamed on OSM into the old account (by id)", async function() {
      const user = await userModule.createNewUser({ OSMUser: "OldName", access: "full", osmUserId: "42" });
      const result = await login({ displayName: "NewName", id: "42", avatarUrl: null });
      should(result.name).eql("OldName");
      const reloaded = await userModule.findById(user.id);
      should(reloaded.osmDisplayName).eql("NewName");
      should(reloaded.access).eql("full");
      const others = await new Promise((resolve, reject) => userModule.findExact("OSMUser", "NewName", (err, r) => err ? reject(err) : resolve(r)));
      should(others).eql([]);
    });
    it("should refuse a name that belongs to another OSM account", async function() {
      await userModule.createNewUser({ OSMUser: "TakenName", access: "full", osmUserId: "42" });
      const result = await login({ displayName: "TakenName", id: "99", avatarUrl: null });
      should(result.name).be.false();
      should(result.reason).eql("OSMBC user TakenName belongs to another OpenStreetMap account");
    });
    it("should create a guest with the OSM id for a new user", async function() {
      const result = await login({ displayName: "Newcomer", id: "77", avatarUrl: "https://example.com/n.png" });
      should(result.name).eql("Newcomer");
      const created = await new Promise((resolve, reject) => userModule.findExact("osmUserId", "77", (err, r) => err ? reject(err) : resolve(r)));
      should(created.length).eql(1);
      should(created[0].OSMUser).eql("Newcomer");
      should(created[0].access).eql("guest");
      should(getAvatar("Newcomer")).eql("https://example.com/n.png");
    });
    it("should remove the picture when the user has none any more", async function() {
      const user = await userModule.createNewUser({ OSMUser: "Mapper", access: "full", osmUserId: "42", osmDisplayName: "Mapper", avatarUrl: "https://example.com/old.png" });
      userModule.loadAvatars([user]);
      await login({ displayName: "Mapper", id: "42", avatarUrl: null });
      const reloaded = await userModule.findById(user.id);
      should(reloaded.avatarUrl).be.undefined();
      should(getAvatar("Mapper")).eql(avatarTest.placeholder);
    });
    it("should read display name, id and picture from the user details", async function() {
      const xml = (img) => `<osm><user display_name="Mapper" id="42">${img}<languages/></user></osm>`;
      const parse = (text) => new Promise((resolve, reject) => new Parser().parseString(text, (err, r) => err ? reject(err) : resolve(r)));
      should(profileFromUserDetails(await parse(xml("<img href=\"https://example.com/p.png\"/>"))))
        .eql({ displayName: "Mapper", id: "42", avatarUrl: "https://example.com/p.png" });
      should(profileFromUserDetails(await parse(xml(""))))
        .eql({ displayName: "Mapper", id: "42", avatarUrl: null });
    });
  });
  describe("getNewUsers", function() {
    const daysAgo = (d) => new Date(Date.now() - d * 24 * 3600 * 1000).toISOString();
    const query = (sql) => new Promise((resolve, reject) => db.query(sql, (err) => err ? reject(err) : resolve()));
    const newUsers = () => new Promise((resolve, reject) => userModule.getNewUsers((err, r) => err ? reject(err) : resolve(r)));
    let newbieFirst;
    beforeEach(async function() {
      await testutil.clearDB();
      resetNewUsersIndexCheck();
      await userModule.createNewUser({ OSMUser: "OldHand", access: "full" });
      await userModule.createNewUser({ OSMUser: "Newbie", access: "full" });
      await userModule.createNewUser({ OSMUser: "NewGuest", access: "guest" });
      await userModule.createNewUser({ OSMUser: "LastMonth", access: "full" });
      const log = (user, days) => logModule.log({ table: "article", oid: "1", property: "markdownDE", user: user, timestamp: daysAgo(days) });
      await log("OldHand", 400);
      await log("OldHand", 1);
      newbieFirst = daysAgo(3);
      await logModule.log({ table: "article", oid: "1", property: "markdownDE", user: "Newbie", timestamp: newbieFirst });
      await log("Newbie", 2);
      await log("NewGuest", 10);
      await log("LastMonth", 40);
      await log("LastMonth", 5);
      await log("NotAUser", 4);
    });
    function check(result) {
      const rows = result.map((r) => r.osmuser + "/" + r.access).sort();
      should(rows).eql(["NewGuest/guest", "Newbie/full"]);
      should(result.find((r) => r.osmuser === "Newbie").first).eql(newbieFirst);
    }
    it("should find users with their first change in the interval (with index)", async function() {
      check(await newUsers());
    });
    it("should find the same users without the index and warn once", async function() {
      await query("drop index changes_user_timestamp_idx");
      const warn = sinon.spy(config.logger, "warn");
      try {
        check(await newUsers());
        check(await newUsers());
        should(warn.withArgs(sinon.match(/changes_user_timestamp_idx is missing/)).callCount).eql(1);
      } finally {
        warn.restore();
      }
    });
  });
});
