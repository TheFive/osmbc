import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import should from "should";

// the lexer pug itself uses
const lex = createRequire(createRequire(import.meta.url).resolve("pug"))("pug-lexer");

// Classes without a style rule: scripts and page objects find elements by them.
const HOOKS = new Set([
  "af", "flag", "markdownEdit", "markdownMessage", "translateLabel", "translateWait",
  "firstDraftItem", "firstDraftWait", "firstDraftDone", "firstDraftError",
  "osmbc-accept-guest", "osmbc-article-open", "osmbc-avatar", "osmbc-deny-guest", "osmbc-found-detail",
  "osmbc-guest-submission", "osmbc-helpbot-comment", "osmbc-helpbot-details", "osmbc-helpbot-feedback",
  "osmbc-helpbot-reasons", "osmbc-helpbot-send", "osmbc-helpbot-thanks", "osmbc-save-bar",
  "osmbc-save-bar-spacer", "osmbc-wiki-search"
]);

// Classes of style.css whose name the code puts together or a library sets.
const BUILT_NAMES = ["osmbc-label-user-", "osmbc-wiki-toc-", "bootstrap-select"];

const STYLESHEETS = [
  "public/stylesheets/style.css",
  "public/stylesheets/github_contribution_graph.css",
  "node_modules/bootstrap/dist/css/bootstrap.css",
  "node_modules/bootstrap-select/dist/css/bootstrap-select.css",
  "node_modules/font-awesome/css/font-awesome.css"
];

function definedClasses() {
  const css = STYLESHEETS.map((file) => fs.readFileSync(file, "utf8")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
  return new Set([...css.matchAll(/\.([A-Za-z_][\w-]*)/g)].map((m) => m[1]));
}

// class names in an attribute: of an expression only the texts in quotes,
// without those that are only compared (=== "full") or a beginning ("btn-" + x)
function classesOfAttribute(value) {
  if (typeof value !== "string") return [];
  const code = value.replace(/[!=]==?\s*(["'`]).*?\1/g, "").replace(/(["'`])[^"'`]*\1\s*\+/g, "");
  return [...code.matchAll(/(["'`])(.*?)\1/g)].flatMap((m) => m[2].split(/\s+/)).filter((name) => /^[A-Za-z_][\w-]*$/.test(name));
}

function usedClasses(file) {
  const tokens = lex(fs.readFileSync(file, "utf8"), { filename: file });
  const result = [];
  for (const token of tokens) {
    if (token.type === "class") result.push([token.val, token.loc.start.line]);
    if (token.type === "attribute" && token.name === "class") {
      for (const name of classesOfAttribute(token.val)) result.push([name, token.loc.start.line]);
    }
  }
  return result;
}

describe("classes in the views", function() {
  const views = fs.readdirSync("views", { recursive: true }).filter((name) => name.endsWith(".pug"));
  const used = views.flatMap((name) => usedClasses(path.join("views", name)).map(([cls, line]) => ({ cls, place: `${name}:${line}` })));

  it("[tech] should all have a style rule, or be a known hook for scripts and tests", function() {
    const defined = definedClasses();
    should(used.length).be.above(500);
    should(used.filter((u) => !defined.has(u.cls) && !HOOKS.has(u.cls)).map((u) => `${u.cls} (${u.place})`)).eql([]);
  });
  it("[tech] should be used, if style.css has a rule for them", function() {
    const files = ["views", "public/javascripts", "render", "wiki"].flatMap((dir) =>
      fs.readdirSync(dir, { recursive: true })
        .filter((name) => /\.(pug|js)$/.test(name) && !name.endsWith(".min.js"))
        .map((name) => path.join(dir, name)));
    const words = new Set(files.flatMap((file) => fs.readFileSync(file, "utf8").match(/[A-Za-z_][\w-]*/g)));
    const css = fs.readFileSync("public/stylesheets/style.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const own = new Set([...css.matchAll(/\.([A-Za-z_][\w-]*)/g)].map((m) => m[1]));
    should([...own].filter((name) => !words.has(name) && !BUILT_NAMES.some((start) => name.startsWith(start)))).eql([]);
  });
  it("[tech] should use every known hook", function() {
    const names = new Set(used.map((u) => u.cls));
    should([...HOOKS].filter((name) => !names.has(name))).eql([]);
  });
});
