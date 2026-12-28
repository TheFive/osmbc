import { spawn } from "node:child_process";
import https from "node:https";
import net from "node:net";
import path from "node:path";
import axios from "axios";
import should from "should";

import config from "../config.js";
import testutil from "./testutil.js";

// The other router tests start the app through testutil and
// util/initialise.js. bin/www.js has its own list of start steps, so this
// test starts the real server process.
describe("bin/www.js", function() {
  this.timeout(30000);
  let server;
  let baseUrl;

  function freePort() {
    return new Promise((resolve) => {
      const probe = net.createServer().listen(0, () => {
        const port = probe.address().port;
        probe.close(() => resolve(port));
      });
    });
  }
  // the test configuration may use https with a self-signed certificate
  const httpsAgent = new https.Agent({ rejectUnauthorized: false });
  function request(method, url, data, cookie) {
    return axios.request({ method, url: baseUrl + url, data, httpsAgent, maxRedirects: 0, validateStatus: () => true, headers: cookie ? { Cookie: cookie } : {} });
  }
  async function waitForServer() {
    for (;;) {
      if (server.exitCode !== null) throw new Error("server ended with " + server.exitCode);
      try {
        return await request("get", "/login");
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
  }

  before(async function() {
    await testutil.clearDB();
    await new Promise((resolve, reject) => testutil.importData({
      clear: true,
      user: [{ OSMUser: "User1", access: "guest" }, { OSMUser: "User1-Test", access: "full" }],
      article: [{ blog: "WN1", title: "For the other one", commentList: [{ user: "x", text: "ask @User1-Test" }] },
        { blog: "WN1", title: "For the guest", commentList: [{ user: "x", text: "ask @User1" }] }]
    }, (err) => err ? reject(err) : resolve()));
    const port = await freePort();
    baseUrl = (config.getServerKey() ? "https" : "http") + "://localhost:" + port + config.htmlRoot();
    server = spawn(process.execPath, [path.join("bin", "www.js")], { cwd: config.getDirName(), env: { ...process.env, PORT: String(port) }, stdio: "ignore" });
    await waitForServer();
  });
  after(function() {
    if (server) server.kill();
  });

  it("[R-GUEST.2] should know all user names after the start", async function() {
    const answer = await request("post", "/login", { username: "User1", password: "User1" });
    const cookie = answer.headers["set-cookie"].map((c) => c.split(";")[0]).join("; ");
    should((await request("get", "/article/2", undefined, cookie)).status).eql(200);
    should((await request("get", "/article/1", undefined, cookie)).status).eql(403);
  });
});
