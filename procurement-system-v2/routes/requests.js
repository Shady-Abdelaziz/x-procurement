'use strict';
const express = require('express');
const svc = require('../lib/requests');
const rules = require('../lib/rules');
const { HttpError } = require('../lib/html');
const { requireRole } = require('../middleware/auth');
const pages = require('../views/pages');
const { upload, idParam } = require('./util');

module.exports = function requestRoutes({ db, uploadDir }) {
  const router = express.Router();

  const formOptions = (user) => ({
    projects: user.role === 'pm'
      ? db.prepare('SELECT * FROM projects WHERE pm_user_id = ? ORDER BY name').all(user.id)
      : db.prepare('SELECT * FROM projects WHERE id = ?').all(user.project_id),
    suppliers: db.prepare('SELECT * FROM suppliers ORDER BY name').all(),
  });

  const waitingMap = (list) => new Map(list.map((r) => [r.id, svc.waitingFor(db, r)]));

  router.get('/', (req, res) => {
    const requests = svc.listFor(db, req.user);
    res.page('طلباتي', pages.home({ user: req.user, requests, waiting: waitingMap(requests), inboxCount: svc.inboxFor(db, req.user).length }));
  });

  router.get('/inbox', (req, res) => {
    const requests = svc.inboxFor(db, req.user);
    res.page('بانتظاري', pages.inbox({ requests, waiting: waitingMap(requests) }));
  });

  router.get('/requests/new', requireRole('employee', 'pm'), (req, res) => {
    const values = {};
    const old = req.query.replaces ? db.prepare('SELECT * FROM requests WHERE id = ?').get(idParam(req.query.replaces)) : null;
    if (old && old.requester_id === req.user.id && ['returned', 'rejected'].includes(old.status)) {
      Object.assign(values, { replaces_request_id: old.id, project_id: old.project_id, supplier_id: old.supplier_id,
        item: old.item, quantity: old.quantity, unit: old.unit, amount: (old.amount / 100).toFixed(2), notes: old.notes });
    }
    res.page('طلب جديد', pages.newRequest({ user: req.user, ...formOptions(req.user), values }));
  });

  router.post('/requests/new', requireRole('employee', 'pm'), (req, res, next) => {
    upload.single('quotation')(req, res, (err) => {
      const showForm = (message, status = 400) => res.status(status)
        .page('طلب جديد', pages.newRequest({ user: req.user, ...formOptions(req.user), values: req.body || {}, error: message }));
      if (err) return showForm(err.code === 'LIMIT_FILE_SIZE' ? 'حجم الملف أكبر من 10 ميجابايت' : 'تعذّر رفع الملف');
      try {
        const { id } = svc.createRequest(db, { user: req.user, input: req.body, file: req.file, uploadDir, ip: req.ip });
        res.redirect(303, `/requests/${id}?ok=created`);
      } catch (e) {
        if (e instanceof HttpError && e.status === 400) return showForm(e.message);
        next(e);
      }
    });
  });

  router.get('/requests/:id', (req, res) => {
    const request = svc.getRequest(db, idParam(req.params.id));
    if (!request || !svc.canView(req.user, request)) throw new HttpError(404, 'الطلب غير موجود');
    const approvals = svc.approvalsFor(db, request.id);
    const flags = svc.flagsFor(db, request.id);
    const relatedIds = [...new Set(flags.flatMap((f) => f.related_ids))];
    const related = new Map(relatedIds.map((id) => [id, svc.getRequest(db, id)]).filter(([, r]) => r));
    const decision = rules.canDecide({ user: req.user, request, project: { pm_user_id: request.pm_user_id }, approvals, delegation: svc.currentDelegation(db) });
    const canInvite = ['procurement', 'admin'].includes(req.user.role) && request.status === 'pending';
    const previous = request.replaces_request_id ? db.prepare('SELECT id, request_no FROM requests WHERE id = ?').get(request.replaces_request_id) : null;
    const replacedBy = db.prepare('SELECT id, request_no FROM requests WHERE replaces_request_id = ?').get(request.id) || null;
    res.page(request.request_no, pages.requestDetail({
      user: req.user, request, approvals, flags, related, previous, replacedBy,
      attachments: db.prepare('SELECT * FROM attachments WHERE request_id = ? ORDER BY id').all(request.id),
      waiting: svc.waitingFor(db, request),
      waitingStage: request.status === 'pending' ? rules.nextStage(request.required_stages, approvals) : null,
      decision,
      canCancel: request.requester_id === req.user.id && request.status === 'pending',
      canResubmit: request.requester_id === req.user.id && ['returned', 'rejected'].includes(request.status) && !replacedBy,
      canInvite,
      suppliers: canInvite ? db.prepare('SELECT * FROM suppliers ORDER BY name').all() : [],
      invites: db.prepare('SELECT s.name FROM supplier_invites i JOIN suppliers s ON s.id = i.supplier_id WHERE i.request_id = ?').all(request.id),
      history: db.prepare(`SELECT a.*, u.name AS user_name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
                           WHERE a.request_id = ? AND a.action != 'access_denied' ORDER BY a.id`).all(request.id),
    }));
  });

  // One route per action (no alternation in paths).
  const decideRoute = (decision) => (req, res) => {
    svc.decide(db, { user: req.user, requestId: idParam(req.params.id), decision, comment: req.body.comment, ip: req.ip });
    res.redirect(303, `/requests/${idParam(req.params.id)}?ok=decided`);
  };
  router.post('/requests/:id/approve', decideRoute('approved'));
  router.post('/requests/:id/reject', decideRoute('rejected'));
  router.post('/requests/:id/return', decideRoute('returned'));

  router.post('/requests/:id/cancel', (req, res) => {
    svc.cancel(db, { user: req.user, requestId: idParam(req.params.id), ip: req.ip });
    res.redirect(303, `/requests/${idParam(req.params.id)}?ok=cancelled`);
  });

  return router;
};
