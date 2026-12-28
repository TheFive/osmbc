
import path, { join } from "path";

import express from "express";
import favicon from "serve-favicon";
import morgan, { token } from "morgan";

import session from "express-session";
import compression from "compression";
import { renderFile } from "pug";
import { getReasonPhrase as _getReasonPhrase } from "http-status-codes";

import helmet, { contentSecurityPolicy, referrerPolicy, crossOriginEmbedderPolicy } from "helmet";
import { randomBytes } from "crypto";

import config from "./config.js";

import indexRouter from "./routes/index.js";
import { router as users } from "./routes/users.js";
import articleRouter from "./routes/article.js";
import changesRouter from "./routes/changes.js";
import blogRouter from "./routes/blog.js";
import toolRouter from "./routes/tool.js";
import publicApiRouter from "./routes/api.js";
import layoutRouter from "./routes/layout.js";
import configRouter from "./routes/config.js";
import linkRouter from "./routes/link.js";
import { createOsmbcWikiRouter } from "./routes/wiki.js";
import helpBotRouter from "./routes/helpbot.js";
import auth from "./routes/auth.js";
import rateLimit from "express-rate-limit";

import _debug from "debug";
import { mountMediaProxy } from "./routes/mediaProxy.js";
import { createSessionStore } from "./routes/sessionStore.js";
import { rememberRequest } from "./util/requestGuard.js";
import { scriptJson } from "./util/escapeHtml.js";
import { simpleHtml, imageOrText, helpMenuHref } from "./util/simpleHtml.js";
import { logApiKeyProblems } from "./util/apiKeys.js";
const debug = _debug("OSMBC:app");






// Initialise config Module and variables
config.initialise();
logApiKeyProblems();
const htmlRoot = config.htmlRoot();
config.logger.info("Express Routes set to: SERVER" + htmlRoot);


const limitValues = config.getValue("limitValues", { mustExist: true });

const limitWindowMs = limitValues.limitWindowsMs ?? 15 * 60 * 1000;
const limitMaxCount = limitValues.limitMaxCount ?? 150;
const limitTrustProxy = limitValues.trustProxy ?? 0;

const limiter = rateLimit({
  windowMs: limitWindowMs,
  max: limitMaxCount,
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false // Disable the `X-RateLimit-*` headers
});


const app = express();
app.set("trust proxy", limitTrustProxy);


app.locals.htmlroot = config.htmlRoot();
app.locals.appName = config.getValue("AppName", { mustExist: true });
app.locals.stylesheet = config.getValue("style");
// Additional stylesheet loaded on top of the regular one, e.g. to mark
// a non-production instance (beta) with a visible color/banner.
app.locals.extraStyle = config.getValue("extraStyle");
app.locals._path = path;
// data in the script blocks of the views
app.locals.scriptJson = scriptJson;
Object.assign(app.locals, { simpleHtml, imageOrText, helpMenuHref });




app.use(helmet());
app.use(limiter);

// Initialise Helmet with Nonce for dynamic generated scripts
app.use((req, res, next) => {
  res.locals.cspNonce = randomBytes(16).toString("hex");
  if (app.get("env") === "test") res.locals.cspNonce = "Fixed Nonce for Test";

  const cspMiddleware = contentSecurityPolicy({
    directives: {
      defaultSrc: ["'self'"],
      objectSrc: ["'none'"],
      imgSrc: ["*", "data:"],
      styleSrc: ["'self' 'unsafe-inline'"],
      upgradeInsecureRequests: [],
      scriptSrc: ["'self'", "'unsafe-inline'"], //, `'nonce-${res.locals.cspNonce}'`
      scriptSrcAttr: ["'self'", "'unsafe-inline'"] //, `'nonce-${res.locals.cspNonce}'`
    }
  });
  cspMiddleware(req, res, next);
});
app.use(referrerPolicy({ policy: "same-origin" }));
app.use(crossOriginEmbedderPolicy({ policy: "credentialless" }));

// view engine setup
app.set("views", join(config.getDirName(), "views"));
app.set("view engine", "pug");



// compress all requests
app.use(compression());
app.use(favicon(join(config.getDirName(), "public", "images", "favicon.ico")));

mountMediaProxy(app, config.getValue("media folder", { mustExist: true }));

// app.use(cookieParser());




token("OSMUser", function (req) { return (req.user && req.user.OSMUser) ? req.user.OSMUser : "no user"; });


token("remote-addr", function (req) {
  return req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || req.connection.remoteAddress;
});

const logInfoTemplate = config.getValue("logInfoTemplate", { mustExist: true });

if (app.get("env") !== "test") {
  app.use(morgan(logInfoTemplate, { stream: config.logger.stream }));
}
if ((app.get("env") === "test") && (process.env.MOCHA_WITH_MORGAN === "TRUE")) {
  app.use(morgan(logInfoTemplate, { immediate: true }));
  app.use(function(req, res, next) {
    console.info("Cookies: ", req.cookies);
    return next();
  });
}


