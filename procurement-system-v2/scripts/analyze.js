'use strict';
// Reproduce the data findings from the Excel sheet and the chat export.
// Usage: node scripts/analyze.js <requests.xlsx> <chat.txt>
// Writes docs/DATA_ANALYSIS.md (generated; do not edit by hand).

const fs = require('fs');
const path = require('path');
const { readRequests } = require('../lib/excel');
const { parseChat, requestNumbers, isUnsaved } = require('../lib/chat');
const { formatSar } = require('../lib/money');
const { levelFor, policyOn } = require('../lib/rules');
const { detect } = require('../lib/flags');

const LEVEL_NAME = { 1: 'مدير المشروع', 2: 'مدير المشروع + المدير المالي', 3: 'مدير المشروع + المدير المالي + الرئيس التنفيذي', 4: 'مدير المشروع + المدير المالي + الرئيس التنفيذي ونائبه' };
const sar = (h) => `${formatSar(h)} ر.س`;
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map((c) => String(c ?? '').replace(/\|/g, '/')).join(' | ')} |`)].join('\n');

async function analyze(xlsxPath, chatPath) {
  const aliases = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'aliases.json'), 'utf8'));
  const { rows, problems } = await readRequests(xlsxPath, aliases);
  const messages = parseChat(chatPath);
  const out = [];
  // Blank line after every block so Markdown tables never touch a paragraph.
  const add = (...lines) => { for (const l of lines) out.push(l, ''); };
  const summary = {};

  // ---------- totals ----------
  const total = rows.reduce((s, r) => s + (r.amount || 0), 0);
  const dates = rows.map((r) => r.date).sort();
  add('# تحليل بيانات طلبات الشراء',
    `> ملف مولَّد بواسطة \`npm run analyze\`. لا يُعدَّل يدويًا. المصدر: \`${path.basename(xlsxPath)}\` و\`${path.basename(chatPath)}\`.`,
    '## 1. الأرقام العامة',
    table(['البند', 'القيمة'], [
      ['عدد الطلبات', rows.length],
      ['الفترة', `${dates[0]} إلى ${dates[dates.length - 1]}`],
      ['إجمالي المبالغ', sar(total)],
      ...Object.entries(rows.reduce((m, r) => ({ ...m, [r.status_text]: (m[r.status_text] || 0) + 1 }), {})).map(([k, v]) => [`الحالة: ${k}`, v]),
      ['رسائل المحادثة', messages.length],
    ]));
  summary.rows = rows.length;

  // ---------- data quality ----------
  const amountFormats = rows.filter((r) => typeof r.amount_text !== 'number').length;
  const supplierVariants = new Set(rows.map((r) => r.supplier_raw)).size;
  const suppliers = new Set(rows.map((r) => r.supplier)).size;
  const approverNames = {};
  for (const r of rows) for (const a of r.approvers) if (a.who) (approverNames[a.who] ||= new Set()).add(a.name);
  add('## 2. جودة البيانات',
    `- ${amountFormats} مبلغًا مكتوبًا نصًا بصيغ مختلفة (مثل "47k" و"3.5 ألف" وأرقام هندية و"ر.س"). حوّلها السكربت كلها إلى أرقام؛ تعذّر تحويل: ${problems.filter((p) => p.includes('amount')).length}.`,
    `- ${supplierVariants} طريقة كتابة لـ ${suppliers} موردًا فعليًا.`,
    `- المعتمِد نفسه بأسماء مختلفة: ${Object.entries(approverNames).filter(([, s]) => s.size > 1).map(([k, s]) => `${k}: ${[...s].join('، ')}`).join(' · ')}.`,
    `- الحالة "معتمد" مكتوبة بصيغتين: "معتمد" (${rows.filter((r) => r.status_text === 'معتمد').length}) و"تم الاعتماد" (${rows.filter((r) => r.status_text === 'تم الاعتماد').length}).`,
    problems.length ? `- قيم لم يستطع السكربت ربطها: ${problems.length}\n${problems.map((p) => `  - ${p}`).join('\n')}` : '- كل القيم رُبطت بنجاح.');
  summary.unparsed = problems.length;

  // ---------- missing approvals ----------
  const missing = [];
  for (const r of rows.filter((x) => x.status === 'approved')) {
    const level = levelFor(r.amount, policyOn(r.date)); // the policy in force on the request's date
    const roles = new Set(r.approvers.map((a) => aliases.roles[a.who]));
    const hasCfo = roles.has('cfo') || roles.has('cfo_delegate');
    const lacks = [];
    if (!roles.has('pm')) lacks.push('مدير المشروع');
    if (level >= 2 && !hasCfo) lacks.push('المدير المالي');
    if (level >= 3 && !roles.has('ceo')) lacks.push('الرئيس التنفيذي');
    if (level >= 4 && !roles.has('deputy_ceo')) lacks.push('نائب الرئيس التنفيذي');
    if (lacks.length) missing.push([r.request_no, r.date, r.requester, sar(r.amount), r.approvers_text, lacks.join('، ')]);
  }
  add('## 3. طلبات سُجّلت "معتمد" وينقصها اعتماد يشترطه الجدول',
    missing.length ? table(['الطلب', 'التاريخ', 'الطالب', 'المبلغ', 'المعتمِد في الشيت', 'الناقص'], missing) : 'لا يوجد.');
  summary.missing = missing.map((m) => m[0]);

  // ---------- splits and duplicates (the system's own rule, replayed) ----------
  const live = rows.filter((r) => ['approved', 'pending'].includes(r.status) && r.amount)
    .sort((a, b) => (a.date + a.request_no).localeCompare(b.date + b.request_no));
  const key = (r) => ({ id: r.request_no, requester_id: r.requester, project_id: r.project, supplier_id: r.supplier, amount: r.amount, date: r.date });
  const splits = [], dups = [];
  live.forEach((r, i) => {
    const flags = detect(key(r), live.slice(0, i).map(key), policyOn(r.date));
    for (const f of flags) {
      if (f.type === 'split') splits.push([r.request_no, r.date, r.requester, r.supplier, sar(r.amount), f.relatedIds.join('، '), sar(f.combined), LEVEL_NAME[f.requiredLevel]]);
      else dups.push([r.request_no, r.date, r.requester, r.item, sar(r.amount), f.relatedIds.join('، ')]);
    }
  });
  add('## 4. تجزئة محتملة (الحكم 1)',
    `القاعدة نفسها التي يطبقها النظام: المورد نفسه، والطالب أو المشروع نفسه، خلال 7 أيام، وكل جزء في مستوى اعتماد لا يزيد عن الطلب الجديد، والمجموع يتطلب مستوى أعلى. **لو كان النظام يعمل، لرُفع مستوى اعتماد ${splits.length} طلبًا من ${live.length}** (${(100 * splits.length / live.length).toFixed(1)}%)، وهذا عبء الإنذارات الخاطئة الأقصى على المدير المالي.`,
    splits.length ? table(['الطلب', 'التاريخ', 'الطالب', 'المورد', 'المبلغ', 'مع الطلبات', 'المجموع', 'كان يتطلب'], splits) : 'لا يوجد.');
  summary.splits = splits.length;

  add('## 5. تكرار محتمل',
    'الطالب والمورد نفسهما، والمبلغ نفسه (فرق 0.1% أو أقل)، خلال 3 أيام. نص الصنف لا يُقارن لأنه يُكتب بأشكال مختلفة.',
    dups.length ? table(['الطلب', 'التاريخ', 'الطالب', 'الصنف', 'المبلغ', 'يكرر'], dups) : 'لا يوجد.');
  summary.duplicates = dups.length;

  // ---------- delegation period ----------
  const { from, to } = aliases.delegation;
  const inPeriod = (d) => d >= from && d <= to;
  const saadExcel = rows.filter((r) => r.approvers.some((a) => a.who === 'saad'));
  const fahdInLeave = rows.filter((r) => inPeriod(r.date) && r.approvers.some((a) => a.who === 'fahd'));
  const isApproval = (t) => aliases.approval_words.some((w) => t.includes(w)) && t.length < 80;
  const saadMsgs = messages.filter((m) => m.sender === 'سعد' && isApproval(m.text));
  const fahdMsgs = messages.filter((m) => m.sender === 'فهد' && inPeriod(m.date) && isApproval(m.text));
  const wordings = [...new Set(saadMsgs.map((m) => m.text.trim()))];
  add('## 6. فترة التفويض (فهد في إجازة من 20 إلى 31 أكتوبر، والمفوَّض سعد)',
    `- طلبات في الشيت اعتمدها سعد: ${saadExcel.length}${saadExcel.some((r) => !inPeriod(r.date)) ? ` (منها ${saadExcel.filter((r) => !inPeriod(r.date)).length} بتاريخ طلب قبل بداية التفويض: ${saadExcel.filter((r) => !inPeriod(r.date)).map((r) => `${r.request_no} ${r.date}`).join('، ')})` : ''}.`,
    `- رسائل اعتماد من سعد في المحادثة: ${saadMsgs.length}، بـ ${wordings.length} صيغ مختلفة: ${wordings.map((w) => `"${w}"`).join('، ')}.`,
    `- طلبات في الشيت اعتمدها فهد بتاريخ داخل فترة إجازته: ${fahdInLeave.map((r) => `${r.request_no} (${r.approvers_text})`).join('، ') || 'لا يوجد'}.`,
    `- رسائل اعتماد من فهد خلال إجازته: ${fahdMsgs.map((m) => `${m.date} ${m.time} "${m.text.trim()}"`).join('، ') || 'لا يوجد'}.`,
    '- سعد أيضًا من يطابق الفواتير ("أبي رقم الطلب عشان أطابق الفاتورة")، فخلال التفويض اعتمد المصروف وراجع فاتورته الشخص نفسه.');
  summary.saad = saadExcel.length;

  // ---------- trace in chat ----------
  const mentioned = new Set(messages.flatMap((m) => requestNumbers(m.text)));
  const noTrace = rows.filter((r) => !mentioned.has(r.request_no));
  add('## 7. طلبات لا أثر لرقمها في المحادثة',
    `${noTrace.length} من ${rows.length} طلبًا (${(100 * noTrace.length / rows.length).toFixed(0)}%) لا يظهر رقمها في أي رسالة. لهذه الطلبات لا يوجد دليل على من اعتمدها أو متى، سوى ما كتبته المنسقة في الشيت. (تم فحص اتجاه الشيت ← المحادثة فقط.)`,
    table(['الطلب', 'التاريخ', 'الطالب', 'المبلغ', 'الحالة', 'ملاحظات'], noTrace.map((r) => [r.request_no, r.date, r.requester, sar(r.amount), r.status_text, r.notes])));
  summary.noTrace = noTrace.length;

  // ---------- approvals without a request number / unsaved numbers ----------
  const approverSenders = new Set(['م. خالد', 'خالد', 'هاني', 'بندر', 'فهد', 'سعد', 'أبو معن']);
  const approvalMsgs = messages.filter((m) => (approverSenders.has(m.sender) || isUnsaved(m.sender)) && isApproval(m.text));
  const withoutNo = approvalMsgs.filter((m) => !requestNumbers(m.text).length);
  const unsaved = {};
  for (const m of messages.filter((x) => isUnsaved(x.sender))) {
    const u = (unsaved[m.sender] ||= { all: 0, approvals: 0 });
    u.all += 1;
    if (isApproval(m.text)) u.approvals += 1;
  }
  add('## 8. اعتمادات لا تُعرف الطلبات التي تخصها',
    `- رسائل اعتماد من المعتمدين أو من أرقام غير محفوظة: ${approvalMsgs.length}. منها **${withoutNo.length} (${(100 * withoutNo.length / approvalMsgs.length).toFixed(0)}%) بلا رقم طلب**، فتخمّن المنسقة الطلب المقصود.`,
    '- أرقام غير محفوظة في القروب:',
    table(['الرقم', 'كل الرسائل', 'رسائل تشبه الاعتماد', 'ملاحظة'], Object.entries(unsaved).map(([k, v]) => [k, v.all, v.approvals, aliases.phone_notes[k] || ''])));
  summary.approvalMsgs = approvalMsgs.length;
  summary.withoutNo = withoutNo.length;

  return { markdown: out.join('\n'), summary };
}

if (require.main === module) {
  const [xlsx, chat] = process.argv.slice(2);
  if (!xlsx || !chat) { console.error('Usage: node scripts/analyze.js <requests.xlsx> <chat.txt>'); process.exit(1); }
  analyze(path.resolve(xlsx), path.resolve(chat)).then(({ markdown, summary }) => {
    const target = path.join(__dirname, '..', 'docs', 'DATA_ANALYSIS.md');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, markdown);
    console.log(`Wrote ${target}`);
    console.log(JSON.stringify(summary, null, 1));
    if (summary.unparsed) process.exitCode = 2;
  }).catch((err) => { console.error(err); process.exit(1); });
}

module.exports = { analyze };
