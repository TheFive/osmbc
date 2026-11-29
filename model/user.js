import pgMap from "./pgMap.js";
import logModule from "./logModule.js";
import util from "../util/util.js";
import { strict as assert } from "assert";
import { series, eachOfSeries } from "async";
import messageCenter from "../notification/messageCenter.js";
import { mailReceiverUpdateUser as _updateUser, MailReceiver } from "../notification/mailReceiver.js";
import { generate } from "randomstring";
import { validate } from "email-validator";
import config from "../config.js";
import { load } from "cheerio";
import axios from "axios";
import InternalCache from "../util/internalCache.js";
import { readFileSync } from "fs";
import { join } from "path";
import { CONFLICT, UNAUTHORIZED, FORBIDDEN, BAD_REQUEST } from "http-status-codes";
import _debug from "debug";
const debug = _debug("OSMBC:model:user");

const accessLevels = ["full", "guest", "denied"];

// Only full users may change the access of a user (guests saved their own
// profile with access=full and became full users), and only to a known
// level. The temporary guest switch (routes/users.js) does not come here.
function checkAccessChange(user, self, data) {
  if (typeof data.access === "undefined" || data.access === self.access) return null;
  if (!accessLevels.includes(data.access)) {
    return Object.assign(new Error("Unknown access >" + data.access + "<"), { status: BAD_REQUEST });
  }
  if (user.access !== "full") {
    return Object.assign(new Error("Only full users can change the access of a user"), { status: FORBIDDEN });
  }
  return null;
}

// generate an user object, use Prototpye
// to prototype some fields
class User {
  constructor(proto) {
    debug("User");
    debug("Prototype %s", JSON.stringify(proto));
    this.id = 0;
    for (const k in proto) {
      this[k] = proto[k];
    }
  }

  // This function is called by the link
  // send out via EMail if someone registers a new email
  validateEmail(user, validationCode, callback) {
    debug("validateEmail");
    assert(typeof (user) === "object");
    assert(typeof (validationCode) === "string");
    assert(typeof (callback) === "function");
    const self = this;
    let err;
    if (self.OSMUser !== user.OSMUser) {
      debug("User is wrong");
      err = new Error("Wrong User: expected >" + self.OSMUser + "< given >" + user.OSMUser + "<");
      err.status = CONFLICT;
      return callback(err);
    }
    if (!self.emailInvalidation) {
      debug("nothing in validation");
      err = new Error("No Validation pending for user >" + self.OSMUser + "<");
      err.status = CONFLICT;
      return callback(err);
    }
    if (validationCode !== self.emailValidationKey) {
      debug("Validation Code is wrong");
      err = new Error("Wrong Validation Code for EMail for user >" + self.OSMUser + "<");
      err.status = CONFLICT;
      messageCenter.global.sendInfo({ oid: self.id, user: user.OSMUser, table: "usert", property: "email", from: null, to: "Validation Failed" }, function () {
        return callback(err);
      });
      return;
    }
    debug("Email Validation OK saving User");
    const oldmail = self.email;
    self.email = self.emailInvalidation;
    delete self.emailInvalidation;
    delete self.emailValidationKey;
    self.save(function logit(err) {
      _updateUser(self);
      if (err) return callback(err);
      messageCenter.global.sendInfo({ oid: self.id, user: user.OSMUser, table: "usert", property: "email", from: oldmail, to: self.email }, function () {
        return callback(err);
      });
    });
  }

