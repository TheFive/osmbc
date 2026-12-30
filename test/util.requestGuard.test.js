import should from "should";
import sinon from "sinon";
import express from "express";
import axios from "axios";

import config from "../config.js";
import db from "../model/db.js";
import { rememberRequest, runGuarded } from "../util/requestGuard.js";

describe("util/requestGuard", function() {
  let server;
  let baseUrl;
  let log;

  function failInCallback(req, res) {
    db.query("select 1", function() {
      if (req.query.started) res.write("begin");
      throw new Error("broken callback");
    });
  }
  before(function(bddone) {
    const app = express();
    app.use(rememberRequest);
    app.get("/ok", (req, res, next) => db.query("select 1 as one", (err, result) => err ? next(err) : res.json(result.rows[0])));
    app.get("/broken/:apiKey", failInCallback);
    app.get("/nested", (req, res) => db.query("select 1", () => failInCallback(req, res)));
    app.get("/async", (req, res) => db.query("select 1", async function() {
      await new Promise((resolve) => setImmediate(resolve));
      throw new Error("broken async callback");
    }));
    // eslint-disable-next-line no-unused-vars
    app.use((err, req, res, next) => res.status(err.status || 500).send(err.message));
    server = app.listen(0, "127.0.0.1", () => {
      baseUrl = "http://127.0.0.1:" + server.address().port;
      bddone();
    });
  });
  after(function(bddone) {
    server.close(bddone);
  });
  beforeEach(function() {
    log = sinon.stub(config.logger, "error");
  });
  afterEach(function() {
    log.restore();
  });
  function get(path) {
    return axios.get(baseUrl + path, { validateStatus: () => true });
  }

  it("[Q-REL-04.1] should answer 500 and log the error, other requests go on", async function() {
    const [broken, ok] = await Promise.all([get("/broken/x"), get("/ok")]);
    should(broken.status).eql(500);
    should(broken.data).startWith("Unexpected error");
    should(broken.data).not.containEql("broken callback");
    should(ok.data).eql({ one: 1 });
    should(log.callCount).eql(1);
    should(log.firstCall.args[0]).startWith("UNEXPECTED ERROR GET /broken/").and.containEql("(no user)").and.containEql("broken callback");
  });
  it("[Q-REL-04.1] should also catch an error after a second query", async function() {
    should((await get("/nested")).status).eql(500);
    should((await get("/ok")).status).eql(200);
  });
  it("[Q-REL-04.1] should also catch an error in an async callback", async function() {
    should((await get("/async")).status).eql(500);
    should(log.firstCall.args[0]).containEql("broken async callback");
  });
  it("[Q-REL-04.1] should not log an API key or the query", async function() {
    await get("/broken/secret-key?token=abc");
    should(log.firstCall.args[0]).containEql("GET /broken/***").and.not.containEql("secret-key").and.not.containEql("abc");
  });
  it("[Q-REL-04.2] should cut the connection when the answer has already begun", async function() {
    await should(get("/broken/x?started=1")).be.rejected();
    should((await get("/ok")).status).eql(200);
  });
  it("[Q-REL-04.3] should let an error pass when there is no request", async function() {
    this.timeout(15000);
    should(runGuarded(() => { throw new Error("no request"); })).throw("no request");
    // on a connection that a request has opened: wait until the idle ones
    // (1 s) are closed, on a busy machine this takes longer
    const giveUp = Date.now() + 10000;
    while (db.getPool().totalCount > 0 && Date.now() < giveUp) await new Promise((resolve) => setTimeout(resolve, 50));
    should(db.getPool().totalCount).eql(0);
    await get("/ok");
    const guarded = await new Promise((resolve) => db.query("select 1", () => resolve(runGuarded(() => { throw new Error("no request"); }))));
    should(guarded).throw("no request");
    should(log.called).be.false();
  });
});
