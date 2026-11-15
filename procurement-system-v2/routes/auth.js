'use strict';
const express = require('express');
const { verifyPassword, createSession, destroySession, isThrottled, recordFailure, clearFailures } = require('../lib/auth');
const { audit } = require('../lib/requests');
const { setSessionCookie, clearSessionCookie } = require('../middleware/auth');
const pages = require('../views/pages');
const { ah } = require('./util');

module.exports = function authRoutes({ db, cookieSecure }) {
  const router = express.Router();

  router.get('/login', (req, res) => {
    if (req.user) return res.redirect(req.user.role === 'supplier' ? '/supplier' : '/');
    res.page('تسجيل الدخول', pages.login({}));
  });

  router.post('/login', ah(async (req, res) => {
    const username = String(req.body.username || '').trim().toLowerCase().slice(0, 60);
    const password = String(req.body.password || '');
    const ip = req.ip;
    if (isThrottled(username, ip)) {
      return res.status(429).page('تسجيل الدخول', pages.login({ error: 'محاولات كثيرة. انتظر 15 دقيقة ثم حاول مرة أخرى.', username }));
    }
    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    const ok = await verifyPassword(password, user ? user.password_hash : null);
    if (!user || !ok || !user.active) {
      recordFailure(username, ip);
      audit(db, { userId: user ? user.id : null, action: 'login_failed', ip, details: { username } });
      return res.status(401).page('تسجيل الدخول', pages.login({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة', username }));
    }
    clearFailures(username, ip);
    setSessionCookie(res, createSession(db, user.id), cookieSecure);
    audit(db, { userId: user.id, action: 'login', ip });
    res.redirect(303, user.role === 'supplier' ? '/supplier' : '/');
  }));

  router.post('/logout', (req, res) => {
    if (req.user) audit(db, { userId: req.user.id, action: 'logout', ip: req.ip });
    destroySession(db, req.sid);
    clearSessionCookie(res, cookieSecure);
    res.redirect(303, '/login');
  });

  return router;
};
