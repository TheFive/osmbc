import axios from "axios";
import sniffHtmlEncoding from "html-encoding-sniffer";

import config from "../config.js";
import ssrfAgents from "./ssrfAgents.js";

const userAgent = config.getValue("User-Agent", { mustExist: true });

// a page with a lot of text has less than 1 MB; more would only fill the
// memory of the server
const MAX_PAGE_BYTES = 5 * 1024 * 1024;

// Finds the charset in a Content-Type header: upper or lower case, with or
// without quotes, other parameters may follow. Matches "windows-1252" in
//   text/html; charset=windows-1252
//   text/html; Charset="windows-1252"; x=y
const HEADER_CHARSET = /charset\s*=\s*["']?([^"';\s]+)/i;

/**
 * Finds out in which charset a page is written, in the order browsers use:
 * byte order mark, Content-Type header, `<meta>` tag in the first 1024
 * bytes (the HTML standard wants it there), else UTF-8. A charset nobody
 * knows counts as not given, so the next one is asked.
 * @param {Buffer} body the page as it was sent
 * @param {string} [contentType] its Content-Type header
 * @returns {string} name of the charset
 */
export function findCharset(body, contentType = "") {
  return sniffHtmlEncoding(body, {
    transportLayerEncodingLabel: HEADER_CHARSET.exec(contentType)?.[1],
    defaultEncoding: "UTF-8"
  });
}

/**
 * Turns the bytes of a page into text.
 * @param {Buffer} body the page as it was sent
 * @param {string} charset name from findCharset
 * @returns {string} the text; bytes that don't fit the charset become "\uFFFD"
 */
export function decodePage(body, charset) {
  try {
    return new TextDecoder(charset).decode(body);
  } catch (err) {
    // a few old charsets have a name, but Node can't decode them
    if (!(err instanceof RangeError)) throw err;
    return new TextDecoder("UTF-8").decode(body);
  }
}

/**
 * Loads a web page an editor named (link title, readability, first draft)
 * and returns its HTML as a string, decoded from the page's charset.
 * Pages over 5 MB are refused.
 * Local and private addresses are refused (ssrfAgents), also after a
 * redirect.
 * @param {string} url the page
 * @param {object} [options]
 * @param {number} [options.timeout] milliseconds until the request is
 *   aborted (axios error code ECONNABORTED), default 10 s
 * @returns {Promise<string>} the HTML of the page
 */
export async function fetchExternalPage(url, { timeout = 10000 } = {}) {
  const response = await axios.get(url, {
    httpAgent: ssrfAgents.httpAgent,
    httpsAgent: ssrfAgents.httpsAgent,
    headers: { "User-Agent": userAgent },
    timeout: timeout,
    maxContentLength: MAX_PAGE_BYTES,
    responseType: "arraybuffer"
  });
  return decodePage(response.data, findCharset(response.data, response.headers["content-type"]));
}

export default { fetchExternalPage };
