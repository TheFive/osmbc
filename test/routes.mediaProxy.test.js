import express from "express";
import should from "should";

import { mountMediaProxy } from "../routes/mediaProxy.js";
import { toMediaPrefixes, isMediaPath } from "../util/mediaFolder.js";

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => resolve(server));
  });
}
const urlOf = (server) => `http://127.0.0.1:${server.address().port}`;

describe("media folder", function () {
  describe("paths", function () {
    it("[tech] should accept one path or a list", function () {
      should(toMediaPrefixes("/wp-content")).eql(["/wp-content"]);
      should(toMediaPrefixes(["/wp-content", "/images/"])).eql(["/wp-content", "/images"]);
    });
    it("[tech] should refuse a missing or empty path", function () {
      for (const local of [undefined, "", [], ["/images", null]]) {
        should(() => toMediaPrefixes(local)).throw(/media folder/);
      }
    });
    it("[tech] should only match whole folder names", function () {
      should(isMediaPath("/images/a.svg", ["/images"])).be.true();
      should(isMediaPath("/imagesold/a.svg", ["/images"])).be.false();
    });
  });

  describe("proxy", function () {
    let remote;
    let osmbc;
    before(async function () {
      const remoteApp = express();
      remoteApp.use((req, res) => res.type("text/plain").send("remote " + req.originalUrl));
      remote = await listen(remoteApp);
    });
    after(function () { remote.close(); });
    afterEach(function () { osmbc.close(); });

    async function startOsmbc(settings) {
      const app = express();
      mountMediaProxy(app, { remote: urlOf(remote), ...settings });
      app.use((req, res) => res.type("text/plain").send("osmbc"));
      osmbc = await listen(app);
    }
    const load = async (path) => (await fetch(urlOf(osmbc) + path)).text();

    it("[tech] should fetch every path of the list from the remote site", async function () {
      await startOsmbc({ local: ["/wp-content", "/images"], "externally mirrored": false });
      should(await load("/wp-content/a.svg?x=1")).eql("remote /wp-content/a.svg?x=1");
      should(await load("/images/images/b.svg")).eql("remote /images/images/b.svg");
      should(await load("/article/1")).eql("osmbc");
    });
    it("[tech] should still work with a single path", async function () {
      await startOsmbc({ local: "/wp-content", "externally mirrored": false });
      should(await load("/wp-content/a.svg")).eql("remote /wp-content/a.svg");
      should(await load("/images/b.svg")).eql("osmbc");
    });
    it("[tech] should fetch nothing when the paths are mirrored externally", async function () {
      await startOsmbc({ local: ["/images"], "externally mirrored": true });
      should(await load("/images/b.svg")).eql("osmbc");
    });
  });
});
