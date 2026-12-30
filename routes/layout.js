import { Router } from "express";
import { userHasAccess } from "../wiki/wikiStore.js";
import moment from "moment-timezone";

import util from "../util/util.js";
import config from "../config.js";
import language from "../model/language.js";
import { osmbcMarkdown } from "../util/md_util.js";
import configModule from "../model/config.js";
import firstDraft from "../model/firstDraft.js";
import { mentionsUser } from "../model/mentions.js";
import { TBC, GUEST, isSpecialBlog } from "../model/specialBlogs.js";

import { getNavbarBlogs } from "../model/navbarBlogs.js";
import { inboxLanguages } from "../model/blog.js";
import { getAvatar as _getAvatar } from "../model/user.js";

import _debug from "debug";
const router        = Router();


const htmlRoot      = config.htmlRoot();
const appName       = config.getValue("AppName", { mustExist: true });
const debug = _debug("OSMBC:routes:layout");


const url = config.getValue("url");

function calculateUnreadMessages(list, user) {
  let result = 0;
  for (let k = 0; k < list.length; k++) {
    const a = list[k];
    if (a.commentRead && a.commentRead[user] >= a.commentList.length - 1) continue;
    result += 1;
  }
  return result;
}

/**
 * Page with the articles of a blog. Only issues and TBC have a blog page;
 * Guest has its review list, for the others there is the article list.
 * @param {string|undefined} name blog of an article, may be missing
 * @returns {string} path including the html root
 */
function blogUrl(name) {
  if (name === GUEST) return htmlRoot + "/article/guest";
  if (!name) return htmlRoot + "/article/list?blog=";
  if (isSpecialBlog(name) && name !== TBC) return htmlRoot + "/article/list?blog=" + name;
  return htmlRoot + "/blog/" + name;
}

const layoutConst = {
  htmlroot: htmlRoot,
  blogUrl: blogUrl,
  url: url,
  moment: moment,
  util: util,
  appName: appName,
  osmbc_version: (process.env.NODE_ENV !== "test") ? config.version : "T.V.S",
  title: appName,
  auth: config.getValue("auth", { mustExist: true }),
  // Additional stylesheet loaded on top of the regular one, e.g. to mark
  // a non-production instance (beta) with a visible color/banner.
  extraStyle: config.getValue("extraStyle")
};




// Menu bar data for one user from the shared navbar blogs
// (model/navbarBlogs.js): the blog lists (copies, the blogs themselves are
// shared and read only), the unread mention counts for the Inbox badges,
// the user's mentions per blog for the Inbox page (closed blogs with an
// open correction included, see Blog.correctionMentionsFor), the
// languages in use. The edit and review lists follow workingLang, the
// first language the page works in (User.getWorkingLanguages).
function navbarDataFor(user, blogs, workingLang) {
  const usedLanguages = {};
  for (const blog of [...blogs.open, ...blogs.edit]) {
    for (const k in blog._usedLanguages) usedLanguages[k] = true;
  }
  const listOfOpenBlog = blogs.open.slice();
  const listOfEditBlog = blogs.edit.filter((blog) => !blog["reviewComment" + workingLang]);
  const listOfReviewBlog = blogs.edit.filter((blog) => blog["reviewComment" + workingLang] && !blog["close" + workingLang]);

  const mentions = new Map();
  let userMentions = 0;
  let languageMentions = 0;
  const correction = new Set(blogs.correction);
  for (const blog of [...listOfOpenBlog, ...listOfEditBlog, ...listOfReviewBlog, ...blogs.correction, blogs.guest]) {
    const m = correction.has(blog) ? blog.correctionMentionsFor(user) : blog.mentionsFor(user);
    mentions.set(blog.name, m);
    userMentions += calculateUnreadMessages(m.userMention, user.OSMUser);
    for (const group of m.languageMentions) languageMentions += calculateUnreadMessages(group.articles, user.OSMUser);
  }
  const empty = { userMention: [], languageMentions: [] };
  return {
    usedLanguages: Object.keys(usedLanguages),
    listOfOpenBlog,
    listOfEditBlog,
    listOfReviewBlog,
    editBlog: blogs.edit.slice(),
    correctionBlog: blogs.correction.slice(),
    tbc: blogs.tbc,
    guestBlog: blogs.guest,
    guestSubmissions: (user.access === "full") ? blogs.guestSubmissions : 0,
    tbcOwnArticleNumber: blogs.tbc.mentionsFor(user).tbcOwnArticleNumber,
    userMentions,
    languageMentions,
    mentionsOf: (blog) => mentions.get(blog.name) || empty
  };
}