  // pgMap setAndSave Function,
  // Check on EMail change (and trigger new validation)
  // create error if user that already have logged in
  // changes their OSM Account
  setAndSave(user, data, callback) {
    debug("setAndSave");
    // reset cache
    util.requireTypes([user, data, callback], ["object", "object", "function"]);
    const self = this;
    delete self.lock;
    let sendWelcomeEmail = false;
    // remove spaces from front and and of email adress
    if (data.email) data.email = data.email.trim();
    if (data.OSMUser) data.OSMUser = data.OSMUser.trim();
    if (data.OSMUser === "autocreate") {
      const err = new Error("User >autocreate< not allowed");
      err.status = CONFLICT;
      return callback(err);
    }
    const accessError = checkAccessChange(user, self, data);
    if (accessError) return callback(accessError);


    // check and react on Mail Change
    if (data.email && data.email.trim() !== "" && data.email !== self.email) {
      const err = Error("EMail address can only be changed by the user himself, after he has logged in.");
      err.status = UNAUTHORIZED;
      if (self.access === "denied" && data.email !== "none") return callback(err);
      if (self.OSMUser !== user.OSMUser && self.hasLoggedIn()) return callback(err);

      if (data.email !== "resend" && data.email !== "none") {
        if (!validate(data.email)) {
          const error = new Error("Invalid Email Address: " + data.email);
          error.status = CONFLICT;
          return callback(error);
        }
        if (data.email !== "") {
          // put email to validation email, and generate a key.
          data.emailInvalidation = data.email;
          data.emailValidationKey = generate();
          sendWelcomeEmail = true;
          delete data.email;
        }
      }
      if (data.email === "resend") {
        // resend case.
        sendWelcomeEmail = true;
        delete data.email;
      }
    }
    const defaultChangeToNo = ((!self.publicProfile || self.publicProfile.trim() === "") && data.publicProfile === "No");
    if (!defaultChangeToNo && (self.publicProfile !== data.publicProfile) && (user.OSMUser !== self.OSMUser)) {
      const err = Error("Public Profile can only be changed by the user himself");
      err.status = UNAUTHORIZED;
      return callback(err);
    }
    // Check Change of OSMUser Name.
    if (data.OSMUser !== self.OSMUser) {
      if (self.hasLoggedIn()) {
        const error = new Error(">" + self.OSMUser + "< already has logged in, change in name not possible.");
        error.status = FORBIDDEN;
        return callback(error);
      }
    }
    series([
      function checkUserName(cb) {
        if (data.OSMUser && data.OSMUser !== self.OSMUser) {
          findExact("OSMUser", data.OSMUser, function (err, result) {
            if (err) return callback(err);
            if (result && result.length) {
              const err = new Error("User >" + data.OSMUser + "< already exists.");
              err.status = CONFLICT;
              return cb(err);
            } else return cb();
          });
        } else return cb();
      },
      cacheOSMAvatar.bind(null, data.OSMUser)
    ], function finalFunction(err) {
      if (err) return callback(err);
      eachOfSeries(data, function setAndSaveEachOf(value, key, cbEachOf) {
        // There is no Value for the key, so do nothing
        if (typeof (value) === "undefined") return cbEachOf();

        // The Value to be set, is the same then in the object itself
        // so do nothing
        if (value === self[key]) return cbEachOf();
        if (JSON.stringify(value) === JSON.stringify(self[key])) return cbEachOf();
        if (typeof (self[key]) === "undefined" && value === "") return cbEachOf();


        debug("Set Key %s to value >>%s<<", key, value);
        debug("Old Value Was >>%s<<", self[key]);


        const timestamp = new Date();
        series([
          function (cb) {
            // do not log validation key in logfile
            const toValue = value;
            // Hide Validation Key not to show to all users
            if (key === "emailValidationKey") return cb();

            messageCenter.global.sendInfo({
              oid: self.id,
              user: user.OSMUser,
              table: "usert",
              property: key,
              from: self[key],
              timestamp: timestamp,
              to: toValue
            },
            cb);
          },
          function (cb) {
            if (key === "email" && value === "none") {
              delete self.email;
              delete self.emailValidationKey;
              delete self.emailInvalidation;
              return cb();
            }
            self[key] = value;
            cb();
          }
        ], function (err) {
          cbEachOf(err);
        });
      }, function setAndSaveFinalCB(err) {
        debug("setAndSaveFinalCB");
        if (err) return callback(err);
        self.save(function (err) {
          // Inform Mail Receiver Module, that there could be a change
          if (err) return callback(err);
          // tell mail receiver to update the information about the users
          _updateUser(self);
          if (sendWelcomeEmail) {
            const m = new MailReceiver(self);
            // do not wait for mail to go out.
            // mail is logged in outgoing mail list
            m.sendWelcomeMail(user.OSMUser, function () { });
          }
          return callback();
        });
      });
    });
  }

  hasLoggedIn() {
    debug("User.prototype.hasLoggedIn");
    if (this.lastAccess) return true;
    return false;
  }

