// The <catlist> macro of the DokuWiki plugin "catlist"
// (https://www.dokuwiki.org/plugin:catlist), so pages migrated from
// DokuWiki keep their page lists.
//
// Supported is the form the migrated pages use: a paragraph that holds only
//   <catlist -noHead -sortAscending>
// (also as \<catlist …\>, the way pandoc escaped it during the migration).
// It lists the pages of the current page's folder, sub folders as nested
// lists, sorted by page name, link text = page title; the folder's start
// page itself is left out. Any other option or argument is ignored and
// named in a note below the list.
//
// The pages come from env.wiki.pages ([{ id, title }]): the caller passes
// only pages the reader may see. Links use the canonical "/wiki/<id>" form,
// so the wiki link rule that runs afterwards rewrites them to the real base
// path.

const MACRO = /^\\?<catlist(?:\s+([^<>]*?))?\s*\\?>$/;
const SUPPORTED_OPTIONS = new Set(["-noHead", "-sortAscending"]);
const START = "start";
const NOTE_CLASS = "osmbc-wiki-catlist-note text-body-secondary small";

/**
 * Parses the text of a paragraph. Returns null if it is not a catlist
 * macro, else { ignored: [options and arguments the wiki does not support] }.
 */
export function parseCatlist(text) {
  const match = MACRO.exec(String(text).trim());
  if (!match) return null;
  const words = (match[1] || "").split(/\s+/).filter(w => w !== "");
  return { ignored: words.filter(w => !SUPPORTED_OPTIONS.has(w)) };
}

function folderOf(id) {
  const index = (id || "").lastIndexOf("/");
  return index < 0 ? "" : id.substring(0, index);
}

/**
 * Builds the list of a folder from the readable pages:
 * [{ name, id, title, children }]. A page has children [], a sub folder has
 * id/title of its start page (null if there is none or the reader may not
 * see it) and its pages as children. Sorted by name; the folder's own
 * start page is not listed.
 */
export function catlistTree(pages, folder) {
  const prefix = folder ? folder + "/" : "";
  const byId = new Map(pages.map(p => [p.id, p]));
  const subFolders = new Set();
  const entries = [];
  for (const page of pages) {
    if (!page.id.startsWith(prefix)) continue;
    const rest = page.id.substring(prefix.length);
    const slash = rest.indexOf("/");
    if (slash >= 0) {
      subFolders.add(rest.substring(0, slash));
    } else if (rest !== START) {
      entries.push({ name: rest, id: page.id, title: page.title, children: [] });
    }
  }
  for (const name of subFolders) {
    const start = byId.get(prefix + name + "/" + START);
    entries.push({
      name,
      id: start ? start.id : null,
      title: start ? start.title : name,
      children: catlistTree(pages, prefix + name)
    });
  }
  return entries.sort((a, b) => a.name.localeCompare(b.name));
}

function pushText(state, out, tag, attrs, text) {
  const open = new state.Token("paragraph_open", tag, 1);
  if (attrs) for (const [key, value] of attrs) open.attrSet(key, value);
  out.push(open);
  out.push(inlineToken(state, [textToken(state, text)]));
  out.push(new state.Token("paragraph_close", tag, -1));
}

function textToken(state, text) {
  const token = new state.Token("text", "", 0);
  token.content = String(text);
  return token;
}

function inlineToken(state, children) {
  const token = new state.Token("inline", "", 0);
  token.content = "";
  token.children = children;
  return token;
}

function entryInline(state, entry) {
  if (!entry.id) return inlineToken(state, [textToken(state, entry.title)]);
  const open = new state.Token("link_open", "a", 1);
  open.attrSet("href", "/wiki/" + entry.id);
  return inlineToken(state, [open, textToken(state, entry.title), new state.Token("link_close", "a", -1)]);
}

function pushList(state, out, entries) {
  out.push(new state.Token("bullet_list_open", "ul", 1));
  for (const entry of entries) {
    out.push(new state.Token("list_item_open", "li", 1));
    out.push(entryInline(state, entry));
    if (entry.children.length > 0) pushList(state, out, entry.children);
    out.push(new state.Token("list_item_close", "li", -1));
  }
  out.push(new state.Token("bullet_list_close", "ul", -1));
}

function catlistTokens(state, macro, context) {
  const out = [];
  const entries = catlistTree(Array.isArray(context.pages) ? context.pages : [], folderOf(context.currentId));
  if (entries.length > 0) {
    pushList(state, out, entries);
  } else {
    pushText(state, out, "p", [["class", NOTE_CLASS]], "No pages in this folder.");
  }
  if (macro.ignored.length > 0) {
    pushText(state, out, "p", [["class", NOTE_CLASS]], "catlist: not supported, ignored: " + macro.ignored.join(" "));
  }
  return out;
}

/**
 * markdown-it plugin: replaces every catlist paragraph by the page list.
 * Register it before the wiki link rule (wikiMarkdownPlugin does that).
 */
export default function wikiCatlistPlugin(md) {
  md.core.ruler.push("osmbc_wiki_catlist", function (state) {
    const context = (state.env && state.env.wiki) || {};
    const tokens = state.tokens;
    for (let i = tokens.length - 3; i >= 0; i--) {
      if (tokens[i].type !== "paragraph_open" || tokens[i + 1].type !== "inline" || tokens[i + 2].type !== "paragraph_close") continue;
      const macro = parseCatlist(tokens[i + 1].content);
      if (macro) tokens.splice(i, 3, ...catlistTokens(state, macro, context));
    }
  });
}
