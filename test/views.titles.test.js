import fs from "node:fs";
import path from "node:path";
import pug from "pug";
import should from "should";

const mixins = fs.readFileSync("views/mixins.pug", "utf8");

/**
 * Renders the legend of the blog views.
 * @param {string[]} workingLanguages languages of the user, left one first
 * @returns {string} HTML of the legend
 */
function renderLegend(workingLanguages) {
  return pug.render(mixins + "\n+articleIconLegend\n", {
    filename: path.resolve("views/legend.pug"),
    layout: { workingLanguages }
  });
}

/**
 * Reads the symbol classes a mixin of mixins.pug writes.
 * @param {string} name name of the mixin
 * @returns {string[]} e.g. "fa-comment.small-margin.osmbc-color-user"
 */
function symbolsOf(name) {
  const body = mixins.split(new RegExp(`^mixin ${name}\\b.*$`, "m"))[1].split(/^\S/m)[0];
  return [...body.matchAll(/\bfa\.(fa-[\w.-]+)/g)].map((match) => match[1]);
}

describe("titles and legend", function() {
  it("[tech] should not give a page title the size of another level", function() {
    const wrong = [];
    for (const name of fs.readdirSync("views", { recursive: true }).filter((f) => f.endsWith(".pug"))) {
      fs.readFileSync(path.join("views", name), "utf8").split("\n").forEach((line, index) => {
        if (/^\s*h1[\w.#-]*\.h[1-6]\b/.test(line)) wrong.push(`${name}:${index + 1}`);
      });
    }
    should(wrong).eql([]);
  });

  it("[BLOG-04] should explain every symbol of the blog lists as it looks there", function() {
    const html = renderLegend(["DE", "EN"]);
    const symbols = ["commentIcons", "articleEditIcon", "predecessorIcon"].flatMap(symbolsOf);
    should(symbols.length).eql(8);
    for (const symbol of symbols) should(html).containEql(symbol.replaceAll(".", " "));
    should(html).containEql("mentions DE");
    should(html).containEql("mentions EN");
  });

  it("[BLOG-04] should leave out the second language if the user has only one", function() {
    should(renderLegend(["DE"])).not.containEql("osmbc-color-lang2");
  });
});
