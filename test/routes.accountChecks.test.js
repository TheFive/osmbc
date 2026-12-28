import should from "should";
import config from "../config.js";
import testutil from "./testutil.js";
import initialiseModules from "../util/initialise.js";
import userModule from "../model/user.js";

const baseLink = "http://localhost:" + config.getServerPort() + config.htmlRoot();

describe("router/account checks", function() {
  this.timeout(10000);
  before(async function() {
    await testutil.clearDB();
    await initialiseModules();
    testutil.startServerSync();
  });
  after(function() {
    testutil.stopServer();
  });
  beforeEach(function(bddone) {
    config.initialise();
    testutil.importData({
      clear: true,
      user: [{ OSMUser: "TestUser", access: "full", osmUserId: "1" }, { OSMUser: "<B", access: "guest" },
        { OSMUser: "User1", access: "guest" }, { OSMUser: "User1-Test", access: "full" }, { OSMUser: "Hallo", access: "guest", osmUserId: "2" }],
      blog: [{ name: "Beginner's Howto", status: "open" }],
      article: [{ blog: "WN1", title: "Not for the guest", firstCollector: "Another", commentList: [{ user: "TestUser", text: "ask @User1-Test" }] },
        { blog: "WN1", title: "Own submission", firstCollector: "<B" }]
    }, bddone);
  });
  async function login(name, password) {
    const client = testutil.getWrappedAxiosClient();
    await client.post(baseLink + "/login", { username: name, password: password ?? name });
    return client;
  }
  async function userByName(name) {
    return (await userModule.findExact("OSMUser", name))[0];
  }

  it("[GST-03] should list only the own articles of a guest whose name looks like a search operator", async function() {
    const page = await (await login("<B", "lessB")).get(baseLink + "/");
    should(page.status).eql(200);
    should(page.data).containEql("Own submission");
    should(page.data).not.containEql("Not for the guest");
  });
  it("[R-GUEST.3] should refuse an article that mentions a user with a longer name", async function() {
    const page = await (await login("User1")).get(baseLink + "/article/1");
    should(page.status).eql(403);
  });
  it("[BLOG-15] should show the blog list with a quote in a blog name", async function() {
    const page = await (await login("TestUser")).get(baseLink + "/blog/list");
    should(page.status).eql(200);
    should(page.data).containEql("Beginner's Howto");
  });
  it("[ADM-06.E1] should not offer full access before the user logged in again, and say why", async function() {
    const client = await login("TestUser");
    const unknown = await client.get(baseLink + "/usert/" + (await userByName("User1")).id);
    should(unknown.data).containEql('id="fullNeedsLogin"');
    should(unknown.data).not.containEql('<option value="full">');
    const known = await client.get(baseLink + "/usert/" + (await userByName("Hallo")).id);
    should(known.data).not.containEql('id="fullNeedsLogin"');
    should(known.data).containEql('<option value="full">');
  });
  it("[USR-03] should switch to guest mode and back", async function() {
    const client = await login("TestUser");
    await client.get(baseLink + "/usert/self?becomeGuest=true");
    should((await userByName("TestUser")).access).eql("guest");
    await client.get(baseLink + "/usert/self?becomeFull=true");
    should((await userByName("TestUser")).access).eql("full");
  });
  it("[USR-03.E1] should refuse the way back after an editor set the access", async function() {
    const client = await login("TestUser");
    await client.get(baseLink + "/usert/self?becomeGuest=true");
    const user = await userByName("TestUser");
    await new Promise((resolve, reject) => user.setAndSave({ OSMUser: "Editor", access: "full" }, { OSMUser: "TestUser", access: "guest" }, (err) => err ? reject(err) : resolve()));
    const answer = await client.get(baseLink + "/usert/self?becomeFull=true");
    should(answer.status).eql(403);
    should((await userByName("TestUser")).access).eql("guest");
  });
});
