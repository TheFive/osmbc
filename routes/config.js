

import _debug from "debug";
import { strict as assert } from "assert";
import async from "async";
import { readFileSync } from "fs";
import { resolve } from "path";
import { load as yamlLoad, dump as yamlDump } from "js-yaml";


import express from "express";
import { CONFLICT, FORBIDDEN, UNPROCESSABLE_ENTITY } from "http-status-codes";
import auth from "../routes/auth.js";
import layoutRouter from "../routes/layout.js";



import config from "../config.js";

import configModule from "../model/config.js";
import configSchema from "../model/configSchema.js";
import logModule from "../model/logModule.js";
import firstDraft from "../model/firstDraft.js";
const debug = _debug("OSMBC:routes:config");
const router     = express.Router();


const htmlroot = config.htmlRoot();

// kinds the form editor (public/javascripts/configEditor.js) can handle
const formKinds = ["list", "map", "langMap", "langList", "langText", "keyValue", "stringList"];

// JSON for a <script type="application/json"> block, "<" escaped so a
// value can not close the script element
function scriptJSON(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function readDefault(name, type) {
  try {
    return readFileSync(resolve(config.getDirName(), "data", name + (type === "yaml" ? ".yaml" : ".txt")), "UTF8");
  } catch (err) {
    return null;
  }
}

// data for the form editor, null if the config has no form or the YAML
// can not be read
function formEditorData(name, yaml, formData) {
  const schema = configSchema.getSchema(name);
  if (!schema || !formKinds.includes(schema.kind)) return null;
  let data = formData;
  if (typeof data === "undefined") {
    try {
      data = yamlLoad(yaml);
    } catch (err) {
      return { schema, unavailable: true };
    }
  }
  return { schema, data, languages: configSchema.knownLanguages() };
}



// edit (optional): a rejected save, { input, formData, version, errors, status },
// so the page shows the user's input again instead of the stored state
function renderConfig(req, res, next, edit) {
  debug("renderConfig");
  const name = req.params.name;
  assert(name);
  const params = {};
  let config;
  let changes;
  async.series([
    function findConfigByName(cb) {
      debug("findAndCreateConfig");
      configModule.getConfigObject(name, function(err, result) {
        if (err) return cb(err);
        config = result;
        if (!config) return cb(new Error("Config >" + name + "< not found"));
        // JSON is not initially saved, so create it by getting it.
        config.getJSON();
        return cb();
      });
    },
    function findAndLoadChanges(cb) {
      debug("findAndLoadChanges");
      logModule.find({ table: "config", oid: config.id }, { column: "timestamp", desc: true }, function findAndLoadChangesCB(err, result) {
        debug("findAndLoadChanges_CB");
        if (err) return cb(err);
        changes = result;
        cb();
      });
    }
  ],
  function finalRenderCB(err) {
    debug("finalRenderCB");
    if (err) return next(err);
    assert(res.rendervar);
    let jadeFile = "config";
    if (name === "helpmenu") jadeFile = name;
    if (name === "calendarflags") jadeFile = name;
    if (name === "categorydescription") jadeFile = name;
    if (name === "languageflags") jadeFile = "calendarflags";
    if (name === "calendartranslation") jadeFile = name;
    if (name === "editorstrings") jadeFile = name;
    if (name === "newArticles") jadeFile = "config";
    if (name === "categorytranslation") jadeFile = name;
    if (name === "automatictranslatetext") jadeFile = name;
    if (name === "slacknotification") jadeFile = name;
    if (name === "votes") jadeFile = name;
    if (name === "eventsfilter") jadeFile = name;
    if (name === "ignoreforsearch") jadeFile = "config";
    const check = config.check();
    if (edit) check.errors = edit.errors.concat(check.errors);
    res.set("content-type", "text/html");
    if (edit) res.status(edit.status);
    const editor = formEditorData(name, config.yaml, edit ? edit.formData : undefined);
    let activeTab = editor && !editor.unavailable ? "form" : "yaml";
    if (edit && typeof edit.formData === "undefined") activeTab = "yaml";
    res.render("config/" + jadeFile, {
      config: config,
      schema: configSchema.getSchema(name),
      editor: editor,
      editorJSON: editor && !editor.unavailable ? scriptJSON(editor) : null,
      activeTab: activeTab,
      defaultContent: readDefault(name, config.type),
      check: check,
      input: edit ? edit.input : config[config.type],
      version: edit ? edit.version : config.version,
      changes: changes,
      params: params,
      layout: res.rendervar.layout
    });
  }
  );
}

// not merged into renderConfig: express treats a handler with four
// parameters as error handler
function renderConfigName(req, res, next) {
  debug("renderConfigName");
  renderConfig(req, res, next);
}

// the layout is only prepared for GET requests, a rejected POST renders
// the edit page too
function renderRejectedSave(req, res, next, edit) {
  layoutRouter.prepareRenderLayout(req, res, function (err) {
    if (err) return next(err);
    renderConfig(req, res, next, edit);
  });
}

function postConfigId(req, res, next) {
  debug("postUserId");
  const name = req.params.name;
  // only the content can be changed, never name or type
  const changes = { version: req.body.version, yaml: req.body.yaml, text: req.body.text };
  // the form editor sends JSON, it is stored as YAML like an expert edit
  let formData;
  if (typeof req.body.json === "string") {
    try {
      formData = JSON.parse(req.body.json);
    } catch (err) {
      return next(err);
    }
    changes.yaml = yamlDump(formData, { lineWidth: -1, noRefs: true });
  }
  let configData;
  async.series([
    function findUser(cb) {
      debug("findConfig");
      configModule.getConfigObject(name, function(err, result) {
        if (err) return next(err);
        debug("findById");
        configData = result;
        if (typeof (configData.id) === "undefined") return cb(new Error("Config Not Found"));
        return cb();
      });
    },
    function saveConfig(cb) {
      configData.setAndSave(req.user, changes, function(err) {
        debug("setAndSaveCB");
        cb(err);
      });
    }

  ], function(err) {
    if (err && (err.validationErrors || err.versionConflict)) {
      const input = changes[configData.type];
      // keep the version the user started from, so saving again without
      // reloading still detects the conflict
      const version = changes.version;
      if (err.versionConflict) {
        return renderRejectedSave(req, res, next, {
          input,
          formData,
          version,
          status: CONFLICT,
          errors: ["Not saved: someone else changed this configuration in the meantime. The form still holds your input, preview and history show the current state. Copy your changes, reload the page and apply them again."]
        });
      }
      return renderRejectedSave(req, res, next, {
        input,
        formData,
        version,
        status: UNPROCESSABLE_ENTITY,
        errors: ["Not saved:"].concat(err.validationErrors)
      });
    }
    if (err) return next(err);
    res.redirect(htmlroot + "/config/" + configData.name);
  });
}


// the First Draft prompt is only for the group in FirstDraftConfig.visibleFor
function checkFirstDraftAccess(req, res, next) {
  if (req.params.name !== "firstdraftprompt") return next();
  if (firstDraft.isVisibleFor(req.user)) return next();
  res.status(FORBIDDEN).send("First Draft is not enabled for " + req.user.OSMUser);
}

router.get("/:name", auth.checkRole("full"), checkFirstDraftAccess, renderConfigName);
router.post("/:name", auth.checkRole("full"), checkFirstDraftAccess, postConfigId);



export default router;
