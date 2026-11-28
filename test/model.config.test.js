

import async from "async";
import should from "should";

import testutil from "./testutil.js";

import configModule from "../model/config.js";
import logModule from "../model/logModule.js";
import messageCenter from "../notification/messageCenter.js";






describe("model/config", function() {
  before(function (bddone) {
    messageCenter.initialise();
    async.series([
      testutil.clearDB,
      configModule.initialise
    ], bddone);
  });
  it("should read initialised values", function (bddone) {
    const c = configModule.getConfig("calendarflags");
    should.exist(c);
    should(c.brasil).eql("https://blog.openstreetmap.de/wp-uploads/2016/03/br.svg");
    bddone();
  });
  it("should not resolve inherited object properties as config name", function () {
    for (const name of ["__proto__", "constructor", "toString"]) {
      should.throws(() => configModule.getConfigObject(name, () => {}));
    }
  });
  it("should have stored initialised value", async function () {
    const result = await testutil.findJSON("config", { name: "calendarflags" });
    should.exist(result);
    should(result.type).eql("yaml");
  });



  describe("setAndSave", function() {
    beforeEach(async function() {
      await testutil.clearDB();
    });
    it("should set only the one Value in the database", async function () {
      let result = await configModule.getConfigObject("calendarflags");
      should.exist(result);
      const changeConfig = result;
      const id = changeConfig.id;
      changeConfig.yaml = "not logged";
      await changeConfig.setAndSave({ OSMUser: "user" }, { version: 1, yaml: "not logged" });

      result = await testutil.findJSON("config", { name: "calendarflags" });

      should(result).eql({ id: id, yaml: "not logged", version: 2, name: "calendarflags", type: "yaml" });
      result = await logModule.find({}, { column: "property" });

      should.exist(result);
      should(result.length).equal(0);
    });
  });
  describe("helpbot", function() {
    it("should start with an empty page list", async function () {
      const helpBot = await configModule.getConfigObject("helpbot");
      should(helpBot.getJSON()).eql({ wikiPages: [], warning: [] });
    });
    it("should keep valid page ids and warn about the rest", async function () {
      const helpBot = await configModule.getConfigObject("helpbot");
      const yaml = "wikiPages:\n  - osmbc/review\n  - ../secret\n  - osmbc/review\n  - 5\n";
      await helpBot.setAndSave({ OSMUser: "user" }, { yaml: yaml });
      const json = configModule.getConfig("helpbot");
      should(json.wikiPages).eql(["osmbc/review"]);
      should(json.warning).eql([
        "../secret is not a wiki page id (like osmbc/review), ignored",
        "osmbc/review is listed twice",
        "5 is not a wiki page id (like osmbc/review), ignored"
      ]);
    });
    it("should warn when wikiPages is not a list", async function () {
      const helpBot = await configModule.getConfigObject("helpbot");
      await helpBot.setAndSave({ OSMUser: "user" }, { yaml: "wikiPages: osmbc/review\n" });
      should(configModule.getConfig("helpbot")).eql({ wikiPages: [], warning: ["wikiPages should be a YAML list"] });
    });
  });
  const yamlData = `
  pictures: 
    title: "#BlogName# Pictures"
    collection: sample Collection
    markdownDE: sample
    notUsedKey: valueOfNotUsedKey
  pictures2: 
    title: "#BlogName# Pictures2"
  `;
  it("should only set allowed values for newArticles", async function() {
    const newArticlesConfig = await configModule.getConfigObject("newArticles");
    should.exist(newArticlesConfig);
    const id = newArticlesConfig.id;
    await newArticlesConfig.setAndSave({ OSMUser: "user" }, { version: 1, yaml: yamlData });
    const result = await configModule.getConfigObject("newArticles");
    // call json to create in memory.
    result.getJSON();
    should(result).eql({
      id: id,
      yaml: "\n  pictures: \n    title: \"#BlogName# Pictures\"\n    collection: sample Collection\n    markdownDE: sample\n    notUsedKey: valueOfNotUsedKey\n  pictures2: \n    title: \"#BlogName# Pictures2\"\n  ",
      version: 2,
      name: "newArticles",
      type: "yaml",
      json: {
        pictures: {
          collection: "sample Collection",
          title: "#BlogName# Pictures"
        },
        pictures2: {
          title: "#BlogName# Pictures2"
        }
      }
    });
  });
});

