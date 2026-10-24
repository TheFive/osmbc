import { strict as assert } from "assert";
import { eachOfSeries, series } from "async";
import { load as yamlLoad } from "js-yaml";
import { readFileSync } from "fs";
import { resolve } from "path";



import pgMap from "../model/pgMap.js";
import language from "..//model/language.js";
import configSchema from "../model/configSchema.js";
import util from "../util/util.js";
import sanitize from "sanitize-html";
import config from "../config.js";


import messageCenter from "../notification/messageCenter.js";
import { initialiseSlackReceiver } from "../notification/slackReceiver.js";


import _debug from "debug";
const debug = _debug("OSMBC:model:config");

const mediaFolderLocal = config.getValue("media folder", { mustExist: true }).local;

// other processes on the same database (e.g. the /beta instance) can change
// a config, so the in-memory map is compared with the database regularly
const refreshIntervalMs = 60 * 1000;



function freshupVotes(json) {
  if (json === null || typeof json === "undefined") return [];
  // configSchema reports it
  if (!Array.isArray(json)) return [];
  for (let i = 0; i < json.length; i++) {
    const item = json[i];
    if (!item) continue;
    if (item.icon && item.icon.substring(0, 3) === "fa-") item.iconClass = "fa-lg fa " + item.icon;
    if (item.icon && item.icon.substring(0, 10) === "glyphicon-") item.iconClass = "glyphicon " + item.icon;
  }
  return json;
}

function freshupEmoji(json, check) {
  if (json === null || typeof json === "undefined") json = {};
  if (typeof json !== "object" || Array.isArray(json)) {
    check.errors.push("Language flags must be a YAML map");
    return {};
  }
  const warning = check.warnings;
  const newEmoji = {};
  if (json.emoji) {
    for (const key in json.emoji) {
      let value = json.emoji[key];

      if (value.substring(0, mediaFolderLocal.length) === mediaFolderLocal) value = `<img src="${value}"></img>`;

      value = sanitize(value, {
        allowedTags: sanitize.defaults.allowedTags.concat(["img"])
      });
      newEmoji[key] = value;
    }
  } else warning.push("Missing Emoji Entry.");
  json.emoji = newEmoji;
  const newShortcut = {};
  if (json.shortcut) {
    for (const key in json.shortcut) {
      const value = json.shortcut[key];
      if (!(key in newEmoji)) {
        warning.push(`Shortcut ${key} is not an emojy, ignored`);
        continue;
      }
      if (typeof value === "string") {
        newShortcut[key] = value;
        continue;
      }
      warning.push(`Datatype for shortcut ${key} is not string, ignored`);
    }
  }
  json.shortcut = newShortcut;
  return json;
}

// js-yaml reports the position 0-based in err.mark
function yamlErrorText(err) {
  if (err.mark) return `Line ${err.mark.line + 1}, column ${err.mark.column + 1}: ${err.reason}`;
  return err.message;
}

// Parse and check the YAML of config <name>, without touching any object.
// errors block saving, warnings only inform (e.g. ignored keys).
// Only unreadable YAML (syntaxError) keeps OSMBC from using a stored
// config, so data that was saved before a check existed keeps working.
function parseConfig(name, yaml) {
  const check = { json: undefined, errors: [], warnings: [], syntaxError: false };
  let json;
  try {
    json = yamlLoad(yaml);
  } catch (err) {
    check.errors.push(yamlErrorText(err));
    check.syntaxError = true;
    return check;
  }
  configSchema.checkSchema(name, json, check);
  if (name === "votes") json = freshupVotes(json);
  if (name === "languageflags") json = freshupEmoji(json, check);
  check.json = checkAndRepair[name](json, check);
  return check;
}

class Config {
  constructor(proto) {
    debug("Config");
    debug("Prototype %s", JSON.stringify(proto));
    this.id = 0;
    for (const k in proto) {
      this[k] = proto[k];
    }
  }

  getJSON() {
    debug("Config.prototype.getJSON");
    // try to convert YAML if necessary
    if (this.json) {
      return this.json;
    }
    if (this.type === "yaml") {
      const check = parseConfig(this.name, this.yaml);
      if (check.syntaxError) {
        return { error: "YAML convert error for: " + this.name + " ", errorMessage: check.errors.join("\n") };
      }
      this.json = check.json;
      return this.json;
    }
  }

