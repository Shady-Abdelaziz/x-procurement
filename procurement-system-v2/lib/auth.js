'use strict';
const crypto = require('crypto');
const { promisify } = require('util');
const { nowIso } = require('../db');

const scrypt = promisify(crypto.scrypt);
const N = 16384, R = 8, P = 1, KEYLEN = 64;
const SESSION_IDLE_MS = 12 * 60 * 60 * 1000;

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(String(password), salt, KEYLEN, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}

/** Synchronous variant for the seed script. */
function hashPasswordSync(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(String(password), salt, KEYLEN, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}

// Used when the username does not exist, so the response time is the same.
const DUMMY_HASH = hashPasswordSync(crypto.randomBytes(12).toString('hex'));

async function verifyPassword(password, stored) {
  const parts = String(stored || DUMMY_HASH).split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, saltB64, keyB64] = parts;
  const expected = Buffer.from(keyB64, 'base64');
  const actual = await scrypt(String(password), Buffer.from(saltB64, 'base64'), expected.length, { N: +n, r: +r, p: +p });
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .run(sha256(token), userId, new Date(Date.now() + SESSION_IDLE_MS).toISOString());
  return token;
}

/** Returns the active user for a token and slides the expiry, or null. */
function loadSession(db, token) {
  if (!token) return null;
  const hash = sha256(token);
  const row = db.prepare(`SELECT u.* , s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id
                          WHERE s.token_hash = ?`).get(hash);
  if (!row) return null;
  if (row.expires_at < nowIso() || !row.active) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash);
    return null;
  }
  db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?')
    .run(new Date(Date.now() + SESSION_IDLE_MS).toISOString(), hash);
  delete row.password_hash;
  delete row.expires_at;
  return row;
}

function destroySession(db, token) {
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
}

// Login throttle: 5 failures per username + IP within 15 minutes. In memory,
// so it resets on restart; enough for one server.
const MAX_FAILS = 5, WINDOW_MS = 15 * 60 * 1000;
const failures = new Map();
const throttleKey = (username, ip) => `${username}|${ip}`;

function isThrottled(username, ip) {
  const list = (failures.get(throttleKey(username, ip)) || []).filter((t) => Date.now() - t < WINDOW_MS);
  failures.set(throttleKey(username, ip), list);
  return list.length >= MAX_FAILS;
}
function recordFailure(username, ip) {
  const k = throttleKey(username, ip);
  failures.set(k, [...(failures.get(k) || []), Date.now()]);
}
function clearFailures(username, ip) { failures.delete(throttleKey(username, ip)); }

module.exports = {
  hashPassword, hashPasswordSync, verifyPassword, createSession, loadSession, destroySession,
  isThrottled, recordFailure, clearFailures,
};
