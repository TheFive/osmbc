import should from "should";
import { blockedInView, findBlockedScripts, findHtmlOutput, htmlSinksInScript, isSafeCall, unescapedInView } from "./htmlOutput/findHtmlOutput.js";

// Every place that writes a text as HTML or into a script block, with the
// reason why nobody can bring in a script there. A new place: escape it
// (`= text`, `.text()`, `scriptJson`) or make it safe on the server; only if
// neither fits, add it here with the reason (docs/architecture.md "Writing
// text into a page").
const HTMLROOT = "path from the technical configuration";
const BASE64 = "base64 has no quotes and no tags";
const MARKDOWN = "Markdown rendered with raw HTML off";
const RENDERED = "rendered by the server, from a view that is checked here";
const DATE = "a date made by the server";
const ICON = "fixed text of the script";

const ALLOWED = {
  "views/adminlayout.pug: layout.htmlroot": HTMLROOT,
  "views/layout.pug: layout.htmlroot": HTMLROOT,
  "views/layout.pug: (typeof layout !== \"undefined\" && layout && layout.mobileView) ? \"mobile\" : \"desktop\"": "one of two fixed words",
  "views/blog/blog_mixin.pug: layout.htmlroot": HTMLROOT,
  "views/article/article_mixin.pug: article[\"textHtml\"+lang]": MARKDOWN + " (Renderer.renderArticle)",
  "views/article/article_mixin.pug: btoa(encodeURIComponent(JSON.stringify(languageFlags.shortcut)))": BASE64,
  "views/article/article_mixin.pug: btoa(encodeURIComponent(JSON.stringify(languageFlags.emoji)))": BASE64,
  "views/article/article_mixin.pug: btoa(encodeURIComponent(JSON.stringify(linkAttributes)))": BASE64,
  "views/blog/blog_mixin.pug: btoa(encodeURIComponent(JSON.stringify((languageFlags) ? languageFlags.shortcut : {})))": BASE64,
  "views/blog/blog_mixin.pug: btoa(encodeURIComponent(JSON.stringify((languageFlags) ? languageFlags.emoji : {})))": BASE64,
  "views/blog/blog_mixin.pug: toTop.innerHTML = '<i class=\"fa fa-arrow-up\"></i>';": ICON,
  "views/blog/blog_mixin.pug: pv.innerHTML = savedPreview[key];": "the preview the page came with",
  "views/blog/blog_mixin.pug: pv.innerHTML = convert(md);": MARKDOWN,
  "views/blogpreview.pug: preview": "the export: Markdown, texts escaped in render/, team line through simpleHtml",
  "views/change.pug: coloredChange": "generateHTMLDiff (routes/changes.js) escapes every part",
  "views/config/config.pug: helpText": "docs/admin-config.md of the installation",
  "views/config/editorstrings.pug: simpleHtml(config.json[lang]).replace(/##team##/ig, \"Person1, Person2, Person3\")": "simpleHtml, then a fixed text",
  "views/help.pug: text": "docs of the installation",
  "views/mixins.pug: \"window.cacheLink = \" + scriptJson(results) + \";\"": "scriptJson between fixed texts",
  "views/publicProfile.pug: html": "sanitize-html in genstaticpage/user_gen.js",
  "views/user.pug: new Date().toISOString()": DATE,
  "views/user_guest.pug: new Date().toISOString()": DATE,
  "views/wiki/diff.pug: diff.html": "wiki/wikiDiff.js escapes every line",
  "views/wiki/page.pug: html": MARKDOWN,
  "views/wiki/wiki_mixins.pug: sidebar": MARKDOWN,
  "public/javascripts/article_view.js: preview.html(convert(md));": MARKDOWN,
  "public/javascripts/article_view.js: linkTextPlain.html(json[field]);": "getExternalText (routes/article.js) keeps only links, pictures and formatting",
  "public/javascripts/article_view.js: $(k).html(json[k]);": RENDERED,
  "public/javascripts/collect_draft.js: preview.innerHTML = md.render(field.value);": MARKDOWN,
  "public/javascripts/helpbot.js: item.innerHTML = result.html;": MARKDOWN,
  "public/javascripts/osmbc_staff.js: el.innerHTML = el.innerHTML + \"<i class='fa fa-spinner fa-pulse'></i>\";": ICON,
  "public/javascripts/osmbc_staff.js: label.replaceWith($.parseHTML(Object.values(labels)[0]));": RENDERED,
  "public/javascripts/wiki_edit.js: preview.innerHTML = data.html;": MARKDOWN
};

describe("views/htmlOutput", function() {
  let places;
  before(function() {
    places = findHtmlOutput();
  });

  it("[Q-SEC-05.6] should write no text as HTML without a reason", function() {
    const unknown = places.filter((place) => !Object.hasOwn(ALLOWED, place));
    should(unknown).eql([], "escape these or add them to ALLOWED with the reason");
  });
  it("[tech] should list no place that is gone", function() {
    should(Object.keys(ALLOWED).filter((place) => !places.includes(place))).eql([]);
  });

  it("[Q-SEC-06.2] should have no inline handler and no script without the nonce", function() {
    should(findBlockedScripts()).eql([], "use a data-* attribute and a listener (docs/ui-guidelines.md rule 8)");
  });

  describe("the search itself", function() {
    it("[tech] should find what the Content Security Policy blocks", function() {
      should(blockedInView("p(onclick=\"a()\")\np(onDragStart=b)\na(href=\"javascript:a()\")\nscript.\n  a();")).eql(["onclick", "onDragStart", "href", "script"]);
      should(blockedInView("p(data-a=1)\na(href=\"/one\")\nscript(src=a)\nscript(nonce=n).\n  a();")).eql([]);
    });
    it("[tech] should find unescaped output of a view", function() {
      should(unescapedInView("p !{a}\np!= b\np(title!=c)\n| !{d}")).eql(["a", "b", "c", "d"]);
    });
    it("[tech] should find every value in a script block", function() {
      should(unescapedInView("script.\n  var a = '#{a}';\n  var b = !{b};\np #{c}")).eql(["a", "b"]);
    });
    it("[tech] should leave escaped output and plain code alone", function() {
      should(unescapedInView("- var a = 1\np= a\np(title=a) #{a}\nif a != 2\n  p b")).eql([]);
    });
    it("[tech] should accept a safe function only alone", function() {
      should(isSafeCall("scriptJson(f(a))")).be.true();
      should(isSafeCall("scriptJson(a) + b")).be.false();
      should(isSafeCall("scriptJson(a) + f(b)")).be.false();
      should(isSafeCall("other(a)")).be.false();
    });
    it("[tech] should find the HTML sinks of a script", function() {
      const sinks = ["x.html(a);", "x.innerHTML = a;", "x.innerHTML += a;", "x.outerHTML = a;", "x.insertAdjacentHTML(\"beforeend\", a);",
        "x.append(\"<b>\" + a);", "$(`<b>${a}</b>`);"];
      should(htmlSinksInScript(sinks.join("\n"))).eql(sinks);
      should(htmlSinksInScript("x.html();\n// x.innerHTML = a\nx.text(a);\nif (x.innerHTML === a) b();\n$(\"<b>\", { text: a });")).eql([]);
    });
  });
});
