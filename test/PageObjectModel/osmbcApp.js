
import AdminPage from "../../test/PageObjectModel/adminPage.js";
import MainPage from "../../test/PageObjectModel/mainPage.js";
import UserPage from "../../test/PageObjectModel/userPage.js";
import BlogPage from "../../test/PageObjectModel/blogPage.js";
import ArticlePage from "../../test/PageObjectModel/articlePage.js";
import BlogDetailPage from "../../test/PageObjectModel/blogDetailPage.js";
import ErrorPage from "../../test/PageObjectModel/errorPage.js";
import UserListPage from "../../test/PageObjectModel/userListPage.js";
import BlogListPage from "../../test/PageObjectModel/blogListPage.js";
import SearchAndCollectPage from "../../test/PageObjectModel/searchAndCollectPage.js";
import InboxPage from "../../test/PageObjectModel/inboxPage.js";
import BlogStatisticPage from "../../test/PageObjectModel/blogStatisticPage.js";
import ConfigPage from "../../test/PageObjectModel/configPage.js";
import WikiPage from "../../test/PageObjectModel/wikiPage.js";
import HelpBotPage from "../../test/PageObjectModel/helpBotPage.js";
import GuestSubmissionsPage from "../../test/PageObjectModel/guestSubmissionsPage.js";
import { By, until } from "selenium-webdriver";
import util from "../../util/util.js";
import config from "../../config.js";

const osmbcLink = util.osmbcLink;


export default class OsmbcApp {
  constructor(driver) {
    this._driver = driver;
  }

  async openAdminPage() {
    await this._driver.get(osmbcLink("/osmbc/admin"));
  }

  async openMainPage() {
    await this._driver.get(osmbcLink("/osmbc"));
    await this._driver.wait(until.elementLocated(By.css("a.navbar-brand")), 5000);
  }

  async openUserPage(userId) {
    await this._driver.get(osmbcLink("/usert/" + userId));
  }

  async openMailValidationLink(userId, validationKey) {
    await this._driver.get(osmbcLink(`/usert/${userId}?validation=${validationKey}`));
  }

  // Links in mails point to the configured url (https, fixed port); the
  // test server of this run listens on http and its own port.
  async openLinkFromMail(link) {
    await this._driver.get(link.replace(/^https:\/\/localhost:\d+/, "http://localhost:" + config.getServerPort()));
  }

  // wiki index without id, else the page (path may carry ?edit etc.)
  async openWikiPage(id) {
    await this._driver.get(osmbcLink("/wiki" + (id ? "/" + id : "")));
  }

  async openArticlePage(articleId) {
    await this._driver.get(osmbcLink("/article/" + articleId));
  }

  async openGuestSubmissionsPage() {
    await this._driver.get(osmbcLink("/article/guest"));
  }

  async openHelpBotPage() {
    await this._driver.get(osmbcLink("/helpbot"));
  }

  async openBlogListPage(status) {
    await this._driver.get(osmbcLink("/blog/list" + (status ? "?status=" + status : "")));
  }

  async openBlogDetailPage(blog) {
    await this._driver.get(osmbcLink("/blog/edit/" + blog));
  }

  async openUserListPage(filter) {
    if (!filter) filter = "full";
    await this._driver.get(osmbcLink("/usert/list?access=" + filter));
  }


  getMainPage () {
    return new MainPage(this._driver);
  }

  getAdminPage () {
    return new AdminPage(this._driver);
  }

  getUserPage () {
    return new UserPage(this._driver);
  }

  getErrorPage () {
    return new ErrorPage(this._driver);
  }

  getUserListPage() {
    return new UserListPage(this._driver);
  }

  getBlogListPage() {
    return new BlogListPage(this._driver);
  }

  getBlogPage() {
    const blogPage = new BlogPage(this._driver);
    return blogPage;
  }

  getBlogDetailPage() {
    return new BlogDetailPage(this._driver);
  }

  getSearchAndCollectPage() {
    return new SearchAndCollectPage(this._driver);
  }

  getArticlePage() {
    return new ArticlePage(this._driver);
  }

  getConfigPage() {
    return new ConfigPage(this._driver);
  }

  getInboxPage() {
    return new InboxPage(this._driver);
  }

  getWikiPage() {
    return new WikiPage(this._driver);
  }

  getGuestSubmissionsPage() {
    return new GuestSubmissionsPage(this._driver);
  }

  getHelpBotPage() {
    return new HelpBotPage(this._driver);
  }

  getStatisticPage() {
    return new BlogStatisticPage(this._driver);
  }
};
