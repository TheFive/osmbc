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

function tokensOf(source) {
  let result = [];
  function collect(tokens) {
    result = tokens;
    // nothing to compile: no included view is read, the search stays fast
    return tokens.slice(-1);
  }
  pug.compileClient(source, { plugins: [{ postLex: collect }] });
  return result;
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
  let tag = "";
  let inText = false;
  for (const token of tokensOf(source)) {
    if (token.type === "tag") tag = token.val;
    if (token.type === "start-pipeless-text") inText = true;
    if (token.type === "end-pipeless-text") inText = false;
    if (isUnescaped(token, inText && tag === "script")) found.push(token.val.trim());
  }
  return found;
}

/**
 * What the Content Security Policy blocks in a view: attributes with script
 * (`onclick=`), `javascript:` addresses and script blocks without the nonce.
 * @param {string} source text of the view
 * @returns {string[]} the attributes or `script`
 */
export function blockedInView(source) {
  const found = [];
  const tokens = tokensOf(source);
  tokens.forEach((token, index) => {
    if (token.type === "attribute" && (/^on/i.test(token.name) || /^["'`]\s*javascript:/i.test(String(token.val)))) found.push(token.name);
    if (token.type !== "tag" || token.val !== "script") return;
    const end = tokens.findIndex((t, i) => i > index && !["start-attributes", "attribute", "end-attributes"].includes(t.type));
    const names = tokens.slice(index, end).filter((t) => t.type === "attribute").map((t) => t.name);
    if (!names.includes("src") && !names.includes("nonce")) found.push("script");
  });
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

function readViews() {
  return readdirSync(VIEWS, { recursive: true }).filter((name) => name.endsWith(".pug")).sort()
    .map((name) => ({ file: join(VIEWS, name), source: readFileSync(join(VIEWS, name), "utf8") }));
}

/**
 * Reads all views.
 * @returns {string[]} "file: attribute", everything the Content Security Policy blocks
 */
export function findBlockedScripts() {
  return readViews().flatMap(({ file, source }) => blockedInView(source).map((what) => file + ": " + what));
}

/**
 * Reads all views and all own browser scripts.
 * @returns {string[]} "file: expression or line", every place that is not safe by itself
 */
export function findHtmlOutput() {
  const result = [];
  for (const { file, source } of readViews()) {
    const places = unescapedInView(source).filter((e) => !isSafeCall(e)).concat(htmlSinksInScript(source));
    result.push(...places.map((place) => file + ": " + place));
  }
  for (const name of readdirSync(SCRIPTS).filter((n) => n.endsWith(".js") && !FOREIGN_SCRIPTS.test(n)).sort()) {
    result.push(...htmlSinksInScript(readFileSync(join(SCRIPTS, name), "utf8")).map((line) => join(SCRIPTS, name) + ": " + line));
  }
  return result;
}
