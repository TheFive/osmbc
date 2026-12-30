// Avatars (profile pictures) of OSMBC users.
//
// The picture comes with the login: /api/0.6/user/details (OAuth) carries
// its URL, which is stored in the user record (`avatarUrl`, see
// loginByOsmProfile in model/user.js). Every login refreshes it. OSMBC
// itself never asks openstreetmap.org for avatars: looking them up page by
// page made OSM answer with 503 (18ac882d) and failed silently.
//
// Pages show avatars by name (comments, lists), so the URLs of all users
// are kept in memory: loaded at start, updated at every login.

import { readFileSync } from "fs";
import { join } from "path";

import config from "../config.js";

// shown while the avatar is not known (and in the browser, when it does not
// load). Embedded as data URL: no request, so a reverse proxy that serves
// /images/ from another site (production: weeklyOSM's Hugo 404 page)
// can't break it. public/javascripts/osmbc_staff.js holds the same string.
const avatarPlaceholder = "data:image/svg+xml;base64," +
  readFileSync(join(config.getDirName(), "public", "osmbc-images", "avatar.svg")).toString("base64");

// OSMUser -> avatar URL
const avatarUrls = new Map();

/**
 * The avatar URL to show for an OSMBC user, else the placeholder. Used as
 * `user.getAvatar()` and as `layout.getAvatar(name)`.
 * @param {string} [osmuser] OSMBC user name (default: this.OSMUser)
 * @returns {string} URL of the picture or the placeholder data URL
 */
export function getAvatar(osmuser) {
  if (osmuser === undefined && this !== undefined) osmuser = this.OSMUser;
  const own = (this !== undefined && this.OSMUser === osmuser) ? this.avatarUrl : undefined;
  return own || avatarUrls.get(osmuser) || avatarPlaceholder;
}

/**
 * Sets the avatar of one user (at login); null removes it.
 * @param {string} osmuser OSMBC user name
 * @param {string|null} url picture URL from OSM, null if the user has none
 */
export function setAvatar(osmuser, url) {
  if (!osmuser) return;
  if (url) avatarUrls.set(osmuser, url);
  else avatarUrls.delete(osmuser);
}

/**
 * Loads the avatars stored in the user table (at start).
 * @param {Array<object>} users users with OSMUser and avatarUrl
 */
export function loadAvatars(users) {
  for (const user of users || []) {
    if (user.OSMUser && user.avatarUrl) avatarUrls.set(user.OSMUser, user.avatarUrl);
  }
}

/**
 * Test helpers: empty the avatar list, the placeholder.
 */
export const avatarTest = {
  flush() { avatarUrls.clear(); },
  placeholder: avatarPlaceholder
};
