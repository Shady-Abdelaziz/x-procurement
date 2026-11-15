'use strict';
const multer = require('multer');
const { MAX_BYTES } = require('../lib/files');

/** Express 4 does not catch rejected promises; pass them to the error handler. */
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** One file, 10 MB, kept in memory; the app checks the type and writes it. */
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1, fields: 20, fieldSize: 10_000 } });

const idParam = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : 0;
};

module.exports = { ah, upload, idParam };
