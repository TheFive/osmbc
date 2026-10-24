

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
      changeConfig.yaml = "notLogged: /x.svg";
      await changeConfig.setAndSave({ OSMUser: "user" }, { version: 1, yaml: "notLogged: /x.svg" });

      result = await testutil.findJSON("config", { name: "calendarflags" });

      should(result).eql({ id: id, yaml: "notLogged: /x.svg", version: 2, name: "calendarflags", type: "yaml" });
      result = await logModule.find({}, { column: "property" });

      should.exist(result);
      should(result.length).equal(0);
    });
    it("should log a change after saving it", async function () {
      const cf = await configModule.getConfigObject("calendarflags");
      await cf.setAndSave({ OSMUser: "user" }, { version: cf.version, yaml: "de: /de.svg" });
      should(configModule.getConfig("calendarflags")).eql({ de: "/de.svg" });
      const logs = await logModule.find({ table: "config" });
      should(logs.length).eql(1);
      should(logs[0]).match({ oid: cf.id, user: "user", property: "yaml", to: "de: /de.svg" });
    });
    it("should neither store nor log invalid YAML", async function () {
      const cf = await configModule.getConfigObject("calendartranslation");
      const before = await testutil.findJSON("config", { name: "calendartranslation" });
      const oldYaml = cf.yaml;
      let error;
      try {
        await cf.setAndSave({ OSMUser: "user" }, { version: cf.version, yaml: "town:\n  DE: Wo\ntown:\n  DE: Wer\n" });
      } catch (err) {
        error = err;
      }
      should.exist(error);
      should(error.validationErrors).eql(["Line 3, column 1: duplicated mapping key"]);
      should(cf.yaml).eql(oldYaml);
      should(await testutil.findJSON("config", { name: "calendartranslation" })).eql(before);
      should(await logModule.find({ table: "config" })).eql([]);
    });
    it("should still use stored data that breaks the schema", async function () {
      const cf = await configModule.getConfigObject("slacknotification");
      // stored before the schema existed
      cf.yaml = "- slack: osmde\n  channel: osmbcblog\n";
      await new Promise((resolve, reject) => cf.save((err) => err ? reject(err) : resolve()));
      should(configModule.getConfig("slacknotification")).eql([{ slack: "osmde", channel: "osmbcblog" }]);
      should(cf.check().errors).eql(["Entry 1, channel: must start with #"]);
    });
    it("should reject votes that are no list", async function () {
      const cf = await configModule.getConfigObject("votes");
      await should(cf.setAndSave({ OSMUser: "user" }, { version: cf.version, yaml: "name: pro" }))
        .be.rejectedWith({ validationErrors: ["Must be a YAML list"] });
    });
    it("should reject a save based on an older version", async function () {
      const cf = await configModule.getConfigObject("calendarflags");
      const startVersion = cf.version;
      await cf.setAndSave({ OSMUser: "first" }, { version: startVersion, yaml: "de: /first.svg" });
      await should(cf.setAndSave({ OSMUser: "second" }, { version: startVersion, yaml: "de: /second.svg" }))
        .be.rejectedWith({ versionConflict: true });
      should(configModule.getConfig("calendarflags")).eql({ de: "/first.svg" });
      should((await logModule.find({ table: "config" })).map(l => l.user)).eql(["first"]);
    });
    it("should take over a config another process saved", async function () {
      const cf = await configModule.getConfigObject("calendarflags");
      // simulate the other process: store a copy directly, so the cached
      // map does not learn about it
      const other = new configModule.Class(Object.fromEntries(Object.entries(cf)));
      other.yaml = "de: /other.svg";
      await new Promise((resolve, reject) => other._internalSave((err) => err ? reject(err) : resolve()));
      should(configModule.getConfig("calendarflags")).not.eql({ de: "/other.svg" });
      await new Promise((resolve, reject) => configModule.refreshFromDatabase((err) => err ? reject(err) : resolve()));
      should(configModule.getConfig("calendarflags")).eql({ de: "/other.svg" });
    });
  });
  it("should warn about ignored newArticles keys", async function () {
    const cf = new configModule.Class({ name: "newArticles", type: "yaml", yaml: "pictures:\n  title: x\n  markdownDE: y\n" });
    should(cf.check().warnings).eql(['pictures: "markdownDE" is not used by OSMBC']);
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

