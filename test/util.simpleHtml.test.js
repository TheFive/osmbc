import should from "should";
import { helpMenuHref, imageOrText, simpleHtml } from "../util/simpleHtml.js";

describe("util/simpleHtml", function() {
  describe("simpleHtml", function() {
    it("should keep what the team line and the calendar footer use", function () {
      const line = "<p align=\"right\"><i>This weeklyOSM was <a href=\"https://umap.example.org/#2/8.4/108.3\"> produced</a> by <b>A</b>, <strong>B</strong> &amp; <em>C</em>.<br />Bye</i></p>\n";
      should(simpleHtml(line)).eql(line);
    });
    it("[Q-SEC-05.1] should remove scripts, handlers and other tags", function () {
      should(simpleHtml("<p onclick=\"alert(1)\" class=\"x\" data-redraw=\"/x\">a<script>alert(1)</script></p>")).eql("<p>a</p>");
      should(simpleHtml("<img src=x onerror=alert(1)><form><button>b</button></form>")).eql("b");
      should(simpleHtml("<a href=\"javascript:alert(1)\">c</a>")).eql("<a>c</a>");
    });
    it("should give an empty text for a missing one", function () {
      should(simpleHtml(undefined)).eql("");
      should(simpleHtml(null)).eql("");
    });
  });
  describe("imageOrText", function() {
    it("should keep an image and a character", function () {
      should(imageOrText("<img src=\"/images/osmcal.png\" height=\"16\" width=\"16\"/>")).eql("<img src=\"/images/osmcal.png\" height=\"16\" width=\"16\" />");
      should(imageOrText("🇩🇪")).eql("🇩🇪");
      should(imageOrText(undefined)).eql("");
    });
    it("[Q-SEC-05.2] should remove everything else", function () {
      should(imageOrText("<img src=\"/x.svg\" onerror=\"alert(1)\">")).eql("<img src=\"/x.svg\" />");
      should(imageOrText("<script>alert(1)</script><a href=\"https://x.org\">flag</a>")).eql("flag");
    });
  });
  describe("helpMenuHref", function() {
    it("should accept http(s) and paths of this OSMBC", function () {
      should(helpMenuHref("https://example.org/a", "/beta")).eql("https://example.org/a");
      should(helpMenuHref("~/wiki", "/beta")).eql("/beta/wiki");
    });
    it("[Q-SEC-05.3] should refuse everything else", function () {
      for (const target of ["javascript:alert(1)", " javascript:alert(1)", "data:text/html,x", "/wiki", "", undefined, 5]) {
        should(helpMenuHref(target, "")).be.undefined();
      }
    });
  });
});
