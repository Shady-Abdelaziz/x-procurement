'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openDb } = require('../db');
const { createApp } = require('../server');
const { seed } = require('../scripts/seed');

const PASSWORD = 'test-password-1';
const ORIGIN = 'http://app.test';

/** Start the app on a random port with a fresh seeded database. */
async function startApp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-test-'));
  const uploadDir = path.join(dir, 'uploads');
  const db = openDb(path.join(dir, 'app.db'));
  seed(db, { password: PASSWORD, uploadDir });
  const app = createApp({ db, uploadDir, appOrigin: ORIGIN });
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;

  const request = (method, url, { cookie, body, headers = {}, origin = ORIGIN } = {}) => {
    const h = { ...headers };
    if (cookie) h.cookie = cookie;
    if (method !== 'GET' && origin) h.origin = origin;
    let payload = body;
    if (body && !(body instanceof FormData)) {
      h['content-type'] = 'application/x-www-form-urlencoded';
      payload = new URLSearchParams(body).toString();
    }
    return fetch(base + url, { method, headers: h, body: payload, redirect: 'manual' });
  };

  const login = async (username) => {
    const res = await request('POST', '/login', { body: { username, password: PASSWORD } });
    if (res.status !== 303) throw new Error(`login ${username} failed: ${res.status}`);
    return res.headers.getSetCookie()[0].split(';')[0];
  };

  const id = (username) => db.prepare('SELECT id FROM users WHERE username = ?').get(username).id;
  const supplierId = (name) => db.prepare('SELECT id FROM suppliers WHERE name = ?').get(name).id;
  const close = () => new Promise((resolve) => server.close(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); resolve(); }));

  return { db, base, request, login, id, supplierId, close };
}

const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');

function requestForm(fields, file = PDF, name = 'quotation.pdf') {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, String(v));
  if (file) fd.append('quotation', new Blob([file]), name);
  return fd;
}

module.exports = { startApp, requestForm, PASSWORD, ORIGIN, PDF };