  getLanguageSet() {
    return this.languageSet;
  }

  getLanguageConfig() {
    debug("User.prototype.getLanguageConfig");
    if (this.languageSet && this.languageSet !== "") {
      if (this.languageSets && this.languageSets[this.languageSet]) {
        if (!Array.isArray(this.languageSets[this.languageSet])) {
          return this.languageSets[this.languageSet];
        }
        return {
          languages: this.languageSets[this.languageSet],
          translationServices: this.translationServices,
          translationServicesMany: this.translationServicesMany
        };
      }
    }
    return {
      languages: this.langArray,
      translationServices: this.translationServices,
      translationServicesMany: this.translationServicesMany
    };
  }

  getLanguages() {
    debug("User.prototype.getLanguages");
    return this.getLanguageConfig().languages;
  }

  getLanguageSets() {
    debug("User.prototype.getLanguageSets");
    const languageSets = [];
    for (const set in this.languageSets ?? {}) {
      languageSets.push(set);
    }
    return languageSets;
  }

  saveLanguageSet(setName, callback) {
    debug("User.prototype.saveLanguageSet");
    if (typeof this.languageSets === "undefined") {
      this.languageSets = {};
    }
    this.languageSets[setName] = {
      languages: this.langArray,
      translationServices: this.translationServices,
      translationServicesMany: this.translationServicesMany
    };
    this.languageSet = setName;
    this.save(callback);
  }

  deleteLanguageSet(setName, callback) {
    debug("User.prototype.saveLanguageSet");
    if (typeof this.languageSets === "undefined") {
      this.languageSets = {};
    }
    delete this.languageSets[setName];
    if (this.languageSet === setName) this.languageSet = "";
    this.save(callback);
  }

  getMainLang() {
    debug("User.prototype.getMainLang");
    if (this.langArray && this.langArray[0]) return this.langArray[0];
    if (this.mainLang) return this.mainLang;
    if (this.language) return this.language;
    return "EN";
  }

  // The one language a user works in on a small screen. Kept separately
  // from the desktop languages, so switching it on the phone does not
  // change the desktop language pair and vice versa.
  getMobileLang() {
    if (this.mobileLang) return this.mobileLang;
    return this.getMainLang();
  }

  getSecondLang() {
    debug("User.prototype.getMainLang");
    if (this.langArray && this.langArray[1]) return this.langArray[1];
    if (this.secondLang) return this.secondLang;
    return null;
  }

  getLang3() {
    debug("User.prototype.getLang3");
    if (this.langArray && this.langArray[2]) return this.langArray[2];
    if (this.lang3) return this.lang3;
    return null;
  }

  getLang4() {
    debug("User.prototype.getLang4");
    if (this.langArray && this.langArray[3]) return this.langArray[3];
    if (this.lang4) return this.lang4;
    return null;
  }

  getLang(i) {
    debug("User.prototype.getLang");
    if (!this.langArray) {
      this.langArray = [];
      this.langArray[0] = this.getMainLang();
      if (this.getSecondLang()) this.langArray[1] = this.getSecondLang();
      if (this.getLang3()) this.langArray[2] = this.getLang3();
      if (this.getLang4()) this.langArray[3] = this.getLang4();
    }
    return (this.langArray[i]);
  }

  getTranslations() {
    const lConfig = this.getLanguageConfig();
    const result = [...(lConfig.translationServices ?? [])];
    const onTop = lConfig.translationServicesMany ?? [];
    onTop.forEach(function (item) {
      if (result.indexOf(item) < 0) result.push(item);
    });
    return result;
  }

  useOneTranslation(service) {
    const lConfig = this.getLanguageConfig();
    const result = lConfig.translationServices ?? [];
    return (result.indexOf(service) >= 0);
  }

  useManyTranslation(service) {
    const lConfig = this.getLanguageConfig();
    const result = lConfig.translationServicesMany ?? [];
    return (result.indexOf(service) >= 0);
  }

  setOption(view, option, value) {
    debug("User.prototype.setOption");
    if (!this.option) this.option = {};
    if (!this.option[view]) this.option[view] = {};
    this.option[view][option] = value;
  }

