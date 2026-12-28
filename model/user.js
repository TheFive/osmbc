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
import language from "./language.js";
import { getAvatar, setAvatar, loadAvatars, avatarTest } from "./avatar.js";
import { checkTexts, checkTextLists } from "./fieldTypes.js";
import { addKnownUserName } from "./mentions.js";
import { CONFLICT, UNAUTHORIZED, FORBIDDEN, BAD_REQUEST, NOT_FOUND } from "http-status-codes";
import _debug from "debug";
const debug = _debug("OSMBC:model:user");

// profile fields that hold a text or a list of texts
const TEXT_FIELDS = new Set(["OSMUser", "email", "SlackUser", "mdWeeklyAuthor", "color", "language", "mailAllComment", "notifyNewCollection",
  "notifyCollectionChange", "notifyGuestTextChange", "notifyVia", "mailCommentGeneral", "access", "publicProfile", "publicHtml"]);
const LIST_FIELDS = ["mailComment", "mailBlogLanguageStatusChange", "translationServices", "translationServicesMany"];

const accessLevels = ["full", "guest", "denied"];

// The views with display options (views/mixins.pug, userConfigOption)
const optionViews = ["inbox", "overview", "full", "review", "tbc"];

// the languages of a saved set; very old sets were a plain array
function setLanguages(set) {
  if (Array.isArray(set)) return set.filter((l) => l);
  if (set && Array.isArray(set.languages)) return set.languages.filter((l) => l);
  return [];
}

function badRequest(text) {
  return Object.assign(new Error(text), { status: BAD_REQUEST });
}

function notFound(setName) {
  return Object.assign(new Error("Language set >" + setName + "< not found"), { status: NOT_FOUND });
}

// The main language (profile field) becomes part of field names. An old
// value that is no longer configured does not block saving other fields.
function checkMainLanguageChange(self, data) {
  if (!data.language || data.language === self.language) return null;
  return language.checkLanguage(data.language);
}

// Without the OSM user id the login goes by the name, and a name given up
// on OSM can be taken by someone else, who would get the full access.
function missingOsmId(user) {
  return badRequest("Full access needs the OpenStreetMap user id of >" + user.OSMUser + "<: the user has to log in to OSMBC again first");
}