// first register the unsecured path, with no cookie need.


// public profiles may live outside public/ (config profile_directory)
app.use(htmlRoot + "/profile", express.static(config.getProfileDir()));
app.use(htmlRoot, express.static(join(config.getDirName(), "public")));


// from here on an unexpected error in a database callback ends only the
// request (util/requestGuard.js)
app.use(rememberRequest);

// Default express.json() limit is 100kb - too small for the Blog-Sync-
// Merger's apply endpoint (routes/api.js), whose body carries every
// tracked field of every article being created/patched for a blog (real
// example: WN302, 76 articles across ~19 languages, comfortably over
// 100kb). The body is read before the access check, so only this endpoint
// gets the generous limit; a body read here is not read again below.
app.use(htmlRoot + "/api/blogSync", express.json({ limit: "10mb" }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));


app.use(htmlRoot + "/api", publicApiRouter);







// Without a login a session lives an hour, enough to log in;
// ensureAuthenticated (routes/auth.js) prolongs it to cookieMaxAge after the
// login. The hour is only kept in the store, the cookie gets no end: with
// an end so near, a browser with a wrong clock would drop it at once.
const LOGIN_TTL = 60 * 60;
const cookieMaxAge = config.getValue("cookieMaxAge") * 1000 * 60 * 60 * 24;

config.logger.info("Set Max Age of cookies to " + ((!cookieMaxAge) ? "default" : (cookieMaxAge / (1000 * 60 * 60 * 24) + " days")));

const sessionstore = createSessionStore(session, cookieMaxAge ? LOGIN_TTL : undefined);


// secure: "auto" marks the cookie Secure whenever the request came in via
// https. Behind nginx this needs `trust proxy` (limitValues.trustProxy) and
// nginx sending X-Forwarded-Proto - missing that header made a hard-coded
// secure: true drop the session cookie in production (April 2023); with
// "auto" it just falls back to a non-Secure cookie instead of breaking login.
// sameSite "lax" keeps cross-site POSTs (CSRF) from carrying the session
// cookie, while the top-level GET back from the OSM OAuth login still does.
app.use(session(
  {
    store: sessionstore,
    name: config.getValue("SessionName", { mustExist: true }),
    secret: config.getValue("SessionSecret", { mustExist: true }),
    resave: false,
    saveUninitialized: false,
    cookie: { secure: "auto", sameSite: "lax" }
  }
));


// use CSRF to become more secure, but it looks not working
// may be get started together with test module (switch test to httpS) TheFive April 2023
// if (process.env.NODE_ENV !== "test") app.use(csrf());


// Initialise authenication stuff including passport

auth.initialise(app);



// layout does not render, but prepares the res.rendervar variable for
// dynamic contend in layout.pug
app.use(htmlRoot + "/", auth.ensureAuthenticated, layoutRouter);
app.use(htmlRoot + "/", indexRouter);
app.use(htmlRoot + "/usert", users);
app.use(htmlRoot + "/article", articleRouter.router);
app.use(htmlRoot + "/changes", changesRouter);
app.use(htmlRoot + "/blog", blogRouter);
app.use(htmlRoot + "/tool", toolRouter);
app.use(htmlRoot + "/config", configRouter);
app.use(htmlRoot + "/link", linkRouter);
app.use(htmlRoot + "/helpbot", helpBotRouter);

// editorial wiki, only if wiki.directory is configured
const wikiRouter = createOsmbcWikiRouter();
if (wikiRouter) app.use(htmlRoot + "/wiki", wikiRouter);


// error handlers


// catch 404 and forward to error handler
app.use(function(req, res, next) {
  debug("app.use Error Handler");
  const err = new Error("Page Not Found " + req.url);
  err.status = 404;
  return next(err);
});




app.use(function(err, req, res, next) {
  debug("Express Error Handler");
  if (res.headersSent) {
    return next(err);
  }
  config.logger.error("Logging Error Stack");
  config.logger.error("Error Message " + err.message);
  if (app.get("env") !== "production") {
    config.logger.error(err.stack);
  }
  res.status(err.status || 500);
  if (err.type && err.type === "API") return res.type("text/plain").send(err.message);
  const prodErr = { message: err.message, status: err.status };
  try {
    const errHtml = renderFile(join(config.getDirName(), "views", "error.pug"),
      {
        message: err.message ?? "no err message",
        detail: err.detail ?? null,
        error: (app.get("env") !== "production") ? err : prodErr,
        nonce: res.locals.cspNonce,
        layout: layoutRouter.layoutConst,
        getReasonPhrase: _getReasonPhrase

      });
    res.set({
      "Content-Type": "text/html"
    });
    res.send(errHtml);
  } catch (err) {
    console.error("Application Error Handler failed");
    console.error(err);
  }
});




export default app;
