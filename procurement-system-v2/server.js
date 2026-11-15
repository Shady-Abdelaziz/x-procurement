'use strict';
const path = require('path');
const express = require('express');
const { layout } = require('./views/layout');
const pages = require('./views/pages');
const { HttpError } = require('./lib/html');
const { securityHeaders, originCheck } = require('./middleware/security');
const { loadUser, requireLogin, supplierFence, internalOnly } = require('./middleware/auth');

/**
 * Build the app. Tests pass their own database and upload folder.
 * options: { db, uploadDir, appOrigin, cookieSecure }
 */
function createApp({ db, uploadDir, appOrigin, cookieSecure = false }) {
  const app = express();
  app.disable('x-powered-by');
  const ctx = { db, uploadDir, cookieSecure };

  app.use(securityHeaders);
  app.use(express.static(path.join(__dirname, 'public'), { index: false, maxAge: '1h' }));
  app.use(express.urlencoded({ extended: false, limit: '50kb' }));
  app.use(originCheck(appOrigin));
  app.use(loadUser(db));

  // res.page(title, body): render inside the layout, with the delegation banner.
  app.use((req, res, next) => {
    res.page = (title, body) => {
      let delegation = null;
      if (req.user) {
        const d = require('./lib/requests').currentDelegation(db);
        if (d) {
          const name = (id) => db.prepare('SELECT name FROM users WHERE id = ?').get(id).name;
          delegation = { ...d, from_name: name(d.from_user_id), to_name: name(d.to_user_id) };
        }
      }
      const flash = typeof req.query.ok === 'string' ? req.query.ok : null;
      const inboxCount = req.user && req.user.role !== 'supplier' ? require('./lib/requests').inboxFor(db, req.user).length : 0;
      res.type('html').send(String(layout({ title, user: req.user, delegation, flash, body, path: req.path, inboxCount })));
      return res;
    };
    next();
  });

  app.use(require('./routes/auth')(ctx));
  app.use(requireLogin);
  app.use(supplierFence);
  app.use(require('./routes/files')(ctx));
  app.use(require('./routes/supplier')(ctx));
  app.use(internalOnly);
  app.use(require('./routes/requests')(ctx));
  app.use(require('./routes/admin')(ctx));

  app.use((req, res, next) => next(new HttpError(404, 'الصفحة غير موجودة')));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err instanceof HttpError ? err.status : err.type === 'entity.too.large' ? 413 : 500;
    if (status >= 500) console.error('[error]', req.method, req.originalUrl, err);
    const message = status < 500 ? err.message || 'طلب غير صالح' : 'حدث خطأ غير متوقع. حاول مرة أخرى.';
    if (typeof res.page === 'function') return res.status(status).page('خطأ', pages.errorPage({ status, message, home: req.user && req.user.role === 'supplier' ? '/supplier' : '/' }));
    res.status(status).send(message);
  });

  return app;
}

/** Load .env from this folder if present and resolve paths against it. */
function loadConfig() {
  try { process.loadEnvFile(path.join(__dirname, '.env')); } catch { /* no .env: use defaults */ }
  const port = Number(process.env.PORT) || 3000;
  return {
    port,
    host: process.env.HOST || '127.0.0.1',
    dbPath: path.resolve(__dirname, process.env.DB_PATH || 'data/app.db'),
    uploadDir: path.resolve(__dirname, process.env.UPLOAD_DIR || 'uploads'),
    appOrigin: process.env.APP_ORIGIN || `http://localhost:${port},http://127.0.0.1:${port}`,
    cookieSecure: process.env.COOKIE_SECURE === 'true',
  };
}

if (require.main === module) {
  const { openDb } = require('./db');
  const cfg = loadConfig();
  const db = openDb(cfg.dbPath);
  // First start: create the demo data so one command is enough to try the app.
  if (process.env.NODE_ENV !== 'production') {
    const demo = require('./scripts/seed');
    const created = demo.seedIfEmpty(db, { dbPath: cfg.dbPath, uploadDir: cfg.uploadDir });
    const password = created || demo.readDemoPassword(cfg.dbPath);
    if (created) console.log('Created the demo data.');
    if (password) demo.printPassword(password, cfg.dbPath);
  }
  createApp({ db, uploadDir: cfg.uploadDir, appOrigin: cfg.appOrigin, cookieSecure: cfg.cookieSecure })
    .listen(cfg.port, cfg.host, () => console.log(`Purchase requests: ${cfg.appOrigin} (listening on ${cfg.host}:${cfg.port})`));
}

module.exports = { createApp, loadConfig };
