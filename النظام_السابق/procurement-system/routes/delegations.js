/**
 * routes/delegations.js
 * ---------------------------------------------
 * Approval delegation (التفويض)
 * Example: Fahd (CFO) goes on leave and delegates his approvals to Saad.
 *
 *   GET    /api/delegations      -> list all delegations
 *   POST   /api/delegations      -> create a delegation { from_user_id, to_user_id }
 *   DELETE /api/delegations/:id  -> remove a delegation
 * ---------------------------------------------
 */

const express = require('express');
const { db, now } = require('../db');
const { requireLogin } = require('../middleware/auth');

const router = express.Router();

/**
 * GET /api/delegations
 */
router.get('/', requireLogin, (req, res) => {
  const rows = db
    .prepare(
      `SELECT d.*, f.full_name AS from_name, f.role AS from_role, t.full_name AS to_name
       FROM delegations d
       JOIN users f ON f.id = d.from_user_id
       JOIN users t ON t.id = d.to_user_id
       ORDER BY d.created_at DESC`
    )
    .all();
  res.json({ delegations: rows });
});

/**
 * POST /api/delegations
 * Body: { from_user_id, to_user_id }
 * TODO: validate that from_user_id is the current user (or admin)
 */
router.post('/', requireLogin, (req, res) => {
  const { from_user_id, to_user_id } = req.body || {};

  if (!from_user_id || !to_user_id) {
    return res.status(400).json({ error: 'الرجاء اختيار المفوِّض والمفوَّض إليه' });
  }
  if (Number(from_user_id) === Number(to_user_id)) {
    return res.status(400).json({ error: 'لا يمكن تفويض نفس الشخص' });
  }

  const result = db
    .prepare('INSERT INTO delegations (from_user_id, to_user_id, created_by, created_at) VALUES (?, ?, ?, ?)')
    .run(Number(from_user_id), Number(to_user_id), req.user.id, now());

  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

/**
 * DELETE /api/delegations/:id
 */
router.delete('/:id', requireLogin, (req, res) => {
  db.prepare('DELETE FROM delegations WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

module.exports = router;
