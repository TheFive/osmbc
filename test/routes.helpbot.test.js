import should from "should";
import sinon from "sinon";
import HttpStatus from "http-status-codes";

import config from "../config.js";
import initialiseModules from "../util/initialise.js";
import helpBot from "../model/helpBot.js";
import * as helpBotLog from "../model/helpBotLog.js";
import testutil from "./testutil.js";

const baseLink = "http://localhost:" + config.getServerPort() + config.htmlRoot();

async function loggedIn(username) {
  const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
  await client.post(baseLink + "/login", { username, password: username });
  return client;
}

describe("router/helpbot", function() {
  this.timeout(this.timeout() * 10);
  let create;

  before(async function () {
    await testutil.clearDB();
    await initialiseModules();
    testutil.startServerSync();
  });
  after(function () {
    testutil.stopServer();
  });
  beforeEach(async function () {
    create = sinon.stub();
    helpBot.fortestonly.setClient({ messages: { create: create } });
    await testutil.importData({
      user: [{ OSMUser: "TestUser", access: "full" }, { OSMUser: "Hallo", access: "full" }],
      clear: true
    });
  });
  afterEach(function () {
    sinon.restore();
  });

  describe("GET /helpbot", function() {
    it("should show the chat page to users in visibleFor", async function () {
      const res = await (await loggedIn("TestUser")).get(baseLink + "/helpbot");
      should(res.status).eql(HttpStatus.OK);
      should(res.data).containEql("Ask the help bot");
      should(res.data).containEql("/javascripts/helpbot.js");
    });
    it("should not exist for other users", async function () {
      const res = await (await loggedIn("Hallo")).get(baseLink + "/helpbot");
      should(res.status).eql(HttpStatus.NOT_FOUND);
    });
  });

  describe("POST /helpbot/ask", function() {
    it("should answer as JSON with rendered HTML", async function () {
      create.resolves({ stop_reason: "end_turn", content: [{ type: "text", text: "Click **Save**." }], usage: { input_tokens: 10, output_tokens: 5 } });
      const client = await loggedIn("TestUser");
      const res = await client.post(baseLink + "/helpbot/ask", { question: "How do I save?", history: [] });
      should(res.status).eql(HttpStatus.OK);
      should(res.data.answer).eql("Click **Save**.");
      should(res.data.html).containEql("<strong>Save</strong>");
      should(res.data.footer).containEql("fixme");
    });
    it("should give a readable error when the credit is used up", async function () {
      create.rejects(Object.assign(new Error("Your credit balance is too low"), { status: 400 }));
      const client = await loggedIn("TestUser");
      const res = await client.post(baseLink + "/helpbot/ask", { question: "How do I save?" });
      should(res.status).eql(HttpStatus.SERVICE_UNAVAILABLE);
      should(res.data.error).eql("The help bot's credit is used up. Please tell an admin.");
    });
    it("should refuse an empty question", async function () {
      const client = await loggedIn("TestUser");
      const res = await client.post(baseLink + "/helpbot/ask", { question: "" });
      should(res.status).eql(HttpStatus.BAD_REQUEST);
      should(res.data.error).eql("Please type a question");
    });
    it("should take feedback only on answers of this session", async function () {
      helpBotLog.setLogDirectory(null);
      create.resolves({ stop_reason: "end_turn", content: [{ type: "text", text: "Click Save." }], usage: { input_tokens: 10, output_tokens: 5 } });
      const client = await loggedIn("TestUser");
      const asked = await client.post(baseLink + "/helpbot/ask", { question: "How do I save?" });
      const ok = await client.post(baseLink + "/helpbot/feedback", { id: asked.data.id, rating: "up" });
      should(ok.status).eql(HttpStatus.NO_CONTENT);
      const other = await (await loggedIn("TestUser")).post(baseLink + "/helpbot/feedback", { id: asked.data.id, rating: "up" });
      should(other.status).eql(HttpStatus.BAD_REQUEST);
      should(other.data.error).eql("Unknown answer");
      helpBotLog.setLogDirectory(undefined);
    });
    it("should not answer users outside visibleFor", async function () {
      const client = await loggedIn("Hallo");
      const res = await client.post(baseLink + "/helpbot/ask", { question: "How?" });
      should(res.status).eql(HttpStatus.NOT_FOUND);
      should(create.called).be.false();
    });
  });
});
