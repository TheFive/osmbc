

import fs from "fs";
import path from "path";
import config from "../config.js";
import should from "should";
import nock from "nock";
import mockdate from "mockdate";

import testutil from "../test/testutil.js";

import configModule from "../model/config.js";
import osmcalLoader from "../model/osmcalLoader.js";
import { townName, prefillPlaces, cachedPlace } from "../model/calendarPlaces.js";


async function doTest(option) {
  const inputFile = path.resolve(config.getDirName(), "test", "data", `osmcal_api_v2.${option.file}.json`);
  const input = JSON.parse(fs.readFileSync(inputFile));


  nock("https://osmcal.org")
    .get("/api/v2/events/")
    .reply(200, input.osmcal);
  for (const nominatimCall in input) {
    if (nominatimCall === "osmcal") continue;
    nock("https://nominatim.openstreetmap.org")
      .get(nominatimCall)
      .thrice()
      .reply(200, input[nominatimCall]);
  }
  mockdate.set(new Date(option.date));
  osmcalLoader.forTestOnly.clearPlaceCache();

  const result = await osmcalLoader.getEventMd(option.lang);
  testutil.expectTextFile(result, "data", `osmcal_result.${option.file}`,".txt");
}

describe("model/osmcalLoader", function () {
  before(function (bddone) {
    config.initialise();
    osmcalLoader.forTestOnly.setNominatimDelay(0);
    osmcalLoader.forTestOnly.clearPlaceCache();
    testutil.clearDB(bddone);
  });
  after(async function () {
    mockdate.reset();
    osmcalLoader.forTestOnly.setNominatimDelay(1000);
  });
  describe("getEventMD", function () {
    describe("broken API's", function () {
      it("[Q-REL-03.1] should handle error in OSMCAL API Call", async function () {
        nock("https://osmcal.org")
          .get("/api/v2/events/")
          .replyWithError("something unexpeced happened");
        const result = await osmcalLoader.getEventMd("EN");
        should(result).eql("|Venue|Where|What                               |Online|When|Country|\n|-----|-----|-----------------------------------|------|----|-------|\n|     |     |osmcal did not reply with Eventlist|      |    |       |\n");
      });
      it("should handle String as result in OSMCAL API Call", async function () {
        nock("https://osmcal.org")
          .get("/api/v2/events/")
          .reply(200, "string result");
        const result = await osmcalLoader.getEventMd("EN");
        should(result).eql("|Venue|Where|What                               |Online|When|Country|\n|-----|-----|-----------------------------------|------|----|-------|\n|     |     |osmcal did not reply with Eventlist|      |    |       |\n");
      });
      it("should handle non 200 results on osmcal API", async function () {
        nock("https://osmcal.org")
          .get("/api/v2/events/")
          .reply(300, "forbidden error");
        const result = await osmcalLoader.getEventMd("EN");
        should(result).eql("|Venue|Where|What                               |Online|When|Country|\n|-----|-----|-----------------------------------|------|----|-------|\n|     |     |osmcal did not reply with Eventlist|      |    |       |\n");
      });
      it("should handle non 200 results on nominatim API", async function () {
        nock("https://osmcal.org")
          .get("/api/v2/events/")
          .reply(200, [
            {
              name: "Mapping Party #23",
              url: "https://osmcal.org/event/23/",
              date: {
                start: "2020-05-24T12:00:00+09:00",
                end: "2020-05-24T14:00:00+09:00",
                human: "24th May 12:00–14:00",
                human_short: "24th May",
                whole_day: false
              },
              location: {
                short: "Osaka, Japan",
                detailed: "Tosabori-dori, Chuo, Osaka, Japan",
                coords: [
                  135.5023,
                  34.6931
                ],
                venue: "Cool Pub"
              },
              cancelled: true
            }
          ]);
        nock("https://nominatim.openstreetmap.org")
          .get("/reverse?format=jsonv2&zoom=10&namedetails=1&lat=34.6931&lon=135.5023")
          .reply(301, "misusage info or something else");
        mockdate.set(new Date("2020-05-20T19:00:00Z"));

        const result = await osmcalLoader.getEventMd("EN");
        should(result).match(/\|Cool Pub\|\s*\|~~Mapping Party #23~~.*\|\s*\|$/m);
      });
    });
    describe("Successfull Calls", function () {
      it("should generate a standard calendar in EN", async function () {
        await doTest({ file: "t1", date: "2020-05-20T19:00:00Z", lang: "EN" });
      });
      it("should generate a standard calendar in ES", async function () {
        await doTest({ file: "t2", date: "2020-05-20T19:00:00Z", lang: "ES" });
      });
      it("should generate handle timezones correct", async function () {
        await doTest({ file: "t2", date: "2020-05-20T22:00:00Z", lang: "ES" });
        await doTest({ file: "t2", date: "2020-05-20T02:00:00Z", lang: "ES" });
      });
      it("should generate canceled Events", async function () {
        await doTest({ file: "t3", date: "2020-05-20T19:00:00Z", lang: "ES" });
      });
    });
    describe("town column", function () {
      it("should show a place tagged as town (Fulda, #1181)", async function () {
        nock("https://osmcal.org")
          .get("/api/v2/events/")
          .reply(200, [{
            name: "1. OSM Stammtisch Fulda",
            url: "https://osmcal.org/event/5285/",
            date: {
              human: "22nd November 14:00 – 17:00",
              human_short: "22nd November",
              whole_day: false,
              start: "2026-11-22T14:00:00+01:00",
              end: "2026-11-22T17:00:00+01:00"
            },
            location: {
              short: "Fulda, Hesse, Germany",
              detailed: "Magrathea Laboratories e.V., 19, Rabanusstraße, Hesse, Germany",
              coords: [9.680761, 50.552258],
              venue: "Magrathea Laboratories e.V."
            }
          }]);
        nock("https://nominatim.openstreetmap.org")
          .get("/reverse?format=jsonv2&zoom=10&namedetails=1&lat=50.552258&lon=9.680761")
          .reply(200, {
            addresstype: "town",
            name: "Fulda",
            address: { town: "Fulda", county: "Landkreis Fulda", state: "Hesse", country: "Germany", country_code: "de" }
          });
        mockdate.set(new Date("2026-11-16T19:00:00Z"));

        const result = await osmcalLoader.getEventMd("EN");
        should(result).match(/\|Magrathea Laboratories e\.V\.\s*\|Fulda\s*\|/);
      });
    });
    describe("Nominatim usage", function () {
      function event(name, start, lon, lat) {
        return {
          name: name,
          date: { start: start },
          location: { short: name, coords: [lon, lat], venue: "Venue " + name }
        };
      }
      function place(town, code) {
        return { address: { city: town, country: town + "land", country_code: code } };
      }
      beforeEach(function () {
        osmcalLoader.forTestOnly.clearPlaceCache();
      });
      afterEach(function () {
        osmcalLoader.forTestOnly.setNominatimDelay(0);
        osmcalLoader.forTestOnly.resetNominatimPause();
        nock.cleanAll();
      });
      it("should look up only events in the blog's time range, spaced out, and go on after a failure", async function () {
        osmcalLoader.forTestOnly.setNominatimDelay(150);
        nock("https://osmcal.org")
          .get("/api/v2/events/")
          .reply(200, [
            event("Inrange", "2026-12-04T19:00:00+01:00", 1.5, 41.5),
            event("Failing", "2026-12-05T19:00:00+01:00", 2.5, 42.5),
            event("Second", "2026-12-06T19:00:00+01:00", 3.5, 43.5),
            event("Faraway", "2027-03-01T19:00:00+01:00", 4.5, 44.5)
          ]);
        const times = [];
        const nominatim = nock("https://nominatim.openstreetmap.org");
        nominatim.get("/reverse?format=jsonv2&zoom=10&namedetails=1&lat=41.5&lon=1.5")
          .reply(() => { times.push(performance.now()); return [200, place("Alpha", "fr")]; });
        nominatim.get("/reverse?format=jsonv2&zoom=10&namedetails=1&lat=42.5&lon=2.5")
          .reply(() => { times.push(performance.now()); return [500, "Internal Server Error"]; });
        nominatim.get("/reverse?format=jsonv2&zoom=10&namedetails=1&lat=43.5&lon=3.5")
          .reply(() => { times.push(performance.now()); return [200, place("Gamma", "it")]; });
        const faraway = nock("https://nominatim.openstreetmap.org")
          .get("/reverse?format=jsonv2&zoom=10&namedetails=1&lat=44.5&lon=4.5")
          .reply(200, place("Delta", "de"));
        mockdate.set(new Date("2026-11-29T08:00:00Z"));

        const calendar = await osmcalLoader.getEventCalendar("EN", "2026-11-29");
        const result = calendar.md;

        should(calendar.missing).eql(["Failing"]);
        should(faraway.isDone()).be.false();
        should(times.length).eql(3);
        should(times[1] - times[0]).be.aboveOrEqual(140);
        should(times[2] - times[1]).be.aboveOrEqual(140);
        should(result).match(/\|Venue Inrange\s*\|Alpha\s*\|.*\|🇫🇷\s*\|/);
        should(result).match(/\|Venue Failing\s*\|\s*\|/);
        should(result).match(/\|Venue Second\s*\|Gamma\s*\|.*\|🇮🇹\s*\|/);
        should(result).not.match(/Faraway/);
      });
    });
    describe("Nominatim asks to slow down", function () {
      beforeEach(function () {
        osmcalLoader.forTestOnly.clearPlaceCache();
      });
      afterEach(function () {
        osmcalLoader.forTestOnly.resetNominatimPause();
        nock.cleanAll();
      });
      for (const status of [429, 403, 509]) {
        it(`should pause all lookups after ${status}, also for the next calendar`, async function () {
          const events = [1, 2, 3].map((i) => ({
            name: "Event" + i,
            date: { start: `2026-12-0${3 + i}T19:00:00+01:00` },
            location: { short: "x", coords: [i + 0.25, 40 + i + 0.25], venue: "Venue" + i }
          }));
          nock("https://osmcal.org").get("/api/v2/events/").twice().reply(200, events);
          const nominatim = nock("https://nominatim.openstreetmap.org")
            .get(/\/reverse.*/)
            .reply(status, "slow down");
          const more = nock("https://nominatim.openstreetmap.org")
            .get(/\/reverse.*/)
            .reply(200, { address: { city: "Should not be asked", country_code: "xx" } });
          mockdate.set(new Date("2026-11-29T08:00:00Z"));

          const first = await osmcalLoader.getEventMd("EN", "2026-11-29");
          const second = await osmcalLoader.getEventMd("DE", "2026-11-29");

          should(nominatim.isDone()).be.true();
          should(more.isDone()).be.false();
          should(first).match(/Event3/);
          should(second).match(/Event3/);
          should(first + second).not.match(/Should not be asked/);
        });
      }
    });
    describe("town names per language", function () {
      const milano = {
        addresstype: "city",
        name: "Milano",
        namedetails: { name: "Milano", "name:de": "Mailand", "name:pt": "Milão", "name:pt-BR": "Milão (BR)" },
        address: { city: "Milano", country: "Italia", country_code: "it" }
      };
      beforeEach(function () {
        osmcalLoader.forTestOnly.clearPlaceCache();
      });
      afterEach(function () {
        nock.cleanAll();
      });
      it("should look up a place once and name it in each calendar language", async function () {
        const event = {
          name: "Field mapping",
          date: { start: "2026-12-04T19:00:00+01:00" },
          location: { short: "Milano", coords: [9.229085, 45.479073], venue: "Politecnico" }
        };
        nock("https://osmcal.org").get("/api/v2/events/").twice().reply(200, [event]);
        const nominatim = nock("https://nominatim.openstreetmap.org")
          .get("/reverse?format=jsonv2&zoom=10&namedetails=1&lat=45.479073&lon=9.229085")
          .once()
          .reply(200, milano);
        mockdate.set(new Date("2026-11-29T08:00:00Z"));

        const de = await osmcalLoader.getEventMd("DE", "2026-11-29");
        const es = await osmcalLoader.getEventMd("ES", "2026-11-29");

        should(nominatim.isDone()).be.true();
        should(de).match(/\|Politecnico\s*\|Mailand\s*\|/);
        should(es).match(/\|Politecnico\s*\|Milano\s*\|/);
      });
      it("should pick the name by ISO code, without region, then the local name", function () {
        should(townName(milano, "de")).eql("Mailand");
        should(townName(milano, "pt-pt")).eql("Milão");
        should(townName(milano, "pt-br")).eql("Milão (BR)");
        should(townName(milano, "cz")).eql("Milano");
        should(townName(undefined, "de")).eql("");
      });
      it("should take the local town of the address if the result is not the town itself", function () {
        const suburb = {
          addresstype: "suburb",
          namedetails: { name: "Quartier Latin", "name:de": "Lateinisches Viertel" },
          address: { suburb: "Quartier Latin", city: "Paris", country_code: "fr" }
        };
        should(townName(suburb, "de")).eql("Paris");
      });
    });
    describe("nightly place cache fill", function () {
      function event(i) {
        return { name: "Event" + i, location: { coords: [i + 0.125, 30 + i + 0.125] } };
      }
      beforeEach(function () {
        osmcalLoader.forTestOnly.clearPlaceCache();
      });
      afterEach(function () {
        osmcalLoader.forTestOnly.resetNominatimPause();
        nock.cleanAll();
      });
      it("should look up only uncached places, spaced out", async function () {
        const times = [];
        const nominatim = nock("https://nominatim.openstreetmap.org");
        for (const i of [1, 2]) {
          nominatim.get(`/reverse?format=jsonv2&zoom=10&namedetails=1&lat=${30 + i + 0.125}&lon=${i + 0.125}`)
            .reply(() => { times.push(performance.now()); return [200, { addresstype: "town", namedetails: { name: "T" + i }, address: { town: "T" + i, country_code: "de" } }]; });
        }
        const first = await prefillPlaces([event(1)], 0);
        const second = await prefillPlaces([event(1), event(2), { name: "online" }], 120);

        should(first).eql({ looked: 1, failed: 0 });
        should(second).eql({ looked: 1, failed: 0 });
        should(cachedPlace(event(2).location.coords).address.town).eql("T2");
        should(nominatim.isDone()).be.true();
      });
      it("[Q-REL-03.2] should stop after Nominatim asks to slow down", async function () {
        const nominatim = nock("https://nominatim.openstreetmap.org");
        nominatim.get(/\/reverse.*/).reply(429, "slow down");
        const more = nock("https://nominatim.openstreetmap.org").get(/\/reverse.*/).reply(200, {});

        const result = await prefillPlaces([event(3), event(4), event(5)], 0);

        should(result).eql({ looked: 1, failed: 1 });
        should(more.isDone()).be.false();
      });
      it("should wait the given time between two lookups", async function () {
        const times = [];
        const nominatim = nock("https://nominatim.openstreetmap.org");
        nominatim.get(/\/reverse.*/).twice()
          .reply(() => { times.push(performance.now()); return [200, { addresstype: "town", namedetails: { name: "X" }, address: { town: "X" } }]; });

        await prefillPlaces([event(6), event(7)], 150);

        should(times.length).eql(2);
        should(times[1] - times[0]).be.aboveOrEqual(140);
      });
    });
    describe("missingPlacesHint", function () {
      it("should be empty without missing places", function () {
        should(osmcalLoader.missingPlacesHint([])).eql("");
        should(osmcalLoader.missingPlacesHint(undefined)).eql("");
      });
      it("should name at most five events", function () {
        should(osmcalLoader.missingPlacesHint(["a", "b", "c", "d", "e", "f"])).eql(
          "Calendar: town and flag missing for 6 event(s) (a, b, c, d, e, …), Nominatim did not answer (busy or not reachable). Regenerate the calendar later.");
      });
    });
    describe("Successfull Calls Missing Values", function () {
      it("should generate canceled Events", async function () {
        await doTest({ file: "t4", date: "2020-05-20T19:00:00Z", lang: "ES" });
      });
    });
  });
  describe("filterEvent", function () {
    beforeEach(async function () {
      mockdate.set(new Date("2015-12-06"));
    });
    afterEach(async function () {
      mockdate.reset();
    });
    it("should filter a one day event, thats not big", async function () {
      const filterTest = osmcalLoader.forTestOnly.filterEvent;
      // clock is set to "2015-12-06" !!
      const option = { date: 0, duration: 14, big_duration: 21 };

      should(filterTest({ date: { start: "2015-12-05" } }, option)).be.True();
      should(filterTest({ date: { start: "2015-12-06" } }, option)).be.False();
      should(filterTest({ date: { start: "2015-12-08" } }, option)).be.False();
      should(filterTest({ date: { start: "2015-12-20" } }, option)).be.False();
      should(filterTest({ date: { start: "2015-12-31" } }, option)).be.True();
    });
    it("should filter a one day event, thats big", async function () {
      const filterTest = osmcalLoader.forTestOnly.filterEvent;
      // clock is set to "2015-12-06" !!
      const option = { date: 0, duration: 14, big_duration: 21 };

      should(filterTest({ date: { start: "2015-12-05" }, big: true }, option)).be.True();
      should(filterTest({ date: { start: "2015-12-06" }, big: true }, option)).be.False();
      should(filterTest({ date: { start: "2015-12-08" }, big: true }, option)).be.False();
      should(filterTest({ date: { start: "2015-12-27" }, big: true }, option)).be.False();
      should(filterTest({ date: { start: "2015-12-31" }, big: true }, option)).be.True();
    });
    it("should filter a three day event, thats not big", async function () {
      const filterTest = osmcalLoader.forTestOnly.filterEvent;
      // clock is set to "2015-12-06" !!
      const option = { date: 0, duration: 14, big_duration: 21 };
      should(filterTest({ date: { start: "2015-12-02", end: "2015-12-05" } }, option)).be.True();
      should(filterTest({ date: { start: "2015-12-05", end: "2015-12-07" } }, option)).be.False();
      should(filterTest({ date: { start: "2015-12-06", end: "2015-12-08" } }, option)).be.False();
      should(filterTest({ date: { start: "2015-12-20", end: "2015-12-23" } }, option)).be.False();
      should(filterTest({ date: { start: "2015-12-21", end: "2015-12-22" } }, option)).be.True();
    });
    it("should filter a three day event, thats big", async function () {
      const filterTest = osmcalLoader.forTestOnly.filterEvent;
      // clock is set to "2015-12-06" !!
      const option = { date: 0, duration: 14, big_duration: 21 };
      should(filterTest({ date: { start: "2015-12-02", end: "2015-12-05" }, big: true }, option)).be.True();
      should(filterTest({ date: { start: "2015-12-05", end: "2015-12-07" }, big: true }, option)).be.False();
      should(filterTest({ date: { start: "2015-12-06", end: "2015-12-08" }, big: true }, option)).be.False();
      should(filterTest({ date: { start: "2015-12-20", end: "2015-12-23" }, big: true }, option)).be.False();
      should(filterTest({ date: { start: "2015-12-27", end: "2015-12-29" }, big: true }, option)).be.False();
      should(filterTest({ date: { start: "2015-12-28", end: "2015-12-31" }, big: true }, option)).be.True();
    });
    it("[ART-14.2] should filter with included countries", async function () {
      const filterTest = osmcalLoader.forTestOnly.filterEvent;
      // clock is set to "2015-12-06" !!
      const option = { date: 0, duration: 14, big_duration: 21, includeCountries: ["DE"] };

      should(filterTest({ date: { start: "2015-12-05" }, country_code: "DE", big: true }, option)).be.True();
      should(filterTest({ date: { start: "2015-12-06" }, country_code: "DE", big: true }, option)).be.False();
      should(filterTest({ date: { start: "2015-12-08" }, big: true }, option)).be.False(); // no country given, filter does not work
      should(filterTest({ date: { start: "2015-12-08" }, country_code: "DE", big: true }, option)).be.False();
      should(filterTest({ date: { start: "2015-12-08" }, country_code: "UK", big: true }, option)).be.True();
    });
    it("[ART-14.2] should filter with excluded countries", async function () {
      const filterTest = osmcalLoader.forTestOnly.filterEvent;
      // clock is set to "2015-12-06" !!
      const option = { date: 0, duration: 14, big_duration: 21, excludeCountries: ["DE"] };

      should(filterTest({ date: { start: "2015-12-05" }, country_code: "DE", big: true }, option)).be.True();
      should(filterTest({ date: { start: "2015-12-06" }, country_code: "DE", big: true }, option)).be.True();
      should(filterTest({ date: { start: "2015-12-08" }, big: true }, option)).be.False(); // no country given, filter does not work
      should(filterTest({ date: { start: "2015-12-08" }, country_code: "DE", big: true }, option)).be.True();
      should(filterTest({ date: { start: "2015-12-08" }, country_code: "UK", big: true }, option)).be.False();
    });
    it("[ART-14.2] should compare whole country codes, upper or lower case", function () {
      const isFiltered = (country_code, option) => osmcalLoader.forTestOnly.filterEvent({ date: { start: "2015-12-08" }, country_code }, option);
      for (const excludeCountries of ["US, gb", "us,GB", ["US", "gb"]]) {
        should(isFiltered("us", { excludeCountries })).be.True();
        should(isFiltered("gb", { excludeCountries })).be.True();
        should(isFiltered("de", { excludeCountries })).be.False();
      }
      should(isFiltered("us", { includeCountries: "US" })).be.False();
      should(isFiltered("de", { includeCountries: "US" })).be.True();
      should(isFiltered("sb", { excludeCountries: "us,bg" })).be.False();
      should(isFiltered("de", { includeCountries: "", excludeCountries: null })).be.False();
    });
    it("should filter based on Start Date", async function () {
      const filterTest = osmcalLoader.forTestOnly.filterEvent;
      // clock is set to "2015-12-06" !!
      const option = { date: 0, duration: 14, big_duration: 21, daysAfterBlogStart: 5 };
      const blogStartDate = "2015-12-11 12:00";

      should(filterTest({ date: { start: "2015-12-05" }, big: false }, option, blogStartDate)).be.True();
      should(filterTest({ date: { start: "2015-12-06" }, big: true }, option, blogStartDate)).be.True();
      should(filterTest({ date: { start: "2015-12-17" }, big: true }, option, blogStartDate)).be.False();
      should(filterTest({ date: { start: "2015-12-20" }, big: true }, option, blogStartDate)).be.False();
      should(filterTest({ date: { start: "2016-01-01" }, big: false }, option, blogStartDate)).be.True();
      should(filterTest({ date: { start: "2016-12-31" }, big: true }, option, blogStartDate)).be.True();
    });
  });
  describe("townFromAddress", function () {
    const townFromAddress = osmcalLoader.forTestOnly.townFromAddress;
    it("should take city, town, village or municipality", function () {
      should(townFromAddress({ city: "Berlin" })).eql("Berlin");
      should(townFromAddress({ town: "Fulda" })).eql("Fulda");
      should(townFromAddress({ village: "Kleinsassen" })).eql("Kleinsassen");
      should(townFromAddress({ municipality: "Hilders" })).eql("Hilders");
    });
    it("should prefer city over the smaller place types", function () {
      should(townFromAddress({ village: "V", town: "T", city: "C" })).eql("C");
      should(townFromAddress({ village: "V", town: "T" })).eql("T");
    });
    it("should return an empty string without a place name", function () {
      should(townFromAddress({ county: "Landkreis Fulda", state: "Hesse" })).eql("");
      should(townFromAddress(undefined)).eql("");
    });
  });
  describe("enrichData (country_flag)", function () {
    function flagFor(event) {
      osmcalLoader.forTestOnly.enrichData([event], "EN");
      return event.country_flag;
    }
    it("[ART-14.1] should build the flag from the ISO country code", function () {
      should(flagFor({ country_code: "de" })).eql("🇩🇪");
      should(flagFor({ country_code: "gb" })).eql("🇬🇧");
      should(flagFor({ country_code: "JP" })).eql("🇯🇵");
    });
    it("[ART-14.1] should leave a value that is no two-letter code unchanged", function () {
      for (const code of ["not_a_code", "deu", "d1", ""]) should(flagFor({ country_code: code })).eql(code);
    });
    it("[ART-14.1] should show no flag if the place is unknown", function () {
      should(flagFor({})).be.undefined();
    });
  });
});
