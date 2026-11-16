'use strict';
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

/** Open (or create) the database and apply the schema. Pass ':memory:' for tests. */
function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  db.exec(schema);
  if (migrateDeputyCeo(db)) db.exec(schema); // put back the indexes and triggers of the rebuilt tables
  return db;
}

/**
 * Databases created before 2026-11-16 do not allow the deputy CEO role, the
 * deputy CEO stage or approval level 4. SQLite cannot change a CHECK, so the
 * three tables are rebuilt with the same rows (append-only triggers do not fire
 * on DROP TABLE). Returns true when it ran.
 */
function migrateDeputyCeo(db) {
  const sqlOf = (t) => db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(t).sql;
  if (sqlOf('users').includes("'deputy_ceo'")) return false;
  const changes = {
    users: ["'ceo','finance'", "'ceo','deputy_ceo','finance'"],
    approvals: ["'pm','cfo','ceo')", "'pm','cfo','ceo','deputy_ceo')"],
    flags: ['IN (2,3)', 'IN (2,3,4)'],
  };
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    tx(db, () => {
      for (const [table, [from, to]] of Object.entries(changes)) {
        const create = sqlOf(table);
        if (!create.includes(from)) throw new Error(`migration: unexpected schema for ${table}`);
        db.exec(create.replace(from, to).replace(/^CREATE TABLE\s+"?\w+"?/, `CREATE TABLE ${table}__new`));
        db.exec(`INSERT INTO ${table}__new SELECT * FROM ${table}; DROP TABLE ${table}; ALTER TABLE ${table}__new RENAME TO ${table};`);
      }
      const broken = db.prepare('PRAGMA foreign_key_check').all();
      if (broken.length) throw new Error(`migration: ${broken.length} broken references`);
    });
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
  return true;
}

/**
 * Run fn inside BEGIN IMMEDIATE / COMMIT. node:sqlite is synchronous and the
 * app shares one connection, so fn must not await anything.
 */
function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    if (result && typeof result.then === 'function') throw new Error('tx() callback must be synchronous');
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

const nowIso = () => new Date().toISOString();

module.exports = { openDb, tx, nowIso };
