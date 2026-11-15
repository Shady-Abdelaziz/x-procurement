'use strict';
// Calendar dates (delegation start/end, request dates) are YYYY-MM-DD in
// Asia/Riyadh. Timestamps are ISO 8601 UTC strings.

const riyadh = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit',
});

/** Today's date in Riyadh, as YYYY-MM-DD. */
function todayRiyadh(now = new Date()) {
  return riyadh.format(now);
}

/** Riyadh calendar date of an ISO timestamp. */
function riyadhDateOf(iso) {
  return riyadh.format(new Date(iso));
}

/** Add whole days to a YYYY-MM-DD date. */
function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Calendar days from a to b (b - a), both YYYY-MM-DD. */
function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

/** A real calendar day as YYYY-MM-DD; 2026-02-30 is not one (Date.parse would accept it). */
function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

module.exports = { todayRiyadh, riyadhDateOf, addDays, daysBetween, isDate };
