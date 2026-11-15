/**
 * server.js
 * ---------------------------------------------
 * Main entry point for the Purchase Requests System (نظام طلبات الشراء)
 * Company: شركة إكس للتطوير العقاري
 *
 * This file:
 *   1. Loads environment variables from .env
 *   2. Initializes the SQLite database (and seeds it the first time)
 *   3. Registers all API routes
 *   4. Serves the static frontend from /public
 *
 * Built with the help of an AI assistant.
 * ---------------------------------------------
 */

const path = require('path');

// Load environment variables from .env
// (Node 20.12+ has process.loadEnvFile built in, so no need for dotenv)
try {
  process.loadEnvFile(path.join(__dirname, '.env'));
} catch (err) {
  console.warn('[server] .env file not found, using default values');
}

const express = require('express');
const cookieParser = require('cookie-parser');

const { db, initDb } = require('./db');
const { seed } = require('./seed');

// Routes
const authRoutes = require('./routes/auth');
const requestRoutes = require('./routes/requests');
const attachmentRoutes = require('./routes/attachments');
const delegationRoutes = require('./routes/delegations');
const reportRoutes = require('./routes/reports');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '127.0.0.1'; // local only for now

// ---------------------------------------------
// Database setup
// ---------------------------------------------
initDb();

// Seed the database automatically if it's empty (first run)
const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
if (userCount === 0) {
  console.log('[server] empty database detected - running seed...');
  seed();
}

// ---------------------------------------------
// Middlewares
// ---------------------------------------------
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Only answer requests addressed to this machine, so a web page open in the
// browser cannot reach the API through a rebound hostname (DNS rebinding)
app.use((req, res, next) => {
  const host = (req.headers.host || '').replace(/:\d+$/, '');
  if (host !== '127.0.0.1' && host !== 'localhost') return res.status(403).send('Forbidden host');
  next();
});

// Writes are accepted only from this app's own pages, not from other websites
app.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const origin = req.headers.origin;
  const crossSite = req.headers['sec-fetch-site'] === 'cross-site';
  const ownOrigins = [`http://127.0.0.1:${PORT}`, `http://localhost:${PORT}`];
  if (crossSite || (origin && !ownOrigins.includes(origin))) {
    return res.status(403).send('Forbidden origin');
  }
  next();
});

// Simple request logger (helps when debugging)
app.use((req, res, next) => {
  const started = Date.now();
  res.on('finish', () => {
    if (req.path.startsWith('/api')) {
      console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - started}ms)`);
    }
  });
  next();
});

// Static frontend
app.use(express.static(path.join(__dirname, 'public')));

// ---------------------------------------------
// API routes
// ---------------------------------------------
app.get('/api/health', (req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/requests', requestRoutes);
app.use('/api/attachments', attachmentRoutes);
app.use('/api/delegations', delegationRoutes);
app.use('/api/reports', reportRoutes);

// 404 for unknown API endpoints
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// Generic error handler
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[server] unhandled error:', err);
  res.status(500).json({ error: 'حدث خطأ في الخادم', details: err.message });
});

// ---------------------------------------------
// Start the server
// ---------------------------------------------
app.listen(PORT, HOST, () => {
  console.log('==============================================');
  console.log(' نظام طلبات الشراء - شركة إكس للتطوير العقاري');
  console.log(` Server running on http://${HOST}:${PORT}`);
  console.log('==============================================');
});
