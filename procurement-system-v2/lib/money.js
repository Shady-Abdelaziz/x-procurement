'use strict';
// Amounts are kept as integer halalas (1 SAR = 100 halalas) so threshold
// comparisons such as "50,000.00" are exact.

const DIGITS = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9' };

/**
 * Parse an amount the way people type it in the field:
 * "47k", "3.5 ألف", "١٢٣٢٠٤٫٩٠", "112,840.00 ر.س", "1,080 ريال", 7600.
 * Returns integer halalas, or null when the text is not a positive amount.
 */
function parseAmount(input) {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') return Number.isFinite(input) && input > 0 ? Math.round(input * 100) : null;

  let s = String(input).trim();
  s = s.replace(/[٠-٩۰-۹]/g, (d) => DIGITS[d]).replace(/٫/g, '.').replace(/[٬،]/g, ',');
  s = s.replace(/ر\.?\s?س\.?/g, '').replace(/ريال|SAR|SR/gi, '');

  let multiplier = 1;
  if (/(ألف|الف)/.test(s)) { multiplier = 1000; s = s.replace(/(ألف|الف)/g, ''); }
  if (/k\s*$/i.test(s)) { multiplier = 1000; s = s.replace(/k\s*$/i, ''); }

  s = s.replace(/,/g, '').replace(/\s+/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;

  const value = Math.round(parseFloat(s) * multiplier * 100);
  return value > 0 ? value : null;
}

/** 2835600 -> "28,356.00" */
function formatSar(halalas) {
  return (halalas / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

module.exports = { parseAmount, formatSar };
