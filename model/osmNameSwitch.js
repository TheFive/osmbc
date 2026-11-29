// "Switch to new name": a user renamed on OpenStreetMap keeps working in
// the old OSMBC account (login by OSM id, see loginByOsmProfile in
// model/user.js) until they choose to switch. The switch moves the
// account (access, settings, OSM id, API key) to a user with the new
// name. Everything done so far stays under the old name: articles,
// comments, reviews and the change history are keyed by the name, and
// rewriting them is not worth the risk. The old account is kept, denied,
// with a note who replaced it.

import { FORBIDDEN, BAD_REQUEST, CONFLICT } from "http-status-codes";

import db from "./db.js";
import userModule from "./user.js";
import messageCenter from "../notification/messageCenter.js";
import { mailReceiverUpdateUser } from "../notification/mailReceiver.js";
import { setAvatar } from "./avatar.js";
import _debug from "debug";
const debug = _debug("OSMBC:model:osmNameSwitch");

// fields that stay with the old account or are set by the switch
const notCopied = ["id", "version", "OSMUser", "lastAccess", "replacedBy"];

function withStatus(message, status) {
  return Object.assign(new Error(message), { status: status });
}

/**
 * Why a user cannot switch to their OSM name now, null if they can.
 * Only the user themselves, only after a login told OSMBC the OSM id and
 * the new name.
 * @param {object} user the OSMBC user that wants to switch
 * @param {object} actingUser the logged-in user
 * @returns {Error|null} error with status 403/400, null if allowed
 */
export function switchProblem(user, actingUser) {
  if (!actingUser || actingUser.OSMUser !== user.OSMUser) return withStatus("Only the user can switch to the new name", FORBIDDEN);
  if (user.access === "denied") return withStatus("A denied user can't switch the name", FORBIDDEN);
  if (!user.osmUserId || !user.osmDisplayName || user.osmDisplayName === user.OSMUser) {
    return withStatus("No new OpenStreetMap name known for >" + user.OSMUser + "<", BAD_REQUEST);
  }
  return null;
}

function countChangesBy(name, callback) {
  db.query("select count(*) as count from changes where data->>'user' = $1", [name], function (err, result) {
    if (err) return callback(err);
    return callback(null, parseInt(result.rows[0].count, 10));
  });
}

// An account with the new name may exist: OSMBC created a guest when a
// renamed user logged in before logins went by OSM id. It is taken over
// only if it is such an unused guest, else an admin has to decide.
function findTarget(newName, osmUserId, callback) {
  userModule.findExact("OSMUser", newName, function (err, existing) {
    if (err) return callback(err);
    if (existing.length === 0) return callback(null, null);
    const user = existing[0];
    const refused = withStatus("OSMBC user >" + newName + "< already exists, please ask an admin to switch", CONFLICT);
    if (existing.length > 1 || user.access === "full") return callback(refused);
    if (user.osmUserId && user.osmUserId !== osmUserId) return callback(refused);
    countChangesBy(newName, function (err, count) {
      if (err) return callback(err);
      if (count > 0) return callback(refused);
      return callback(null, user);
    });
  });
}

function copyAccount(oldUser) {
  const data = {};
  for (const key of Object.keys(oldUser)) {
    if (notCopied.includes(key) || typeof oldUser[key] === "function") continue;
    data[key] = oldUser[key];
  }
  data.OSMUser = oldUser.osmDisplayName;
  return data;
}

function saveTarget(target, data, callback) {
  if (!target) return userModule.createNewUser(data, callback);
  for (const key of Object.keys(target)) {
    if (!["id", "version", "OSMUser"].includes(key) && typeof target[key] !== "function") delete target[key];
  }
  Object.assign(target, data);
  target.save(function (err) {
    return callback(err, target);
  });
}

function retireOldAccount(oldUser, newName, callback) {
  oldUser.access = "denied";
  oldUser.replacedBy = newName;
  // the login finds the new account by the OSM id; the API key moves too
  delete oldUser.osmUserId;
  delete oldUser.apiKey;
  delete oldUser.avatarUrl;
  oldUser.save(callback);
}

function logSwitch(oldUser, newUser, callback) {
  const timestamp = new Date();
  const entry = (oid, property, from, to) => ({ oid, user: oldUser.OSMUser, table: "usert", property, from, to, timestamp });
  messageCenter.global.sendInfo(entry(oldUser.id, "replacedBy", "", newUser.OSMUser), function (err) {
    if (err) return callback(err);
    messageCenter.global.sendInfo(entry(newUser.id, "switchedFrom", "", oldUser.OSMUser), callback);
  });
}

/**
 * Switches a user renamed on OpenStreetMap to the new name: a user with the
 * new name gets access, settings, OSM id, picture and API key; the old
 * account is denied and notes its successor. Contributions stay under the
 * old name. Both steps are logged in the user history.
 * @param {object} user the OSMBC user (old name)
 * @param {object} actingUser the logged-in user, must be the same user
 * @param {Function} callback (err, newUser); err with status 403/400/409
 */
export function switchToOsmName(user, actingUser, callback) {
  debug("switchToOsmName %s", user.OSMUser);
  const problem = switchProblem(user, actingUser);
  if (problem) return callback(problem);
  const newName = user.osmDisplayName;
  findTarget(newName, user.osmUserId, function (err, target) {
    if (err) return callback(err);
    const data = copyAccount(user);
    retireOldAccount(user, newName, function (err) {
      if (err) return callback(err);
      saveTarget(target, data, function (err, newUser) {
        if (err) return callback(err);
        setAvatar(user.OSMUser, null);
        setAvatar(newUser.OSMUser, newUser.avatarUrl);
        mailReceiverUpdateUser(user);
        mailReceiverUpdateUser(newUser);
        logSwitch(user, newUser, (err) => callback(err, newUser));
      });
    });
  });
}
