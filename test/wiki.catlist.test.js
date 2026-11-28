import markdownIt from "markdown-it";
import should from "should";

import wikiMarkdownPlugin from "../wiki/wikiMarkdown.js";
import { parseCatlist, catlistTree } from "../wiki/wikiCatlist.js";

describe("wiki/wikiCatlist", function() {
  const md = markdownIt().use(wikiMarkdownPlugin, { basePath: "/root/wiki" });
  const pages = [
    { id: "start", title: "Welcome" },
    { id: "meetings/start", title: "Meetings" },
    { id: "meetings/2024_b", title: "Second <b>meeting</b>" },
    { id: "meetings/2024_a", title: "First meeting" },
    { id: "meetings/sub/start", title: "Sub folder" },
    { id: "meetings/sub/notes", title: "Notes" },
    { id: "meetings/nostart/page", title: "Page without start" },
    { id: "other/page", title: "Other" }
  ];
  function render(text, currentId = "meetings/start", list = pages) {
    const ids = new Set(list.map(p => p.id));
    return md.render(text, { wiki: { currentId, exists: (id) => ids.has(id), pages: list } });
  }

  it("should recognise the macro, escaped (as migrated) and unescaped", function() {
    should(parseCatlist("\\<catlist -noHead -sortAscending\\>")).eql({ ignored: [] });
    should(parseCatlist("<catlist -noHead -sortAscending>")).eql({ ignored: [] });
    should(parseCatlist("<catlist>")).eql({ ignored: [] });
    should(parseCatlist("<catlist .:other -columns:3>")).eql({ ignored: [".:other", "-columns:3"] });
    should(parseCatlist("see <catlist>")).be.null();
    should(parseCatlist("<catlistx>")).be.null();
  });

  it("should build the folder tree without the folder's start page, sorted by name", function() {
    should(catlistTree(pages, "meetings")).eql([
      { name: "2024_a", id: "meetings/2024_a", title: "First meeting", children: [] },
      { name: "2024_b", id: "meetings/2024_b", title: "Second <b>meeting</b>", children: [] },
      { name: "nostart", id: null, title: "nostart", children: [
        { name: "page", id: "meetings/nostart/page", title: "Page without start", children: [] }
      ] },
      { name: "sub", id: "meetings/sub/start", title: "Sub folder", children: [
        { name: "notes", id: "meetings/sub/notes", title: "Notes", children: [] }
      ] }
    ]);
  });

  it("should render the page list of the migrated form with titles as link text", function() {
    const html = render("Intro\n\n\\<catlist -noHead -sortAscending\\>\n\nAfter\n");
    should(html).not.containEql("catlist");
    should(html).containEql("<p>Intro</p>");
    should(html).containEql("<p>After</p>");
    should(html).containEql("<li><a href=\"/root/wiki/meetings/2024_a\">First meeting</a></li>");
    should(html).not.containEql("/root/wiki/meetings/start\"");
    should(html.indexOf("2024_a")).be.below(html.indexOf("2024_b"));
    should(html).containEql("<a href=\"/root/wiki/meetings/sub/start\">Sub folder</a><ul>");
    should(html).containEql("<li>nostart<ul>");
    should(html).not.containEql("/root/wiki/other/page");
  });

  it("should render the unescaped form the same way", function() {
    should(render("<catlist -noHead -sortAscending>\n")).eql(render("\\<catlist -noHead -sortAscending\\>\n"));
  });

  it("should escape page titles", function() {
    const html = render("<catlist -noHead -sortAscending>\n");
    should(html).containEql("Second &lt;b&gt;meeting&lt;/b&gt;");
    should(html).not.containEql("<b>meeting");
  });

  it("should list only the pages it is given (the readable ones)", function() {
    const html = render("<catlist>\n", "meetings/start", pages.filter(p => p.id !== "meetings/2024_b"));
    should(html).not.containEql("2024_b");
    should(html).containEql("2024_a");
  });

  it("should name ignored options and keep the list", function() {
    const html = render("<catlist -noHead -columns:3>\n");
    should(html).containEql("First meeting");
    should(html).containEql("catlist: not supported, ignored: -columns:3");
  });

  it("should say so for an empty folder and work without page context", function() {
    should(render("<catlist>\n", "empty/start")).containEql("No pages in this folder.");
    should(md.render("<catlist>\n")).containEql("No pages in this folder.");
  });

  it("should leave the macro in code alone", function() {
    const html = render("`<catlist>`\n\n```\n<catlist>\n```\n");
    should(html).containEql("&lt;catlist&gt;");
    should(html).not.containEql("First meeting");
  });
});