function prepareRenderLayout(req, res, next) {
  debug("prepareRenderLayout");




  // Variables for rendering purposes

  let style = "/stylesheets/style.css";
  if (req.query.tempstyleOff === "true") req.session.tempstyle = true;
  if (req.query.tempstyleOff === "false") delete req.session.tempstyle;
  if (!req.session.tempstyle && config.getValue("style")) style = config.getValue("style");




  const languages = language.getLid();

  getNavbarBlogs(function (err, blogs) {
    if (err) {
      debug(JSON.stringify(err));
      return next(err);
    }
    // Small screens (below Bootstrap's lg breakpoint) work in one language,
    // see the osmbc_view cookie set in layout.pug.
    const mobileView = /(?:^|;\s*)osmbc_view=mobile(?:;|$)/.test((req.headers && req.headers.cookie) || "");
    const mobileLang = req.user.getMobileLang();
    req.mobileView = mobileView;
    const workingLanguages = req.user.getWorkingLanguages(mobileView);
    const result = navbarDataFor(req.user, blogs, workingLanguages[0]);
    const usedLanguages = result.usedLanguages;
    const activeLanguages = req.user.getSelectableLanguages(mobileView ? [...usedLanguages, mobileLang] : usedLanguages);
    // choice for the mobile language: the active languages and the user's own
    const mobileLanguages = req.user.getSelectableLanguages([...activeLanguages, ...req.user.getLanguages()]);
    const markdown = osmbcMarkdown({ target: "editor" });

    const manyTranslationEnabled = config.getValue("manyTranslationEnabled", { default: true }) !== false;
    const blogTranslationVisibleFor = config.getValue("blogTranslationVisibleFor");
    const firstDraftVisible = firstDraft.isVisibleFor(req.user);
    const helpMenu = configModule.getConfig("helpmenu");
    const wikiConfig = config.getWikiConfig();
    const wikiReadable = !!wikiConfig && userHasAccess(wikiConfig.readAccess, req.user);
    const exportProfilesRaw = config.getValue("ExportProfiles", { mustExist: true });
    const exportProfiles = Object.keys(exportProfilesRaw)
      .filter((name) => exportProfilesRaw[name].guiEnabled === true)
      .map((name) => {
        const profile = exportProfilesRaw[name];
        return {
          name: name,
          label: profile.guiLabel || name,
          langMode: profile.guiLangMode || "single",
          order: profile.guiOrder || 999
        };
      })
      .sort((a, b) => {
        if (a.order !== b.order) return a.order - b.order;
        return a.label.localeCompare(b.label);
      });

    if (!(res.rendervar) || typeof (res.rendervar) === "undefined") res.rendervar = {};

    res.rendervar.layout = Object.assign({}, layoutConst, {
      user: req.user,
      languages: languages,
      userMentions: result.userMentions,
      languageMentions: result.languageMentions,
      inboxLanguages: inboxLanguages(req.user),
      mentionsOf: result.mentionsOf,
      tbcOwnArticleNumber: result.tbcOwnArticleNumber,
      listOfOpenBlog: result.listOfOpenBlog,
      listOfEditBlog: result.listOfEditBlog,
      listOfReviewBlog: result.listOfReviewBlog,
      editBlog: result.editBlog,
      correctionBlog: result.correctionBlog,
      tbc: result.tbc,
      guestBlog: result.guestBlog,
      guestSubmissions: result.guestSubmissions,
      activeLanguages: activeLanguages,
      usedLanguages: usedLanguages,
      workingLanguages: workingLanguages,
      mobileView: mobileView,
      mobileLang: mobileLang,
      mobileLanguages: mobileLanguages,
      style: style,
      helpMenu: helpMenu,
      wikiReadable: wikiReadable,
      user_locale: language.momentLocale(req.user.getMainLanguage() ?? req.user.getFirstLang()),
      md_renderInline: (text) => markdown.renderInline(text ?? ""),
      mentions: mentionsUser,
      getAvatar: _getAvatar,
      manyTranslationEnabled: manyTranslationEnabled,
      blogTranslationVisibleFor: blogTranslationVisibleFor,
      firstDraftVisible: firstDraftVisible,
      exportProfiles: exportProfiles
    });
    next();
  });
}




// And configure router to set the prepare Function
router.get("/{*path}", prepareRenderLayout);


router.layoutConst = layoutConst;
router.prepareRenderLayout = prepareRenderLayout;

export default router;
