// "visibleFor" settings of config features that are rolled out step by
// step (FirstDraftConfig, HelpBotConfig).

/**
 * Whether a user may see a feature with this visibleFor setting:
 *   list of OSM user names   only these users
 *   "full"                   all full users
 *   "guest"                  all full and guest users
 *   missing, null, "", []    nobody
 * "full" and "guest" ignore case; any other value means nobody.
 * @param {string|string[]|undefined} visibleFor the setting
 * @param {object|undefined} user the logged-in user
 * @returns {boolean} true if the user may see the feature
 */
export function isVisibleForValue(visibleFor, user) {
  if (!user) return false;
  if (Array.isArray(visibleFor)) return visibleFor.indexOf(user.OSMUser) >= 0;
  if (typeof visibleFor !== "string") return false;
  const value = visibleFor.trim().toLowerCase();
  if (value === "full") return user.access === "full";
  if (value === "guest") return user.access === "full" || user.access === "guest";
  return false;
}