  getOption(view, option) {
    debug("User.protoype.getOption");
    if (this.option && this.option[view] && this.option[view][option]) return this.option[view][option];
    if (defaultOption && defaultOption[view] && defaultOption[view][option]) return defaultOption[view][option];
    return null;
  }

  hasFullAccess() {
    debug("User.protoype.hasFullAccess");
    return this.access === "full";
  }

  hasGuestAccess() {
    debug("User::hasGuestAccess");
    return this.access === "guest";
  }

  createApiKey(callback) {
    debug("createApiKey");
    const apiKey = generate({ length: 10 });
    this.apiKey = apiKey;
    this.save(callback);
  }

  getTable() {
    return "usert";
  }
}


// return a new User Object (in memory)
// Optional: Protoype
function create(proto) {
  debug("create");
  return new User(proto);
}


// create a new user in the database
// avoid doublettes in OSMUser (osm account).
function createNewUser (proto, callback) {
  if (typeof (proto) === "function") {
    callback = proto;
    proto = null;
  }
  function _createNewUser(proto, callback) {
    debug("createNewUser");
    if (proto && proto.id) {
      const e = new Error("user id exists");
      e.status = CONFLICT;
      return callback(e);
    }
    const user = create(proto);
    // a user may be created without a name (it is set later)
    const sameName = (typeof user.OSMUser === "string") ? findExact.bind(null, "OSMUser", user.OSMUser) : (cb) => cb(null, []);
    sameName(function (err, result) {
      if (err) return callback(err);
      if (result && result.length > 0) {
        const err = new Error("User >" + user.OSMUser + "< already exists.");
        err.status = CONFLICT;
        return callback(err);
      }
      // set some defaults for the user
      if (!proto) user.notifyNewCollection = "off";
      if (!proto) user.notifyCollectionChange = "off";
      if (!proto) user.notifyGuestTextChange = "false";
      if (!proto) user.mailAllComment = "false";
      if (!proto) user.mailComment = [];
      if (!proto) user.mailBlogLanguageStatusChange = [];
      // save data
      user.save(function updateUser(err, result) {
        if (err) return callback(err, result);
        _updateUser(result);
        return callback(null, result);
      });
    });
  }
  if (callback) {
    return _createNewUser(proto, callback);
  }
  return new Promise((resolve, reject) => {
    _createNewUser(proto, (err, user) => (err) ? reject(err) : resolve(user));
  });
}

// Avatar URLs from the openstreetmap.org profile pages, kept on disk
// (cache/avatar.cache), so a restart or deploy does not start empty.
// Value: { url, fetchedAt }, url null for "no avatar" / unknown user.
// An entry older than its refresh time is still shown and looked up again
// in the background (on demand only, no prefetch: ~1560 users made OSM
// answer with 503, see 18ac882d).
// tests use their own file, so they never flush the development cache
const avatarCache = new InternalCache({ file: (process.env.NODE_ENV === "test") ? "avatar.test.cache" : "avatar.cache" });
const AVATAR_REFRESH_AFTER = 7 * 24 * 60 * 60 * 1000;
const AVATAR_NONE_REFRESH_AFTER = 24 * 60 * 60 * 1000;
// OSM users whose avatar lookup is running or failed recently (value: timestamp),
// so that a page rendering many avatars does not hammer openstreetmap.org
const avatarPending = {};
const AVATAR_TIMEOUT = 10000;
const AVATAR_RETRY_AFTER = 10 * 60 * 1000;
const userAgent = config.getValue("User-Agent", { mustExist: true });
// shown while the avatar is not known (and in the browser, when it does not
// load). Embedded as data URL: no request, so a reverse proxy that serves
// /images/ from another site (production: weeklyOSM's Hugo 404 page)
// can't break it. public/javascripts/osmbc_staff.js holds the same string.
const avatarPlaceholder = "data:image/svg+xml;base64," +
  readFileSync(join(config.getDirName(), "public", "images", "avatar.svg")).toString("base64");
// tests run without lookups (and without the developer's cache file),
// unless a test switches them on
let avatarLookupInTest = false;

function avatarLookupEnabled() {
  return process.env.NODE_ENV !== "test" || avatarLookupInTest;
}

