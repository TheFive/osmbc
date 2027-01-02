import { promisify } from "util";
import { CONFLICT } from "http-status-codes";

import config from "../config.js";
import { describeConflict } from "../model/articleConflict.js";
import layoutRouter from "./layout.js";
import { sameHostReferer } from "./redirectBack.js";

// what the inline editor needs (public/javascripts/inline_conflict.js)
async function textConflict(article, err, conflict, lang) {
  await promisify(article.calculateDerivedFromChanges.bind(article))();
  const { changedBy, changedAt, byUser, byTranslator } = conflict.fields[0];
  return {
    message: err.message,
    saved: article["markdown" + lang] || "",
    state: article.translationState(lang),
    changedBy, changedAt, byUser, byTranslator
  };
}

/**
 * Answers a failed save of an article. If somebody changed it in the
 * meantime the user gets a page with both texts and what to do now (status
 * 409), a background save of one text (inline editor) gets the same as JSON;
 * any other error goes to the general error handler.
 * The route must have checked that the user may open the article.
 * @param {object} req the express request, with `user`
 * @param {object} res the express response
 * @param {Function} next the express error handling
 * @param {object} article the article that was to be saved
 * @param {Error} err the error of the model
 */
export async function answerSaveError(req, res, next, article, err) {
  if (!err.conflict) return next(err);
  try {
    const conflict = await describeConflict(article, err.conflict, req.user);
    if (req.xhr) return res.status(CONFLICT).json(await textConflict(article, err, conflict, req.params.lang));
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
