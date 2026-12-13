// Quality scenarios Q-REL (docs/quality-scenarios.md) on the model level:
// what an editor's save does when a notification channel fails.
import should from "should";
import sinon from "sinon";
import nock from "nock";
import HttpStatus from "http-status-codes";

import testutil from "./testutil.js";
import articleModule from "../model/article.js";
import configModule from "../model/config.js";
import userModule from "../model/user.js";
import config from "../config.js";
import { initialiseSlackReceiver } from "../notification/slackReceiver.js";
import { MailReceiverForTestOnly, initialiseMailReceiver } from "../notification/mailReceiver.js";

// every log line written while fn runs, as text
async function logLines(fn) {
  const lines = [];
  for (const level of ["error", "warn", "info"]) {
    sinon.stub(config.logger, level).callsFake((...args) => { lines.push(level + ": " + args.map((a) => (typeof a === "string") ? a : JSON.stringify(a)).join(" ")); });
  }
  const result = await fn();
  await new Promise((resolve) => setTimeout(resolve, 200));
  return { lines, result };
}

function collect(user) {
  return new Promise((resolve, reject) => {
    articleModule.createNewArticle(function(err, article) {
      if (err) return reject(err);
      article.setAndSave(user, { version: article.version, blog: "WN1", collection: "https://example.com", title: "T" }, (err) => resolve({ err: err || null, article }));
    });
  });
}

describe("[Q-REL-02] a notification channel fails while an editor saves", function() {
  const editor = { OSMUser: "Editor", access: "full" };
  beforeEach(async function() {
    await testutil.clearDB();
    await testutil.importData({
      clear: true,
      blog: [{ name: "WN1", status: "open" }],
      user: [{ OSMUser: "Watcher", email: "watcher@mail.bc", access: "full", notifyNewCollection: "all" }]
    });
    await new Promise((resolve, reject) => configModule.initialise((err) => err ? reject(err) : resolve()));
  });
  afterEach(function() {
    sinon.restore();
    nock.cleanAll();
  });
  it("[Q-REL-02.1] should save the article and log the error when the Mattermost webhook fails", async function() {
    await new Promise((resolve, reject) => initialiseSlackReceiver((err) => err ? reject(err) : resolve()));
    initialiseMailReceiver([]);
    const webhook = nock("https://missingmattermost.example.com").post(/\/services\/.*/).reply(HttpStatus.INTERNAL_SERVER_ERROR, "down");

    const { lines, result: { err, article } } = await logLines(() => collect(editor));

    should(err).be.null();
    should((await articleModule.findById(article.id)).collection).eql("https://example.com");
    should(webhook.isDone()).be.true();
    should(lines.some((line) => line.startsWith("error:") && line.includes("Request failed with status code 500"))).be.true();
  });
  it("[Q-REL-02.2] should save the article when sending a mail fails", async function() {
    nock("https://missingmattermost.example.com").post(/\/services\/.*/).times(5).reply(HttpStatus.OK, "ok");
    await new Promise((resolve, reject) => initialiseSlackReceiver((err) => err ? reject(err) : resolve()));
    const send = sinon.stub(MailReceiverForTestOnly.transporter, "sendMail").callsFake((obj, cb) => cb(new Error("smtp down")));
    initialiseMailReceiver(await userModule.find({}));

    const { result: { err, article } } = await logLines(() => collect(editor));

    should(err).be.null();
    should((await articleModule.findById(article.id)).collection).eql("https://example.com");
    should(send.callCount).eql(1);
  });
});
