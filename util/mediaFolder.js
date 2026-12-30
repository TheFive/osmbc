import config from "../config.js";

/**
 * Bring the setting `"media folder".local` (one path or a list of paths)
 * into one form: a list without trailing slashes.
 * Throws if it is missing or holds anything but non-empty strings, so that a
 * wrong configuration stops the start instead of showing up as broken pictures.
 * @param {string|string[]} local value of the setting
 * @returns {string[]} path prefixes, e.g. ["/wp-content", "/images"]
 */
export function toMediaPrefixes(local) {
  const list = Array.isArray(local) ? local : [local];
  if (list.length === 0 || list.some((path) => typeof path !== "string" || path === "")) {
    throw new Error("Config \"media folder\".local must be a path or a list of paths, e.g. [/wp-content, /images]");
  }
  return list.map((path) => path.endsWith("/") ? path.slice(0, -1) : path);
}

/**
 * The configured local media paths.
 * @returns {string[]} path prefixes without trailing slash
 */
export function getMediaPrefixes() {
  return toMediaPrefixes(config.getValue("media folder", { mustExist: true }).local);
}

/**
 * Does the path point to a file below one of the media paths?
 * Only whole folder names count: `/imagesold/x.svg` is not below `/images`.
 * @param {string} path path to check
 * @param {string[]} prefixes list from getMediaPrefixes
 * @returns {boolean} true if the path is below one of them
 */
export function isMediaPath(path, prefixes) {
  return prefixes.some((prefix) => path.startsWith(prefix + "/"));
}
