import should from "should";
import { readFileSync, existsSync } from "fs";
import { resolve } from "path";
import { load as yamlLoad } from "js-yaml";

import config from "../config.js";
import configSchema from "../model/configSchema.js";


function check(name, yaml) {
  const result = { errors: [], warnings: [] };
  configSchema.checkSchema(name, yamlLoad(yaml), result);
  return result;
}

describe("model/configSchema", function() {
  it("should accept every default configuration in data/", function() {
    for (const name of configSchema.getNames()) {
      const file = resolve(config.getDirName(), "data", name + ".yaml");
      if (!existsSync(file)) continue;
      should(check(name, readFileSync(file, "utf8")).errors).eql([], name);
    }
  });
  it("should describe every configuration with a title", function() {
    for (const name of configSchema.getNames()) {
      should(configSchema.getSchema(name).title).be.a.String();
    }
  });
  describe("list", function() {
    it("should report a missing required field", function() {
      should(check("votes", "- icon: fa-star").errors).eql(["Entry 1: name is missing"]);
    });
    it("should report wrong types", function() {
      should(check("votes", "- name: pro\n  displayAtTop: yes please").errors).eql(["Entry 1, displayAtTop: must be true or false"]);
    });
    it("should report a pattern mismatch", function() {
      should(check("slacknotification", "- slack: osmde\n  channel: osmbcblog").errors).eql(["Entry 1, channel: must start with #"]);
    });
    it("should warn about unknown keys and languages", function() {
      const result = check("slacknotification", "- slack: osmde\n  channel: \"#c\"\n  notifyBlogLanguageStatusChange: [DE, XX]\n  colour: red");
      should(result.errors).eql([]);
      should(result.warnings).eql(['Entry 1: "colour" is not used by OSMBC', "Not a language of this OSMBC, kept but not used: XX"]);
    });
    it("should accept all as languages", function() {
      should(check("slacknotification", "- slack: osmde\n  channel: \"#c\"\n  notifyBlogLanguageClosed: all").errors).eql([]);
    });
  });
  describe("slacknotification", function() {
    const entry = "- slack: osmde\n  channel: \"#c\"\n";
    it("[ADM-02] should accept the levels of article notifications", function() {
      for (const level of ["true", "editor", "guest", "false"]) {
        const result = check("slacknotification", entry + `  notifyNewCollection: ${level}\n  notifyCollectionChange: ${level}\n  notifyGuestTextChange: true`);
        should(result).eql({ errors: [], warnings: [] });
      }
      should(check("slacknotification", entry + "  notifyNewCollection: sometimes").errors)
        .eql(["Entry 1, notifyNewCollection: must be true, editor, guest or false"]);
    });
    it("[ADM-02] should report a channel that is no text and mentions that are no list", function() {
      should(check("slacknotification", "- slack: osmde\n  channel: 5").errors).eql(["Entry 1, channel: must be a text"]);
      should(check("slacknotification", entry + "  notifyComment: TheFive").errors).eql(["Entry 1, notifyComment: must be a list"]);
    });
  });
  describe("helpmenu", function() {
    it("[ADM-02] should accept links, headings and dividers", function() {
      should(check("helpmenu", "- [OSMBC, header]\n- [Wiki, ~/wiki]\n- \"---\"\n- \n").errors).eql([]);
    });
    it("[ADM-02] should report what the menu can not show", function() {
      const text = "must be a link (text and address), a heading (text) or a divider";
      should(check("helpmenu", "- [Wiki]\n- Wiki\n- [Wiki, \"\"]\n- a: b").errors).eql([1, 2, 3, 4].map((n) => `Entry ${n}: ${text}`));
      should(check("helpmenu", "a: b").errors).eql(["Must be a YAML list"]);
    });
  });
  describe("blogtranslation", function() {
    it("[ADM-02] should report what is no list of from and to", function() {
      should(check("blogtranslation", "from: EN\nto: active").errors).eql(["Must be a YAML list"]);
      should(check("blogtranslation", "- EN").errors).eql(["Entry 1: must be a map of from, to"]);
      should(check("blogtranslation", "- from: [DE, EN]\n  to: active\n  via: EN")).eql({ errors: [], warnings: ['Entry 1: "via" is not used by OSMBC'] });
    });
  });
  describe("map", function() {
    it("should report numbers given as text", function() {
      should(check("eventsfilter", "DE:\n  duration: two weeks").errors).eql(["DE, duration: must be a number"]);
    });
    it("should report a list instead of a map", function() {
      should(check("eventsfilter", "- DE").errors).eql(["Must be a YAML map"]);
    });
    it("[ADM-02.E2] should report a country that is no two-letter code", function() {
      should(check("eventsfilter", "DE:\n  excludeCountries: us, USA\n  includeCountries: [GB, england]").errors).eql([
        "DE, excludeCountries: must be two-letter country codes like us or gb, not USA",
        "DE, includeCountries: must be two-letter country codes like us or gb, not england"
      ]);
      should(check("eventsfilter", "DE:\n  excludeCountries: us, GB\n  includeCountries:")).eql({ errors: [], warnings: [] });
    });
    it("[ADM-02] should accept the switch for flags older versions stored", function() {
      should(check("eventsfilter", "DE:\n  enableCountryFlags: true")).eql({ errors: [], warnings: [] });
    });
  });
  describe("stringList", function() {
    it("should accept lines without dash", function() {
      const result = check("ignoreforsearch", "https://a.org\nhttps://b.org");
      should(result.errors).eql([]);
      should(result.warnings).eql([]);
    });
  });
  describe("language texts", function() {
    it("should report a category without EN", function() {
      should(check("categorytranslation", "- DE: Bild").errors).eql(["Entry 1: EN is missing"]);
    });
    it("should warn about unused calendar texts", function() {
      should(check("calendartranslation", "town:\n  DE: Wo\ncolour:\n  DE: Farbe").warnings).eql(['"colour" is not used by OSMBC']);
    });
    it("should report a text that is a map", function() {
      should(check("editorstrings", "DE:\n  a: b").errors).eql(["Texts, DE: must be a text"]);
    });
  });
});
