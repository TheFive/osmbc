import should from "should";
import fs from "fs";
import path from "path";
import { promisify } from "util";
import sinon from "sinon";

import testutil from "./testutil.js";
import config from "../config.js";
import userModule from "../model/user.js";
import { generateUserPage } from "../genstaticpage/user_gen.js";

const createNewUser = promisify(userModule.createNewUser);
const generate = promisify(generateUserPage);

describe("genstaticpage/user_gen", function() {
  const profileFile = path.join(config.getProfileDir(), "ProfileTester.html");

  beforeEach(function (bddone) {
    fs.rmSync(profileFile, { force: true });
    testutil.clearDB(bddone);
  });
  after(function () {
    fs.rmSync(profileFile, { force: true });
  });

  it("[tech] should write the public profile page with sanitized html", async function () {
    await createNewUser({
      OSMUser: "ProfileTester",
      publicProfile: "Yes",
      publicHtml: "<p>Mapping since 2010</p><script>alert(1)</script><img src=\"me.png\" onerror=\"x()\">"
    });

    await generate("ProfileTester");

    const page = fs.readFileSync(profileFile, "UTF8");
    should(page).containEql("<p>Mapping since 2010</p>");
    should(page).containEql("<img src=\"me.png\"");
    should(page).not.containEql("<script>alert(1)");
    should(page).not.containEql("onerror");
  });

  it("[tech] should remove the page when the profile is no longer public", async function () {
    await createNewUser({ OSMUser: "ProfileTester", publicProfile: "No" });
    fs.mkdirSync(path.dirname(profileFile), { recursive: true });
    fs.writeFileSync(profileFile, "old page", "UTF8");

    await generate("ProfileTester");

    should(fs.existsSync(profileFile)).be.false();
  });

  it("[tech] should accept a non-public profile without an old page", async function () {
    await createNewUser({ OSMUser: "ProfileTester", publicProfile: "No" });

    await generate("ProfileTester");

    should(fs.existsSync(profileFile)).be.false();
  });

  it("[tech] should pass a database error to the caller", async function () {
    const stub = sinon.stub(userModule, "findExact").callsFake(function (field, value, cb) {
      cb(new Error("db down"));
    });
    try {
      await should(generate("ProfileTester")).be.rejectedWith("db down");
    } finally {
      stub.restore();
    }
  });
});
