'use strict';
// Read the purchase-request sheet (طلبات_الشراء.xlsx) into clean rows.
// Used only by scripts/analyze.js.

const ExcelJS = require('exceljs');
const { parseAmount } = require('./money');

const COLUMNS = {
  'رقم الطلب': 'request_no', 'التاريخ': 'date', 'الطالب': 'requester', 'المشروع': 'project', 'الصنف': 'item',
  'الكمية': 'quantity', 'المبلغ': 'amount_text', 'المورد': 'supplier', 'المعتمِد': 'approvers_text', 'الحالة': 'status_text',
  'ملاحظات': 'notes',
};

const clean = (s) => String(s ?? '').replace(/[‎‏]/g, '').replace(/\s+/g, ' ').trim();

/** Plain value of an exceljs cell (rich text, formula, hyperlink, date). */
function cellValue(v) {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'object') {
    if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join('');
    if ('result' in v) return v.result;
    if ('text' in v) return v.text;
  }
  return v;
}

/** Excel stores the date with no zone; exceljs returns it as UTC midnight. */
const isoDate = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : clean(v));

async function readRequests(file, aliases) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.worksheets[0];
  const header = [];
  ws.getRow(1).eachCell((c, i) => { header[i] = COLUMNS[clean(cellValue(c.value))]; });

  const rows = [];
  const problems = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const r = {};
    row.eachCell({ includeEmpty: true }, (c, i) => { if (header[i]) r[header[i]] = cellValue(c.value); });
    if (!r.request_no) return;
    r.request_no = clean(r.request_no);
    r.date = isoDate(r.date);
    for (const k of ['requester', 'project', 'item', 'supplier', 'approvers_text', 'status_text', 'notes']) r[k] = clean(r[k]);
    r.amount = parseAmount(r.amount_text);
    if (!r.amount) problems.push(`${r.request_no}: amount "${r.amount_text}"`);
    r.supplier_raw = r.supplier;
    r.supplier = aliases.suppliers[r.supplier] || r.supplier;
    r.status = aliases.statuses[r.status_text] || null;
    if (!r.status) problems.push(`${r.request_no}: status "${r.status_text}"`);
    // "هاني / فهد / أبو معن", "رفض: بندر", "سعد (بالنيابة)"
    r.approvers = [];
    r.rejected_by = null;
    for (const part of r.approvers_text.split('/').map(clean).filter(Boolean)) {
      const rejected = part.startsWith('رفض:');
      const name = clean(part.replace(/^رفض:/, ''));
      const who = aliases.approvers[name];
      if (!who) problems.push(`${r.request_no}: approver "${name}"`);
      if (rejected) r.rejected_by = who || name; else r.approvers.push({ name, who: who || null });
    }
    rows.push(r);
  });
  return { rows, problems };
}

module.exports = { readRequests, clean };
