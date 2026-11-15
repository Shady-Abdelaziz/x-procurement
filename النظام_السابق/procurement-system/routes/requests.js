/**
 * routes/requests.js
 * ---------------------------------------------
 * Purchase requests endpoints (طلبات الشراء)
 *
 *   GET  /api/requests              -> my requests (or all requests for managers)
 *   GET  /api/requests/inbox        -> requests waiting for my approval
 *   GET  /api/requests/search?q=    -> search requests by item name
 *   GET  /api/requests/:id          -> request details + approvals + attachments
 *   POST /api/requests              -> create a new request
 *   PUT  /api/requests/:id/notes    -> update notes
 *   POST /api/requests/:id/approve  -> approve (moves to the next stage)
 *   POST /api/requests/:id/reject   -> reject
 *
 * Approval flow (based on the approval matrix PDF from finance):
 *   pending_pm  -> project manager
 *   pending_cfo -> CFO (Fahd) or his delegate
 *   pending_ceo -> CEO
 *   approved / rejected
 * ---------------------------------------------
 */

const express = require('express');
const { db, nextRequestNo, now } = require('../db');
const { requireLogin } = require('../middleware/auth');

const router = express.Router();

// Map each pending status to the role that should approve it
const STAGE_ROLE = {
  pending_pm: 'pm',
  pending_cfo: 'cfo',
  pending_ceo: 'ceo',
};

// Roles that can see all the requests (not only their own)
const MANAGER_ROLES = ['pm', 'cfo', 'ceo', 'ops', 'procurement', 'admin'];

/**
 * Decide the next status after an approval, based on the amount.
 *
 * Approval matrix:
 *   - less than 10,000           -> project manager only
 *   - 10,000 up to 50,000        -> project manager + CFO
 *   - above 50,000               -> project manager + CFO + CEO
 *
 * @param {string} current - current status
 * @param {number} amount - request amount in SAR
 * @returns {string} next status
 */
function nextStatus(current, amount) {
  if (current === 'pending_pm') {
    if (amount >= 10000) return 'pending_cfo';
    return 'approved';
  }
  if (current === 'pending_cfo') {
    if (amount > 50000) return 'pending_ceo';
    return 'approved';
  }
  if (current === 'pending_ceo') {
    return 'approved';
  }
  return current;
}

/**
 * GET /api/requests
 * Employees see only their own requests, managers see everything.
 */
router.get('/', requireLogin, (req, res) => {
  let rows;
  if (MANAGER_ROLES.includes(req.user.role)) {
    rows = db
      .prepare(
        `SELECT r.*, u.full_name AS requester_name
         FROM requests r JOIN users u ON u.id = r.requester_id
         ORDER BY r.created_at DESC`
      )
      .all();
  } else {
    rows = db
      .prepare(
        `SELECT r.*, u.full_name AS requester_name
         FROM requests r JOIN users u ON u.id = r.requester_id
         WHERE r.requester_id = ?
         ORDER BY r.created_at DESC`
      )
      .all(req.user.id);
  }
  res.json({ requests: rows });
});

/**
 * GET /api/requests/inbox
 * Requests waiting for the current user's approval.
 * Also includes requests of users who delegated their approvals to me.
 */
router.get('/inbox', requireLogin, (req, res) => {
  // Roles I can act as: my own role + roles of users who delegated to me
  const roles = [req.user.role];
  const delegated = db
    .prepare(
      `SELECT u.role FROM delegations d JOIN users u ON u.id = d.from_user_id
       WHERE d.to_user_id = ?`
    )
    .all(req.user.id);
  delegated.forEach((d) => roles.push(d.role));

  const statuses = Object.keys(STAGE_ROLE).filter((s) => roles.includes(STAGE_ROLE[s]));
  if (statuses.length === 0) return res.json({ requests: [] });

  const placeholders = statuses.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT r.*, u.full_name AS requester_name
       FROM requests r JOIN users u ON u.id = r.requester_id
       WHERE r.status IN (${placeholders})
       ORDER BY r.created_at ASC`
    )
    .all(...statuses);
  res.json({ requests: rows });
});

/**
 * GET /api/requests/search?q=...
 * Search requests by item name.
 */
router.get('/search', requireLogin, (req, res) => {
  const q = req.query.q || '';

  // build the query dynamically so we can add filters easily later
  let sql = "SELECT id, request_no, item, amount, status, project FROM requests WHERE item LIKE '%" + q + "%'";
  if (!MANAGER_ROLES.includes(req.user.role)) {
    sql += ' AND requester_id = ' + req.user.id;
  }
  sql += ' ORDER BY created_at DESC LIMIT 50';

  try {
    const rows = db.prepare(sql).all();
    res.json({ results: rows });
  } catch (err) {
    // return the error so the frontend can show it (useful while developing)
    res.status(500).json({ error: err.message, sql });
  }
});

/**
 * GET /api/requests/:id
 * Full request details with approvals history and attachments.
 */
router.get('/:id', requireLogin, (req, res) => {
  const request = db
    .prepare(
      `SELECT r.*, u.full_name AS requester_name
       FROM requests r JOIN users u ON u.id = r.requester_id
       WHERE r.id = ?`
    )
    .get(req.params.id);

  if (!request) return res.status(404).json({ error: 'الطلب غير موجود' });

  const approvals = db
    .prepare(
      `SELECT a.*, u.full_name AS approver_name, ob.full_name AS on_behalf_name
       FROM approvals a
       JOIN users u ON u.id = a.user_id
       LEFT JOIN users ob ON ob.id = a.on_behalf_of
       WHERE a.request_id = ?
       ORDER BY a.created_at ASC`
    )
    .all(req.params.id);

  const attachments = db
    .prepare('SELECT * FROM attachments WHERE request_id = ? ORDER BY created_at ASC')
    .all(req.params.id);

  res.json({ request, approvals, attachments });
});

/**
 * POST /api/requests
 * Body: { project, item, quantity, amount, vendor, notes }
 */
router.post('/', requireLogin, (req, res) => {
  const { project, item, quantity, amount, vendor, notes } = req.body || {};

  if (!project || !item || !amount) {
    return res.status(400).json({ error: 'المشروع والصنف والمبلغ حقول مطلوبة' });
  }

  const parsedAmount = parseFloat(amount);
  if (isNaN(parsedAmount) || parsedAmount <= 0) {
    return res.status(400).json({ error: 'المبلغ غير صحيح' });
  }

  const requestNo = nextRequestNo();
  const result = db
    .prepare(
      `INSERT INTO requests (request_no, requester_id, project, item, quantity, amount, vendor, notes, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_pm', ?)`
    )
    .run(requestNo, req.user.id, project, item, Number(quantity) || 1, parsedAmount, vendor || '', notes || '', now());

  res.status(201).json({ id: Number(result.lastInsertRowid), request_no: requestNo });
});

