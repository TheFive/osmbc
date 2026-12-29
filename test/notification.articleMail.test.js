import should from "should";

import { articleMailChanges, articleMailSubject, titleForMail } from "../notification/articleMail.js";
import { classifyArticleChange } from "../notification/articleChangeFilter.js";

const editor = { OSMUser: "Editor", access: "full" };
const guest = { OSMUser: "Visitor", access: "guest" };

function subject(user, article, change) {
  return articleMailSubject(user, { ...article, ...change }, classifyArticleChange(user, article, change));
}

describe("notification/articleMail", function() {
  const article = { blog: "WN1", title: "T", collection: "old", markdownDE: "alt" };

  describe("articleMailSubject", function() {
    it("[USR-07.1] should say added for a new submission", function() {
      should(subject(editor, {}, { blog: "WN1", title: "T", collection: "new" })).eql("WN1 added: T");
    });
    it("[USR-07.1] should name the text a new submission brings along", function() {
      should(subject(editor, {}, { blog: "WN1", title: "T", collection: "new", markdownDE: "neu" })).eql("WN1 added with text (DE): T");
    });
    it("[USR-07.2] should say changed for a changed collection", function() {
      should(subject(editor, article, { collection: "new" })).eql("WN1 changed: T");
    });
    it("[USR-07.2] should name collection and text if both changed", function() {
      should(subject(editor, article, { collection: "new", markdownDE: "neu", markdownEN: "new" })).match(/^WN1 collection and text \((DE, EN|EN, DE)\) changed: T$/);
    });
    it("[USR-07.2] should name the new blog of a moved article", function() {
      should(subject(editor, article, { collection: "new", blog: "WN2" })).eql("WN2 changed: T");
    });
    it("[USR-07.4] should say NO TITLE for a missing and for a deleted title", function() {
      should(subject(editor, {}, { blog: "WN1", collection: "new" })).eql("WN1 added: NO TITLE");
      should(subject(editor, article, { collection: "new", title: "" })).eql("WN1 changed: NO TITLE");
      should(titleForMail({})).eql("NO TITLE");
    });
    it("[USR-07.5] should name the guest", function() {
      should(subject(guest, article, { markdownDE: "neu" })).eql("WN1 text (DE) changed: T (guest Visitor)");
    });
  });

  describe("articleMailChanges", function() {
    it("[USR-07.2] should give text before and now with the label of the article page", function() {
      should(articleMailChanges(article, { markdownDE: "neu", categoryEN: "Mapping" })).eql([
        { label: "Text (DE)", action: "changed", before: "alt", now: "neu" },
        { label: "Category", action: "added", before: undefined, now: "Mapping" }
      ]);
    });
    it("[USR-07.3] should call an emptied field deleted and keep its old text", function() {
      should(articleMailChanges(article, { markdownDE: "" })).eql([
        { label: "Text (DE)", action: "deleted", before: "alt", now: "" }
      ]);
    });
    it("[USR-07.2] should leave out the version and unchanged fields", function() {
      should(articleMailChanges(article, { version: 3, title: "T", predecessorId: "" })).eql([]);
    });
    it("[tech] should show a field without a label by its name", function() {
      should(articleMailChanges({}, { constructor: "x" })[0].label).eql("constructor");
    });
  });
});
