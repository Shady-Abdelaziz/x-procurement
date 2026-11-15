/**
 * routes/auth.js
 * ---------------------------------------------
 * Authentication endpoints:
 *   POST /api/auth/login   -> returns a JWT token
 *   GET  /api/auth/me      -> returns the current user
 *   GET  /api/auth/users   -> list of users (used in the delegation screen)
 *   POST /api/auth/logout  -> clears the cookie
 * ---------------------------------------------
 */

const express = require('express');
const { db } = require('../db');
const { verifyPassword } = require('../utils/hash');
const { signToken, requireLogin } = require('../middleware/auth');

const router = express.Router();

/**
 * POST /api/auth/login
 * Body: { username, password }
 */
router.post('/login', (req, res) => {
  const { username, password } = req.body || {};

  // Basic validation
  if (!username || !password) {
    return res.status(400).json({ error: 'الرجاء إدخال اسم المستخدم وكلمة المرور' });
  }

  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(String(username).trim().toLowerCase());
  if (!user) {
    return res.status(401).json({ error: 'اسم المستخدم غير موجود' });
  }

  if (!verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'كلمة المرور غير صحيحة' });
  }

  const token = signToken(user);

  // Also set the token as a cookie so the browser sends it automatically
  // TODO: add proper auth later (httpOnly + secure flags)
  res.cookie('token', token, { maxAge: 30 * 24 * 60 * 60 * 1000 });

  return res.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      role: user.role,
      project: user.project,
    },
  });
});

/**
 * GET /api/auth/me
 * Returns the logged in user (from the token)
 */
router.get('/me', requireLogin, (req, res) => {
  const user = db
    .prepare('SELECT id, username, full_name, role, project FROM users WHERE id = ?')
    .get(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({ user });
});

/**
 * GET /api/auth/users
 * Simple list of users (id + name + role) for dropdowns
 */
router.get('/users', requireLogin, (req, res) => {
  const users = db
    .prepare('SELECT id, username, full_name, role, project FROM users ORDER BY id')
    .all();
  res.json({ users });
});

/**
 * POST /api/auth/logout
 */
router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ ok: true });
});

module.exports = router;
