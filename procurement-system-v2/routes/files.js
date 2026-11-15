'use strict';
// File downloads, each checked against the request. Suppliers may download
// only files they uploaded themselves.

const express = require('express');
const path = require('path');
const { HttpError } = require('../lib/html');
const svc = require('../lib/requests');
const { idParam } = require('./util');

module.exports = function fileRoutes({ db, uploadDir }) {
  const router = express.Router();

  router.get('/files/:id', (req, res) => {
    const file = db.prepare('SELECT * FROM attachments WHERE id = ?').get(idParam(req.params.id));
    if (!file) throw new HttpError(404, 'الملف غير موجود');
    const allowed = req.user.role === 'supplier'
      ? file.kind === 'supplier_quote' && file.uploaded_by === req.user.id
      : svc.canView(req.user, svc.getRequest(db, file.request_id));
    if (!allowed) throw new HttpError(404, 'الملف غير موجود');
    res.attachment(file.original_name);
    res.type(file.mime);
    res.sendFile(path.join(uploadDir, file.stored_name), { dotfiles: 'deny' });
  });

  return router;
};
