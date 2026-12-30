

import should from "should";
import language from "../model/language.js";




describe("model/language", function() {
  it("should get momen locale for EN", function (bddone) {
    should(language.momentLocale("EN")).eql("en-gb");
    bddone();
  });
  it("should return lids", function (bddone) {
    should(language.getLid()).deepEqual(["DE", "EN", "FR", "ES", "PT-PT"]);
    bddone();
  });
  it("should return alternative language strings for translators", function (bddone) {
    // see config.test.json for relating data
    should(language.deeplProSourceLang("en")).eql("EN");
    should(language.deeplProSourceLang("PT-PT")).eql("PT");
    should(language.deeplProTargetLang("PT-PT")).eql("PT-PT");
    should(language.deeplProFormality("DE")).eql("less");
    bddone();
  });
  it("should return the ISO code: isoCode, else the id", function () {
    should(language.isoCode("ES")).eql("es");
    should(language.isoCode("FR")).eql("fr");
    should(language.isoCode("PT-PT")).eql("pt-pt");
    should(language.isoCode("XX")).eql("xx");
  });
  it("should derive DeepL codes from the ISO code unless set", function () {
    const resolve = language.forTestOnly.resolveCodes;
    should(resolve({ lid: "CZ", isoCode: "cs" })).eql({ isoCode: "cs", deeplProSource: "CS", deeplProTarget: "CS" });
    should(resolve({ lid: "PT", isoCode: "pt-PT" })).eql({ isoCode: "pt-pt", deeplProSource: "PT", deeplProTarget: "PT-PT" });
    should(resolve({ lid: "EN", isoCode: "en", deeplProTarget: "EN-GB" })).eql({ isoCode: "en", deeplProSource: "EN", deeplProTarget: "EN-GB" });
    should(resolve({ lid: "PT-PT", deeplProSource: "PT" })).eql({ isoCode: "pt-pt", deeplProSource: "PT", deeplProTarget: "PT-PT" });
    should(resolve({ lid: "JP" })).eql({ isoCode: "jp", deeplProSource: "JP", deeplProTarget: "JP" });
  });
  it("should know ISO codes and reject country codes", function () {
    const known = language.forTestOnly.isKnownIsoCode;
    should(known("cs")).be.true();
    should(known("ja")).be.true();
    should(known("pt-pt")).be.true();
    should(known("cz")).be.false();
    should(known("jp")).be.false();
    should(known("not a code")).be.false();
  });
});