// Only full users may change the access of a user (guests saved their own
// profile with access=full and became full users), and only to a known
// level. The temporary guest switch (startGuestMode) does not come here.
function checkAccessChange(user, self, data) {
  if (typeof data.access === "undefined" || data.access === self.access) return null;
  if (!accessLevels.includes(data.access)) {
    return Object.assign(new Error("Unknown access >" + data.access + "<"), { status: BAD_REQUEST });
  }
  if (user.access !== "full") {
    return Object.assign(new Error("Only full users can change the access of a user"), { status: FORBIDDEN });
  }
  if (data.access === "full" && !self.hasOsmId()) return missingOsmId(self);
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
    assert(typeof (callback) === "function");
    if (typeof validationCode !== "string") return callback(badRequest("The validation code must be a text"));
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
    const typeError = checkTexts(data, (field) => TEXT_FIELDS.has(field)) || checkTextLists(data, LIST_FIELDS);
    if (typeError) return callback(typeError);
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
    const languageError = checkMainLanguageChange(self, data);
    if (languageError) return callback(languageError);


    // check and react on Mail Change
    if (data.email && data.email.trim() !== "" && data.email !== self.email) {
      const err = Error("The email address can only be changed by its user, after logging in.");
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
      const err = Error("The public profile can only be changed by its user");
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
      }
    ], function finalFunction(err) {
      if (err) return callback(err);
      eachOfSeries(data, function setAndSaveEachOf(value, key, cbEachOf) {
        // There is no Value for the key, so do nothing
        if (typeof (value) === "undefined") return cbEachOf();

        // The Value to be set, is the same then in the object itself
        // so do nothing
        if (value === self[key]) return cbEachOf();
        if (util.sameJson(value, self[key])) return cbEachOf();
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
        // access set by someone else ends the guest mode, also "guest" for a
        // user already shown as guest: no way back to full by themselves
        if (user.OSMUser !== self.OSMUser && typeof data.access !== "undefined") delete self.temporaryGuest;
        self.save(function (err) {
          // Inform Mail Receiver Module, that there could be a change
          if (err) return callback(err);
          // tell mail receiver to update the information about the users
          _updateUser(self);
          addKnownUserName(self.OSMUser);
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

  /**
   * Whether OSMBC knows the OSM user id (stored at a login, see
   * loginByOsmProfile). Needed for full access.
   * @returns {boolean} true if the id is stored
   */
  hasOsmId() {
    return Boolean(this.osmUserId);
  }

  /**
   * A full user looks at OSMBC as a guest for a while. Logged like every
   * change of the access.
   * @param {function(Error=)} callback 403 if the user is not full, 400
   *   without OSM id (there would be no way back)
   */
  startGuestMode(callback) {
    debug("User.prototype.startGuestMode");
    if (this.access !== "full") return callback(Object.assign(new Error("Only full users can switch to guest mode"), { status: FORBIDDEN }));
    if (!this.hasOsmId()) return callback(missingOsmId(this));
    this.temporaryGuest = true;
    this._switchOwnAccess("guest", callback);
  }

  /**
   * Back from the guest mode to full access.
   * @param {function(Error=)} callback 403 if the user is not in guest
   *   mode (an editor may have ended it), 400 without OSM id
   */
  endGuestMode(callback) {
    debug("User.prototype.endGuestMode");
    const inGuestMode = this.access === "guest" && Object.hasOwn(this, "temporaryGuest") && this.temporaryGuest === true;
    if (!inGuestMode) return callback(Object.assign(new Error("You are not in guest mode"), { status: FORBIDDEN }));
    if (!this.hasOsmId()) return callback(missingOsmId(this));
    delete this.temporaryGuest;
    this._switchOwnAccess("full", callback);
  }

  /**
   * Stores and logs the user's own switch between full and guest.
   * @param {string} access new access level
   * @param {function(Error=)} callback called when saved and logged
   */
  _switchOwnAccess(access, callback) {
    const change = { oid: this.id, user: this.OSMUser, table: "usert", property: "access", from: this.access, to: access, timestamp: new Date() };
    this.access = access;
    this.save(function (err) {
      if (err) return callback(err);
      messageCenter.global.sendInfo(change, callback);
    });
  }

  hasLoggedIn() {
    debug("User.prototype.hasLoggedIn");
    if (this.lastAccess) return true;
    return false;
  }

  /**
   * The translation services and the language list the user works with.
   * A language set is only a saved copy of these (see applyLanguageSet).
   * @returns {{languages: string[], translationServices: string[]|undefined, translationServicesMany: string[]|undefined}} the config
   */
  getLanguageConfig() {
    debug("User.prototype.getLanguageConfig");
    return {
      languages: this._languageList(),
      translationServices: this.translationServices,
      translationServicesMany: this.translationServicesMany
    };
  }

  /**
   * The displayed languages in the order of the language menus. A guest
   * has one language, see _guestLanguage.
   * @returns {string[]} language ids, never empty
   */
  getLanguages() {
    debug("User.prototype.getLanguages");
    return this._languageList();
  }

  /**
   * Names of the user's saved language sets.
   * @returns {string[]} set names
   */
  getLanguageSets() {
    debug("User.prototype.getLanguageSets");
    return Object.keys(this.languageSets ?? {});
  }

  /**
   * The saved set whose languages are the user's current list, or null.
   * A set is not a state of its own: it counts as active as long as the
   * list has not been changed after applying it.
   * @returns {string|null} set name
   */
  getActiveLanguageSet() {
    const current = this._languageList().join(",");
    for (const name of this.getLanguageSets()) {
      if (setLanguages(this.languageSets[name]).join(",") === current) return name;
    }
    return null;
  }

  /**
   * Saves the current languages and translation services under a name
   * (overwrites a set of that name). Refuses an empty name (400).
   * @param {string} setName name of the set
   * @param {function} callback called with (err)
   */
  saveLanguageSet(setName, callback) {
    debug("User.prototype.saveLanguageSet");
    const name = (typeof setName === "string") ? setName.trim() : "";
    if (name === "") return callback(badRequest("A language set needs a name"));
    if (!this.languageSets) this.languageSets = {};
    this.languageSets[name] = {
      languages: this._languageList(),
      translationServices: this.translationServices,
      translationServicesMany: this.translationServicesMany
    };
    this.save(callback);
  }

  /**
   * Makes a saved set the user's language list (and translation services):
   * columns, review state and inbox follow it. Unknown set
   * 404, a set without a known language 400.
   * @param {string} setName name of the set
   * @param {function} callback called with (err)
   */
  applyLanguageSet(setName, callback) {
    debug("User.prototype.applyLanguageSet");
    const set = this._languageSet(setName);
    if (!set) return callback(notFound(setName));
    const languages = setLanguages(set).filter((l) => !language.checkLanguage(l));
    if (languages.length === 0) return callback(badRequest("Language set >" + setName + "< has no language"));
    this.langArray = languages;
    if (Array.isArray(set.translationServices)) this.translationServices = set.translationServices.slice();
    if (Array.isArray(set.translationServicesMany)) this.translationServicesMany = set.translationServicesMany.slice();
    this.save(callback);
  }

  /**
   * The fixed language set "All active languages", for editors who look
   * over the whole issue: adds every given language to the user's list.
   * The own languages keep their order, so first and second language stay;
   * the others follow in the given order. Translation services stay.
   * Refuses a list without a known language (400).
   * @param {string[]} activeLanguages the active languages (navbarBlogs.getActiveLanguages)
   * @param {function} callback called with (err)
   */
  applyAllActiveLanguages(activeLanguages, callback) {
    debug("User.prototype.applyAllActiveLanguages");
    const known = (Array.isArray(activeLanguages) ? activeLanguages : []).filter((l) => !language.checkLanguage(l));
    if (known.length === 0) return callback(badRequest("No language is active in the open issues"));
    const own = this._languageList();
    this.langArray = own.concat(known.filter((l) => !own.includes(l)));
    this.save(callback);
  }

  /**
   * Whether the user's list holds all given languages (marks "All active
   * languages" in the menu).
   * @param {string[]} languages language ids
   * @returns {boolean} true if none is missing, false without any language
   */
  hasAllLanguages(languages) {
    if (!languages || languages.length === 0) return false;
    const own = this._languageList();
    return languages.every((l) => own.includes(l));
  }

  /**
   * Deletes a saved set; the current languages stay. Unknown set 404.
   * @param {string} setName name of the set
   * @param {function} callback called with (err)
   */
  deleteLanguageSet(setName, callback) {
    debug("User.prototype.deleteLanguageSet");
    if (!this._languageSet(setName)) return callback(notFound(setName));
    delete this.languageSets[setName];
    this.save(callback);
  }

  /**
   * @param {string} setName name of a saved set
   * @returns {object|null} the set as stored, null if there is none
   * @private
   */
  _languageSet(setName) {
    if (typeof setName !== "string" || !this.languageSets) return null;
    if (!Object.hasOwn(this.languageSets, setName)) return null;
    return this.languageSets[setName];
  }

  /**
   * The one source for "which languages does this user see": the list of
   * the language menus; a user who never chose one sees the main language
   * only.
   * @returns {string[]} language ids, never empty
   * @private
   */
  _languageList() {
    if (this.access === "guest") return [this._guestLanguage()];
    const list = this._storedLanguageList();
    return (list.length > 0) ? list : [this.getMainLanguage() ?? "EN"];
  }

  /**
   * The stored list (langArray) without gaps and doubles.
   * @returns {string[]} language ids, may be empty
   * @private
   */
  _storedLanguageList() {
    return Array.isArray(this.langArray) ? [...new Set(this.langArray.filter((l) => l))] : [];
  }

  /**
   * Guests write in one language on every device: the main language. What
   * was chosen in the menus before (guests had them once) only counts
   * without a main language.
   * @returns {string} language id
   * @private
   */
  _guestLanguage() {
    return this.getMainLanguage() ?? (this.mobileLang || this._storedLanguageList()[0] || "EN");
  }

  /**
   * The main language of the profile (field "language"): used for personal
   * settings like date formats and always offered in the language menus.
   * It need not be one of the displayed languages (getLanguages).
   * @returns {string|null} language id, null if none is set
   */
  getMainLanguage() {
    return this.language || null;
  }

  /**
   * The first displayed language (left column). Not the main language of
   * the profile, see getMainLanguage.
   * @returns {string} language id
   */
  getFirstLang() {
    return this._languageList()[0];
  }

  /**
   * The second displayed language, or null.
   * @returns {string|null} language id
   */
  getSecondLang() {
    return this._languageList()[1] ?? null;
  }

  /**
   * Displayed language number `i` (0 = first), undefined past the end.
   * @param {number} i position in the list
   * @returns {string|undefined} language id
   */
  getLang(i) {
    return this._languageList()[i];
  }

  /**
   * The one language a user works in on a phone. Kept apart from the
   * displayed languages, so switching it does not change them and vice
   * versa. Without a choice, and for guests, the first language.
   * @returns {string} language id
   */
  getMobileLang() {
    if (this.access !== "guest" && this.mobileLang) return this.mobileLang;
    return this.getFirstLang();
  }

  /**
   * The languages a page works in: menu bar counters, review and edit
   * lists, article texts, blog columns. On a phone the phone language only,
   * else the first and, if there is one, the second displayed language.
   * @param {boolean} mobileView page for a phone (req.mobileView)
   * @returns {string[]} one or two language ids
   */
  getWorkingLanguages(mobileView) {
    if (mobileView) return [this.getMobileLang()];
    return this._languageList().slice(0, 2);
  }

  /**
   * The languages the menus offer: the active ones and always the main
   * language, so an editor can start a language nobody writes in yet.
   * @param {string[]} activeLanguages languages used in the open issues
   * @returns {string[]} language ids in the order of the configuration
   */
  getSelectableLanguages(activeLanguages) {
    const main = this.getMainLanguage();
    return language.getLid().filter((l) => l === main || activeLanguages.includes(l));
  }

  /**
   * Shows a language at a position of the menus (0 = first). A language
   * that is already displayed changes places with the one there. Refuses
   * an unknown language and a position beyond the end of the list (400).
   * @param {number} position 0 to the number of displayed languages
   * @param {string} lang language id
   * @param {function} callback called with (err)
   */
  setLanguageAt(position, lang, callback) {
    debug("User.prototype.setLanguageAt");
    const languageError = language.checkLanguage(lang);
    if (languageError) return callback(languageError);
    const list = this._languageList();
    if (!Number.isInteger(position) || position < 0 || position > list.length) {
      return callback(badRequest("Unknown position in the language list"));
    }
    const oldPosition = list.indexOf(lang);
    if (oldPosition < 0) {
      list[position] = lang;
    } else if (position < list.length) {
      list[oldPosition] = list[position];
      list[position] = lang;
    }
    this.langArray = list;
    this.save(callback);
  }

  /**
   * Removes the language at a position of the menus, the next ones move
   * up. Refuses a position without a language (400).
   * @param {number} position 0 = first displayed language
   * @param {function} callback called with (err)
   */
  removeLanguageAt(position, callback) {
    debug("User.prototype.removeLanguageAt");
    const list = this._languageList();
    if (!Number.isInteger(position) || position < 0 || position >= list.length) {
      return callback(badRequest("Unknown position in the language list"));
    }
    list.splice(position, 1);
    this.langArray = list;
    this.save(callback);
  }

  /**
   * Chooses the phone language; the displayed languages stay. Refuses an
   * unknown language (400).
   * @param {string} lang language id
   * @param {function} callback called with (err)
   */
  setMobileLang(lang, callback) {
    debug("User.prototype.setMobileLang");
    const languageError = language.checkLanguage(lang);
    if (languageError) return callback(languageError);
    this.mobileLang = lang;
    this.save(callback);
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

  /**
   * Stores a display option of this user, e.g. "show numbers" in the full
   * view. Does not save the user.
   * @param {string} view one of the views that have options
   * @param {string} option name of the option
   * @param {string} value "true" or "false"
   * @throws {Error} with status 400 for an unknown view, an invalid option
   *   name or a value that is no text
   */
  setOption(view, option, value) {
    debug("User.prototype.setOption");
    if (!optionViews.includes(view)) throw badRequest("Unknown view for a user option");
    if (typeof option !== "string" || option in Object.prototype) throw badRequest("Invalid name of a user option");
    if (typeof value !== "string") throw badRequest("The value of a user option must be a text");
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
        addKnownUserName(result.OSMUser);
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

User.prototype.getAvatar = getAvatar;
export { getAvatar, avatarTest };

// Stores what OSM sent at login in the user record: OSM user id, current
// OSM name and picture. Technical fields like lastAccess: no history, no
// notification, no version change. A failed save is logged, the login goes on.
function updateLogin(user, profile, callback) {
  setAvatar(user.OSMUser, profile.avatarUrl);
  const id = String(profile.id);
  const avatarUrl = profile.avatarUrl || undefined;
  if (user.osmUserId === id && user.osmDisplayName === profile.displayName && user.avatarUrl === avatarUrl) {
    return callback(null, user.OSMUser);
  }
  user.osmUserId = id;
  user.osmDisplayName = profile.displayName;
  if (avatarUrl) user.avatarUrl = avatarUrl;
  else delete user.avatarUrl;
  user.save({ noVersionIncrease: true, onlyIfVersionEqual: true }, function (err) {
    if (err) config.logger.error("Login: OSM data of " + user.OSMUser + " not stored: " + err.message);
    return callback(null, user.OSMUser);
  });
}

function createGuestForLogin(profile, callback) {
  const proto = {
    OSMUser: profile.displayName,
    access: "guest",
    mdWeeklyAuthor: "anonymous",
    osmUserId: String(profile.id),
    osmDisplayName: profile.displayName
  };
  if (profile.avatarUrl) proto.avatarUrl = profile.avatarUrl;
  createNewUser(proto, function (err, user) {
    if (err) return callback(err);
    setAvatar(user.OSMUser, user.avatarUrl);
    return callback(null, user.OSMUser);
  });
}

/**
 * Finds the OSMBC user for an OpenStreetMap login, by the numeric OSM user
 * id first (so a user renamed on OSM keeps the OSMBC account and its
 * history), else by the name. A name whose OSMBC user belongs to another
 * OSM account (the name was given up and taken by someone else) is
 * refused. Stores id, current OSM name and picture in the user record;
 * creates a guest if allowed (`createGuestUsersAutomatic`).
 * @param {{displayName: string, id: string, avatarUrl: (string|null)}} profile from /api/0.6/user/details
 * @param {Function} callback (err, osmbcName, reason): osmbcName false and a
 *   reason when the login is refused; the name of a user not yet in OSMBC
 *   when no guest is created (the session check decides then)
 */
function loginByOsmProfile(profile, callback) {
  if (!profile || !profile.displayName || !profile.id) return callback(null, false, "OpenStreetMap sent no user");
  const id = String(profile.id);
  findExact("osmUserId", id, function (err, byId) {
    if (err) return callback(err);
    if (byId.length > 1) return callback(null, false, "OSM user id " + id + " belongs to more than one OSMBC user");
    if (byId.length === 1) return updateLogin(byId[0], profile, callback);
    findExact("OSMUser", profile.displayName, function (err, byName) {
      if (err) return callback(err);
      if (byName.length === 1) {
        if (byName[0].osmUserId && byName[0].osmUserId !== id) {
          return callback(null, false, "OSMBC user " + profile.displayName + " belongs to another OpenStreetMap account");
        }
        return updateLogin(byName[0], profile, callback);
      }
      if (byName.length === 0 && config.getValue("createGuestUsersAutomatic")) return createGuestForLogin(profile, callback);
      return callback(null, profile.displayName);
    });
  });
}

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
pgObject.createString = "CREATE TABLE usert (  id bigserial NOT NULL,  data jsonb,  \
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
  create: create,
  createNewUser: createNewUser,
  pg: pg,
  Class: User,
  getNewUsers: getNewUsers,
  loginByOsmProfile: loginByOsmProfile,
  loadAvatars: loadAvatars
};

export default userModule;
