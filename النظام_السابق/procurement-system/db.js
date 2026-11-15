/**
 * db.js
 * ---------------------------------------------
 * Database layer for the Purchase Requests System.
 *
 * We use the built-in `node:sqlite` module (available since Node 22.5)
 * so there is no need to compile native modules like better-sqlite3.
 * This keeps the setup simple: just `npm install && npm start`.
 *
 * Tables:
 *   - users        : system users (employees, project managers, CFO, CEO ...)
 *   - requests     : purchase requests (طلبات الشراء)
 *   - approvals    : approval / rejection history for each request
 *   - attachments  : uploaded files (quotations, invoices ...)
 *   - delegations  : approval delegation (التفويض) between users
 * ---------------------------------------------
 */

const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

// Resolve the database path from .env (default: ./data/procurement.db)
const DB_PATH = path.resolve(__dirname, process.env.DB_PATH || './data/procurement.db');

// Make sure the data folder exists before opening the database
const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// Open (or create) the database file
const db = new DatabaseSync(DB_PATH);

// Enable foreign keys (SQLite has them off by default)
db.exec('PRAGMA foreign_keys = ON;');

/**
 * Create all tables if they don't exist.
 * This is called once when the server starts.
 */
function initDb() {
  // Users table
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'employee', -- employee | pm | cfo | ceo | ops | procurement | admin
      project TEXT,                          -- for project managers / site engineers
      phone TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);

  // Purchase requests table
  // amount is stored as REAL so we can keep halalas (e.g. 1250.75)
  db.exec(`
    CREATE TABLE IF NOT EXISTS requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_no TEXT UNIQUE,
      requester_id INTEGER NOT NULL,
      project TEXT NOT NULL,
      item TEXT NOT NULL,
      quantity REAL DEFAULT 1,
      amount REAL NOT NULL,
      vendor TEXT,
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'pending_pm', -- pending_pm | pending_cfo | pending_ceo | approved | rejected
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT,
      FOREIGN KEY (requester_id) REFERENCES users(id)
    );
  `);

  // Approvals history
  db.exec(`
    CREATE TABLE IF NOT EXISTS approvals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      on_behalf_of INTEGER,          -- filled when the approver is acting as a delegate
      stage TEXT NOT NULL,           -- pm | cfo | ceo
      decision TEXT NOT NULL,        -- approved | rejected
      comment TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (request_id) REFERENCES requests(id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
  `);

  // Attachments (quotations / invoices)
  db.exec(`
    CREATE TABLE IF NOT EXISTS attachments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL,
      original_name TEXT NOT NULL,
      stored_path TEXT NOT NULL,
      mime_type TEXT,
      size INTEGER,
      uploaded_by INTEGER,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (request_id) REFERENCES requests(id)
    );
  `);

  // Delegations (التفويض)
  // When the CFO is on leave he can delegate his approvals to someone else.
  // A delegation is active as long as the row exists.
  db.exec(`
    CREATE TABLE IF NOT EXISTS delegations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_user_id INTEGER NOT NULL,
      to_user_id INTEGER NOT NULL,
      created_by INTEGER,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (from_user_id) REFERENCES users(id),
      FOREIGN KEY (to_user_id) REFERENCES users(id)
    );
  `);

  // Helpful indexes
  db.exec('CREATE INDEX IF NOT EXISTS idx_requests_requester ON requests(requester_id);');
  db.exec('CREATE INDEX IF NOT EXISTS idx_requests_status ON requests(status);');
  db.exec('CREATE INDEX IF NOT EXISTS idx_approvals_request ON approvals(request_id);');
}

/**
 * Generate the next request number like PR-2026-0001
 * TODO: this is not safe if two requests are created at the same time
 */
function nextRequestNo() {
  const year = new Date().getFullYear();
  const row = db.prepare('SELECT COUNT(*) AS c FROM requests').get();
  const seq = String((row.c || 0) + 1).padStart(4, '0');
  return `PR-${year}-${seq}`;
}

/**
 * Small helper to get the current timestamp in ISO format
 */
function now() {
  return new Date().toISOString().replace('T', ' ').substring(0, 19);
}

module.exports = {
  db,
  initDb,
  nextRequestNo,
  now,
  DB_PATH,
};
