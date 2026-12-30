import should from "should";
import nock from "nock";
import axios from "axios";
import http from "http";

import { decodePage, fetchExternalPage, findCharset } from "../util/externalPage.js";


describe("util/externalPage", function() {
  afterEach(function() {
    nock.cleanAll();
  });

  it("[ART-12.1] should decode a page from its charset", async function() {
    // "Grüße" in ISO-8859-1
    nock("https://page.example.org").get("/latin1").reply(200, Buffer.from([0x47, 0x72, 0xfc, 0xdf, 0x65]), { "Content-Type": "text/html; charset=ISO-8859-1" });
    should(await fetchExternalPage("https://page.example.org/latin1")).eql("Grüße");
  });

  describe("findCharset", function() {
    const inWindows1252 = (html) => Buffer.from(html, "latin1");
    const meta = "<meta charset=\"windows-1252\">";
    const cases = [
      ["a plain header", "text/html; charset=windows-1252", ""],
      ["a header with quotes", "text/html; charset=\"windows-1252\"", ""],
      ["a header with single quotes", "text/html; charset='windows-1252'", ""],
      ["a header with upper case letters", "text/html; Charset=Windows-1252", ""],
      ["a header with a further parameter", "text/html; charset=windows-1252; x=y", ""],
      ["a meta tag", "text/html", meta],
      ["a meta tag without quotes", "text/html", "<meta charset=windows-1252>"],
      ["an old http-equiv meta tag", "text/html", "<meta http-equiv=\"Content-Type\" content=\"text/html; charset=windows-1252\">"],
      ["a meta tag without any header", undefined, meta],
      ["the meta tag if the header names an unknown charset", "text/html; charset=foo", meta],
      ["the meta tag if the header names no charset but an encoding", "text/html; charset=base64", meta]
    ];
    for (const [name, contentType, head] of cases) {
      it("[ART-12.1] should take the charset from " + name, function() {
        const body = inWindows1252(head + "Grüße");
        const charset = findCharset(body, contentType);
        should(charset).eql("windows-1252");
        should(decodePage(body, charset)).eql(head + "Grüße");
      });
    }
    it("[ART-12.1] should prefer the header to the meta tag", function() {
      should(findCharset(Buffer.from(meta + "Grüße"), "text/html; charset=utf-8")).eql("UTF-8");
    });
    it("[ART-12.1] should take UTF-8 if the page names no charset", function() {
      should(findCharset(Buffer.from("Grüße"), "text/html")).eql("UTF-8");
    });
    it("[tech] should decode as UTF-8 what Node can't decode", function() {
      should(decodePage(Buffer.from("Hello"), "replacement")).eql("Hello");
    });
  });

  it("[ART-12.1] should not take Content-Encoding for a charset", async function() {
    nock("https://page.example.org").get("/identity").reply(200, Buffer.from("Grüße", "latin1"), { "Content-Type": "text/html; charset=windows-1252", "Content-Encoding": "identity" });
    should(await fetchExternalPage("https://page.example.org/identity")).eql("Grüße");
  });

  it("should refuse a local address", async function() {
    // a real local server counts whether the request reaches it; under
    // nock the refused request does not fail at once but runs into the
    // timeout, so only "rejected and never arrived" is checked
    let hits = 0;
    const server = http.createServer((req, res) => { hits++; res.end("internal"); });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const url = "http://127.0.0.1:" + server.address().port + "/";
      await should(fetchExternalPage(url, { timeout: 500 })).be.rejected();
      should(hits).eql(0);
    } finally {
      server.close();
    }
  });

  it("[Q-REL-03.4] should give the timeout as ECONNABORTED", async function() {
    nock("https://slow.example.org").get("/").delay(200).reply(200, "late");
    const err = await fetchExternalPage("https://slow.example.org/", { timeout: 50 }).catch((e) => e);
    should(err.code).eql("ECONNABORTED");
  });

  it("should not decode other requests while a page is loading", async function() {
    // the decoder used to sit on the global axios instance and threw on
    // the parsed JSON of any request answered in the meantime
    nock("https://slow.example.org").get("/").delay(100).reply(200, "<html><body>page</body></html>");
    nock("https://api.example.org").get("/data").reply(200, { translations: [{ text: "Hallo" }] });
    const page = fetchExternalPage("https://slow.example.org/");
    const json = await axios.get("https://api.example.org/data");
    should(json.data).eql({ translations: [{ text: "Hallo" }] });
    should(await page).eql("<html><body>page</body></html>");
  });

  it("[Q-REL-05.2] should refuse a page over 5 MB and accept one below", async function() {
    nock("https://large.example.org").get("/over").reply(200, Buffer.alloc(5 * 1024 * 1024 + 1, "x"), { "Content-Type": "text/html; charset=utf-8" });
    nock("https://large.example.org").get("/below").reply(200, Buffer.alloc(5 * 1024 * 1024, "x"), { "Content-Type": "text/html; charset=utf-8" });
    await should(fetchExternalPage("https://large.example.org/over")).be.rejectedWith(/maxContentLength/);
    should((await fetchExternalPage("https://large.example.org/below")).length).eql(5 * 1024 * 1024);
  });
  it("[Q-REL-05.3] should look for the charset at the start of the page only", async function() {
    // searching all of this page took seconds
    nock("https://meta.example.org").get("/").reply(200, "<meta".repeat(200000), { "Content-Type": "text/html" });
    const start = performance.now();
    await fetchExternalPage("https://meta.example.org/");
    should(performance.now() - start).be.below(1000);
  });
});
