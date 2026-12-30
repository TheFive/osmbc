import should from "should";
import HttpStatus from "http-status-codes";
import nock from "nock";

import config from "../config.js";
import testutil from "./testutil.js";
import initialiseModules from "../util/initialise.js";
import { escapeHtml, scriptJson } from "../util/escapeHtml.js";

const baseLink = "http://localhost:" + config.getServerPort() + config.htmlRoot();

// titles, names and links are texts: the pages show HTML in them as text
const title = "Title <u>one</u> & more";
const reference = "see <u>two</u>";
const category = "News <u>three</u>";
const link = "https://example.com/</script><u>five</u";

describe("routes: HTML in texts is shown as text", function () {
  let client;

  before(async function () {
    await testutil.clearDB();
    await initialiseModules();
    testutil.startServerSync();
    nock("https://missingmattermost.example.com/").persist().post(/\/services\/.*/).reply(200, "ok");
    await testutil.importData({
      clear: true,
      user: [{ OSMUser: "TestUser", access: "full", language: "EN" }],
      blog: [{ name: "BLOG", status: "edit", startDate: "2026-12-01", endDate: "2026-12-08", categories: [{ EN: category, DE: category }] }],
      article: [
        { blog: "BLOG", title: title, categoryEN: category, collection: link, commentList: [{ user: "x", timestamp: "2026-12-01T00:00:00Z", text: "@TestUser look" }], commentStatus: "open", comment: "x" },
        { blog: "BLOG", title: title, categoryEN: "--unpublished--", unpublishReason: "Duplicate", unpublishReference: reference },
        { blog: "BLOG", title: title, categoryEN: "Unknown <u>six</u>" }
      ]
    });
    client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
    await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
  });

  after(function () {
    nock.cleanAll();
    testutil.stopServer();
  });

  async function page(path) {
    const answer = await client.get(baseLink + path);
    should(answer.status).eql(HttpStatus.OK);
    return answer.data;
  }

  for (const [name, path, status] of [["a page", "/blog/BLOG/overview", HttpStatus.OK], ["the error page", "/nowhere", HttpStatus.NOT_FOUND]]) {
    it("[Q-SEC-06.1] should allow only own script files and script blocks with the nonce on " + name, async function () {
      const answer = await client.get(baseLink + path, { validateStatus: () => true });
      should(answer.status).eql(status);
      const policy = Object.fromEntries(answer.headers["content-security-policy"].split(";").map((d) => [d.split(" ")[0], d.split(" ").slice(1)]));
      const nonces = [...answer.data.matchAll(/<script nonce="([^"]*)"/g)].map((match) => match[1]);
      should(nonces.length).be.above(0);
      should(policy["script-src"]).eql(["'self'", "'nonce-" + nonces[0] + "'"]);
      should([...new Set(nonces)]).have.length(1);
      should(policy["script-src-attr"]).eql(["'none'"]);
    });
  }

  for (const tab of ["overview", "full", "review"]) {
    it("[BLOG-04] should show title and category as text in the blog view " + tab, async function () {
      const html = await page("/blog/BLOG/" + tab);
      should(html).containEql(escapeHtml(title));
      should(html).containEql(escapeHtml(category));
      should(html).not.containEql("<u>");
    });
  }

  it("[BLOG-10] should show title and category as text in the preview", async function () {
    const html = await page("/blog/BLOG/preview?lang=EN");
    should(html).containEql(escapeHtml(title));
    should(html).containEql(escapeHtml(category));
    should(html).not.containEql("<u>");
  });

  it("[COL-03] should show the title as text in the inbox", async function () {
    const html = await page("/usert/inbox");
    should(html).containEql(escapeHtml(title));
    should(html).not.containEql("<u>");
  });

  it("[ART-01] should keep links and categories inside the script block of the article page", async function () {
    const html = await page("/article/1");
    should(html).containEql(scriptJson(link));
    should(html).not.containEql("</script><u>");
    should(html).not.containEql("<u>");
  });

  it("[tech] should answer API errors as plain text", async function () {
    const answer = await client.get(baseLink + "/api/blogPreviewDownload/testapikey/closedSince?exportProfile=" + encodeURIComponent(reference), { validateStatus: () => true });
    should(answer.status).eql(422);
    should(answer.headers["content-type"]).startWith("text/plain");
    should(answer.data).eql("Unknown export profile: " + reference);
  });
});

describe("util/escapeHtml scriptJson", function () {
  /* eslint-disable mocha/no-synchronous-tests */
  it("[tech] should write data that JavaScript reads back unchanged, without any <", function () {
    const data = { "a</script>": ["it's", "\"quoted\"", "back\\slash", "<!-- x"], n: 1, none: null };
    const source = scriptJson(data);
    should(source).not.containEql("<");
    should(JSON.parse(source)).eql(data);
    should(scriptJson(undefined)).eql("undefined");
  });
  /* eslint-enable mocha/no-synchronous-tests */
});
