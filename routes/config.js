

import _debug from "debug";
import { strict as assert } from "assert";
import async from "async";


import express from "express";
import { FORBIDDEN } from "http-status-codes";
import auth from "../routes/auth.js";



import config from "../config.js";

import configModule from "../model/config.js";
import logModule from "../model/logModule.js";
import firstDraft from "../model/firstDraft.js";
import help from "../routes/help.js";
const debug = _debug("OSMBC:routes:config");
const router     = express.Router();


const htmlroot = config.htmlRoot();



// configs with their own view in views/config/, all others use config.pug
const configViews = {
  helpmenu: "helpmenu",
  calendarflags: "calendarflags",
  categorydescription: "categorydescription",
  languageflags: "calendarflags",
  calendartranslation: "calendartranslation",
  editorstrings: "editorstrings",
  categorytranslation: "categorytranslation",
  automatictranslatetext: "automatictranslatetext",
  slacknotification: "slacknotification",
  votes: "votes",
  eventsfilter: "eventsfilter"
};

function renderConfigName(req, res, next) {
  debug("renderConfigName");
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
        config.json = config.getJSON();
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
    const jadeFile = Object.hasOwn(configViews, name) ? configViews[name] : "config";
    res.set("content-type", "text/html");
    res.render("config/" + jadeFile, {
      config: config,
      changes: changes,
      params: params,
      helpText: help.getDocSection("admin-config.md", name),
      // the prompt page names model and effort from FirstDraftConfig
      firstDraftSettings: (name === "firstdraftprompt") ? firstDraft.settings() : null,
      layout: res.rendervar.layout
    });
  }
  );
}

function postConfigId(req, res, next) {
  debug("postUserId");
  const name = req.params.name;
  const changes = { yaml: req.body.yaml, type: req.body.type, name: req.body.name, text: req.body.text };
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
