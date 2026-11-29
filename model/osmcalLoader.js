

import axios from "axios";
import moment from "moment";

import mdUtil from "../util/md_util.js";
import configModule from "../model/config.js";
import config from "../config.js";
import language from "../model/language.js";

import InternalCache from "../util/internalCache.js";

const nominatimCache = new InternalCache({ file: "nominatim.cache", stdTTL: 21 * 24 * 60 * 60, checkperiod: 24 * 60 * 60 });

const osmbcDateFormat = config.getValue("CalendarDateFormat", { mustExist: true });


// Nominatim puts the place name into the field that matches its place=* tag,
// largest first. Only big cities are place=city (e.g. Fulda is place=town).
const townFields = ["city", "town", "village", "municipality"];

/**
 * Picks the place name from a Nominatim reverse geocoding address.
 * @param {object|undefined} address the `address` object of a Nominatim answer
 * @returns {string} the name of the city, town, village or municipality, "" if none
 */
function townFromAddress(address) {
  if (!address) return "";
  const field = townFields.find((f) => address[f]);
  return field ? address[field] : "";
}

// Nominatim usage policy: at most one request per second, identify the app.
// https://operations.osmfoundation.org/policies/nominatim/
const nominatimUserAgent = "OSMBC Calendar Generator (https://github.com/TheFive/osmbc)";
let nominatimDelayMs = 1000;
let nominatimQueue = Promise.resolve();
let lastNominatimCall = -Infinity;

// Nominatim answers 429 as a warning before it blocks an IP for longer
// (403, formerly 509). After such an answer OSMBC asks nothing for an hour.
const nominatimBackoffStatus = [403, 429, 509];
const nominatimBackoffMs = 60 * 60 * 1000;
let nominatimPausedUntil = -Infinity;

function nominatimPaused() {
  return performance.now() < nominatimPausedUntil;
}

/**
 * Runs Nominatim calls one after the other with at least `nominatimDelayMs`
 * between them, also across languages generated at the same time.
 * Uses performance.now(), as tests mock Date.
 * @param {Function} fn async function doing one request
 * @returns {Promise<*>} the result of fn
 */
function throttledNominatim(fn) {
  const run = nominatimQueue.then(async () => {
    const wait = lastNominatimCall + nominatimDelayMs - performance.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    try {
      return await fn();
    } finally {
      lastNominatimCall = performance.now();
    }
  });
  nominatimQueue = run.catch(() => {});
  return run;
}

async function loadEvents() {
  const url = "https://osmcal.org/api/v2/events/";
  let json;
  try {
    const request = await axios.get(url, { timeout: 20000 });
    json = request.data;
  } catch (err) {
    // ignore error
  }
  if (!Array.isArray(json)) {
    throw new Error("osmcal did not reply with Eventlist");
  }
  return json;
}

async function reverseGeocode(event, lang) {
  const requestString = "https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&lat=" + encodeURI(event.location.coords[1]) +
    "&lon=" + encodeURI(event.location.coords[0]) +
    "&accept-language=" + lang;

  let loc = nominatimCache.get(requestString);
  if (loc !== undefined) return loc;
  if (nominatimPaused()) return undefined;
  try {
    const request = await throttledNominatim(function () {
      // checked again here: an earlier request in the queue may have started the pause
      if (nominatimPaused()) return Promise.resolve({ data: undefined });
      return axios.get(requestString, { timeout: 10000, headers: { "User-Agent": nominatimUserAgent } });
    });
    loc = request.data;
  } catch (err) {
    const status = (err.response) ? err.response.status : err.code;
    config.logger.error(`Calendar: Nominatim lookup failed (${status}) for "${event.name}"`);
    if (nominatimBackoffStatus.includes(status)) {
      nominatimPausedUntil = performance.now() + nominatimBackoffMs;
      config.logger.error("Calendar: Nominatim asks to slow down, no lookups for one hour; places not in the cache stay empty");
    }
    return undefined;
  }
  if (loc && !loc.error) nominatimCache.set(requestString, loc);
  return loc;
}

/**
 * Adds town, country, country_code and venue from Nominatim to the events.
 * Call it for the events that are shown only: Nominatim allows one request
 * per second.
 * @param {Array<object>} events OSMCal events, changed in place
 * @param {string} lang language for the place names
 */
async function addLocations(events, lang) {
  for (const event of events) {
    if (!event.location) continue;
    if (!event.location.coords) continue;
    const loc = await reverseGeocode(event, lang);
    event.town = townFromAddress(loc && loc.address);
    if (loc && loc.address && loc.address.country) event.country = loc.address.country;
    if (loc && loc.address && loc.address.country_code) event.country_code = loc.address.country_code;
    if (event.location.venue) event.venue = event.location.venue;
  }
}

async function filterEvents(events, filter, blogStartDate) {
  const result = [];
  let event;
  for (event of events) {
    if (!filterEvent(event, filter, blogStartDate)) result.push(event);
  }
  return result;
}



