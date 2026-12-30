import should from "should";
import { describePlacement } from "../routes/articlePlacement.js";

describe("routes/articlePlacement", function() {
  const layout = {
    workingLanguages: ["DE"],
    listOfEditBlog: [{ name: "WN1" }, { name: "WN2" }],
    listOfReviewBlog: [{ name: "WN2" }]
  };
  const categories = [
    { EN: "-- no category yet --", DE: "-- noch keine Kategorie --" },
    { EN: "Mapping", DE: "Kartierung" },
    { EN: "Imports" },
    { EN: "--unpublished--", DE: "--unveröffentlicht--" }
  ];
  const articles = [{ id: "7", title: "Benches" }, { id: "8" }];
  function describeArticle(data, changeable = true) {
    const article = { id: "9", blog: "WN1", categoryEN: "Mapping", isChangeAllowed: () => changeable, ...data };
    return describePlacement(article, { categories, articles, layout });
  }

  it("[ART-05.E11] should describe blog, category and predecessor", function() {
    should(describeArticle({})).eql({ blog: "WN1", blogStatus: "Edit", category: "Kartierung", reason: null, predecessor: "None", changeable: true });
  });
  it("[ART-05.E11] should name a blog in review like the blog field", function() {
    should(describeArticle({ blog: "WN2" }).blogStatus).eql("Review DE");
    should(describeArticle({ blog: "Future" }).blogStatus).be.null();
  });
  it("[ART-05.E11] should fall back to the English category name", function() {
    should(describeArticle({ categoryEN: "Imports" }).category).eql("Imports");
  });
  it("[ART-05.E11] should name the predecessor", function() {
    should(describeArticle({ predecessorId: "0" }).predecessor).eql("First");
    should(describeArticle({ predecessorId: "7" }).predecessor).eql("Benches");
    should(describeArticle({ predecessorId: "8" }).predecessor).eql("#8");
  });
  it("[ART-05.E11] should show the reason of an unpublished article", function() {
    const data = { categoryEN: "--unpublished--", unpublishReason: "duplicate", unpublishReference: "see #5" };
    should(describeArticle(data).reason).eql("duplicate, see #5");
  });
  it("[ART-05.E2] should offer no change when the main fields are locked", function() {
    should(describeArticle({}, false).changeable).be.False();
  });
  it("[ART-05.E12] should ask for the fields when one of them needs the editor", function() {
    should(describeArticle({ categoryEN: "-- no category yet --" })).be.null();
    should(describeArticle({ categoryEN: "Gone" })).be.null();
    should(describeArticle({ categoryEN: "--unpublished--" })).be.null();
    should(describeArticle({ blog: "Trash" })).be.null();
    should(describeArticle({ predecessorId: "99" })).be.null();
  });
});
