import should from "should";
import { promisify } from "util";
import { JSDOM } from "jsdom";

import config from "../config.js";
import testutil from "./testutil.js";
import initialiseModules from "../util/initialise.js";
import blogModule from "../model/blog.js";
import configModule from "../model/config.js";

const baseLink = "http://localhost:" + config.getServerPort() + config.htmlRoot();
const user = { OSMUser: "TestUser" };
const SCRIPT = "<script>alert('attack')</script><img src=\"x\" onerror=\"alert('attack')\">";

// Texts with HTML that full users write into a configuration or a blog
describe("router/configured HTML", function() {
  this.timeout(10000);
  let client;
  before(async function() {
    await testutil.clearDB();
    await initialiseModules();
    testutil.startServerSync();
  });
  after(async function() {
    testutil.stopServer();
    await testutil.clearDB();
  });
  beforeEach(async function() {
    await testutil.clearDB();
    await new Promise((resolve, reject) => testutil.importData({
      user: [{ OSMUser: "TestUser", access: "full", language: "DE" }],
      blog: [{ name: "BLOG", status: "edit", categories: [{ EN: "Upcoming Events", DE: "Termine" }] },
        { name: "it's a \"blog\"/?", status: "edit" }],
      article: [{ blog: "BLOG", title: "Events", categoryEN: "Upcoming Events", markdownDE: "Tabelle" }]
    }, (err) => err ? reject(err) : resolve()));
    client = testutil.getWrappedAxiosClient({ validateStatus: () => true });
    await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
  });

  async function saveConfig(name, yaml) {
    const element = await configModule.getConfigObject(name);
    await element.setAndSave(user, { version: element.version, yaml });
  }
  async function getPage(path) {
    const answer = await client.get(baseLink + path);
    should(answer.status).eql(200);
    // the texts are allowed in the YAML field, the history and as plain text
    const document = new JSDOM(answer.data).window.document;
    document.querySelectorAll("textarea, table").forEach((element) => element.remove());
    return document;
  }
  function shouldHaveNoScript(document) {
    // only exception: the values of the form editor, as JSON a browser never
    // runs, and without "<" nothing in them can end the block
    const formData = document.querySelector("form#configForm > script#configFormData[type='application/json']");
    if (formData) should(formData.textContent).not.containEql("<");
    should([...document.querySelectorAll("script")].filter((s) => s !== formData).filter((s) => s.textContent.includes("attack"))).have.length(0);
    should([...document.querySelectorAll("[onerror]")]).have.length(0);
  }

  it("[Q-SEC-05.1] should show the team line of editorstrings as simple HTML", async function () {
    await saveConfig("editorstrings", `DE: |\n  <p align="right"><i>von ##Team##</i>${SCRIPT}</p>\n`);
    const page = await getPage("/config/editorstrings");
    shouldHaveNoScript(page);
    should(page.querySelector("p[align=right] i").textContent).eql("von Person1, Person2, Person3");
  });
  it("[Q-SEC-05.1] should show the calendar footer as simple HTML, on the config page and in the preview", async function () {
    await saveConfig("calendartranslation", `footer:\n  DE: |\n    <p>Siehe <a href="https://osmcal.org">Kalender</a>${SCRIPT}</p>\n`);
    for (const path of ["/config/calendartranslation", "/blog/BLOG/preview?lang=DE"]) {
      const page = await getPage(path);
      shouldHaveNoScript(page);
      should(page.querySelector("a[href='https://osmcal.org']").textContent).eql("Kalender");
    }
  });
  it("[Q-SEC-05.1] should show the team line of a blog as simple HTML in every export", async function () {
    const blog = await blogModule.findOne({ name: "BLOG" });
    await promisify(blog.setAndSave.bind(blog))(user, { teamStringDE: `<p align="right">von <b>Anna</b>${SCRIPT}</p>` });
    const page = await getPage("/blog/BLOG/preview?lang=DE");
    shouldHaveNoScript(page);
    should(page.querySelector("p[align=right] b").textContent).eql("Anna");
    const markdown = (await client.get(baseLink + "/blog/BLOG/preview?lang=DE&download=true&renderer=hugo")).data;
    should(markdown).containEql("von **Anna**");
    should(markdown).not.containEql("attack");
  });
  it("[Q-SEC-05.2] should show a flag only as picture or text", async function () {
    // a map in calendarflags is refused, but older data can still hold one
    await should(saveConfig("calendarflags", `emoji:\n  bad: |\n    ${SCRIPT}\n`)).be.rejectedWith(/emoji: must be a text/);
    const flags = await configModule.getConfigObject("calendarflags");
    flags.yaml = `de: 🇩🇪\nemoji:\n  bad: |\n    ${SCRIPT}\nshortcut:\n  bad: x\n`;
    await promisify(flags.save.bind(flags))();
    shouldHaveNoScript(await getPage("/config/calendarflags"));
    await saveConfig("languageflags", `emoji:\n  bad: |\n    ${SCRIPT}\n  good: <img src="/images/a.svg" height="16"/>\nshortcut:\n  bad: x\n`);
    const page = await getPage("/config/languageflags");
    shouldHaveNoScript(page);
    should(page.querySelectorAll("img[src='/images/a.svg'][height='16']")).have.length(1);
    should(JSON.stringify(configModule.getConfig("languageflags").emoji)).not.containEql("attack");
  });
  it("[Q-SEC-05.3] should show a help menu entry with another address without a link and warn", async function () {
    await saveConfig("helpmenu", "- [Changes, https://example.org/c]\n- [Wiki rules, ~/help/OSMBC]\n- [Bad, \"javascript:alert('attack')\"]\n");
    const page = await getPage("/config/helpmenu");
    should(page.querySelectorAll("a[href^='javascript:alert']")).have.length(0);
    should([...page.querySelectorAll("span.dropdown-item-text")].map((s) => s.textContent)).containEql("Bad");
    should(page.querySelector("a.dropdown-item[href='https://example.org/c']").textContent).eql("Changes");
    should(page.querySelector("a.dropdown-item[href='/help/OSMBC']").textContent).eql("Wiki rules");
    should(page.querySelector("#configWarnings li").textContent).containEql("neither http(s):// nor ~/");
  });
  it("[Q-SEC-05.4] should link to a blog without its name in a script", async function () {
    const name = "it's a \"blog\"/?";
    const blog = await blogModule.findOne({ name });
    const address = "/blog/" + encodeURIComponent(name);
    const preview = await getPage("/blog/" + blog.id + "/preview?lang=DE");
    should([...preview.querySelectorAll("a.btn")].map((a) => a.getAttribute("href"))).containEql(address);
    const answer = await client.get(baseLink + "/blog/edit/" + blog.id);
    const details = new JSDOM(answer.data).window.document;
    const downloads = [...details.querySelectorAll("a[title^='Download']")].map((a) => a.getAttribute("href"));
    should(downloads).containEql(address + "/preview?download=true&lang=DE");
    for (const page of [preview, details]) {
      should([...page.querySelectorAll("[onclick*='location.href']")].filter((e) => e.getAttribute("onclick").includes("it's"))).have.length(0);
    }
  });
});
