

import axios from "axios";
import moment from "moment";

import mdUtil from "../util/md_util.js";
import configModule from "../model/config.js";
import config from "../config.js";
import language from "../model/language.js";

import { lookupPlace, townName, townFromAddress, startPlacePrefill, stopPlacePrefill, forTestOnly as placesForTest } from "./calendarPlaces.js";

const osmbcDateFormat = config.getValue("CalendarDateFormat", { mustExist: true });


async function loadEvents() {
  const url = "https://osmcal.org/api/v2/events/";
  let json;
  try {
    const request = await axios.get(url, { timeout: 20000, maxContentLength: 20 * 1024 * 1024 });
    json = request.data;
  } catch (err) {
    // ignore error
  }
  if (!Array.isArray(json)) {
    throw new Error("osmcal did not reply with Eventlist");
  }
  return json;
}

/**
 * Adds town (in the calendar's language), country, country_code and venue
 * to the events, from the place cache or Nominatim. Call it for the events
 * that are shown only: Nominatim allows one request per second.
 * @param {Array<object>} events OSMCal events, changed in place
 * @param {string} lang language id of the calendar
 * @returns {Promise<Array<string>>} names of the events whose place is unknown
 *   (Nominatim failed or paused)
 */
async function addLocations(events, lang) {
  const isoCode = language.isoCode(lang);
  const missing = [];
  for (const event of events) {
    if (!event.location) continue;
    if (!event.location.coords) continue;
    const place = await lookupPlace(event.location.coords, event.name);
    if (!place) missing.push(event.name);
    const address = place && place.address;
    event.town = townName(place, isoCode);
    if (address && address.country) event.country = address.country;
    if (address && address.country_code) event.country_code = address.country_code;
    if (event.location.venue) event.venue = event.location.venue;
  }
  return missing;
}

/**
 * Text for editors when places are missing in a calendar (comment on the
 * event article, hint below the editor field). Never part of the
 * calendar text itself, so it is not exported.
 * @param {Array<string>} missing event names without place
 * @returns {string} the hint, "" if nothing is missing
 */
function missingPlacesHint(missing) {
  if (!missing || missing.length === 0) return "";
  const shown = missing.slice(0, 5).join(", ") + ((missing.length > 5) ? ", …" : "");
  return `Calendar: town and flag missing for ${missing.length} event(s) (${shown}), ` +
    "Nominatim did not answer (busy or not reachable). Regenerate the calendar later.";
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

/**
 * Generates the calendar table for a language.
 * @param {string} lang language id
 * @param {string|Date} blogStartDate start of the blog, the events are filtered from there
 * @returns {Promise<{md: string, missing: Array<string>}>} the markdown table
 *   and the names of the events whose place could not be looked up
 */
async function getEventCalendar(lang, blogStartDate) {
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
  let missing = [];

  try {
    events = await loadEvents();
    filter = ef[lang];
    // filter by date first (country filters need the location, so they
    // only apply in the second pass), then look up the shown events only
    filteredEvents = await filterEvents(events, filter, blogStartDate);
    missing = await addLocations(filteredEvents, lang);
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
  return { md: result, missing: missing };
}

async function getEventMd(lang, blogStartDate) {
  return (await getEventCalendar(lang, blogStartDate)).md;
}

function getEventMdCb(lang, blogStartDate, cb) {
  getEventMd(lang, blogStartDate)
    .then((result) => { return cb(null, result); })
    .catch((err) => { return cb(err); });
}

/**
 * Callback version of getEventCalendar.
 * @param {string} lang language id
 * @param {string|Date} blogStartDate start of the blog
 * @param {Function} cb (err, { md, missing })
 */
function getEventCalendarCb(lang, blogStartDate, cb) {
  getEventCalendar(lang, blogStartDate)
    .then((result) => { return cb(null, result); })
    .catch((err) => { return cb(err); });
}



export const forTestOnly = {};
forTestOnly.filterEvent = filterEvent;
forTestOnly.enrichData = enrichData;
forTestOnly.townFromAddress = townFromAddress;
forTestOnly.setNominatimDelay = placesForTest.setMinSpacing;
forTestOnly.resetNominatimPause = placesForTest.resetPause;
forTestOnly.clearPlaceCache = placesForTest.clearCache;

/**
 * Starts the nightly fill of the place cache from the OSMCal event list.
 */
function startCalendarPrefill() {
  startPlacePrefill(loadEvents);
}

const osmcalLoader = {
  getEventMd: getEventMd,
  getEventCalendar: getEventCalendar,
  getEventCalendarCb: getEventCalendarCb,
  missingPlacesHint: missingPlacesHint,
  startCalendarPrefill: startCalendarPrefill,
  stopCalendarPrefill: stopPlacePrefill,
  getEventMdCb: getEventMdCb,
  forTestOnly: forTestOnly

};
export default osmcalLoader;