function isAvatarFresh(entry) {
  if (!entry) return false;
  const refreshAfter = (entry.url) ? AVATAR_REFRESH_AFTER : AVATAR_NONE_REFRESH_AFTER;
  return Date.now() - entry.fetchedAt < refreshAfter;
}

function cacheOSMAvatar(osmuser, callback) {
  debug("cacheOSMAvatar %s", osmuser);
  if (osmuser === undefined) return callback();
  if (!avatarLookupEnabled()) return callback();
  if (isAvatarFresh(avatarCache.get(osmuser))) return callback();
  if (avatarPending[osmuser] && Date.now() - avatarPending[osmuser] < AVATAR_RETRY_AFTER) return callback();
  avatarPending[osmuser] = Date.now();
  function store(url) {
    avatarCache.set(osmuser, { url: url, fetchedAt: Date.now() });
    delete avatarPending[osmuser];
    return callback();
  }
  const requestString = "https://www.openstreetmap.org/user/" + encodeURI(osmuser);
  axios({
    method: "GET",
    url: requestString,
    timeout: AVATAR_TIMEOUT,
    headers: { "User-Agent": userAgent }
  }).then(function(response) {
    if (!response.data) return callback();
    const c = load(response.data);
    let avatarLink = c(".user_image").attr("src");
    const title = c("title").text();
    if (title === "No such user | OpenStreetMap") return store(null);
    if (avatarLink === undefined) return store(null);
    if (avatarLink.substring(0, 1) === "/") avatarLink = "https://www.openstreetmap.org" + avatarLink;
    return store(avatarLink);
  }).catch(function(err) {
    // deleted / unknown OSM user, no avatar to show
    if (err.response && err.response.status === 404) return store(null);
    // other errors keep an older entry, the next try comes after AVATAR_RETRY_AFTER
    if (err.code !== "ECONNABORTED" && err.code !== "ETIMEDOUT") {
      const error = new Error("User " + osmuser + " avatar could not be loaded (" + ((err.response && err.response.status) || err.code) + ").");
      return callback(error, null);
    }
    return callback();
  });
}

function getAvatar(osmuser) {
  debug("getAvatar");
  if (osmuser === undefined && this !== undefined) osmuser = this.OSMUser;
  if (!avatarLookupEnabled()) return avatarPlaceholder;
  cacheOSMAvatar(osmuser, function() {});
  const entry = avatarCache.get(osmuser);
  return (entry && entry.url) ? entry.url : avatarPlaceholder;
}

// for tests: switch the lookup on, start with an empty cache
const avatarTest = {
  enableLookup(enable) { avatarLookupInTest = enable; },
  flush() {
    // load the file first, else a later get() reads the old entries back
    avatarCache.get("");
    avatarCache.flushAll();
    for (const k in avatarPending) delete avatarPending[k];
  },
  setEntry(osmuser, entry) { avatarCache.set(osmuser, entry); },
  placeholder: avatarPlaceholder,
  refreshAfter: AVATAR_REFRESH_AFTER
};
export { avatarTest };


User.prototype.getAvatar = getAvatar;
const _getAvatar = getAvatar;
export { _getAvatar as getAvatar };

// use some database function from pgMap
User.prototype.remove = pgMap.remove;

function find(obj, ord, callback) {
  if (typeof ord === "function") {
    callback = ord;
    ord = undefined;
  }
  function _find(obj, ord, callback) {
    debug("find");
    pgMap.find({ table: "usert", create: create }, obj, ord, callback);
  }
  if (callback) return _find(obj, ord, callback);
  return new Promise(function(resolve, reject) {
    _find(obj, ord, function(err, result) {
      if (err) return reject(err);
      return resolve(result);
    });
  });
}
/**
 * Finds the users whose field equals the value exactly. Unlike find(),
 * the value is never read as an operator (`<`, `!=`, `IN(…)`, `%` …,
 * see #1188), so OSM display names, mail addresses and other request
 * values can be passed as they are. The field name comes from code.
 * @param {string} field user field, e.g. "OSMUser", "email"
 * @param {string} value value to compare with; anything but a string is
 *   rejected with status 400
 * @param {Function} [callback] (err, users); without it a promise
 * @returns {Promise<User[]>|undefined} the users, if no callback is given
 */
