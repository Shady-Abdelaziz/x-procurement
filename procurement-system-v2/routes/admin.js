'use strict';
const crypto = require('crypto');
const express = require('express');
const { nowIso, tx } = require('../db');
const { hashPassword } = require('../lib/auth');
const { validateNew } = require('../lib/delegation');
const { todayRiyadh } = require('../lib/dates');
const { formatSar } = require('../lib/money');
const { HttpError } = require('../lib/html');
const svc = require('../lib/requests');
const { requireRole } = require('../middleware/auth');
const pages = require('../views/pages');
const { STATUS } = require('../views/layout');
const { ah, idParam } = require('./util');

const DASHBOARD_ROLES = ['cfo', 'ceo', 'finance', 'ops', 'admin'];

/** Month window [start, end) in UTC for a Riyadh month YYYY-MM. */
function monthRange(month) {
  const m = /^\d{4}-\d{2}$/.test(month || '') ? month : todayRiyadh().slice(0, 7);
  const [y, mo] = m.split('-').map(Number);
  const start = new Date(Date.UTC(y, mo - 1, 1) - 3 * 3600 * 1000).toISOString();
  const end = new Date(Date.UTC(y, mo, 1) - 3 * 3600 * 1000).toISOString();
  return { month: m, start, end };
}

/** CSV cell: quote, and neutralise values Excel would run as formulas. */
function csvCell(v) {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

module.exports = function adminRoutes({ db }) {
  const router = express.Router();

  function dashboardData(month) {
    const range = monthRange(month);
    const rows = db.prepare(`SELECT r.*, p.name AS project_name, s.name AS supplier_name, u.name AS requester_name
      FROM requests r JOIN projects p ON p.id = r.project_id JOIN suppliers s ON s.id = r.supplier_id JOIN users u ON u.id = r.requester_id
      WHERE r.created_at >= ? AND r.created_at < ? ORDER BY r.id`).all(range.start, range.end);
    const group = (key) => {
      const m = new Map();
      for (const r of rows) {
        const g = m.get(r[key]) || { name: r[key], approved: 0, pending: 0, n: 0 };
        if (r.status === 'approved') g.approved += r.amount;
        if (r.status === 'pending') g.pending += r.amount;
        g.n += 1;
        m.set(r[key], g);
      }
      return [...m.values()].sort((a, b) => b.approved + b.pending - (a.approved + a.pending));
    };
    const totals = rows.reduce((t, r) => {
      if (r.status === 'approved') t.approved += r.amount;
      if (r.status === 'pending') t.pending += r.amount;
      return t;
    }, { approved: 0, pending: 0 });
    const openFlags = db.prepare(`SELECT f.*, r.request_no, r.item, u.name AS requester_name FROM flags f
      JOIN requests r ON r.id = f.request_id JOIN users u ON u.id = r.requester_id
      WHERE r.status = 'pending' ORDER BY f.id DESC`).all();
    return { ...range, rows, byProject: group('project_name'), bySupplier: group('supplier_name'), totals, openFlags };
  }

  router.get('/dashboard', requireRole(...DASHBOARD_ROLES), (req, res) => {
    const d = dashboardData(req.query.month);
    res.page('لوحة المتابعة', pages.dashboard(d));
  });

  router.get('/dashboard.csv', requireRole(...DASHBOARD_ROLES), (req, res) => {
    const d = dashboardData(req.query.month);
    const approvers = db.prepare(`SELECT a.request_id, group_concat(u.name || CASE WHEN ob.name IS NOT NULL THEN ' عن ' || ob.name ELSE '' END, ' / ') AS names
      FROM approvals a JOIN users u ON u.id = a.user_id LEFT JOIN users ob ON ob.id = a.on_behalf_of_id
      WHERE a.decision = 'approved' GROUP BY a.request_id`).all();
    const byReq = new Map(approvers.map((a) => [a.request_id, a.names]));
    const lines = [['رقم الطلب', 'التاريخ', 'المشروع', 'المورد', 'الطالب', 'الصنف', 'المبلغ', 'الحالة', 'المعتمدون'].map(csvCell).join(',')];
    for (const r of d.rows) {
      lines.push([r.request_no, r.created_at.slice(0, 10), r.project_name, r.supplier_name, r.requester_name, r.item,
        formatSar(r.amount).replace(/,/g, ''), STATUS[r.status], byReq.get(r.id) || ''].map(csvCell).join(','));
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="commitments-${d.month}.csv"`);
    res.send(`﻿${lines.join('\r\n')}\r\n`);
  });

  // ---------- delegations ----------
  const delegationPage = (req, res, error, status = 200) => {
    const canCreate = ['cfo', 'admin'].includes(req.user.role);
    const rows = db.prepare(`SELECT d.*, f.name AS from_name, t.name AS to_name FROM delegations d
      JOIN users f ON f.id = d.from_user_id JOIN users t ON t.id = d.to_user_id ORDER BY d.id DESC`).all();
    // Finance staff first: they are the usual delegates.
    const candidates = db.prepare(`SELECT id, name, role FROM users WHERE active = 1 AND role IN ('finance','procurement','ops','admin') AND id != ?
      ORDER BY role != 'finance', name`).all(req.user.id);
    const values = error ? req.body : {};
    res.status(status).page('التفويض', pages.delegations({ user: req.user, rows, candidates, today: todayRiyadh(), error, canCreate, values }));
  };

  router.get('/delegations', requireRole('cfo', 'admin', 'finance'), (req, res) => delegationPage(req, res));

  router.post('/delegations', requireRole('cfo', 'admin'), (req, res) => {
    const cfo = db.prepare("SELECT * FROM users WHERE role = 'cfo' AND active = 1").get();
    if (!cfo) throw new HttpError(400, 'لا يوجد مدير مالي نشط');
    const users = new Map(db.prepare('SELECT id, role, active FROM users').all().map((u) => [u.id, u]));
    const input = {
      from_user_id: cfo.id, to_user_id: Number(req.body.to_user_id), starts_on: String(req.body.starts_on || ''),
      ends_on: String(req.body.ends_on || ''), created_by: req.user.id,
    };
    const err = validateNew(input, db.prepare('SELECT * FROM delegations').all(), users, todayRiyadh());
    if (err) return delegationPage(req, res, err, 400);
    tx(db, () => {
      const { lastInsertRowid } = db.prepare(`INSERT INTO delegations (from_user_id, to_user_id, starts_on, ends_on, reason, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).run(input.from_user_id, input.to_user_id, input.starts_on, input.ends_on,
        String(req.body.reason || '').slice(0, 200), req.user.id, nowIso());
      svc.audit(db, { userId: req.user.id, action: 'delegation_created', ip: req.ip, details: { id: Number(lastInsertRowid), ...input } });
    });
    res.redirect(303, '/delegations?ok=delegation');
  });

  router.post('/delegations/:id/end', requireRole('cfo', 'admin'), (req, res) => {
    const d = db.prepare('SELECT * FROM delegations WHERE id = ?').get(idParam(req.params.id));
    if (!d) throw new HttpError(404, 'التفويض غير موجود');
    if (d.ended_early_at) return res.redirect(303, '/delegations?ok=ended'); // a second tap changes nothing
    tx(db, () => {
      db.prepare('UPDATE delegations SET ended_early_at = ?, ended_by = ? WHERE id = ?').run(nowIso(), req.user.id, d.id);
      svc.audit(db, { userId: req.user.id, action: 'delegation_ended', ip: req.ip, details: { id: d.id } });
    });
    res.redirect(303, '/delegations?ok=ended');
  });

  // ---------- suppliers ----------
  const supplierPage = (res, extra = {}, status = 200) => res.status(status).page('الموردون', pages.suppliers({
    list: db.prepare('SELECT * FROM suppliers ORDER BY name').all(),
    supplierUsers: db.prepare(`SELECT u.id, u.username, u.active, s.name AS supplier_name FROM users u JOIN suppliers s ON s.id = u.supplier_id
                               WHERE u.role = 'supplier' ORDER BY u.username`).all(),
    ...extra,
  }));

  router.get('/suppliers', requireRole('procurement', 'admin'), (req, res) => supplierPage(res));

  router.post('/suppliers', requireRole('procurement', 'admin'), (req, res) => {
    const name = String(req.body.name || '').trim().replace(/\s+/g, ' ').slice(0, 120);
    if (!name) return supplierPage(res, { error: 'اكتب اسم المورد' }, 400);
    if (db.prepare('SELECT 1 FROM suppliers WHERE name = ?').get(name)) return supplierPage(res, { error: 'المورد موجود مسبقًا' }, 400);
    db.prepare('INSERT INTO suppliers (name) VALUES (?)').run(name);
    svc.audit(db, { userId: req.user.id, action: 'supplier_created', ip: req.ip, details: { name } });
    res.redirect(303, '/suppliers?ok=supplier');
  });

  router.post('/suppliers/users', requireRole('procurement', 'admin'), ah(async (req, res) => {
    const username = String(req.body.username || '').trim().toLowerCase();
    const supplier = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(idParam(req.body.supplier_id));
    if (!/^[a-z0-9_.-]{3,30}$/.test(username) || !supplier) return supplierPage(res, { error: 'بيانات الحساب غير صحيحة' }, 400);
    if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) return supplierPage(res, { error: 'اسم المستخدم مستخدم' }, 400);
    const password = crypto.randomBytes(9).toString('base64url');
    const hash = await hashPassword(password);
    db.prepare("INSERT INTO users (username, password_hash, name, role, supplier_id) VALUES (?, ?, ?, 'supplier', ?)")
      .run(username, hash, supplier.name, supplier.id);
    svc.audit(db, { userId: req.user.id, action: 'user_created', ip: req.ip, details: { username, supplier: supplier.name } });
    supplierPage(res, { newCredentials: { username, password } });
  }));

  router.post('/suppliers/users/:id/deactivate', requireRole('procurement', 'admin'), (req, res) => {
    const u = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'supplier'").get(idParam(req.params.id));
    if (!u) throw new HttpError(404, 'الحساب غير موجود');
    db.prepare('UPDATE users SET active = 0 WHERE id = ?').run(u.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
    svc.audit(db, { userId: req.user.id, action: 'user_deactivated', ip: req.ip, details: { username: u.username } });
    res.redirect(303, '/suppliers?ok=deactivated');
  });

  router.post('/requests/:id/invite', requireRole('procurement', 'admin'), (req, res) => {
    const request = db.prepare("SELECT * FROM requests WHERE id = ? AND status = 'pending'").get(idParam(req.params.id));
    const supplier = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(idParam(req.body.supplier_id));
    if (!supplier) throw new HttpError(400, 'اختر المورد');
    if (!request) throw new HttpError(400, 'الطلب لم يعد بانتظار الاعتماد، فلا تُطلب له عروض');
    db.prepare('INSERT OR IGNORE INTO supplier_invites (request_id, supplier_id, invited_by, created_at) VALUES (?, ?, ?, ?)')
      .run(request.id, supplier.id, req.user.id, nowIso());
    svc.audit(db, { userId: req.user.id, action: 'supplier_invited', requestId: request.id, ip: req.ip, details: { supplier: supplier.name } });
    res.redirect(303, `/requests/${request.id}?ok=invited`);
  });

  // ---------- audit ----------
  router.get('/audit', requireRole('cfo', 'ceo', 'ops', 'admin'), (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 30);
    // Routine sign-ins and sign-outs are hidden unless asked for; failed ones always show.
    const all = req.query.all === '1';
    const rows = db.prepare(`SELECT a.*, u.name AS user_name, r.request_no FROM audit_log a
      LEFT JOIN users u ON u.id = a.user_id LEFT JOIN requests r ON r.id = a.request_id
      WHERE (? = '' OR r.request_no LIKE '%' || ? || '%') AND (? OR a.action NOT IN ('login', 'logout'))
      ORDER BY a.created_at DESC, a.id DESC LIMIT 300`).all(q, q, all ? 1 : 0);
    res.page('السجل', pages.auditPage({ rows, q, all }));
  });

  return router;
};