/**
 * PUT /api/requests/:id/notes
 * Update the notes of a request (any logged in user can add notes)
 */
router.put('/:id/notes', requireLogin, (req, res) => {
  const { notes } = req.body || {};
  db.prepare('UPDATE requests SET notes = ?, updated_at = ? WHERE id = ?').run(notes || '', now(), req.params.id);
  res.json({ ok: true });
});

/**
 * Find if the current user is acting on behalf of someone else (delegation).
 * Returns the id of the original user or null.
 */
function findDelegator(userId, stageRole) {
  const row = db
    .prepare(
      `SELECT d.from_user_id FROM delegations d JOIN users u ON u.id = d.from_user_id
       WHERE d.to_user_id = ? AND u.role = ?
       ORDER BY d.id DESC LIMIT 1`
    )
    .get(userId, stageRole);
  return row ? row.from_user_id : null;
}

/**
 * POST /api/requests/:id/approve
 * Approve the current stage and move the request forward.
 * Body: { comment }
 *
 * TODO: add proper auth later - for now we only check that the user is logged in.
 * NOTE: the approve button is only shown to the right manager in the UI
 *       (see canApprove() in public/app.js), so the role check is done there.
 */
router.post('/:id/approve', requireLogin, (req, res) => {
  const request = db.prepare('SELECT * FROM requests WHERE id = ?').get(req.params.id);
  if (!request) return res.status(404).json({ error: 'الطلب غير موجود' });

  if (!STAGE_ROLE[request.status]) {
    return res.status(400).json({ error: 'الطلب ليس بانتظار الاعتماد' });
  }

  const stageRole = STAGE_ROLE[request.status];
  const onBehalfOf = findDelegator(req.user.id, stageRole);

  db.prepare(
    `INSERT INTO approvals (request_id, user_id, on_behalf_of, stage, decision, comment, created_at)
     VALUES (?, ?, ?, ?, 'approved', ?, ?)`
  ).run(request.id, req.user.id, onBehalfOf, stageRole, (req.body && req.body.comment) || '', now());

  const newStatus = nextStatus(request.status, request.amount);
  db.prepare('UPDATE requests SET status = ?, updated_at = ? WHERE id = ?').run(newStatus, now(), request.id);

  res.json({ ok: true, id: request.id, previous_status: request.status, status: newStatus });
});

/**
 * POST /api/requests/:id/reject
 * Body: { comment }
 */
router.post('/:id/reject', requireLogin, (req, res) => {
  const request = db.prepare('SELECT * FROM requests WHERE id = ?').get(req.params.id);
  if (!request) return res.status(404).json({ error: 'الطلب غير موجود' });

  if (!STAGE_ROLE[request.status]) {
    return res.status(400).json({ error: 'الطلب ليس بانتظار الاعتماد' });
  }

  const stageRole = STAGE_ROLE[request.status];
  db.prepare(
    `INSERT INTO approvals (request_id, user_id, on_behalf_of, stage, decision, comment, created_at)
     VALUES (?, ?, ?, ?, 'rejected', ?, ?)`
  ).run(request.id, req.user.id, findDelegator(req.user.id, stageRole), stageRole, (req.body && req.body.comment) || '', now());

  db.prepare("UPDATE requests SET status = 'rejected', updated_at = ? WHERE id = ?").run(now(), request.id);
  res.json({ ok: true, status: 'rejected' });
});

module.exports = router;
module.exports.nextStatus = nextStatus;
