


import testutil from "../testutil.js";
import should from "should";
import sinon from "sinon";
import mockdate from "mockdate";


import userModule from "../../model/user.js";
import logModule from "../../model/logModule.js";
import articleModule from "../../model/article.js";
import { MailReceiverForTestOnly } from "../../notification/mailReceiver.js";

import OsmbcApp from "../../test/PageObjectModel/osmbcApp.js";






describe("views/user", function() {
  this.timeout(300000);
  let driver;
  let mailChecker;
  beforeEach(async function() {
    mockdate.set("2015-11-05");
    mailChecker = sinon.stub(MailReceiverForTestOnly.transporter, "sendMail")
      .callsFake(function(obj, doit) { return doit(null, { response: "t" }); });
    await testutil.clearDB();
    await userModule.createNewUser({ OSMUser: "TheFive", access: "full" });
    await articleModule.createNewArticle({ blog: "blog", collection: "test" });
    testutil.startServerSync();
    driver = await testutil.getNewDriver("TheFive");
  });
  afterEach(async function() {
    mockdate.reset();
    await testutil.safeQuit(driver);
    mailChecker.restore();
    testutil.stopServer();
  });

  it("should tell a user renamed on OSM, on the own page only", async function() {
    const [theFive] = await userModule.find({ OSMUser: "TheFive" });
    theFive.osmDisplayName = "NewFive";
    await new Promise((resolve, reject) => theFive.save((err) => err ? reject(err) : resolve()));
    const other = await userModule.createNewUser({ OSMUser: "Other", access: "full", osmDisplayName: "OtherNew" });
    const osmbcApp = new OsmbcApp(driver);

    await osmbcApp.openUserPage(theFive.id);
    should(await osmbcApp.getUserPage().getOsmNameChangedHint())
      .startWith("On OpenStreetMap your name is now NewFive. In OSMBC you keep working as TheFive, with your whole history.");

    await osmbcApp.openUserPage(other.id);
    should(await osmbcApp.getUserPage().getOsmNameChangedHint()).be.null();
  });
  it("should switch to the new OSM name and keep working as the new user", async function() {
    const [theFive] = await userModule.find({ OSMUser: "TheFive" });
    theFive.osmDisplayName = "NewFive";
    theFive.osmUserId = "5";
    await new Promise((resolve, reject) => theFive.save((err) => err ? reject(err) : resolve()));
    const osmbcApp = new OsmbcApp(driver);
    await osmbcApp.openUserPage(theFive.id);
    const userPage = osmbcApp.getUserPage();

    await userPage.switchToOsmName();

    should(await userPage.getUserName()).eql("NewFive");
    should(await userPage.getOsmNameChangedHint()).be.null();
    const [old] = await userModule.find({ OSMUser: "TheFive" });
    should(old.access).eql("denied");
  });
  it("should not be allowed creating a user twice", async function() {
    // TheFive logs in and creates user Test
    const osmbcApp = new OsmbcApp(driver);

    const mainPage = osmbcApp.getMainPage();
    await mainPage.assertPage();
    await mainPage.clickLinkToAdminPage();

    const adminPage = osmbcApp.getAdminPage();
    await adminPage.assertPage();
    await adminPage.clickCreateUserMenu();

    const userPage = osmbcApp.getUserPage();
    await userPage.assertPage();
    await userPage.fillOSMUser("test");
    await userPage.selectPrimaryLanguage("DE");
    await userPage.selectAccess("guest");
    await userPage.clickSave();


    // TheFive creates the user test a second time
    await osmbcApp.openAdminPage();
    await adminPage.assertPage();
    await adminPage.clickCreateUserMenu();


    // clicking SAVE should result in an error
    await userPage.assertPage();
    await userPage.fillOSMUser("test");
    await userPage.selectPrimaryLanguage("DE");
    await userPage.selectAccess("guest");
    await userPage.clickSave();

    // test on error message missing
    const errorPage = osmbcApp.getErrorPage();
    await errorPage.assertPage();
    should(await errorPage.getErrorTitle()).eql("User >test< already exists.");
    should(await (errorPage.getErrorCode())).eql("409 Conflict");
  });

  it("should not change username, if user logged in", async function() {
    const osmbcApp = new OsmbcApp(driver);
    const mainPage = osmbcApp.getMainPage();
    const adminPage = osmbcApp.getAdminPage();
    const userPage = osmbcApp.getUserPage();

    const errors = [];

    // TheFive creates an user test
    await mainPage.assertPage();
    await mainPage.clickLinkToAdminPage();

    await adminPage.assertPage();
    await adminPage.clickCreateUserMenu();
    await userPage.assertPage();
    await userPage.fillOSMUser("TestUser");
    await userPage.selectPrimaryLanguage("DE");
    await userPage.selectAccess("guest");
    await userPage.clickSave();

    // looking at user test shows, that username can be changed
    await osmbcApp.openUserPage(2);
    await testutil.expectHtml(driver, errors, "user", "userNameChange");

    // the user gets full access (possible after a login, see ADM-06.E1)
    const testUser = await userModule.findById(2);
    testUser.osmUserId = "42";
    await new Promise((resolve, reject) => testUser.setAndSave({ OSMUser: "TheFive", access: "full" }, { OSMUser: "TestUser", access: "full", publicProfile: testUser.publicProfile }, (err) => err ? reject(err) : resolve()));

    // Testuser logs in and looks at homepage
    const testDriver = await testutil.getNewDriver("TestUser");
    await new OsmbcApp(testDriver).openUserPage(2);
    await testutil.expectHtml(testDriver, errors, "user", "userNoNameChange");
    await testutil.safeQuit(testDriver);
    should(errors).eql([]);
  });
  it("should save userdata and calculate WN User", async function() {
    const osmbcApp = new OsmbcApp(driver);

    await osmbcApp.openAdminPage();
    await osmbcApp.getAdminPage().clickCreateUserMenu();

    const userPage = osmbcApp.getUserPage();

    await userPage.assertPage();
    await userPage.fillOSMUser("TestUser");
    await userPage.fillEMail("");
    await userPage.fillMdWeeklyAuthor("mdWeeklyAuthor");
    await userPage.selectPrimaryLanguage("DE");
    await userPage.selectAccess("guest");
    await userPage.clickSave();



    const result = await userModule.findById(2);
    should(result.OSMUser).eql("TestUser");
    should(result.mdWeeklyAuthor).eql("mdWeeklyAuthor");
    should(result.mailComment).eql([]);
    should(result.mailBlogLanguageStatusChange).eql([]);

    await testutil.expectHtml(driver, "user", "freshCreatedUser");
  });
  it("should save single Options for Mail & Blog Notifications", async function() {
    const osmbcApp = new OsmbcApp(driver);

    await osmbcApp.openAdminPage();
    await osmbcApp.getAdminPage().clickCreateUserMenu();

    const userPage = osmbcApp.getUserPage();


    await userPage.fillOSMUser("TestUser");
    await userPage.fillEMail("");
    await userPage.toggleMailComment("DE");
    await userPage.fillMdWeeklyAuthor("mdWeeklyAuthor");
    await userPage.toggleBlogLanguageStatusChange("DE");
    await userPage.selectPrimaryLanguage("DE");
    await userPage.selectAccess("guest");
    await userPage.clickSave();



    const result = await userModule.findById(2);
    should(result.OSMUser).eql("TestUser");
    should(result.mdWeeklyAuthor).eql("mdWeeklyAuthor");
    should(result.mailComment).eql(["DE"]);
    should(result.mailBlogLanguageStatusChange).eql(["DE"]);
  });
  it("should save two Options for Mail & Blog Notifications", async function() {
    const osmbcApp = new OsmbcApp(driver);
    await osmbcApp.openAdminPage();
    await osmbcApp.getAdminPage().clickCreateUserMenu();
    const userPage = osmbcApp.getUserPage();
    await userPage.fillOSMUser("TestUser");
    await userPage.fillEMail("");
    await userPage.toggleMailComment("DE");
    await userPage.toggleMailComment("EN");
    await userPage.fillMdWeeklyAuthor("mdWeeklyAuthor");
    await userPage.toggleBlogLanguageStatusChange("DE");
    await userPage.toggleBlogLanguageStatusChange("EN");
    await userPage.selectPrimaryLanguage("DE");
    await userPage.selectAccess("guest");
    await userPage.clickSave();

    const result = await userModule.findById(2);
    should(result.OSMUser).eql("TestUser");
    should(result.mdWeeklyAuthor).eql("mdWeeklyAuthor");
    should(result.mailComment).eql(["DE", "EN"]);
    should(result.mailBlogLanguageStatusChange).eql(["DE", "EN"]);
  });
  it("should not validate a usermail if wrong user logged in", async function() {
    await userModule.createNewUser({ OSMUser: "TestValidate", emailInvalidation: "test@test.org", emailValidationKey: "123456789" });
    const osmbcApp = new OsmbcApp(driver);
    await osmbcApp.openMailValidationLink(2, "123456789");
    should(await osmbcApp.getErrorPage().getErrorTitle()).eql("Wrong User: expected >TestValidate< given >TheFive<");
  });
  it("should validate a usermail if correct user logged in", async function() {
    const osmbcApp = new OsmbcApp(driver);
    const errors = [];
    let result = await userModule.find({ OSMUser: "TheFive" });
    should(result.email).is.undefined();


    // Check Homepage for Missing Email Warning
    should(await osmbcApp.getMainPage().getMailAlertText()).eql("Please enter your email to receive comments and feedback here: Go to User Configuration");

    await osmbcApp.openUserPage(1);
    const userPage = osmbcApp.getUserPage();
    await userPage.fillEMail("test@test.org");
    await userPage.clickSave();

    should(mailChecker.calledOnce).be.true();

    // find verification link in email
    const mail = mailChecker.getCall(0).args[0].text;
    const link = mail.substring(mail.indexOf("[") + 1, mail.indexOf("]"));
    should(link).startWith("https://");

    // Check Homepage for Missing Verification Warning
    await osmbcApp.openMainPage();

    should(await osmbcApp.getMainPage().getMailAlertText()).eql("Waiting for email verification, have a look at the email with the title '[OSMBC] Welcome to OSMBC' in your inbox. Go to User Configuration");

    await osmbcApp.openLinkFromMail(link);
    result = await userModule.findById(1);

    // check that validation of email was done
    should(result.OSMUser).eql("TheFive");
    should(result.email).eql("test@test.org");
    should.not.exist(result.emailInvalidation);

    // Check Homepage for no Warning
    await osmbcApp.openMainPage();
    await testutil.expectHtml(driver, errors, "user", "home no warning");
    should(errors).eql([]);
  });
  it("should display & sort userlist", async function() {
    await userModule.createNewUser({ OSMUser: "Test1", access: "full", mdWeeklyAuthor: "b", color: "green" });
    await userModule.createNewUser({ OSMUser: "Test2", access: "full", mdWeeklyAuthor: "[a](https://a.a)", color: "blue" });
    await userModule.createNewUser({ OSMUser: "Test3", access: "denied" });
    await logModule.log({ user: "Test1", table: "article", blog: "Test", oid: "1", property: "field1" });
    await logModule.log({ user: "Test1", table: "article", blog: "Test", oid: "1", property: "field1" });
    await logModule.log({ user: "Test1", table: "article", blog: "Test", oid: "2", property: "field1" });
    await logModule.log({ user: "Test2", table: "article", blog: "Test", oid: "3", property: "field2" });
    await logModule.log({ user: "Test2", table: "article", blog: "Test", oid: "4", property: "field3" });
    await logModule.log({ user: "Test2", table: "article", blog: "Test", oid: "5", property: "field4" });
    await logModule.log({ user: "Test2", table: "article", blog: "Test", oid: "6", property: "comment1" });
    await logModule.log({ user: "Test2", table: "article", blog: "Test", oid: "6", property: "comment2" });
    await logModule.log({ user: "Test2", table: "article", blog: "Test", oid: "7", property: "comment1" });
    await logModule.log({ user: "Test2", table: "article", blog: "OtherTest", oid: "6", property: "field1" });


    const osmbcApp = new OsmbcApp(driver);

    await osmbcApp.openUserListPage("full");
    await osmbcApp.getUserListPage().clickSortByWeeklyAuthor();

    await testutil.expectHtml(driver, "user", "userList");
  });
  it("should find a user in the list by a part of the name", async function() {
    await userModule.createNewUser({ OSMUser: "FreshGuest", access: "guest" });
    await userModule.createNewUser({ OSMUser: "OtherGuest", access: "guest", SlackUser: "fresh-mm" });
    await userModule.createNewUser({ OSMUser: "Unrelated", access: "guest" });

    const osmbcApp = new OsmbcApp(driver);
    await osmbcApp.openUserListPage("guest");
    const userListPage = osmbcApp.getUserListPage();
    await userListPage.searchFor("fresh");
    should(await userListPage.getShownUserNames()).eql(["FreshGuest", "OtherGuest"]);
    should(await userListPage.getSearchCount()).eql("2 users found");

    // the filter (guests) stays, sorting keeps the search
    await userListPage.clickSortByWeeklyAuthor();
    should((await userListPage.getShownUserNames()).sort()).eql(["FreshGuest", "OtherGuest"]);
  });
});