function filterEvent(event, option, blogStartDate) {
  let date = new moment();


  const startDate = moment(event.date && event.date.start);
  let endDate = startDate.clone();
  if (event.date && typeof event.date.end !== "undefined") endDate = moment(event.date.end);

  let daysAfterBlogStart = 0;
  const optionDiff = (option) ? parseInt(option.daysAfterBlogStart) : daysAfterBlogStart;
  if (!Number.isNaN(optionDiff)) {
    daysAfterBlogStart = optionDiff;
  }
  date = (new moment(blogStartDate)).add(daysAfterBlogStart, "day");

  let duration = 15;
  if (option && option.duration && option.duration !== "") {
    duration = parseInt(option.duration);
  }
  let bigDuration = 23;
  if (option && option.big_duration && option.big_duration !== "") {
    bigDuration = parseInt(option.big_duration);
  }
  const from = date.clone();
  const to = date.clone().add(duration, "days");
  const toForBig = date.clone().add(bigDuration, "days");

  // until in two weeks
  let filtered = false;

  if (endDate.isBefore(from, "day")) filtered = true;
  if (startDate.isAfter(toForBig, "day")) filtered = true;

  if (option && option.includeCountries && event.country_code &&
    option.includeCountries.indexOf(event.country_code) < 0) filtered = true;

  if (option && option.excludeCountries && event.country_code &&
    option.excludeCountries.indexOf(event.country_code) >= 0) filtered = true;


  if (!event.big && startDate.isAfter(to)) filtered = true;
  return filtered;
}

function enrichData(json, lang) {
  const ct = configModule.getConfig("calendartranslation");
  const cf = configModule.getConfig("calendarflags");

  if (!Array.isArray(json)) return;

  if (json.length === 0) return;

  if (typeof json[0] !== "object") return;

  let event;
  for (event of json) {
    // convert online venue to binary online flag
    let online = false;
    if (event.location && ct.locationNoTranslation && ct.locationNoTranslation.indexOf(event.location.venue) >= 0) online = true;
    event.online = online;

    if (event.cancelled) {
      event.name = "~~" + event.name + "~~";
    }

    if (event.url) {
      event.name = event.name + ` [:osmcalpic:](${event.url})`;
    }


    // convert date
    let dateString;
    const sd = moment.parseZone(event.date && event.date.start);
    const ed = moment.parseZone(event.date && event.date.end);
    sd.locale(language.momentLocale(lang));
    ed.locale(language.momentLocale(lang));

    if (event.date && event.date.start) {
      dateString = sd.format(osmbcDateFormat);
    }
    if (event.date && event.date.end) {
      if ((sd.startOf("day").isBefore(ed.startOf("day")))) {
        dateString = sd.format(osmbcDateFormat) + " - " + ed.format(osmbcDateFormat);
      }
    }
    event.dateString = dateString;

    // generate Calendar Flags
    event.country_flag = event.country_code;
    if (cf[event.country_code]) {
      const mdFlag = cf[event.country_code];
      if (mdFlag.substr(0, 8) === "https://" || mdFlag.substr(0, 7) === "http://" || mdFlag.substr(0, 1) === "/") {
        event.country_flag = `![](${mdFlag})`;
      } else {
        event.country_flag = mdFlag;
      }
    }

    if (event.online) {
      if (cf.online) event.online = `![online](${cf.online})`;
      else event.online = "✓";
    } else event.online = "";
  }
}

async function getEventMd(lang, blogStartDate) {
  const ef = configModule.getConfig("eventsfilter");
  const ct = configModule.getConfig("calendartranslation");
  let venueName = "Venue";
  if (ct.venue && ct.venue[lang]) venueName = ct.venue[lang];
  let townName = "Town";
  if (ct.town && ct.town[lang]) townName = ct.town[lang];
  let countryName = "Country";
  if (ct.country && ct.country[lang]) countryName = ct.country[lang];
  let titleName = "Title";
  if (ct.title && ct.title[lang]) titleName = ct.title[lang];
  let dateName = "Date";
  if (ct.date && ct.date[lang]) dateName = ct.date[lang];
  let onlineName = "Online";
  if (ct.online && ct.online[lang]) onlineName = ct.online[lang];

  let events;
  let filter;
  let filteredEvents;

  try {
    events = await loadEvents();
    filter = ef[lang];
    // filter by date first (country filters need the location, so they
    // only apply in the second pass), then look up the shown events only
    filteredEvents = await filterEvents(events, filter, blogStartDate);
    await addLocations(filteredEvents, lang);
    filteredEvents = await filterEvents(filteredEvents, filter, blogStartDate);
  } catch (err) {
    let errmessage = "Calendar could not be generated";
    if (err.message) errmessage = err.message;
    filteredEvents = [{ name: errmessage }];
    if (process.NODE_ENV !== "test") console.info(err);
  }



  enrichData(filteredEvents, lang);

  let tableColumns = ["venue", "town", "title", "online", "date", "country"];
  // ["town", "name", "online", "dateString", "country_flag"]
  const tableColumnsMap = {
    country_flag: countryName,
    town: townName,
    name: titleName,
    online: onlineName,
    dateString: dateName,
    venue: venueName
  };
  const fieldColumnMap = {
    town: "town",
    title: "name",
    online: "online",
    date: "dateString",
    country: "country_flag",
    venue: "venue"
  };
  if (ct.table) tableColumns = ct.table;
  const table = [];
  for (const k of tableColumns) {
    table.push({
      field: fieldColumnMap[k],
      name: (tableColumnsMap[fieldColumnMap[k]]) ?? ""
    });
  }
  const result = mdUtil.mdTable(filteredEvents, table);
  return result;
}

function getEventMdCb(lang, blogStartDate, cb) {
  getEventMd(lang, blogStartDate)
    .then((result) => { return cb(null, result); })
    .catch((err) => { return cb(err); });
}



export const forTestOnly = {};
forTestOnly.filterEvent = filterEvent;
forTestOnly.enrichData = enrichData;
forTestOnly.townFromAddress = townFromAddress;
forTestOnly.setNominatimDelay = function (ms) { nominatimDelayMs = ms; };
forTestOnly.resetNominatimPause = function () { nominatimPausedUntil = -Infinity; };

const osmcalLoader = {
  getEventMd: getEventMd,
  getEventMdCb: getEventMdCb,
  forTestOnly: forTestOnly

};
export default osmcalLoader;
