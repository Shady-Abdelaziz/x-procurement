'use strict';
// Purchase request service: the only place that changes requests. Routes call
// these functions; rule decisions come from lib/rules.js, lib/flags.js and
// lib/delegation.js.

const { tx, nowIso } = require('../db');
const { parseAmount } = require('./money');
const { todayRiyadh, riyadhDateOf, addDays } = require('./dates');
const rules = require('./rules');
const { detect, effectiveLevel, SPLIT_WINDOW_DAYS } = require('./flags');
const { activeDelegation } = require('./delegation');
const { saveUpload, removeUpload } = require('./files');
const { HttpError } = require('./html');

const SEE_ALL = ['cfo', 'ceo', 'finance', 'procurement', 'ops', 'admin'];

function audit(db, { userId = null, action, requestId = null, details = {}, ip = '', at = nowIso() }) {
  db.prepare('INSERT INTO audit_log (user_id, action, request_id, details, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(userId, action, requestId, JSON.stringify(details), ip, at);
}

const REQUEST_SELECT = `
  SELECT r.*, u.name AS requester_name, p.name AS project_name, p.pm_user_id,
         pm.name AS pm_name, s.name AS supplier_name
  FROM requests r
  JOIN users u ON u.id = r.requester_id
  JOIN projects p ON p.id = r.project_id
  LEFT JOIN users pm ON pm.id = p.pm_user_id
  JOIN suppliers s ON s.id = r.supplier_id`;

function hydrate(row) {
  if (!row) return null;
  row.required_stages = row.required_stages.split(',');
  return row;
}

function getRequest(db, id) {
  return hydrate(db.prepare(`${REQUEST_SELECT} WHERE r.id = ?`).get(Number(id)));
}

function approvalsFor(db, requestId) {
  return db.prepare(`SELECT a.*, u.name AS user_name, ob.name AS on_behalf_name
                     FROM approvals a JOIN users u ON u.id = a.user_id
                     LEFT JOIN users ob ON ob.id = a.on_behalf_of_id
                     WHERE a.request_id = ? ORDER BY a.id`).all(requestId);
}

function flagsFor(db, requestId) {
  return db.prepare('SELECT * FROM flags WHERE request_id = ? ORDER BY id').all(requestId)
    .map((f) => ({ ...f, related_ids: JSON.parse(f.related_ids) }));
}

function currentDelegation(db, today = todayRiyadh()) {
  const rows = db.prepare('SELECT * FROM delegations WHERE ended_early_at IS NULL AND starts_on <= ? AND ends_on >= ?').all(today, today);
  return activeDelegation(rows, today);
}

/** Who may open a request page. Suppliers never use this route. */
function canView(user, request) {
  if (!user || !request || user.role === 'supplier') return false;
  if (SEE_ALL.includes(user.role)) return true;
  if (request.requester_id === user.id) return true;
  return user.role === 'pm' && request.pm_user_id === user.id;
}

/** The request list a user sees on the home page. */
function listFor(db, user, { status } = {}) {
  let where = 'WHERE 1=1';
  const params = [];
  if (user.role === 'employee') { where += ' AND r.requester_id = ?'; params.push(user.id); }
  else if (user.role === 'pm') { where += ' AND (r.requester_id = ? OR p.pm_user_id = ?)'; params.push(user.id, user.id); }
  else if (!SEE_ALL.includes(user.role)) return [];
  if (status) { where += ' AND r.status = ?'; params.push(status); }
  return db.prepare(`${REQUEST_SELECT} ${where} ORDER BY r.id DESC LIMIT 200`).all(...params).map(hydrate);
}

/** Pending requests the user may decide now. */
function inboxFor(db, user) {
  if (!user || user.role === 'supplier') return [];
  const delegation = currentDelegation(db);
  return db.prepare(`${REQUEST_SELECT} WHERE r.status = 'pending' ORDER BY r.id`).all().map(hydrate)
    .filter((r) => rules.canDecide({ user, request: r, project: { pm_user_id: r.pm_user_id }, approvals: approvalsFor(db, r.id), delegation }).allowed);
}

/** Who a pending request is waiting for, as text. */
function waitingFor(db, request) {
  if (request.status !== 'pending') return null;
  const stage = rules.nextStage(request.required_stages, approvalsFor(db, request.id));
  if (!stage) return null;
  if (stage === 'pm') return `${request.pm_name || ''} (${rules.STAGE_LABEL.pm})`;
  if (stage === 'cfo') {
    const d = currentDelegation(db);
    const cfo = db.prepare("SELECT name FROM users WHERE role = 'cfo' AND active = 1").get();
    if (d) return `${db.prepare('SELECT name FROM users WHERE id = ?').get(d.to_user_id).name} (بالنيابة عن ${rules.STAGE_LABEL.cfo})`;
    return `${cfo ? cfo.name : ''} (${rules.STAGE_LABEL.cfo})`;
  }
  const ceo = db.prepare("SELECT name FROM users WHERE role = 'ceo' AND active = 1").get();
  return `${ceo ? ceo.name : ''} (${rules.STAGE_LABEL.ceo})`;
}

function nextRequestNo(db, year) {
  const name = `request_no:${year}`;
  db.prepare('INSERT INTO counters (name, value) VALUES (?, 0) ON CONFLICT(name) DO NOTHING').run(name);
  const { value } = db.prepare('UPDATE counters SET value = value + 1 WHERE name = ? RETURNING value').get(name);
  return `PR-${year}-${String(value).padStart(4, '0')}`;
}

/** Recent open requests that a new request is compared against. */
function recentForDetection(db, { supplierId, requesterId, projectId, today }) {
  const since = new Date(Date.parse(`${addDays(today, -(SPLIT_WINDOW_DAYS + 1))}T00:00:00Z`)).toISOString();
  return db.prepare(`SELECT id, requester_id, project_id, supplier_id, amount, created_at FROM requests
                     WHERE supplier_id = ? AND (requester_id = ? OR project_id = ?)
                       AND status IN ('pending','approved') AND created_at >= ?`)
    .all(supplierId, requesterId, projectId, since)
    .map((r) => ({ ...r, date: riyadhDateOf(r.created_at) }));
}

/**
 * Validate input, save the quotation, then insert the request, its flags and
 * the audit row in one transaction. `now` is for the seed script.
 */
function createRequest(db, { user, input, file, uploadDir, ip = '', now = new Date() }) {
  if (!['employee', 'pm'].includes(user.role)) throw new HttpError(403, 'رفع الطلبات لموظفي المواقع ومدراء المشاريع');

  let project;
  if (user.role === 'employee') {
    project = db.prepare('SELECT * FROM projects WHERE id = ?').get(user.project_id);
  } else {
    project = db.prepare('SELECT * FROM projects WHERE id = ? AND pm_user_id = ?').get(Number(input.project_id), user.id);
  }
  if (!project) throw new HttpError(400, user.role === 'pm' ? 'اختر مشروعًا من المشاريع التي تديرها' : 'لا يوجد مشروع مرتبط بحسابك');

  const supplier = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(Number(input.supplier_id));
  if (!supplier) throw new HttpError(400, 'اختر المورد من القائمة');

  const item = String(input.item || '').trim();
  if (!item || item.length > 200) throw new HttpError(400, 'اكتب الصنف (حتى 200 حرف)');
  const quantity = Number(parseAmount(input.quantity)) / 100;
  if (!(quantity > 0)) throw new HttpError(400, 'الكمية غير صحيحة');
  const unit = String(input.unit || '').trim().slice(0, 30);
  const amount = parseAmount(input.amount);
  if (!amount) throw new HttpError(400, 'المبلغ غير صحيح. اكتبه كما في عرض السعر شاملًا الضريبة');
  if (amount > 100_000_000_00) throw new HttpError(400, 'المبلغ كبير جدًا');
  const notes = String(input.notes || '').trim().slice(0, 1000);

  let replaces = null;
  if (input.replaces_request_id) {
    const old = db.prepare('SELECT * FROM requests WHERE id = ?').get(Number(input.replaces_request_id));
    const taken = old && db.prepare('SELECT 1 FROM requests WHERE replaces_request_id = ?').get(old.id);
    if (old && !taken && old.requester_id === user.id && ['returned', 'rejected'].includes(old.status)) replaces = old.id;
  }

  const saved = saveUpload(uploadDir, file);
  try {
    return tx(db, () => {
      const createdAt = now.toISOString();
      const today = todayRiyadh(now);
      const recent = recentForDetection(db, { supplierId: supplier.id, requesterId: user.id, projectId: project.id, today });
      const flags = detect({ id: -1, requester_id: user.id, project_id: project.id, supplier_id: supplier.id, amount, date: today }, recent);
      const level = effectiveLevel(amount, flags);
      const stages = rules.requiredStages(level, project.pm_user_id === user.id);
      const requestNo = nextRequestNo(db, today.slice(0, 4));

      const { lastInsertRowid } = db.prepare(`INSERT INTO requests
        (request_no, requester_id, project_id, supplier_id, item, quantity, unit, amount, notes, required_stages, status, replaces_request_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`)
        .run(requestNo, user.id, project.id, supplier.id, item, quantity, unit, amount, notes, stages.join(','), replaces, createdAt);
      const id = Number(lastInsertRowid);

      db.prepare(`INSERT INTO attachments (request_id, kind, stored_name, original_name, mime, size, uploaded_by, created_at)
                  VALUES (?, 'quotation', ?, ?, ?, ?, ?, ?)`)
        .run(id, saved.stored_name, saved.original_name, saved.mime, saved.size, user.id, createdAt);

      for (const f of flags) {
        db.prepare('INSERT INTO flags (request_id, type, related_ids, combined, required_level, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(id, f.type, JSON.stringify(f.relatedIds), f.combined, f.requiredLevel, createdAt);
      }
      audit(db, { userId: user.id, action: 'request_created', requestId: id, ip, at: createdAt,
        details: { request_no: requestNo, amount, stages, flags: flags.map((f) => f.type) } });
      return { id, requestNo, stages, flags };
    });
  } catch (err) {
    removeUpload(uploadDir, saved.stored_name);
    throw err;
  }
}

const NEW_STATUS = { rejected: 'rejected', returned: 'returned' };

/**
 * Approve, reject or return. Runs in one transaction and re-reads the request.
 * A refused attempt is logged after the transaction and raised as 403.
 */
function decide(db, { user, requestId, decision, comment = '', ip = '' }) {
  if (!['approved', 'rejected', 'returned'].includes(decision)) throw new HttpError(400, 'إجراء غير معروف');
  comment = String(comment || '').trim().slice(0, 1000);
  if (decision !== 'approved' && !comment) throw new HttpError(400, 'اكتب سبب الرفض أو الإرجاع');

  const result = tx(db, () => {
    const request = getRequest(db, requestId);
    if (!request) return { notFound: true };
    const approvals = approvalsFor(db, request.id);
    const delegation = currentDelegation(db);
    const check = rules.canDecide({ user, request, project: { pm_user_id: request.pm_user_id }, approvals, delegation });
    if (!check.allowed) return { denied: check.reason, stage: check.stage, request };

    const at = nowIso();
    db.prepare(`INSERT INTO approvals (request_id, stage, user_id, on_behalf_of_id, decision, comment, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(request.id, check.stage, user.id, check.actingForUserId, decision, comment, at);

    let status = 'pending';
    if (decision === 'approved') {
      const next = rules.nextStage(request.required_stages, [...approvals, { stage: check.stage, decision }]);
      if (!next) status = 'approved';
    } else {
      status = NEW_STATUS[decision];
    }
    if (status !== 'pending') db.prepare('UPDATE requests SET status = ?, decided_at = ? WHERE id = ?').run(status, at, request.id);

    audit(db, { userId: user.id, action: `request_${decision}`, requestId: request.id, ip,
      details: { stage: check.stage, on_behalf_of: check.actingForUserId, status, comment } });
    return { status, stage: check.stage };
  });

  if (result.notFound) throw new HttpError(404, 'الطلب غير موجود');
  if (result.denied) {
    audit(db, { userId: user.id, action: 'access_denied', requestId: Number(requestId), ip,
      details: { attempted: decision, stage: result.stage, reason: result.denied } });
    throw new HttpError(403, result.denied);
  }
  return result;
}

function cancel(db, { user, requestId, ip = '' }) {
  const done = tx(db, () => {
    const r = db.prepare('SELECT * FROM requests WHERE id = ?').get(Number(requestId));
    if (!r || r.requester_id !== user.id || r.status !== 'pending') return false;
    db.prepare("UPDATE requests SET status = 'cancelled', decided_at = ? WHERE id = ?").run(nowIso(), r.id);
    audit(db, { userId: user.id, action: 'request_cancelled', requestId: r.id, ip });
    return true;
  });
  if (!done) throw new HttpError(403, 'يمكن لصاحب الطلب فقط إلغاؤه وهو بانتظار الاعتماد');
}

module.exports = {
  SEE_ALL, audit, getRequest, approvalsFor, flagsFor, currentDelegation, canView, listFor, inboxFor,
  waitingFor, createRequest, decide, cancel,
};
