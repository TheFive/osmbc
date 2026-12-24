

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
      configModule.getConfigObject(name, function (err) {
        should(err.status).eql(404);
      });
    }
  });
  it("[ADM-02] should answer 404 for the removed config licenses", async function () {
    await should(configModule.getConfigObject("licenses")).be.rejectedWith({ status: 404 });
  });
  it("should have stored initialised value", async function () {
    const result = await testutil.findJSON("config", { name: "calendarflags" });
    should.exist(result);
    should(result.type).eql("yaml");
  });



  describe("languageflags emoji", function() {
    async function saveEmoji(yaml) {
      const lf = await configModule.getConfigObject("languageflags");
      await lf.setAndSave({ OSMUser: "TheFive" }, { version: lf.version, yaml: yaml });
      return configModule.getConfig("languageflags").emoji;
    }
    it("[ADM-02] should turn paths below every configured media folder into pictures (#1197)", async function () {
      const emoji = await saveEmoji("emoji:\n  images: /images/language-icons/xx.svg\n  media: /localMediaFOlder2015/xx.svg\n  smiley: \"😃\"\n");
      should(emoji.images).eql('<img src="/images/language-icons/xx.svg" />');
      should(emoji.media).eql('<img src="/localMediaFOlder2015/xx.svg" />');
      should(emoji.smiley).eql("😃");
    });
    it("[ADM-02] should warn about a path outside the media folders and show it as text", async function () {
      const emoji = await saveEmoji("emoji:\n  other: /imagesold/xx.svg\n  media: /images/xx.svg\n");
      should(emoji.other).eql("/imagesold/xx.svg");
      const warning = configModule.getConfig("languageflags").warning;
      should(warning).have.length(1);
      should(warning[0]).match(/^Emoji other: path \/imagesold\/xx\.svg is not below "media folder"\.local/);
    });
    it("[ADM-02] should accept an emoji without value", async function () {
      const emoji = await saveEmoji("emoji:\n  empty:\nshortcut:\n");
      should(emoji).have.property("empty");
    });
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

