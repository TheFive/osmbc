import should from "should";
import sinon from "sinon";
import config from "../config.js";
import { findApiKey, getApiKeyNames, logApiKeyProblems, readApiKeys } from "../util/apiKeys.js";

describe("util/apiKeys", function() {
  afterEach(function() {
    sinon.restore();
  });
  it("should read name and rights of a key", function () {
    const { keys, problems } = readApiKeys({ k: { name: "monitor", allow: ["monitor"] }, s: { name: "hugo", allow: "export" } });
    should(keys.get("k")).eql({ name: "monitor", allow: ["monitor"] });
    should(keys.get("s")).eql({ name: "hugo", allow: ["export"] });
    should(problems).eql([]);
  });
  it("[Q-SEC-04.3] should allow everything for a key with only a name and warn about it", function () {
    const { keys, problems } = readApiKeys({ secret1: "wp-backport" });
    should(keys.get("secret1")).eql({ name: "wp-backport", allow: ["monitor", "export", "sync"] });
    should(problems).have.length(1);
    should(problems[0]).match(/^apiKeys entry 1 \(wp-backport\) may do everything/);
    should(problems[0]).not.containEql("secret1");
  });
  it("[Q-SEC-04.3] should not grant an unknown right or any right by a mistake", function () {
    const { keys, problems } = readApiKeys({
      secret1: { name: "typo", allow: ["exprot", "monitor"] },
      secret2: { name: "nothing" },
      secret3: { allow: ["sync"] },
      secret4: "",
      secret5: null
    });
    should(keys.get("secret1").allow).eql(["monitor"]);
    should(keys.get("secret2").allow).eql([]);
    should([...keys.keys()]).eql(["secret1", "secret2"]);
    should(problems).have.length(5);
    should(problems[0]).startWith("apiKeys entry 1 (typo) has an unknown right in allow: exprot");
    should(problems.join()).not.match(/secret\d/);
  });
  it("should not find a key by an inherited property name", function () {
    should(findApiKey("constructor")).be.undefined();
    should(findApiKey("testapikey.export")).eql({ name: "hugoPipeline", allow: ["export"] });
  });
  it("should give the names of old and new entries", function () {
    should(getApiKeyNames()).eql(["wp-backport", "monitor", "hugoPipeline", "dataAdmin-TestUser"]);
  });
  it("[Q-SEC-04.3] should write the warnings to the log", function () {
    const warn = sinon.stub(config.logger, "warn");
    logApiKeyProblems();
    should(warn.callCount).eql(1);
    should(warn.firstCall.args[0]).containEql("(wp-backport) may do everything");
  });
});