  // errors and warnings of the stored YAML, for the admin pages
  check() {
    if (this.type !== "yaml") return { errors: [], warnings: [] };
    return parseConfig(this.name, this.yaml);
  }

  getValue() {
    debug("Config.prototype.getValue");
    if (this.type === "text") return this.text;
    if (this.type === "yaml") return this.getJSON();
    return "Unknown Type";
  }

  // data: the changed values (yaml or text), optional version of the
  // edited state. Nothing is stored or logged if the new content has errors
  // (err.validationErrors) or the config was changed in between
  // (err.versionConflict).
  setAndSave(user, data, callback) {
    const self = this;
    function _configSetAndSave(user, data, callback) {
      debug("setAndSave");
      util.requireTypes([user, data, callback], ["object", "object", "function"]);

      if (typeof data.version !== "undefined" && parseInt(data.version) !== self.version) {
        const err = new Error("Config " + self.name + " was changed by someone else in the meantime");
        err.versionConflict = true;
        return callback(err);
      }

      const changes = {};
      for (const key of Object.keys(data)) {
        if (key === "version") continue;
        const value = data[key];
        // There is no Value for the key, so do nothing
        if (typeof (value) === "undefined") continue;

        // The Value to be set, is the same then in the object itself
        // so do nothing
        if (value === self[key]) continue;
        if (JSON.stringify(value) === JSON.stringify(self[key])) continue;
        if (typeof (self[key]) === "undefined" && value === "") continue;
        changes[key] = value;
      }

      const updated = create(Object.fromEntries(Object.entries(self)));
      Object.assign(updated, changes);
      delete updated.json;

      if (updated.type === "yaml") {
        const check = parseConfig(updated.name, updated.yaml);
        if (check.errors.length > 0) {
          const err = new Error(check.errors.join("\n"));
          err.validationErrors = check.errors;
          return callback(err);
        }
      }

      updated.save(function (err) {
        if (err) {
          if (err.message === "Version Number Differs") err.versionConflict = true;
          return callback(err);
        }
        const old = {};
        for (const key in changes) old[key] = self[key];
        delete self.json;
        Object.assign(self, updated);
        actualiseConfigMap(self);

        if (self.name === "slacknotification") {
          // Reinitialise Slack Receiver if something is changed on slack notification.
          initialiseSlackReceiver();
        }

        eachOfSeries(changes, function logChange(value, key, cb) {
          debug("Set Key %s to value >>%s<<", key, value);
          messageCenter.global.sendInfo({ oid: self.id, user: user.OSMUser, table: "config", property: key, from: old[key], to: value }, cb);
        }, function setAndSaveFinalCB(err) {
          debug("setAndSaveFinalCB");
          callback(err);
        });
      });
    }
    if (callback) {
      return _configSetAndSave(user, data, callback);
    }
    return new Promise((resolve, reject) => {
      _configSetAndSave(user, data, (err) => { (err) ? reject(err) : resolve(); });
    });
  }

  // save stores the current object to database
  save(callback) {
    debug("Config.prototype.save");
    delete this.json;
    this._internalSave(function didit(err, result) {
      if (err) return callback(err);
      actualiseConfigMap(result);
      return callback(null, result);
    });
  }

  getTable() {
    return "config";
  }
}

function create (proto) {
  debug("create");
  return new Config(proto);
}

function createNewConfig (proto, callback) {
  debug("createNewConfig");
  assert(typeof (proto) === "object");
  assert(proto.type);
  assert(configMap);

  if (proto) assert(typeof proto.id === "undefined");
  const config = create(proto);
  if (typeof (configMap[config.name]) !== "undefined") {
    // Configuration already exists
    return callback(new Error("Config >" + config.name + "< already exists."));
  }
  actualiseConfigMap(config);
  find({ name: config.name }, function (err, result) {
    if (err) return callback(err);
    if (result && result.length > 0) {
      return callback(new Error("Config >" + config.name + "< already exists."));
    }
    assert(config.type);
    config.save(callback);
  });
}



Config.prototype.remove = pgMap.remove;



function find(obj, ord, callback) {
  debug("find");
  pgMap.find({ table: "config", create: create }, obj, ord, callback);
}

function findOne(obj1, obj2, callback) {
  debug("findOne");
  pgMap.findOne({ table: "config", create: create }, obj1, obj2, callback);
}




