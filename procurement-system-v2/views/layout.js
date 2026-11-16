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
  employee: 'مهندس موقع', pm: 'مدير مشروع', cfo: 'المدير المالي', ceo: 'الرئيس التنفيذي', deputy_ceo: 'نائب الرئيس التنفيذي', finance: 'المالية',
  procurement: 'المشتريات', ops: 'العمليات', admin: 'مسؤول النظام', supplier: 'مورد',
};
const STAGE = require('../lib/rules').STAGE_LABEL;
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
  project: 'تمت إضافة المشروع',
  pm: 'تم تغيير مدير المشروع',
  moved: 'تم نقل المهندس',
};

const sar = (h) => html`<span class="amount">${formatSar(h)}</span> <small class="cur">ر.س</small>`;
const badge = (status) => html`<span class="badge badge-${status}"><i class="dot" aria-hidden="true"></i>${STATUS[status] || status}</span>`;
// "2026-11-14 10:31" in Riyadh time: digits only, so it reads the same in RTL.
const riyadhClock = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const dateTime = (iso) => {
  if (!iso) return '';
  const p = Object.fromEntries(riyadhClock.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
};
const dateOnly = (iso) => dateTime(iso).slice(0, 10);

// "اليوم", "أمس", "منذ 3 أيام" — by Riyadh calendar days.
const { todayRiyadh, riyadhDateOf, daysBetween } = require('../lib/dates');
function dayLabel(iso) {
  const n = daysBetween(riyadhDateOf(iso), todayRiyadh());
  if (n <= 0) return 'اليوم';
  if (n === 1) return 'أمس';
  if (n === 2) return 'منذ يومين';
  if (n <= 10) return `منذ ${n} أيام`;
  return `منذ ${n} يومًا`;
}
const when = (iso) => html`<span class="when"><span class="when-rel">${dayLabel(iso)}</span><span class="when-abs">${dateOnly(iso)}</span></span>`;

// A person's initial in a coloured circle; the colour is stable per name.
const TITLES = /^(م\.|أ\.|د\.|م|أ)\s+/;
function avatar(name) {
  const clean = String(name || '؟').replace(TITLES, '').trim() || '؟';
  let h = 0;
  for (const c of clean) h = (h * 31 + c.codePointAt(0)) % 6;
  return html`<span class="avatar av-${h}" aria-hidden="true">${clean[0]}</span>`;
}
const person = (name) => (name ? html`<span class="person">${avatar(name)}<span>${name}</span></span>` : '—');

function nav(user, path, inboxCount) {
  if (!user) return '';
  const tab = (href, label, extra = '') => {
    const on = href === '/' ? path === '/' : path.startsWith(href);
    return html`<a href="${href}" ${on ? html`aria-current="page"` : ''}>${label}${extra}</a>`;
  };
  if (user.role === 'supplier') return html`<nav class="tabs" aria-label="القائمة">${tab('/supplier', 'طلبات عروض الأسعار')}</nav>`;
  const links = [tab('/', user.role === 'employee' ? 'طلباتي' : 'الطلبات')];
  // Site engineers never decide, so they get no "waiting for me" tab.
  if (user.role !== 'employee') {
    links.push(tab('/inbox', 'بانتظاري', inboxCount ? html` <span class="count" aria-label="${inboxCount} بانتظار قرارك">${inboxCount}</span>` : ''));
  }
  if (user.role === 'employee') links.push(tab('/requests/new', '+ طلب جديد'));
  if (['cfo', 'ceo', 'deputy_ceo', 'finance', 'ops', 'admin'].includes(user.role)) links.push(tab('/dashboard', 'لوحة المتابعة'));
  if (['cfo', 'admin', 'finance'].includes(user.role)) links.push(tab('/delegations', 'التفويض'));
  if (['procurement', 'admin'].includes(user.role)) links.push(tab('/suppliers', 'الموردون'));
  if (user.role === 'admin') links.push(tab('/projects', 'المشاريع'), tab('/users', 'المستخدمون'));
  if (['cfo', 'ceo', 'deputy_ceo', 'ops', 'admin'].includes(user.role)) links.push(tab('/audit', 'السجل'));
  return html`<nav class="tabs" aria-label="القائمة">${links}</nav>`;
}

function layout({ title, user, delegation, flash, error, body, path = '/', inboxCount = 0 }) {
  return html`<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#17212b">
<title>${title} · طلبات الشراء</title>
<link rel="stylesheet" href="/style.css?v=${ASSET_V}">
<script src="/app.js?v=${ASSET_V}" defer></script>
</head>
<body>
<header class="top">
  <div class="top-bar">
    <a class="brand" href="${user && user.role === 'supplier' ? '/supplier' : '/'}"><span class="brand-mark" aria-hidden="true">إ</span><span>طلبات الشراء <small>شركة إكس للتطوير العقاري</small></span></a>
    ${user ? html`<form method="post" action="/logout" class="who">
        <span class="who-name">${user.name}<small>${ROLE[user.role]}</small></span>
        <button class="btn ghost small">خروج</button>
      </form>` : ''}
  </div>
  ${nav(user, path, inboxCount)}
</header>
${user && user.role !== 'supplier' && delegation ? html`<div class="banner" role="status">
  <strong>تفويض نشط:</strong> ${delegation.to_name} يعتمد بالنيابة عن ${delegation.from_name} (المدير المالي) من ${delegation.starts_on} إلى ${delegation.ends_on}
</div>` : ''}
<main>
  ${flash && FLASH[flash] ? html`<p class="flash ok" role="status">${FLASH[flash]}</p>` : ''}
  ${error ? html`<p class="flash err" role="alert">${error}</p>` : ''}
  ${body}
</main>
</body>
</html>`;
}

module.exports = { layout, sar, badge, dateTime, dateOnly, dayLabel, when, avatar, person, STATUS, ROLE, STAGE };
