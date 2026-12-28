import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import pug from "pug";

const VIEWS = "views";
const SCRIPTS = "public/javascripts";

// foreign code copied into the script folder
const FOREIGN_SCRIPTS = /\.min\.js$|^(calendar-heatmap|github_contribution)\.js$/;

// their result is safe HTML or JavaScript for every input
const SAFE_CALL = /^(scriptJson|simpleHtml|imageOrText|layout\.md_renderInline|change\.htmlDiffText|renderer\.\w+)\(/;

// places where a browser script turns a text into HTML
const HTML_SINKS = [
  /\.html\(\s*[^)\s]/,
  /\b(innerHTML|outerHTML|srcdoc)\s*\+?=(?!=)/,
  /insertAdjacentHTML|document\.write|createContextualFragment|parseHTML/,
  // HTML put together from pieces: append("<b>" + x), $(`<b>${x}</b>`)
  /(\$|\.(append|prepend|before|after|replaceWith|wrap|wrapAll|wrapInner|add))\(\s*("<[^"]*"\s*\+|'<[^']*'\s*\+|`<[^`]*\$\{)/
];

/**
 * True if the expression is nothing but one call of a function whose result is
 * safe: `scriptJson(a)`, but not `scriptJson(a) + b`.
 * @param {string} expression JavaScript of a view
 * @returns {boolean} safe without an entry in the list
 */
export function isSafeCall(expression) {
  const text = expression.trim();
  if (!SAFE_CALL.test(text)) return false;
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth++;
    if (text[i] === ")" && --depth === 0) return i === text.length - 1;
  }
  return false;
}

function isUnescaped(token, inScript) {
  if (token.type === "interpolated-code") return inScript || token.mustEscape === false;
  if (token.type === "code") return token.buffer && (inScript || token.mustEscape === false);
  return token.type === "attribute" && token.mustEscape === false && typeof token.val === "string" && !/^(["'])[^"']*\1$/.test(token.val);
}

/**
 * The expressions a view writes without escaping: `!{…}`, `!= …`, `attr!=…`
 * and everything written into a script block (HTML escaping does not help
 * there).
 * @param {string} source text of the view
 * @returns {string[]} expressions, without those of included views
 */
export function unescapedInView(source) {
  const found = [];
  function collect(tokens) {
    let tag = "";
    let inText = false;
    for (const token of tokens) {
      if (token.type === "tag") tag = token.val;
      if (token.type === "start-pipeless-text") inText = true;
      if (token.type === "end-pipeless-text") inText = false;
      if (isUnescaped(token, inText && tag === "script")) found.push(token.val.trim());
    }
    // nothing to compile: no included view is read, the search stays fast
    return tokens.slice(-1);
  }
  pug.compileClient(source, { plugins: [{ postLex: collect }] });
  return found;
}

/**
 * The lines of a browser script (or of a view with a script block) that turn
 * a text into HTML.
 * @param {string} source text of the file
 * @returns {string[]} trimmed lines
 */
export function htmlSinksInScript(source) {
  return source.split("\n").map((line) => line.trim())
    .filter((line) => !/^(\/\/|\*|\/\*)/.test(line) && HTML_SINKS.some((sink) => sink.test(line)));
}

/**
 * Reads all views and all own browser scripts.
 * @returns {string[]} "file: expression or line", every place that is not safe by itself
 */
export function findHtmlOutput() {
  const result = [];
  for (const name of readdirSync(VIEWS, { recursive: true }).filter((n) => n.endsWith(".pug")).sort()) {
    const file = join(VIEWS, name);
    const source = readFileSync(file, "utf8");
    const places = unescapedInView(source).filter((e) => !isSafeCall(e)).concat(htmlSinksInScript(source));
    result.push(...places.map((place) => file + ": " + place));
  }
  for (const name of readdirSync(SCRIPTS).filter((n) => n.endsWith(".js") && !FOREIGN_SCRIPTS.test(n)).sort()) {
    result.push(...htmlSinksInScript(readFileSync(join(SCRIPTS, name), "utf8")).map((line) => join(SCRIPTS, name) + ": " + line));
  }
  return result;
}
