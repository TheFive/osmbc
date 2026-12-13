import should from "should";
import nock from "nock";
import HttpStatus from "http-status-codes";

import config from "../config.js";
import initialiseModules from "../util/initialise.js";
import testutil from "./testutil.js";

const baseLink = "http://localhost:" + config.getServerPort() + config.htmlRoot();

// Who may call which data-changing article route. One table instead of
// hand-written deny blocks per route, so a missing role shows as a gap.
//
// This file checks only the access gate: a refused call must be stopped by
// the right gate, an allowed call must get past every gate. What an allowed
// call does with the data is tested in routes.article.test.js and the model
// tests (an allowed call may still answer 400/409 there).

// All calls go to one article: collected by the guest "GuestUser", and a
// comment asks the guest "TestUserNonExisting" for help.
const ARTICLE = 1;

const ROLES = {
  full: { login: "TestUser" },
  guestOwnSubmission: { login: "GuestUser" },
  guestMentioned: { login: "TestUserNonExisting" },
  guestOther: { login: "TestUserNewGuest" },
  denied: { login: "TestUserDenied" },
  notLoggedIn: { login: null }
};

// The gates and what a refused call gets from each.
const REFUSED = {
  // routes/auth.js ensureAuthenticated, before every route
  denied: { status: HttpStatus.FORBIDDEN, message: "has no access rights" },
  notLoggedIn: { redirectTo: "/login" },
  // auth.checkRole: route is for full users only
  notFull: { status: HttpStatus.FORBIDDEN, message: "has not enough access rights" },
  // routes/article.js requireOpenForGuest (Article.isOpenForGuest)
  notOpenForGuest: { status: HttpStatus.FORBIDDEN, message: "This article is not allowed for guests" }
};
const ALLOWED = "allowed";

// Expected outcome per role for the two kinds of routes.
const FULL_ONLY = {
  full: ALLOWED,
  guestOwnSubmission: REFUSED.notFull,
  guestMentioned: REFUSED.notFull,
  guestOther: REFUSED.notFull,
  denied: REFUSED.denied,
  notLoggedIn: REFUSED.notLoggedIn
};
const GUEST_ON_OPEN_ARTICLE = {
  full: ALLOWED,
  guestOwnSubmission: ALLOWED,
  guestMentioned: ALLOWED,
  guestOther: REFUSED.notOpenForGuest,
  denied: REFUSED.denied,
  notLoggedIn: REFUSED.notLoggedIn
};
const GUEST_WITHOUT_ARTICLE = Object.assign({}, GUEST_ON_OPEN_ARTICLE, { guestOther: ALLOWED });

const a = "/article/" + ARTICLE;
const ROUTES = [
  { method: "get", path: a + "/markCommentRead?index=0", expect: GUEST_ON_OPEN_ARTICLE },
  { method: "get", path: a + "/setTag.mytag", expect: FULL_ONLY },
  { method: "get", path: a + "/setVote.pro", expect: FULL_ONLY },
  { method: "post", path: a + "/addComment", form: { comment: "a comment" }, expect: GUEST_ON_OPEN_ARTICLE },
  { method: "post", path: a + "/editComment/0", form: { comment: "changed" }, expect: GUEST_ON_OPEN_ARTICLE },
  { method: "post", path: a + "/witholdvalues", form: { title: "new", old_title: "Title" }, expect: GUEST_ON_OPEN_ARTICLE },
  { method: "post", path: a, form: { title: "new" }, expect: FULL_ONLY },
  { method: "post", path: a + "/setMarkdown/DE", form: { markdown: "text", oldMarkdown: "" }, expect: FULL_ONLY },
  { method: "post", path: a + "/reviewChange/DE", form: { markdown: "", oldMarkdown: "" }, expect: FULL_ONLY },
  { method: "post", path: a + "/notranslation", form: { language: "[\"EN\"]" }, expect: FULL_ONLY },
  { method: "post", path: a + "/acceptGuest", form: { blog: "BLOG", categoryEN: "Mapping" }, expect: FULL_ONLY },
  { method: "post", path: a + "/denyGuest", form: { reason: "old", comment: "too old" }, expect: FULL_ONLY },
  { method: "post", path: "/article/create", form: { title: "A map", collection: "https://example.com" }, expect: GUEST_WITHOUT_ARTICLE }
];

async function clientFor(role) {
  const client = testutil.getWrappedAxiosClient();
  if (ROLES[role].login) {
    const login = ROLES[role].login;
    await client.post(baseLink + "/login", { username: login, password: login });
  }
  return client;
}

function send(client, route) {
  if (route.method === "get") return client.get(baseLink + route.path);
  return client.post(baseLink + route.path, route.form);
}

function isLoginRedirect(response) {
  return response.status === HttpStatus.MOVED_TEMPORARILY &&
    String(response.headers.location).endsWith("/login");
}

function checkAllowed(response) {
  should(isLoginRedirect(response)).be.false("redirected to the login");
  should(response.status).not.eql(HttpStatus.FORBIDDEN, String(response.data).substring(0, 200));
  should(response.status).be.below(500, String(response.data).substring(0, 200));
}

function checkRefused(response, refused) {
  if (refused.redirectTo) {
    should(isLoginRedirect(response)).be.true("expected a redirect to the login, got " + response.status);
    return;
  }
  should(response.status).eql(refused.status);
  should(String(response.data)).containEql(refused.message);
}

describe("router/article access per role", function() {
  this.timeout(this.timeout() * 10);

  before(async function() {
    await testutil.clearDB();
    await initialiseModules();
    testutil.startServerSync();
  });
  after(function() {
    nock.cleanAll();
    testutil.stopServer();
  });
  beforeEach(async function() {
    nock("https://missingmattermost.example.com/").post(/\/services\/.*/).times(999).reply(HttpStatus.OK, "ok");
    await testutil.importData({
      clear: true,
      blog: [{ name: "BLOG", status: "edit", categories: [{ EN: "Mapping", DE: "Mapping" }] }],
      user: [
        { OSMUser: "TestUser", access: "full" },
        { OSMUser: "GuestUser", access: "guest" },
        { OSMUser: "TestUserNonExisting", access: "guest" },
        { OSMUser: "TestUserNewGuest", access: "guest" },
        { OSMUser: "TestUserDenied", access: "denied" }
      ],
      article: [{
        id: ARTICLE,
        blog: "BLOG",
        categoryEN: "Mapping",
        title: "Title",
        firstCollector: "GuestUser",
        commentList: [{ user: "TestUser", text: "@TestUserNonExisting can you add a link?" }]
      }]
    });
  });
  afterEach(function() {
    nock.cleanAll();
  });

  for (const route of ROUTES) {
    describe(route.method.toUpperCase() + " " + route.path, function() {
      for (const role of Object.keys(ROLES)) {
        const expected = route.expect[role];
        const title = (expected === ALLOWED) ? "should let " + role + " in" : "should refuse " + role;
        it(title, async function() {
          const response = await send(await clientFor(role), route);
          if (expected === ALLOWED) return checkAllowed(response);
          checkRefused(response, expected);
        });
      }
    });
  }

  it("should list every role for every route", function() {
    for (const route of ROUTES) should(Object.keys(route.expect).sort()).eql(Object.keys(ROLES).sort(), route.path);
  });
});
