// Rules for the status of a blog (open -> edit -> closed, trash) and its
// state fields. Blog (model/blog.js) changes these fields only through its
// status actions (startEdit, closeBlog, ...) and closeLanguage /
// reopenLanguage; setAndSave refuses them. Pure functions, no database.

import { BAD_REQUEST, CONFLICT } from "http-status-codes";
import language from "./language.js";

// The only values blog.status may take. Code all over checks for these exact
// strings (e.g. "closed" in isEditable / findBlogsForOutstandingExport and the
// article SQL filters), so an unknown value silently behaves like an open blog.
export const BLOG_STATUS = ["open", "edit", "closed", "trash"];

export const MAX_REASON_LENGTH = 300;

// action -> which status it starts from, and the status it leads to
const TRANSITIONS = {
  startEdit: { from: (status) => status === "open", to: () => "edit" },
  backToCollect: { from: (status) => status === "edit", to: () => "open" },
  closeBlog: { from: (status) => status === "edit", to: () => "closed" },
  reopenBlog: { from: (status) => status === "closed", to: () => "edit" },
  // also from a legacy status (e.g. "help"), so any blog can be removed
  trashBlog: { from: (status) => status !== "trash", to: () => "trash" },
  restoreBlog: {
    from: (status) => status === "trash",
    to: (blog) => (BLOG_STATUS.includes(blog.statusBeforeTrash) && blog.statusBeforeTrash !== "trash") ? blog.statusBeforeTrash : "edit"
  }
};

export const STATUS_ACTIONS = Object.keys(TRANSITIONS);

function withStatus(error, status) {
  error.status = status;
  return error;
}

/**
 * Status actions possible for a blog in its current status, in the order
 * of STATUS_ACTIONS (for the status buttons).
 * @param {object} blog blog with `status`
 * @returns {string[]} action names, e.g. ["backToCollect", "closeBlog", "trashBlog"]
 */
export function statusActionsFor(blog) {
  return STATUS_ACTIONS.filter((action) => TRANSITIONS[action].from(blog.status));
}

/**
 * Target status of a status action, or an error if the action is unknown
 * (400) or not possible in the blog's current status (409).
 * @param {object} blog blog with `name`, `status` (and `statusBeforeTrash`)
 * @param {string} action one of STATUS_ACTIONS
 * @returns {{error: Error|null, to: string=}}
 */
export function planStatusAction(blog, action) {
  if (!Object.hasOwn(TRANSITIONS, action)) {
    return { error: withStatus(new Error("Unknown blog status action >" + action + "<"), BAD_REQUEST) };
  }
  const transition = TRANSITIONS[action];
  if (!transition.from(blog.status)) {
    return { error: withStatus(new Error(blog.name + ": " + action + " is not possible in status " + blog.status), CONFLICT) };
  }
  return { error: null, to: transition.to(blog) };
}

/**
 * Check the reason an editor gives for reopening something.
 * @param {*} reason value from the request
 * @returns {{error: Error|null, text: string=}} trimmed text, or error 400
 *   if it is not a string, empty or longer than MAX_REASON_LENGTH
 */
export function checkReason(reason) {
  const text = (typeof reason === "string") ? reason.trim() : "";
  if (text === "") return { error: withStatus(new Error("Please give a reason"), BAD_REQUEST) };
  if (text.length > MAX_REASON_LENGTH) {
    return { error: withStatus(new Error("The reason is longer than " + MAX_REASON_LENGTH + " characters"), BAD_REQUEST) };
  }
  return { error: null, text: text };
}

/**
 * Whether a blog field belongs to the status state (status, its reason and
 * memory, close<LANG>, exported<LANG>), which setAndSave refuses to change.
 * @param {string} key field name
 * @returns {boolean}
 */
export function isStateField(key) {
  if (key === "status" || key === "statusReason" || key === "statusBeforeTrash") return true;
  return language.getLid().some((lang) => key === "close" + lang || key === "exported" + lang);
}
