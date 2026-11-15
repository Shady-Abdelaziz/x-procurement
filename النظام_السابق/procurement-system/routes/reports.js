/**
 * routes/reports.js
 * ---------------------------------------------
 * Simple reports for management
 *
 *   GET /api/reports/totals     -> approved totals per project (+ VAT)
 *   GET /api/reports/by-vendor  -> approved totals per vendor
 * ---------------------------------------------
 */

const express = require('express');
const { db } = require('../db');
const { requireLogin } = require('../middleware/auth');

const router = express.Router();

const VAT_RATE = 0.15; // 15% VAT in Saudi Arabia

/**
 * GET /api/reports/totals
 */
router.get('/totals', requireLogin, (req, res) => {
  const rows = db.prepare("SELECT project, amount FROM requests WHERE status = 'approved'").all();

  const totals = {};
  let grandTotal = 0;

  for (const row of rows) {
    if (!totals[row.project]) totals[row.project] = 0;
    totals[row.project] += row.amount;
    grandTotal += row.amount;
  }

  res.json({
    totals,
    grand_total: grandTotal,
    vat: grandTotal * VAT_RATE,
    grand_total_with_vat: grandTotal + grandTotal * VAT_RATE,
    count: rows.length,
  });
});

/**
 * GET /api/reports/by-vendor
 * Uses SQL SUM directly
 */
router.get('/by-vendor', requireLogin, (req, res) => {
  const rows = db
    .prepare(
      `SELECT vendor, COUNT(*) AS count, SUM(amount) AS total
       FROM requests WHERE status = 'approved'
       GROUP BY vendor ORDER BY total DESC`
    )
    .all();
  res.json({ vendors: rows });
});

module.exports = router;
