'use strict';
// Supplier portal. Every query is filtered by the supplier's invites; a request
// they were not invited to looks exactly like one that does not exist.

const express = require('express');
const { tx, nowIso } = require('../db');
const { saveUpload, removeUpload } = require('../lib/files');
const { HttpError } = require('../lib/html');
const svc = require('../lib/requests');
const { requireRole } = require('../middleware/auth');
const pages = require('../views/pages');
const { upload, idParam } = require('./util');

module.exports = function supplierRoutes({ db, uploadDir }) {
  const router = express.Router();
  router.use('/supplier', requireRole('supplier'));

  const invited = (user, id) => db.prepare(`SELECT r.id, r.request_no, r.item, r.quantity, r.unit, r.status, p.name AS project_name
    FROM supplier_invites i JOIN requests r ON r.id = i.request_id JOIN projects p ON p.id = r.project_id
    WHERE i.supplier_id = ? AND r.id = ?`).get(user.supplier_id, id);

  router.get('/supplier', (req, res) => {
    const requests = db.prepare(`SELECT r.id, r.request_no, r.item, r.quantity, r.unit, p.name AS project_name
      FROM supplier_invites i JOIN requests r ON r.id = i.request_id JOIN projects p ON p.id = r.project_id
      WHERE i.supplier_id = ? AND r.status = 'pending' ORDER BY r.id DESC`).all(req.user.supplier_id);
    res.page('طلبات عروض الأسعار', pages.supplierHome({ requests }));
  });

  const myQuotes = (user, requestId) => db.prepare(`SELECT * FROM attachments WHERE request_id = ? AND kind = 'supplier_quote' AND uploaded_by = ? ORDER BY id`).all(requestId, user.id);

  router.get('/supplier/requests/:id', (req, res) => {
    const request = invited(req.user, idParam(req.params.id));
    if (!request) throw new HttpError(404, 'غير موجود');
    res.page(request.request_no, pages.supplierRequest({ request, myQuotes: myQuotes(req.user, request.id) }));
  });

  router.post('/supplier/requests/:id/quote', (req, res, next) => {
    const request = invited(req.user, idParam(req.params.id));
    if (!request) return next(new HttpError(404, 'غير موجود'));
    if (request.status !== 'pending') return next(new HttpError(400, 'أُغلق هذا الطلب ولم يعد يستقبل عروضًا'));
    upload.single('quote')(req, res, (err) => {
      const fail = (message) => res.status(400).page(request.request_no, pages.supplierRequest({ request, myQuotes: myQuotes(req.user, request.id), error: message }));
      if (err) return fail('تعذّر رفع الملف (الحد 10 ميجابايت)');
      let saved;
      try {
        saved = saveUpload(uploadDir, req.file);
        tx(db, () => {
          db.prepare(`INSERT INTO attachments (request_id, kind, stored_name, original_name, mime, size, uploaded_by, created_at)
                      VALUES (?, 'supplier_quote', ?, ?, ?, ?, ?, ?)`)
            .run(request.id, saved.stored_name, saved.original_name, saved.mime, saved.size, req.user.id, nowIso());
          svc.audit(db, { userId: req.user.id, action: 'supplier_quote_uploaded', requestId: request.id, ip: req.ip });
        });
        res.redirect(303, `/supplier/requests/${request.id}?ok=quote`);
      } catch (e) {
        if (saved) removeUpload(uploadDir, saved.stored_name);
        if (e instanceof HttpError) return fail(e.message);
        next(e);
      }
    });
  });

  return router;
};
