import { promisify } from "util";
import { CONFLICT } from "http-status-codes";

import config from "../config.js";
import { describeConflict } from "../model/articleConflict.js";
import layoutRouter from "./layout.js";
import { sameHostReferer } from "./redirectBack.js";

/**
 * Answers a failed save of an article. If somebody changed it in the
 * meantime the user gets a page with both texts and what to do now (status
 * 409); any other error, and every error of a background request (inline
 * editor), goes to the general error handler.
 * The route must have checked that the user may open the article.
 * @param {object} req the express request, with `user`
 * @param {object} res the express response
 * @param {Function} next the express error handling
 * @param {object} article the article that was to be saved
 * @param {Error} err the error of the model
 */
export async function answerSaveError(req, res, next, article, err) {
  if (!err.conflict || req.xhr) return next(err);
  try {
    const conflict = await describeConflict(article, err.conflict, req.user);
    // the layout is prepared for GET requests only
    await promisify(layoutRouter.prepareRenderLayout)(req, res);
    config.logger.info("Conflict page for article " + article.id + ": " + err.message);
    res.status(CONFLICT).render("article/conflict", {
      layout: res.rendervar.layout,
      article,
      conflict,
      backUrl: sameHostReferer(req) ?? config.htmlRoot() + "/article/" + article.id
    });
  } catch (describeError) {
    config.logger.error("Conflict page failed: " + describeError.message);
    next(err);
  }
}
