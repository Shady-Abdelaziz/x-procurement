'use strict';
// Uploaded quotations. The type comes from the file's first bytes, never from
// what the browser claims. Files are stored under random names.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { HttpError } = require('./html');

const MAX_BYTES = 10 * 1024 * 1024;

function sniff(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return { mime: 'application/pdf', ext: '.pdf' };
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: '.jpg' };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: '.png' };
  if (buf.subarray(4, 8).toString('latin1') === 'ftyp' && ['heic', 'heix', 'mif1', 'msf1', 'hevc'].includes(buf.subarray(8, 12).toString('latin1'))) {
    return { mime: 'image/heic', ext: '.heic' };
  }
  return null;
}

/** Validate and write an uploaded file. Returns attachment fields. Throws HttpError(400). */
function saveUpload(uploadDir, file) {
  if (!file || !file.buffer || file.size === 0) throw new HttpError(400, 'أرفق عرض السعر (صورة أو PDF)');
  if (file.size > MAX_BYTES) throw new HttpError(400, 'حجم الملف أكبر من 10 ميجابايت');
  const type = sniff(file.buffer);
  if (!type) throw new HttpError(400, 'نوع الملف غير مقبول. المسموح: PDF أو JPG أو PNG أو HEIC');
  const storedName = crypto.randomBytes(16).toString('hex') + type.ext;
  fs.mkdirSync(uploadDir, { recursive: true });
  fs.writeFileSync(path.join(uploadDir, storedName), file.buffer, { flag: 'wx' });
  const originalName = Buffer.from(file.originalname || 'file', 'latin1').toString('utf8').slice(0, 200);
  return { stored_name: storedName, original_name: originalName, mime: type.mime, size: file.size };
}

function removeUpload(uploadDir, storedName) {
  try { fs.unlinkSync(path.join(uploadDir, storedName)); } catch { /* already gone */ }
}

module.exports = { MAX_BYTES, sniff, saveUpload, removeUpload };
