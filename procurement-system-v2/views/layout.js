'use strict';
const { html } = require('../lib/html');
const { formatSar } = require('../lib/money');

// Changes on every server start, so browsers fetch the new CSS/JS after an update
// instead of using the 1-hour cached copy.
const ASSET_V = Date.now().toString(36);

const STATUS = {
  pending: 'بانتظار الاعتماد', approved: 'معتمد', rejected: 'مرفوض', returned: 'مُرجَع للتعديل', cancelled: 'ملغي',
};
const ROLE = {
  employee: 'مهندس موقع', pm: 'مدير مشروع', cfo: 'المدير المالي', ceo: 'الرئيس التنفيذي', finance: 'المالية',
  procurement: 'المشتريات', ops: 'العمليات', admin: 'مسؤول النظام', supplier: 'مورد',
};
const STAGE = { pm: 'مدير المشروع', cfo: 'المدير المالي', ceo: 'الرئيس التنفيذي' };
const FLASH = {
  created: 'تم رفع الطلب',
  decided: 'تم تسجيل القرار',
  cancelled: 'تم إلغاء الطلب',
  delegation: 'تم حفظ التفويض',
  ended: 'تم إنهاء التفويض',
  supplier: 'تمت إضافة المورد',
  invited: 'تمت دعوة المورد',
  quote: 'تم رفع عرض السعر',
  deactivated: 'تم إيقاف الحساب',
};

const sar = (h) => html`<span class="amount">${formatSar(h)}</span> <small>ر.س</small>`;
const badge = (status) => html`<span class="badge badge-${status}">${STATUS[status] || status}</span>`;
// "2026-11-14 10:31" in Riyadh time: digits only, so it reads the same in RTL.
const riyadhClock = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const dateTime = (iso) => {
  if (!iso) return '';
  const p = Object.fromEntries(riyadhClock.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
};

function nav(user) {
  if (!user) return '';
  if (user.role === 'supplier') {
    return html`<nav class="nav"><a href="/supplier">طلبات عروض الأسعار</a></nav>`;
  }
  const links = [html`<a href="/">طلباتي</a>`, html`<a href="/inbox">بانتظاري</a>`];
  if (['employee', 'pm'].includes(user.role)) links.push(html`<a href="/requests/new" class="nav-cta">+ طلب جديد</a>`);
  if (['cfo', 'ceo', 'finance', 'ops', 'admin'].includes(user.role)) links.push(html`<a href="/dashboard">لوحة المتابعة</a>`);
  if (['cfo', 'admin', 'finance'].includes(user.role)) links.push(html`<a href="/delegations">التفويض</a>`);
  if (['procurement', 'admin'].includes(user.role)) links.push(html`<a href="/suppliers">الموردون</a>`);
  if (['cfo', 'ceo', 'ops', 'admin'].includes(user.role)) links.push(html`<a href="/audit">السجل</a>`);
  return html`<nav class="nav">${links}</nav>`;
}

function layout({ title, user, delegation, flash, error, body }) {
  return html`<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · طلبات الشراء</title>
<link rel="stylesheet" href="/style.css?v=${ASSET_V}">
<script src="/app.js?v=${ASSET_V}" defer></script>
</head>
<body>
<header class="top">
  <a class="brand" href="/">طلبات الشراء <small>شركة إكس</small></a>
  ${user ? html`<form method="post" action="/logout" class="who">
      <span>${user.name} · ${ROLE[user.role]}</span>
      <button class="link">خروج</button>
    </form>` : ''}
</header>
${user && user.role !== 'supplier' && delegation ? html`<div class="banner">
  تفويض نشط: ${delegation.to_name} يعتمد بالنيابة عن ${delegation.from_name} (المدير المالي) من ${delegation.starts_on} إلى ${delegation.ends_on}
</div>` : ''}
${nav(user)}
<main>
  ${flash && FLASH[flash] ? html`<p class="flash ok">${FLASH[flash]}</p>` : ''}
  ${error ? html`<p class="flash err">${error}</p>` : ''}
  ${body}
</main>
</body>
</html>`;
}

module.exports = { layout, sar, badge, dateTime, STATUS, ROLE, STAGE };
