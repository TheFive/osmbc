// Places of OSMCal events: town names in every language and the country
// code, looked up through Nominatim (reverse geocoding) and cached per
// coordinate. One lookup with `namedetails=1` gives the names in all
// languages, so a place is asked once, not once per calendar language.
//
// Nominatim usage policy (https://operations.osmfoundation.org/policies/nominatim/):
// at most one request per second, an identifying User-Agent, results
// cached, regular jobs at most 4 requests per minute. A 429 is a warning
// before a longer block (403, formerly 509).

import axios from "axios";
import { scheduleJob } from "node-schedule";

import config from "../config.js";
import InternalCache from "../util/internalCache.js";
import _debug from "debug";
const debug = _debug("OSMBC:model:calendarPlaces");

const placeCache = new InternalCache({ file: "calendarplaces.cache", stdTTL: 60 * 24 * 60 * 60, checkperiod: 24 * 60 * 60 });

const userAgent = "OSMBC Calendar Generator (https://github.com/TheFive/osmbc)";
const backoffStatus = [403, 429, 509];
const backoffMs = 60 * 60 * 1000;
// spacing of the nightly job: regular scripts get at most 4 requests per minute
const prefillSpacingMs = 15 * 1000;

let minSpacingMs = 1000;
let queue = Promise.resolve();
let lastCall = -Infinity;
let pausedUntil = -Infinity;
let prefillJob = null;

// Nominatim puts the place name into the field that matches its place=* tag,
// largest first. Only big cities are place=city (e.g. Fulda is place=town).
const townFields = ["city", "town", "village", "municipality"];

/**
 * Picks the place name from a Nominatim reverse geocoding address.
 * @param {object|undefined} address the `address` object of a Nominatim answer
 * @returns {string} the name of the city, town, village or municipality, "" if none
 */
export function townFromAddress(address) {
  if (!address) return "";
  const field = townFields.find((f) => address[f]);
  return field ? address[field] : "";
}

/**
 * The town of a cached place in one language. If Nominatim's result is the
 * town itself, its OSM name in that language (`name:<iso>`, then the
 * language without region, then the local name); otherwise (a suburb or
 * quarter at this zoom) the local town name from the address.
 * @param {object|undefined} place a cached place ({ addresstype, namedetails, address })
 * @param {string} isoCode ISO language code, e.g. "de", "pt-PT"
 * @returns {string} the town name, "" if unknown
 */
export function townName(place, isoCode) {
  if (!place) return "";
  const names = place.namedetails;
  if (names && townFields.includes(place.addresstype)) {
    const code = (isoCode || "").toLowerCase();
    const base = code.split("-")[0];
    const key = Object.keys(names).find((k) => k.toLowerCase() === "name:" + code) ||
      Object.keys(names).find((k) => k.toLowerCase() === "name:" + base);
    if (key) return names[key];
    if (names.name) return names.name;
  }
  return townFromAddress(place.address);
}

function paused() {
  return performance.now() < pausedUntil;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Runs Nominatim calls one after the other with at least minSpacingMs
// between them, for all callers of the process. performance.now(), as
// tests mock Date.
function throttled(fn) {
  const run = queue.then(async () => {
    const wait = lastCall + minSpacingMs - performance.now();
    if (wait > 0) await sleep(wait);
    try {
      return await fn();
    } finally {
      lastCall = performance.now();
    }
  });
  queue = run.catch(() => {});
  return run;
}

function placeKey(coords) {
  return coords[1] + "," + coords[0];
}

/**
 * The cached place for OSMCal coordinates, without asking Nominatim.
 * @param {Array<number>} coords OSMCal coordinates [lon, lat]
 * @returns {object|undefined} the place, undefined if not cached
 */
export function cachedPlace(coords) {
  return placeCache.get(placeKey(coords));
}

async function fetchPlace(coords, label) {
  const url = "https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&namedetails=1" +
    "&lat=" + encodeURIComponent(coords[1]) + "&lon=" + encodeURIComponent(coords[0]);
  try {
    const response = await throttled(function () {
      // checked again here: an earlier request in the queue may have started the pause
      if (paused()) return Promise.resolve({ data: undefined });
      return axios.get(url, { timeout: 10000, headers: { "User-Agent": userAgent } });
    });
    return response.data;
  } catch (err) {
    const status = (err.response) ? err.response.status : err.code;
    config.logger.error(`Calendar: Nominatim lookup failed (${status}) for "${label}"`);
    if (backoffStatus.includes(status)) {
      pausedUntil = performance.now() + backoffMs;
      config.logger.error("Calendar: Nominatim asks to slow down, no lookups for one hour; places not in the cache stay empty");
    }
    return undefined;
  }
}

/**
 * The place for OSMCal coordinates: from the cache, else one Nominatim
 * lookup (queued, at least one second apart, none during a pause after
 * 429/403/509). Failures are logged and not cached.
 * @param {Array<number>} coords OSMCal coordinates [lon, lat]
 * @param {string} label event name for the log
 * @returns {Promise<object|undefined>} { addresstype, namedetails, address }, undefined if unknown
 */
export async function lookupPlace(coords, label) {
  const cached = cachedPlace(coords);
  if (cached !== undefined) return cached;
  if (paused()) return undefined;
  const loc = await fetchPlace(coords, label);
  if (!loc || loc.error) return undefined;
  const place = { addresstype: loc.addresstype, namedetails: loc.namedetails, address: loc.address };
  placeCache.set(placeKey(coords), place);
  return place;
}

/**
 * Fills the cache for all events whose place is not cached yet, spaced for
 * a regular job (4 requests per minute). Stops at a pause after 429/403/509.
 * @param {Array<object>} events OSMCal events
 * @param {number} [spacingMs] time between two lookups
 * @returns {Promise<{looked: number, failed: number}>} counts for the log
 */
export async function prefillPlaces(events, spacingMs = prefillSpacingMs) {
  const missing = events.filter((e) => e.location && e.location.coords && cachedPlace(e.location.coords) === undefined);
  const result = { looked: 0, failed: 0 };
  for (const event of missing) {
    if (paused()) break;
    if (result.looked > 0) await sleep(spacingMs);
    result.looked += 1;
    if (!await lookupPlace(event.location.coords, event.name)) result.failed += 1;
  }
  return result;
}

/**
 * Starts the nightly cache fill (`CalendarPlaceCache.scheduleCron`,
 * default 03:30; with `runOnStart` also a minute after the start).
 * Off with `CalendarPlaceCache.enabled: false`.
 * @param {Function} loadEvents async function returning the OSMCal events
 */
export function startPlacePrefill(loadEvents) {
  const raw = config.getValue("CalendarPlaceCache", { default: {} }) || {};
  if (raw.enabled === false) return;
  async function run() {
    try {
      const events = await loadEvents();
      const result = await prefillPlaces(events);
      if (result.looked > 0) config.logger.info(`Calendar: place cache filled, ${result.looked} lookups, ${result.failed} failed`);
    } catch (err) {
      config.logger.error("Calendar: place cache fill failed: " + err.message);
    }
  }
  prefillJob = scheduleJob(raw.scheduleCron || "30 3 * * *", run);
  if (raw.runOnStart !== false) setTimeout(run, 60 * 1000).unref();
  debug("place prefill scheduled");
}

/**
 * Stops the nightly cache fill.
 */
export function stopPlacePrefill() {
  if (prefillJob) prefillJob.cancel();
  prefillJob = null;
}

export const forTestOnly = {
  setMinSpacing(ms) { minSpacingMs = ms; },
  resetPause() { pausedUntil = -Infinity; },
  clearCache() { placeCache.flushAll(); }
};
