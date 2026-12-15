import should from "should";
import nock from "nock";

import testutil from "./testutil.js";

import userModule from "../model/user.js";
import logModule from "../model/logModule.js";
import { switchToOsmName } from "../model/osmNameSwitch.js";


function doSwitch(user, actingUser) {
  return new Promise((resolve) => switchToOsmName(user, actingUser, (err, newUser) => resolve({ err, newUser })));
}
function findByName(name) {
  return new Promise((resolve, reject) => userModule.findExact("OSMUser", name, (err, r) => err ? reject(err) : resolve(r)));
}
function loginName(profile) {
  return new Promise((resolve, reject) => userModule.loginByOsmProfile(profile, (err, name) => err ? reject(err) : resolve(name)));
}


describe("model/osmNameSwitch", function() {
  let oldUser;
  before(function () {
    nock("https://missingmattermost.example.com/").post(/\/services\/.*/).times(999).reply(200, "ok");
  });
  after(function () {
    nock.cleanAll();
  });
  beforeEach(async function() {
    await testutil.clearDB();
    oldUser = await userModule.createNewUser({
      OSMUser: "OldName",
      access: "full",
      osmUserId: "42",
      osmDisplayName: "NewName",
      avatarUrl: "https://example.com/p.png",
      apiKey: "secretKey",
      email: "mapper@example.com",
      SlackUser: "mapper",
      langArray: ["DE"],
      mailComment: ["DE"]
    });
  });

  it("should move access, settings, OSM id and API key to the new name", async function() {
    const { err, newUser } = await doSwitch(oldUser, oldUser);
    should.not.exist(err);
    should(newUser.OSMUser).eql("NewName");

    const [created] = await findByName("NewName");
    should(created.access).eql("full");
    should(created.osmUserId).eql("42");
    should(created.osmDisplayName).eql("NewName");
    should(created.avatarUrl).eql("https://example.com/p.png");
    should(created.apiKey).eql("secretKey");
    should(created.email).eql("mapper@example.com");
    should(created.SlackUser).eql("mapper");
    should(created.mailComment).eql(["DE"]);

    const [old] = await findByName("OldName");
    should(old.access).eql("denied");
    should(old.replacedBy).eql("NewName");
    should(old.osmUserId).be.undefined();
    should(old.apiKey).be.undefined();
  });
  it("should log in by OSM id into the new account afterwards", async function() {
    await doSwitch(oldUser, oldUser);
    should(await loginName({ displayName: "NewName", id: "42", avatarUrl: null })).eql("NewName");
  });
  it("should note the switch in the history of both accounts", async function() {
    const { newUser } = await doSwitch(oldUser, oldUser);
    const changes = await new Promise((resolve, reject) => logModule.find({ table: "usert" }, (err, r) => err ? reject(err) : resolve(r)));
    const notes = changes.map((c) => [String(c.oid), c.property, c.to, c.user]).filter((c) => ["replacedBy", "switchedFrom"].includes(c[1]));
    should(notes).containEql([String(oldUser.id), "replacedBy", "NewName", "OldName"]);
    should(notes).containEql([String(newUser.id), "switchedFrom", "OldName", "OldName"]);
  });
  it("should let only the user switch", async function() {
    const admin = await userModule.createNewUser({ OSMUser: "Admin", access: "full" });
    const { err } = await doSwitch(oldUser, admin);
    should(err.status).eql(403);
    should(await findByName("NewName")).eql([]);
  });
  it("should refuse without a new OSM name", async function() {
    oldUser.osmDisplayName = "OldName";
    const { err } = await doSwitch(oldUser, oldUser);
    should(err.status).eql(400);
  });
  it("should take over an unused guest with the new name", async function() {
    const guest = await userModule.createNewUser({ OSMUser: "NewName", access: "guest" });
    const { err, newUser } = await doSwitch(oldUser, oldUser);
    should.not.exist(err);
    should(newUser.id).eql(guest.id);
    const [taken] = await findByName("NewName");
    should(taken.access).eql("full");
    should(taken.osmUserId).eql("42");
  });
  it("should refuse when the new name has contributions, and change nothing", async function() {
    await userModule.createNewUser({ OSMUser: "NewName", access: "guest" });
    await new Promise((resolve, reject) => logModule.log({ oid: 1, user: "NewName", table: "article", property: "collection", to: "x" }, (err) => err ? reject(err) : resolve()));
    const { err } = await doSwitch(oldUser, oldUser);
    should(err.status).eql(409);
    const [old] = await findByName("OldName");
    should(old.access).eql("full");
    should(old.osmUserId).eql("42");
  });
  it("should refuse when the new name is a full user", async function() {
    await userModule.createNewUser({ OSMUser: "NewName", access: "full" });
    const { err } = await doSwitch(oldUser, oldUser);
    should(err.status).eql(409);
  });
});
