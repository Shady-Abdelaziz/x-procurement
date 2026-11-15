'use strict';
const { loadSession } = require('../lib/auth');
const { HttpError } = require('../lib/html');

const COOKIE = 'sid';

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* ignore bad cookie */ }
  }
  return out;
}

function loadUser(db) {
  return (req, res, next) => {
    req.sid = parseCookies(req.headers.cookie)[COOKIE] || null;
    req.user = req.sid ? loadSession(db, req.sid) : null;
    res.locals.user = req.user;
    next();
  };
}

function requireLogin(req, res, next) {
  if (req.user) return next();
  if (req.method === 'GET') return res.redirect('/login');
  return next(new HttpError(401, 'سجّل الدخول أولًا'));
}

const requireRole = (...roles) => (req, res, next) => {
  if (req.user && roles.includes(req.user.role)) return next();
  return next(new HttpError(403, 'ليس لديك صلاحية لهذه الصفحة'));
};

/**
 * Default deny for supplier accounts: a supplier reaches only the supplier
 * portal, files (checked per file in the route), logout and static assets.
 */
function supplierFence(req, res, next) {
  if (!req.user || req.user.role !== 'supplier') return next();
  const p = req.path;
  if (p === '/supplier' || p.startsWith('/supplier/') || p.startsWith('/files/') || p === '/logout') return next();
  return next(new HttpError(403, 'هذه الصفحة غير متاحة لحسابات الموردين'));
}

/** Internal pages refuse supplier accounts (second line behind supplierFence). */
function internalOnly(req, res, next) {
  if (req.user && req.user.role === 'supplier') return next(new HttpError(403, 'غير متاح'));
  next();
}

function setSessionCookie(res, token, secure) {
  const parts = [`${COOKIE}=${encodeURIComponent(token)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (secure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res, secure) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`);
}

module.exports = { parseCookies, loadUser, requireLogin, requireRole, supplierFence, internalOnly, setSessionCookie, clearSessionCookie };
