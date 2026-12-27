import should from "should";
import { promisify } from "node:util";

import testutil from "./testutil.js";
import initialiseModules from "../util/initialise.js";
import articleModule from "../model/article.js";
import blogModule from "../model/blog.js";
import { findArticleNavigation } from "../model/articleNavigation.js";

describe("model/articleNavigation", function() {
  const categories = [{ EN: "Mapping" }, { EN: "Community" }];

  before(async function() {
    await testutil.clearDB();
    await initialiseModules();
  });

  const findOne = (module, query) => promisify(module.findOne.bind(module))(query);

  // navigation of the article with this title, neighbours as titles
  async function navigationOf(title) {
    const article = await findOne(articleModule, { title: title });
    const blog = await findOne(blogModule, { name: article.blog });
    const navigation = await promisify(findArticleNavigation)(article, blog);
    if (!navigation) return navigation;
    return { ...navigation, previous: navigation.previous?.title ?? null, next: navigation.next?.title ?? null };
  }

  describe("in an issue", function() {
    before(async function() {
      await testutil.importData({
        clear: true,
        blog: [{ name: "WN1", status: "edit", categories: categories }, { name: "WN2", status: "edit" }],
        article: [
          { blog: "WN1", categoryEN: "Gone", title: "A unknown category" },
          { blog: "WN1", categoryEN: "Community", title: "B community" },
          { blog: "WN1", categoryEN: "Mapping", title: "C mapping" },
          { blog: "WN1", categoryEN: "Mapping", title: "D mapping first", predecessorId: "0" },
          { blog: "WN2", categoryEN: "Mapping", title: "Other issue" },
          { blog: "TBC", categoryEN: "Mapping", title: "Special blog" }
        ]
      });
    });
    it("[ART-23] should follow the categories of the blog, then the predecessor and the title", async function() {
      should(await navigationOf("C mapping")).eql({ previous: "D mapping first", next: "B community", position: 2, count: 4 });
      should(await navigationOf("B community")).eql({ previous: "C mapping", next: "A unknown category", position: 3, count: 4 });
    });
    it("[ART-23.E1] should have nothing before the first and after the last article", async function() {
      should(await navigationOf("D mapping first")).eql({ previous: null, next: "C mapping", position: 1, count: 4 });
      should(await navigationOf("A unknown category")).eql({ previous: "B community", next: null, position: 4, count: 4 });
      should(await navigationOf("Other issue")).eql({ previous: null, next: null, position: 1, count: 1 });
    });
    it("[ART-23.E2] should give nothing for a special blog", async function() {
      should(await navigationOf("Special blog")).eql(null);
    });
  });
});