function findExact(field, value, callback) {
  assert(/^[A-Za-z]+$/.test(field), "field name from code expected");
  function _findExact(cb) {
    if (typeof value !== "string") {
      const error = new Error(field + " must be a text");
      error.status = BAD_REQUEST;
      return cb(error);
    }
    // the value may be a secret (API key) or personal data (mail address)
    const params = [value];
    params.hideInLog = true;
    pgMap.find({ table: "usert", create: create }, { sql: "where data->>'" + field + "' = $1", params: params }, cb);
  }
  if (callback) return _findExact(callback);
  return new Promise((resolve, reject) => _findExact((err, result) => err ? reject(err) : resolve(result)));
}

// fields the user list search looks in: OSM name, blog author name,
// Mattermost name (feedback often names someone by that one)
const SEARCH_FIELDS = ["OSMUser", "mdWeeklyAuthor", "SlackUser"];
const SEARCH_MAX_LENGTH = 100;

function matchesSearchText(user, text) {
  return SEARCH_FIELDS.some(field => typeof user[field] === "string" && user[field].toLowerCase().includes(text));
}

/**
 * Finds users like find() and keeps only those whose OSM name, blog author
 * name or Mattermost name contains the search text, ignoring case. The
 * text is compared as plain text, never read as an operator (see #1188).
 * An empty or missing text keeps all users.
 * @param {object} query filter passed to find() (from code, not the request)
 * @param {object} sort sort order passed to find()
 * @param {string} [text] search text from the request; anything but a
 *   string, or more than 100 characters, is rejected with status 400
 * @param {Function} callback (err, users)
 */
function search(query, sort, text, callback) {
  if (typeof text !== "undefined" && (typeof text !== "string" || text.length > SEARCH_MAX_LENGTH)) {
    const error = new Error("Search text must be a text of at most " + SEARCH_MAX_LENGTH + " characters");
    error.status = BAD_REQUEST;
    return callback(error);
  }
  const needle = (text ?? "").trim().toLowerCase();
  find(query, sort, function (err, users) {
    if (err) return callback(err);
    if (needle === "") return callback(null, users);
    return callback(null, users.filter(user => matchesSearchText(user, needle)));
  });
}

function findById(id, callback) {
  function _findById(id, callback) {
    debug("findById %s", id);
    pgMap.findById(id, { table: "usert", create: create }, callback);
  }
  if (callback) return _findById(id, callback);
  return new Promise(function(resolve, reject) {
    _findById(id, function(err, result) {
      if (err) return reject(err);
      return resolve(result);
    });
  });
}


function findOne(obj1, obj2, callback) {
  if (typeof obj2 === "function") {
    callback = obj2;
    obj2 = null;
  }
  function _findOne(obj1, obj2, callback) {
    debug("findOne");
    pgMap.findOne({ table: "usert", create: create }, obj1, obj2, callback);
  }
  if (callback) {
    return _findOne(obj1, obj2, callback);
  }
  return new Promise((resolve, reject) => {
    _findOne(obj1, obj2, (err, result) => err ? reject(err) : resolve(result));
  });
}


const pgObject = {};
pgObject.createString = "CREATE TABLE usert (  id bigserial NOT NULL,  data json,  \
                  CONSTRAINT user_pkey PRIMARY KEY (id) ) WITH (  OIDS=FALSE);";
pgObject.indexDefinition = {
  user_id_idx: "CREATE INDEX user_id_idx ON usert USING btree (((data ->> 'OSMUser'::text)))",
  user_id2_idx: "CREATE INDEX user_id2_idx ON usert USING btree (id)"


};
pgObject.viewDefinition = {};
pgObject.table = "usert";
const pg = pgObject;



























const defaultOption = {};








// this functions returns (and caches) the new users
// Users that have done their first edit in the last month

let _newUsers = null;
const interval = config.getValue("WelcomeInterval", { mustExist: true });
const welcomeRefresh = config.getValue("WelcomeRefreshInSeconds", { mustExist: true });