function readDefaultData(text) {
  debug("readDefaultData");
  const data = {};
  try {
    data.yaml = readFileSync(resolve(config.getDirName(), "data", text + ".yaml"), "UTF8");
    data.type = "yaml";
    data.name = text;
    return data;
  } catch (err) {
    // File not found, return nothing
    // try txt next
  }
  try {
    data.text = readFileSync(resolve(config.getDirName(), "data", text + ".txt"), "UTF8");
    data.type = "text";
    data.name = text;
    return data;
  } catch (err) {
    // File not found, return nothing
    // try txt next
  }
  return data;
}



function defaultConfigObject(text, callback) {
  debug("defaultConfigObject");
  const data = readDefaultData(text);
  assert(data.type);
  createNewConfig(data, callback);
}


function getConfigObject(text, callback) {
  debug("getConfigObject %s", text);
  findOne({ name: text }, function _doGetConfigObject(err, result) {
    debug("_doGetConfigObject %s", text);
    if (err) return callback(err);
    if (result) assert(result.type);
    return callback(null, result);
  });
}

function actualiseConfigMap(obj) {
  assert(obj);
  assert(configMap);
  configMap[obj.name] = obj;
}




const pgObject = {};
pgObject.createString = "CREATE TABLE config (  id bigserial NOT NULL,  data json,  \
                  CONSTRAINT config_pkey PRIMARY KEY (id) ) WITH (  OIDS=FALSE);";
pgObject.indexDefinition = {};
pgObject.viewDefinition = {};
pgObject.table = "config";


// Every function gets the parsed YAML and the check object
// ({ errors, warnings }) and returns the JSON to use.
const checkAndRepair = {
  formulation_tipEN: function () {},
  formulation_tipDE: function () {},
  firstdraftprompt: function () {},
  calendartranslation: function (ct) {
    if (!ct) ct = {};
    if (!ct.town) ct.town = {};
    if (!ct.title) ct.title = {};
    if (!ct.date) ct.date = {};
    if (!ct.country) ct.country = {};
    if (!ct.footer) ct.footer = {};
    return ct;
  },
  categorydescription: function(cd) {
    if (!cd) cd = {};
    return cd;
  },
  languageflags: function(lf) {
    if (!lf) lf = {};
    return lf;
  },
  automatictranslatetext: function(lf) {
    if (!lf) lf = {};
    return lf;
  },
  calendarflags: function(cf) {
    if (!cf) cf = {};
    return cf;
  },
  helpmenu: function(cf) {
    if (!cf) cf = {};
    return cf;
  },
  ignoreforsearch: function(cf) {
    if (!cf) cf = [];
    return cf;
  },
  slacknotification: function(cf) {
    if (!cf) cf = {};
    return cf;
  },
  licenses: function(l) {
    if (!l) l = {};
    if (!l.CC0) l.CC0 = "";
    return l;
  },

  categorytranslation: function(ct) {
    if (!ct) ct = [];
    return ct;
  },
  editorstrings: function (es) {
    if (!es) es = {};
    return es;
  },
  votes: function (v) {
    if (!v) v = [];
    return v;
  },
  eventsfilter: function (v) {
    if (!v) v = {};
    return v;
  },
  newArticles: function(v) {
    if (!v) v = {};
    for (const k in v) {
      if (!v[k]) continue;
      for (const k2 in v[k]) {
        // configSchema warns about them
        if (["collection", "title", "categoryEN"].indexOf(k2) >= 0) continue;
        delete v[k][k2];
      }
    }
    return v;
  }
};








Config.prototype._internalSave = pgMap.save;




function initConfigElement(name, callback) {
  debug("initConfigElement %s", name);
  assert(configMap);
  if (configMap[name]) return callback(null, configMap[name]);
  getConfigObject(name, function _doInitConfigElement(err, result) {
    debug("_doInitConfigElement");
    if (err) return callback(err);
    if (!result) {
      return defaultConfigObject(name, callback);
    }
    actualiseConfigMap(result);
    return callback(null, result);
  });
}


let configMap = null;
let refreshTimer = null;

function initialiseConfigMap() { configMap = null; }

