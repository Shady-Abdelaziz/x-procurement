/**
 * routes/attachments.js
 * ---------------------------------------------
 * File attachments for purchase requests (quotations, invoices, delivery notes)
 *
 *   POST /api/attachments/:requestId        -> upload a file (field name: "file")
 *   GET  /api/attachments/request/:requestId -> list attachments of a request
 *   GET  /api/attachments/file/:name        -> download a file
 * ---------------------------------------------
 */

const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { db, now } = require('../db');
const { requireLogin } = require('../middleware/auth');

const router = express.Router();

// Folder where uploaded files are stored
const UPLOAD_DIR = path.resolve(__dirname, '..', process.env.UPLOAD_DIR || './uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// Multer storage configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  // keep the original file name so users can easily recognize their files
  filename: (req, file, cb) => {
    cb(null, file.originalname);
  },
});

// keep the folder structure the user uploaded (preservePath)
// TODO: add file size limit + allowed types (pdf, jpg, png) later
const upload = multer({ storage, preservePath: true });

/**
 * POST /api/attachments/:requestId
 * Upload a quotation / invoice for a request
 */
router.post('/:requestId', requireLogin, upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'لم يتم إرفاق ملف' });
  }

  const request = db.prepare('SELECT id FROM requests WHERE id = ?').get(req.params.requestId);
  if (!request) {
    return res.status(404).json({ error: 'الطلب غير موجود' });
  }

  const result = db
    .prepare(
      `INSERT INTO attachments (request_id, original_name, stored_path, mime_type, size, uploaded_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      request.id,
      req.file.originalname,
      req.file.path,
      req.file.mimetype,
      req.file.size,
      req.user.id,
      now()
    );

  res.status(201).json({
    id: Number(result.lastInsertRowid),
    name: req.file.originalname,
    stored_path: req.file.path,
  });
});

/**
 * GET /api/attachments/request/:requestId
 */
router.get('/request/:requestId', requireLogin, (req, res) => {
  const rows = db
    .prepare('SELECT id, original_name, mime_type, size, created_at FROM attachments WHERE request_id = ?')
    .all(req.params.requestId);
  res.json({ attachments: rows });
});

/**
 * GET /api/attachments/file/:name
 * Download a file by its name
 * (no login required so the links work when shared in WhatsApp)
 */
router.get('/file/:name', (req, res) => {
  const filePath = path.join(UPLOAD_DIR, req.params.name);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'الملف غير موجود' });
  }
  res.sendFile(filePath);
});

module.exports = router;
