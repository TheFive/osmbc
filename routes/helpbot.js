// Chat page of the help bot (model/helpBot.js): one question at a time,
// the conversation lives only in the open page. The page exists only for
// users in HelpBotConfig.visibleFor (404 for everyone else) and is not in
// any menu yet.

import express from "express";
import _debug from "debug";
import { BAD_REQUEST, NOT_FOUND, SERVICE_UNAVAILABLE } from "http-status-codes";

import config from "../config.js";
import auth from "../routes/auth.js";
import helpBot from "../model/helpBot.js";
import { osmbcMarkdown } from "../util/md_util.js";

const debug = _debug("OSMBC:routes:helpbot");

const router = express.Router();

function requireVisible(req, res, next) {
  if (helpBot.isVisibleFor(req.user)) return next();
  const err = new Error("Page Not Found " + req.originalUrl);
  err.status = NOT_FOUND;
  return next(err);
}

function renderChat(req, res) {
  debug("renderChat");
  res.render("helpbot", { layout: res.rendervar.layout });
}

/**
 * Answers one question as JSON { answer, html, footer } (answer = the
 * Markdown to send back as history, html = rendered for the page), or
 * { error } with status 400 / 503.
 * @param {object} req express request, JSON body { question, history }
 * @param {object} res express response
 */
function postAsk(req, res) {
  debug("postAsk");
  const body = req.body ?? {};
  helpBot.ask(req.user, body.question, body.history ?? [])
    .then((result) => res.json({
      answer: result.answer,
      html: osmbcMarkdown().render(result.answer),
      footer: result.footer
    }))
    .catch((err) => {
      const status = ([BAD_REQUEST, SERVICE_UNAVAILABLE].includes(err.status)) ? err.status : SERVICE_UNAVAILABLE;
      if (status !== err.status) config.logger.error("HelpBot: " + err.message);
      res.status(status).json({ error: (err.status) ? err.message : "The help bot could not answer. Please try again later." });
    });
}

router.get("/", auth.checkRole(["full", "guest"]), requireVisible, renderChat);
router.post("/ask", auth.checkRole(["full", "guest"]), requireVisible, postAsk);

export default router;