// take over configs another process has saved since we loaded them
function refreshFromDatabase(callback) {
  debug("refreshFromDatabase");
  const map = configMap;
  if (!map) return callback();
  find({}, null, function (err, result) {
    if (err) return callback(err);
    if (map !== configMap) return callback();
    for (const c of result) {
      const current = map[c.name];
      if (!current) continue;
      // versions only increase, so an answer older than a local save
      // never overwrites it
      if (!(c.version > current.version)) continue;
      debug("config %s changed in database", c.name);
      actualiseConfigMap(c);
      if (c.name === "slacknotification") initialiseSlackReceiver();
    }
    return callback();
  });
}

function startRefresh() {
  if (refreshTimer || config.env === "test") return;
  refreshTimer = setInterval(function () {
    refreshFromDatabase(function (err) {
      if (err) debug("refreshFromDatabase failed: %s", err.message);
    });
  }, refreshIntervalMs);
  refreshTimer.unref();
}

function initialise(callback) {
  function _initialise(callback) {
    debug("initialise");
    assert(callback);
    if (configMap) return callback();
    // no prototype, so names like __proto__ or constructor from a
    // request never resolve to inherited Object properties
    configMap = Object.create(null);
    series([
      initConfigElement.bind(null, "formulation_tipEN"),
      initConfigElement.bind(null, "formulation_tipDE"),
      initConfigElement.bind(null, "calendartranslation"),
      initConfigElement.bind(null, "categorydescription"),
      initConfigElement.bind(null, "languageflags"),
      initConfigElement.bind(null, "calendarflags"),
      initConfigElement.bind(null, "helpmenu"),
      initConfigElement.bind(null, "slacknotification"),
      initConfigElement.bind(null, "licenses"),
      initConfigElement.bind(null, "categorytranslation"),
      initConfigElement.bind(null, "editorstrings"),
      initConfigElement.bind(null, "automatictranslatetext"),
      initConfigElement.bind(null, "votes"),
      initConfigElement.bind(null, "eventsfilter"),
      initConfigElement.bind(null, "ignoreforsearch"),
      initConfigElement.bind(null, "newArticles"),
      initConfigElement.bind(null, "firstdraftprompt")
    ],
    function final(err) {
      debug("finalFunction initialise");
      if (!err) startRefresh();
      return callback(err);
    });
  }
  if (callback) {
    return _initialise(callback);
  }
  return new Promise((resolve, reject) => {
    _initialise((err, result) => err ? reject(err) : resolve(result));
  });
}


function getConfig(text) {
  debug("exports.getConfig");
  assert(configMap);

  return configMap[text].getValue();
}

function getConfigObjectExported(text, callback) {
  function _getConfigObject(text, callback) {
    debug("exports.getConfigObject");
    let config = null;
    assert(configMap);
    if (configMap[text]) {
      config = configMap[text];
    } else {
      for (const key in configMap) {
        const c = configMap[key];
        if (c.id === text) {
          config = c;
          break;
        }
      }
    }
    assert(config);
    if (callback) return callback(null, config);
    return config;
  }
  if (callback) {
    return _getConfigObject(text, callback);
  }
  return new Promise((resolve, reject) => {
    _getConfigObject(text, (err, result) => (err) ? reject(err) : resolve(result));
  });
};




// title, description and check result of every config, for the admin page
function getOverview() {
  assert(configMap);
  const result = {};
  for (const name of Object.keys(configMap)) {
    const schema = configSchema.getSchema(name) || {};
    const check = configMap[name].check();
    result[name] = {
      title: schema.title || name,
      description: schema.description,
      errors: check.errors.length,
      warnings: check.warnings.length
    };
  }
  return result;
}

function getPlaceholder() {
  const phEN = getConfig("formulation_tipEN");
  const phDE = getConfig("formulation_tipDE");
  const cat = getConfig("categorydescription");
  const result = { markdown: { EN: phEN, DE: phDE }, categories: cat };
  for (const lang in language.getLanguages()) {
    if (lang === "DE") continue;
    if (lang === "EN") continue;
    result.markdown[lang] = phEN;
  }
  return result;
}

const configModule = {
  pg: pgObject,
  initialiseConfigMap: initialiseConfigMap,
  getConfig: getConfig,
  getConfigObject: getConfigObjectExported,
  initialise: initialise,
  refreshFromDatabase: refreshFromDatabase,
  getOverview: getOverview,
  getPlaceholder: getPlaceholder,
  Class: Config

};

export default configModule;
