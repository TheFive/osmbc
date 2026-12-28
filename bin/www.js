#!/usr/bin/env node

/**
 * Module dependencies.
 */

import http from "http";
import https from "https";
import { readFileSync } from "fs";

import { auto } from "async";

import stoppable from "stoppable";


import app from "../app.js";

import config from "../config.js";


import configModule from "../model/config.js";
import { startTransitionScheduler, stopTransitionScheduler } from "../model/blogTransitionScheduler.js";
import userModule from "../model/user.js";
import linkModule from "../model/link.js";
import translationRuns from "../model/translationRuns.js";
import osmcalLoader from "../model/osmcalLoader.js";
import messageCenter from "../notification/messageCenter.js";
import { initialiseMailReceiver } from "../notification/mailReceiver.js";
import { initialiseSlackReceiver } from "../notification/slackReceiver.js";
import { startKnownUserNames } from "../util/initialise.js";
import _debug from "debug";
const debug = _debug("OSMBC:server");

/**
 * Get port from environment and store in Express.
 */

const port = normalizePort(process.env.PORT || config.getServerPort());
app.set("port", port);

// Not HOSTNAME: containers (and many shells) set it to the machine name,
// so OSMBC listened on that instead of serverhostname.
const hostname = process.env.OSMBC_HOSTNAME || config.getServerHostname() || null;

(async function logRuntimeVersions() {
  const nodeVersion = process.version;
  let npmVersion = process.env.npm_config_user_agent ? (process.env.npm_config_user_agent.match(/^(\w+)\/([\d.]+)/) || [])[2] : null;

  if (!npmVersion) {
    try {
      const { execSync } = await import("child_process");
      npmVersion = execSync("npm -v", { encoding: "utf8" }).trim();
    } catch (e) {
      npmVersion = "unknown";
    }
  }

  const msg = `Node: ${nodeVersion}  NPM: ${npmVersion}`;
  config.logger.info(msg);
  console.info(msg);
})().catch(err => {
  config.logger.warn("Could not determine Node/NPM versions: " + err.message);
});

/* check node version */

// keep in sync with "engines" in package.json and docs/install.md
const minNodeMajor = 22;
if (Number(process.versions.node.split(".")[0]) < minNodeMajor) {
  console.error(`Node version ${process.version} is too old, OSMBC needs ${minNodeMajor} or newer`);
  process.exit(1);
}

/**
 * Create HTTP server.
 */
const options = {};
let httpServer = http;
if (config.getServerKey()) {
  httpServer = https;
  options.key = readFileSync(config.getServerKey());
  options.cert = readFileSync(config.getServerCert());
}


const server = stoppable(httpServer.createServer(options, app));

/**
 * Listen on provided port, on all network interfaces.
 */
function initialiseServer() {
  debug("initialiseServer");
  auto({
    configModule: configModule.initialise,
    linkModule: linkModule.ensureTable,
    translationRuns: translationRuns.ensureTable,
    blogModule: ["configModule", "translationRuns", startBlogTimer],
    messageCenter: messageCenter.initialise,
    startKnownUserNames: startKnownUserNames,
    startMailReceiver: startMailReceiver,
    startSlackReceiver: ["configModule", startSlackReceiver]
  },
  function(err) {
    if (err) {
      config.logger.error(err);
      process.exit(1);
    }
    // old automatic link check rows, once a day (also done at start)
    setInterval(() => linkModule.cleanup(err => { if (err) config.logger.error(err); }), 24 * 60 * 60 * 1000).unref();
    server.listen(port, hostname);
    server.on("error", onError);
    server.on("listening", onListening);
    config.logger.info("Server Listening on port:" + port + " hostname: " + hostname);
    const used = process.memoryUsage();
    for (const key in used) {
      config.logger.info(`${key} ${Math.round(used[key] / 1024 / 1024 * 100) / 100} MB`);
    }
  });
}

/**
 * Stop the scheduler and the HTTP server, then end the process.
 * SIGINT comes from Ctrl-C, SIGTERM from systemd, podman/docker stop.
 * @param {string} signal name of the received signal, for the log
 */
function shutdown(signal) {
  config.logger.info(`Received a stoprequest (${signal})`);
  stopTransitionScheduler();
  osmcalLoader.stopCalendarPrefill();
  server.stop();
  process.exit();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);


initialiseServer();


// Initialise Mail Module with all users
function startMailReceiver(callback) {
  debug("startMailReceiver");
  userModule.find({ access: "IN(guest,full)" }, function initUsers(err, result) {
    if (err) {
      return callback(new Error("Error during User Initialising for Mail " + err.message));
    }
    initialiseMailReceiver(result);
    config.logger.info("Mail Receiver initialised.");
    // avatars are shown by name, their URLs come from the user records
    userModule.loadAvatars(result);
    return callback();
  });
}

function startSlackReceiver(param, callback) {
  debug("startSlackReceiver");

  initialiseSlackReceiver(callback);
}

function startBlogTimer(param, callback) {
  debug("startBlogTimer");

  // fills the calendar place cache at night, own switch CalendarPlaceCache.enabled
  osmcalLoader.startCalendarPrefill();

  const transitionConfig = config.getValue("Transition", { default: {} }) || {};
  if (transitionConfig.enabled === false || transitionConfig.enabled === "false") return callback();

  startTransitionScheduler(function (err) {
    if (err) {
      config.logger.error(err);
      return callback(new Error("Error during Blog Timers Start " + err.message));
    }
    config.logger.info("Blog transition scheduler started");
    return callback();
  });
}


/**
 * Normalize a port into a number, string, or false.
 */

function normalizePort(val) {
  const port = parseInt(val, 10);

  if (isNaN(port)) {
    // named pipe
    return val;
  }

  if (port >= 0) {
    // port number
    return port;
  }

  return false;
}

/**
 * Event listener for HTTP server "error" event.
 */

function onError(error) {
  if (error.syscall !== "listen") {
    throw error;
  }

  const bind = typeof port === "string"
    ? "Pipe " + port
    : "Port " + port;

  // handle specific listen errors with friendly messages
  switch (error.code) {
    case "EACCES":
      config.logger.error(bind + " requires elevated privileges");
      process.exit(1);
      break;
    case "EADDRINUSE":
      config.logger.error(bind + " is already in use");
      process.exit(1);
      break;
    default:
      throw error;
  }
}

/**
 * Event listener for HTTP server "listening" event.
 */

function onListening() {
  const addr = server.address();
  const bind = typeof addr === "string"
    ? "pipe " + addr
    : "port " + addr.port;
  debug("Listening on " + bind);
}
