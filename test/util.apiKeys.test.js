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
  it("[Q-SEC-04.5] should take the key from the field key, the name of the entry is then only a label", function () {
    const { keys, problems } = readApiKeys({
      hugo: { key: "secret1", name: "hugoPipeline", allow: ["export"] },
      monitor: { key: "secret2", allow: ["monitor"] }
    });
    should([...keys]).eql([
      ["secret1", { name: "hugoPipeline", allow: ["export"] }],
      ["secret2", { name: "monitor", allow: ["monitor"] }]
    ]);
    should(problems).eql([]);
  });
  it("[Q-SEC-04.5] should not accept an entry with an empty or wrong key, nor its label", function () {
    const { keys, problems } = readApiKeys({
      empty: { key: "", name: "a", allow: ["sync"] },
      number: { key: 12345, name: "b", allow: ["sync"] },
      nothing: { key: null, name: "c", allow: ["sync"] }
    });
    should([...keys]).eql([]);
    should(problems).have.length(3);
    should(problems.join()).not.containEql("12345");
  });
  it("[Q-SEC-04.5] should give a key that is there twice only the rights of the first entry", function () {
    const { keys, problems } = readApiKeys({
      first: { key: "secret1", allow: ["monitor"] },
      second: { key: "secret1", allow: ["sync"] }
    });
    should(keys.get("secret1")).eql({ name: "first", allow: ["monitor"] });
    should(problems).eql(["apiKeys entry 2 (second) has the key of another entry, only the first one counts"]);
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
