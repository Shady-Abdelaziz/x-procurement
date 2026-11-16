'use strict';
// Split and duplicate detection. FIN-POL-007 rule 1: the limit applies to the
// total of one need. A split flag does not block anything; it raises the
// request's approval level so the person whose authority the combined total
// needs makes the call.

const { levelFor, CURRENT } = require('./rules');
const { daysBetween } = require('./dates');

const SPLIT_WINDOW_DAYS = 7; // splits found in the data were same-day; 7 leaves room for "next week's" order
const DUP_WINDOW_DAYS = 3;
// Amounts within 0.1%. The duplicates in the data have identical amounts; 1%
// also caught per-floor orders (9,465.71 vs 9,490), which are splits, not copies.
const DUP_TOLERANCE = 0.001;

/**
 * newReq / recent items: { id, requester_id, project_id, supplier_id, amount, date (YYYY-MM-DD) }
 * `recent` must already exclude cancelled, rejected and returned requests.
 * policy: the approval policy to judge by (the current one unless replaying old data).
 * Returns [{ type: 'split'|'duplicate', relatedIds, combined, requiredLevel }].
 */
function detect(newReq, recent, policy = CURRENT) {
  const flags = [];
  const others = recent.filter((r) => r.id !== newReq.id);

  const inWindow = (r, days) => {
    const gap = daysBetween(r.date, newReq.date);
    return gap >= 0 && gap <= days;
  };

  // Split: same supplier, same requester or project, within the window, and
  // each piece no bigger (in approval level) than the new request. Pieces that
  // already needed a higher level were not split to avoid anything.
  const ownLevel = levelFor(newReq.amount, policy);
  const pieces = others.filter((r) => r.supplier_id === newReq.supplier_id
    && (r.requester_id === newReq.requester_id || r.project_id === newReq.project_id)
    && inWindow(r, SPLIT_WINDOW_DAYS)
    && levelFor(r.amount, policy) <= ownLevel);
  if (pieces.length) {
    const combined = pieces.reduce((s, r) => s + r.amount, newReq.amount);
    const combinedLevel = levelFor(combined, policy);
    if (combinedLevel > ownLevel) {
      flags.push({ type: 'split', relatedIds: pieces.map((r) => r.id), combined, requiredLevel: combinedLevel });
    }
  }

  // Duplicate: same requester and supplier, near-equal amount, within 3 days.
  // Item text is not compared: the same item is spelled differently.
  const dups = others.filter((r) => r.requester_id === newReq.requester_id
    && r.supplier_id === newReq.supplier_id
    && inWindow(r, DUP_WINDOW_DAYS)
    && Math.abs(r.amount - newReq.amount) <= DUP_TOLERANCE * Math.max(r.amount, newReq.amount));
  if (dups.length) {
    flags.push({ type: 'duplicate', relatedIds: dups.map((r) => r.id), combined: null, requiredLevel: null });
  }

  return flags;
}

/** The level a request must be approved at, given its flags. */
function effectiveLevel(amount, flags, policy = CURRENT) {
  return Math.max(levelFor(amount, policy), ...flags.map((f) => f.requiredLevel || 0));
}

module.exports = { SPLIT_WINDOW_DAYS, DUP_WINDOW_DAYS, DUP_TOLERANCE, detect, effectiveLevel };
