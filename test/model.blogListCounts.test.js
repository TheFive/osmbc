import should from "should";
import sinon from "sinon";
import { promisify } from "util";

import testutil from "./testutil.js";
import initialiseModules from "../util/initialise.js";
import blogModule from "../model/blog.js";
import articleModule from "../model/article.js";
import logModule from "../model/logModule.js";
import language from "../model/language.js";
import translator from "../model/translator.js";
import { calculateListCounts } from "../model/blogListCounts.js";
import { findTextStates } from "../model/articleListQueries.js";

const DEEPL = translator.deeplPro.user;

describe("model/blogListCounts", function() {
  before(async function() {
    await testutil.clearDB();
    await initialiseModules();
  });

  beforeEach(async function() {
    const text = (oid, user, day, property = "markdownDE") => ({ _oid: String(oid), table: "article", blog: "WN1", user, property, from: "", to: "x", timestamp: `2016-01-${day}T10:00:00.000Z` });
    const close = (blog, property, day) => ({ _oid: "1", table: "blog", blog, user: "Editor", property, to: "true", timestamp: `2016-01-${day}T10:00:00.000Z` });
    await promisify(testutil.importData)({
      clear: true,
      blog: [
        { name: "WN1", status: "edit", endDate: "2016-01-01T00:00:00.000Z" },
        { name: "WN2", status: "closed", endDate: "2016-01-08T00:00:00.000Z" },
        { name: "WN3", status: "open", endDate: "2016-01-15T00:00:00.000Z" }
      ],
      article: [
        { blog: "WN1", categoryEN: "Mapping", markdownDE: "By a service", markdownEN: "Text" },
        { blog: "WN1", categoryEN: "Mapping", markdownDE: "By a service, then by hand" },
        { blog: "WN1", categoryEN: "Mapping", markdownDE: "no translation", markdownEN: "" },
        { blog: "WN1", categoryEN: "Mapping", markdownDE: "no translation needed for this one" },
        { blog: "WN1", categoryEN: "--unpublished--", markdownDE: "Text" },
        { blog: "WN1", categoryEN: "-- no category yet --", markdownDE: "Text" },
        { blog: "WN2", categoryEN: "Mapping", markdownEN: "Text" },
        { blog: "Trash", categoryEN: "Mapping" }
      ],
      change: [
        text(1, "Editor", "02"), text(1, DEEPL, "03"),
        text(2, DEEPL, "02"), text(2, "Editor", "03"),
        text(4, "Editor", "02"),
        close("WN1", "closeDE", "03"), close("WN1", "closeDE", "05"), close("WN1", "closeEN", "04"), close("WN2", "closeDE", "10")
      ]
    });
  });

  const blogs = () => promisify(blogModule.find)({}, { column: "name" });
  const numbers = (blog) => Object.keys(language.getLanguages()).map((l) =>
    [l, blog.getExpected(l), blog.getUnEdited(l), blog.getNoTranslate(l), blog.getWritten(l), blog.getAutoTranslate(l)]);

  it("[BLOG-15] should give the same numbers as the calculation per blog", async function() {
    const listed = await blogs();
    await calculateListCounts(listed);
    const single = await blogs();
    for (const blog of single) {
      await promisify(blog.calculateDerived.bind(blog))({ OSMUser: "TestUser" });
      await promisify(blog.calculateTimeToClose.bind(blog))();
    }
    should(listed.map(numbers)).eql(single.map(numbers));
    should(listed.map((b) => b._timeToClose)).eql(single.map((b) => b._timeToClose));
    // the data covers the cases, not only zeros
    should(listed[0].getAutoTranslate("DE")).eql(1);
    should(listed[0].getNoTranslate("DE")).eql(1);
    should(listed[0].getUnEdited("DE")).eql(1);
    should(listed[0]._timeToClose).eql({ DE: 4, EN: 3 });
  });

  it("[tech] should read the authors only of articles a translation service wrote in", async function() {
    const spy = sinon.spy(logModule, "findAuthorSummary");
    try {
      await calculateListCounts(await blogs());
      should(spy.callCount).eql(1);
      should(spy.firstCall.args[0].map(String).sort()).eql(["1", "2"]);
    } finally {
      spy.restore();
    }
  });

  it("[tech] should do nothing for an empty page", async function() {
    await calculateListCounts([]);
  });

  it("[tech] should find the same text states with incomplete articles as with complete ones", async function() {
    const complete = await promisify(articleModule.find)({}, { column: "id" });
    const states = await findTextStates({}, { column: "id" });
    should(states.length).eql(complete.length);
    for (const l of ["DE", "EN"]) should(states.map((a) => a.textStatus(l))).eql(complete.map((a) => a.textStatus(l)));
    should(states[3].markdownDE.length).eql(15);
  });
});
