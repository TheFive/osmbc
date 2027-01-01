import should from "should";

import testutil from "./testutil.js";
import configModule from "../model/config.js";
import initialiseModules from "../util/initialise.js";
import { guestCollectHint } from "../model/guestCollectHint.js";

describe("model/guestCollectHint", function() {
  const editor = { OSMUser: "TheFive" };
  beforeEach(async function() {
    await testutil.clearDB();
    configModule.initialiseConfigMap();
    await initialiseModules();
  });
  after(async function() {
    await testutil.clearDB();
    configModule.initialiseConfigMap();
    await configModule.initialise();
  });
  async function save(yaml) {
    const hint = await configModule.getConfigObject("guestcollecthint");
    await hint.setAndSave(editor, { yaml });
  }

  it("[GST-02] should bring a default text, German for German guests", function() {
    should(guestCollectHint("EN")).startWith("Put your links here");
    should(guestCollectHint("DE")).startWith("Hier kommen deine Links hinein.");
  });
  it("[GST-02] should give the English text for a language without one", async function() {
    await save("EN: Tell us more\nDE: \"\"\nFR:");
    should(["EN", "DE", "FR", "ES"].map(guestCollectHint)).eql(Array(4).fill("Tell us more"));
  });
  it("[GST-02] should stay empty once saved empty, also after a restart", async function() {
    await save("");
    should(guestCollectHint("EN")).eql("");
    configModule.initialiseConfigMap();
    await configModule.initialise();
    should(guestCollectHint("EN")).eql("");
  });
  it("[ADM-02] should refuse a text without a language and keep the old one", async function() {
    for (const yaml of ["Just a text", "- EN"]) {
      await should(save(yaml)).be.rejectedWith(/one text per language/);
    }
    await should(save("EN: { a: b }")).be.rejectedWith(/EN: must be a text/);
    should(guestCollectHint("EN")).startWith("Put your links here");
  });
});
