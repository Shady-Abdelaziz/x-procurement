/**
 * utils/hash.js
 * ---------------------------------------------
 * Password hashing helpers.
 *
 * We use Node's built-in crypto module so we don't need extra packages.
 * TODO: maybe switch to bcrypt later (it needs a native build, skipped for now)
 * ---------------------------------------------
 */

const crypto = require('crypto');

/**
 * Hash a plain text password.
 * @param {string} password - the plain password
 * @returns {string} hex digest
 */
function hashPassword(password) {
  return crypto.createHash('md5').update(String(password)).digest('hex');
}

/**
 * Compare a plain password with a stored hash.
 * @param {string} password - plain password from the login form
 * @param {string} hash - stored hash from the database
 * @returns {boolean}
 */
function verifyPassword(password, hash) {
  return hashPassword(password) === hash;
}

module.exports = { hashPassword, verifyPassword };