// Without changes_user_timestamp_idx the fast query is much slower than the
// old one (minutes instead of seconds), so it is only used once the index
// exists (import/createdb.js --updateIndex). Checked until it is found.
let _newUsersIndexReady = false;
let _newUsersIndexWarned = false;

/**
 * Forgets the result of the index check of getNewUsers. For tests only.
 */
export function resetNewUsersIndexCheck() {
  _newUsersIndexReady = false;
  _newUsersIndexWarned = false;
}

function checkNewUsersIndex(callback) {
  if (_newUsersIndexReady) return callback(null, true);
  pgMap.analyseIndexes(logModule.pg, function(err, result) {
    if (err) return callback(err);
    _newUsersIndexReady = !!result.foundOK.changes_user_timestamp_idx;
    if (!_newUsersIndexReady && !_newUsersIndexWarned) {
      _newUsersIndexWarned = true;
      config.logger.warn("Index changes_user_timestamp_idx is missing, the start page uses the slow query for new users. Run import/createdb.js --updateIndex");
    }
    return callback(null, _newUsersIndexReady);
  });
}

// Reads every change, takes seconds on a large changes table.
const newUsersSlowQuery = "select changes.data->>'user' as osmuser ,min(changes.data->>'timestamp') as first, usert.data->>'access' as access from changes inner join usert on changes.data->>'user' = usert.data->>'OSMUser' group by changes.data->>'user',usert.data->>'access' having ( min(changes.data->>'timestamp')  )::timestamp with time zone  > ($1)::timestamp with time zone - interval '" + interval + "'";

// Same result: only users with a change since the start of the interval,
// their first change read from changes_user_timestamp_idx. Timestamps are
// ISO strings (UTC), so comparing them as text is comparing the times.
const newUsersFastQuery = `
  with since as (select to_char((($1)::timestamp with time zone - interval '${interval}') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as ts),
  candidates as materialized (select distinct data->>'user' as osmuser from changes, since where data->>'timestamp' > since.ts)
  select candidates.osmuser, f.first, usert.data->>'access' as access
  from candidates
  cross join lateral (select min(c.data->>'timestamp') as first from changes c where c.data->>'user' = candidates.osmuser) f
  inner join usert on usert.data->>'OSMUser' = candidates.osmuser
  where (f.first)::timestamp with time zone > ($1)::timestamp with time zone - interval '${interval}'`;

/**
 * Users whose first change lies within `WelcomeInterval` (start page
 * "new users"), as rows {osmuser, first, access}. Cached for
 * `WelcomeRefreshInSeconds` (0 = no cache).
 * @param {Function} callback (err, rows)
 */
export function getNewUsers(callback) {
  debug("getNewUsers");
  if (welcomeRefresh > 0 && _newUsers) return callback(null, _newUsers);

  checkNewUsersIndex(function(err, fast) {
    if (err) return callback(err);
    pgMap.select(fast ? newUsersFastQuery : newUsersSlowQuery, [new Date().toISOString()], function(err, result) {
      if (err) return callback(err);
      if (result.indexOf("autocreate") >= 0) {
        result = result.splice(result.indexOf("autocreate"), result.indexOf("autocreate") + 1);
      }
      if (welcomeRefresh > 0) {
        _newUsers = result;
        setTimeout(function() {
          _newUsers = null;
        }, welcomeRefresh * 1000);
      }
      callback(null, result);
    });
  });
}

function migrateData(user) {
  // This function can be used to modify user because of data modell changes

  // migrate from lang to langArray
  if (!user.langArray) {
    user.langArray = [user.getMainLang(), user.getSecondLang(), user.getLang3(), user.getLang4()];
    delete user.mainLang;
    delete user.language;
    delete user.secondLang;
    delete user.lang3;
    delete user.lang4;
  }
}

// Creates an User object and stores it to database
// can use a prototype to initialise data
// Parameter: Prototype (optional)
//            callback
// Prototype is not allowed to have an id


// save stores the current object to database
User.prototype.save = pgMap.save; // Create Tables and Views





const userModule = {
  findOne: findOne,
  findById: findById,
  find: find,
  findExact: findExact,
  search: search,
  migrateData: migrateData,
  create: create,
  createNewUser: createNewUser,
  pg: pg,
  Class: User,
  getNewUsers: getNewUsers
};

export default userModule;
