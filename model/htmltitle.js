

import { Parser } from "htmlparser2";
import { MAX_LENGTH } from "./articleFields.js";
import { fetchExternalPage } from "../util/externalPage.js";

import _debug from "debug";
const debug = _debug("OSMBC:model:htmltitle");


function linkFrom(url, page) {
  if (url.substring(0, page.length + 7) === ("http://" + page)) return true;
  if (url.substring(0, page.length + 8) === ("https://" + page)) return true;
  return false;
}


// A real page never has this many open tags before its title. Deeper
// nesting makes every HTML parser slow (each new tag checks the open
// ones), so reading stops there: a page built to block the server gets
// no title instead.
const MAX_OPEN_TAGS = 1000;

/**
 * Reads <title> and the og:description meta tag of an external page
 * with a streaming parser (no DOM), stopping at the end of <head> once
 * something is found, or when the page nests too deep.
 * @param {Buffer|string} body the page
 * @returns {{title: string, ogDescription: string|undefined}} what was found
 */
function readHead(body) {
  const result = { title: "", ogDescription: undefined };
  let open = 0;
  let inTitle = false;
  let titleDone = false;
  let stopped = false;
  const parser = new Parser({
    onopentag(name, attribs) {
      if (stopped) return;
      open += 1;
      if (open > MAX_OPEN_TAGS) return stop();
      if (name === "title" && !titleDone) inTitle = true;
      if (name === "meta" && attribs.property === "og:description" && result.ogDescription === undefined) result.ogDescription = attribs.content;
    },
    ontext(text) {
      if (inTitle) result.title += text;
    },
    onclosetag(name) {
      if (stopped) return;
      open -= 1;
      if (name === "title" && inTitle) { inTitle = false; titleDone = true; }
      if (name === "head" && (titleDone || result.ogDescription !== undefined)) stop();
    }
  }, { decodeEntities: true });
  function stop() {
    stopped = true;
    inTitle = false;
    parser.pause();
  }
  parser.end(Buffer.isBuffer(body) ? body.toString("utf8") : String(body ?? ""));
  return result;
}

function retrieveForum(body, url) {
  if (linkFrom(url, "forum.openstreetmap.org")) {
    return readHead(body).title.replace(" / OpenStreetMap Forum", "").trim();
  }
  return null;
}

function retrieveOsmBlog(body, url) {
  if (linkFrom(url, "www.openstreetmap.org")) {
    return readHead(body).title.replace("OpenStreetMap | ", "").trim();
  }
  return null;
}

function retrieveTwitter(body, url) {
  if (linkFrom(url, "twitter.com")) {
    let title = readHead(body).ogDescription;

    // Only replace Twitter Url, if it exists.
    if (title) title = title.replace(/(https?:\/\/[^[\] \n\r"”“]*)/gi, "<..>").trim();
    return title;
  }
  return null;
}

function retrieveTitle(body) {
  return readHead(body).title.trim();
}


const converterList = [retrieveForum, retrieveTwitter, retrieveOsmBlog, retrieveTitle];



async function getTitle(url) {
  debug("getTitle");

  let body = null;
  let r = null;
  try {
    body = await fetchExternalPage(url, { timeout: 2000 });
  } catch (err) {
    if (err.code === "ECONNABORTED") {
      r = url + " TIMEOUT";
    } else throw new Error("Problem with url");
  }
  for (let i = 0; i < converterList.length; i++) {
    if (r) break;
    r = converterList[i](body, url);
  }
  // remove all linebreaks
  r = r.replace(/(\r\n|\n|\r)/gm, " ");
  if (r === null) r = "Not Found";
  // the page decides its title, a longer one could not be saved
  return r.slice(0, MAX_LENGTH.title);
}





const fortestonly = {};
fortestonly.linkFrom = linkFrom;

const htmlTitle = {
  getTitle: getTitle,
  fortestonly: fortestonly
};

export default htmlTitle;

