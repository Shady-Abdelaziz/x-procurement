'use strict';
const { html } = require('../lib/html');
const { formatSar } = require('../lib/money');
const { CFO_FROM, CEO_FROM, DEPUTY_FROM } = require('../lib/rules');
const { sar, badge, dateTime, dateOnly, dayLabel, when, person, ROLE, STAGE, STATUS } = require('./layout');
const { riyadhDateOf } = require('../lib/dates');

const ACTION = {
  login: 'تسجيل دخول', login_failed: 'محاولة دخول فاشلة', logout: 'تسجيل خروج', request_created: 'رفع طلب',
  request_approved: 'اعتماد', request_rejected: 'رفض', request_returned: 'إرجاع للتعديل', request_cancelled: 'إلغاء',
  access_denied: 'محاولة مرفوضة', delegation_created: 'إنشاء تفويض', delegation_ended: 'إنهاء تفويض مبكرًا',
  supplier_created: 'إضافة مورد', user_created: 'إنشاء حساب', user_deactivated: 'إيقاف حساب',
  supplier_invited: 'دعوة مورد', supplier_quote_uploaded: 'عرض سعر من مورد',
  project_created: 'إضافة مشروع', project_pm_changed: 'تغيير مدير مشروع', user_project_changed: 'نقل مهندس لمشروع',
};
// Audit actions that deserve a colour in the log.
const ACTION_TONE = { request_approved: 'ok', request_rejected: 'bad', request_returned: 'warn', access_denied: 'bad', login_failed: 'bad', delegation_created: 'info', delegation_ended: 'info' };
const DECISION = { approved: 'اعتمد', rejected: 'رفض', returned: 'أرجع' };
const FLAG = { split: 'تجزئة', duplicate: 'تكرار' };

// ---------- shared pieces ----------

const pageHead = (title, { sub = '', actions = '' } = {}) => html`<div class="page-head">
  <div><h1>${title}</h1>${sub ? html`<p class="sub">${sub}</p>` : ''}</div>
  ${actions ? html`<div class="page-actions">${actions}</div>` : ''}
</div>`;

const empty = (text, action = '') => html`<div class="empty"><p>${text}</p>${action}</div>`;

// Where each approval stage stands, as one segmented bar (used in tables).
const STAGE_WORD = { approved: 'اعتمد', rejected: 'رفض', returned: 'أرجع', waiting: 'بانتظاره', todo: 'لم يصل بعد' };
function stageBar(stages) {
  const done = stages.filter((s) => s.state === 'approved').length;
  return html`<span class="seg" role="img" aria-label="${stages.map((s) => `${STAGE[s.stage]}: ${STAGE_WORD[s.state]}`).join('، ')}">${stages.map((s) => html`<i class="seg-${s.state}" title="${STAGE[s.stage]}: ${STAGE_WORD[s.state]}"></i>`)}</span>
  <span class="seg-count">${done} من ${stages.length}</span>`;
}

const flagChips = (types) => types.map((t) => html`<span class="chip chip-${t}">${FLAG[t] || t}</span>`);

// A table in its own container: a head (title, count, tools) and the rows.
const tableCard = ({ title = '', count = null, tools = '' }, table) => html`<section class="table-card">
  ${title || tools ? html`<header class="tc-head">
    ${title ? html`<h2>${title}${count !== null ? html` <span class="tc-count">${count}</span>` : ''}</h2>` : ''}
    ${tools}
  </header>` : ''}
  <div class="table-wrap">${table}</div>
</section>`;

function requestTable(rows, { requester = true, stageColumn = false } = {}) {
  return html`<table class="data requests">
<thead><tr>
  <th scope="col">رقم الطلب</th><th scope="col">الصنف</th><th scope="col">المشروع</th><th scope="col">المورد</th>
  ${requester ? html`<th scope="col">الطالب</th>` : ''}
  <th scope="col" class="num">المبلغ</th>
  <th scope="col">${stageColumn ? 'المرحلة المطلوبة منك' : 'مسار الاعتماد'}</th>
  <th scope="col">الحالة</th><th scope="col">التاريخ</th><th scope="col" class="go"><span class="sr">فتح</span></th>
</tr></thead>
<tbody>${rows.map((r) => {
    // In the inbox, the stage this user decides (the CEO and the deputy can both be open at once).
    const waitingStage = r.myStage || (r.stages.find((s) => s.state === 'waiting') || {}).stage;
    return html`<tr class="${r.status === 'pending' && r.flags.length ? 'has-flag' : ''}">
  <td data-label="رقم الطلب"><a class="row-link req-no" href="/requests/${r.id}">${r.request_no}</a></td>
  <td data-label="الصنف" class="item-cell"><span class="item">${r.item}</span>${r.flags.length ? html` ${flagChips(r.flags)}` : ''}</td>
  <td data-label="المشروع" class="nowrap">${r.project_name}</td>
  <td data-label="المورد" class="supplier-cell">${r.supplier_name}</td>
  ${requester ? html`<td data-label="الطالب">${person(r.requester_name)}</td>` : ''}
  <td data-label="المبلغ" class="num"><span class="amount">${formatSar(r.amount)}</span> <small class="cur">ر.س</small></td>
  <td data-label="${stageColumn ? 'المرحلة' : 'المسار'}" class="path-cell">${stageColumn && waitingStage
    ? html`<span class="stage-pill">${STAGE[waitingStage]}</span>`
    : html`<span class="path">${stageBar(r.stages)}</span>${r.waiting ? html`<small class="waiting-for">بانتظار ${r.waiting.replace(/\s*\((?:مدير المشروع|المدير المالي|الرئيس التنفيذي|نائب الرئيس التنفيذي)\)/g, '')}</small>` : ''}`}</td>
  <td data-label="الحالة">${badge(r.status)}</td>
  <td data-label="التاريخ">${when(r.created_at)}</td>
  <td class="go" aria-hidden="true">‹</td>
</tr>`;
  })}</tbody></table>`;
}

// ---------- pages ----------

function login({ error, username = '' }) {
  return html`<section class="login">
  <div class="login-intro">
    <span class="brand-mark big" aria-hidden="true">إ</span>
    <h1>تسجيل الدخول</h1>
    <p>ارفع طلب الشراء من موقعك، وتابع اعتماده خطوة بخطوة.</p>
  </div>
  <form method="post" action="/login" class="form panel">
    ${error ? html`<p class="flash err" role="alert">${error}</p>` : ''}
    <label>اسم المستخدم <input name="username" value="${username}" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
    <label>كلمة المرور <input name="password" type="password" autocomplete="current-password" required></label>
    <button class="btn primary block">دخول</button>
  </form>
</section>`;
}

function home({ user, rows, total, counts, status, q }) {
  const canCreate = ['employee', 'pm'].includes(user.role);
  const title = user.role === 'employee' ? 'طلباتي' : user.role === 'pm' ? 'طلبات مشروعي' : 'كل الطلبات';
  const link = (s) => {
    const params = new URLSearchParams();
    if (s) params.set('status', s);
    if (q) params.set('q', q);
    const qs = params.toString();
    return qs ? `/?${qs}` : '/';
  };
  const chip = (s, label, n) => html`<a class="filter" href="${link(s)}" ${status === s ? html`aria-current="true"` : ''}>${label} <span class="n">${n}</span></a>`;
  const pendingSum = rows.filter((r) => r.status === 'pending').reduce((t, r) => t + r.amount, 0);
  const tools = html`<div class="tc-tools">
    <nav class="filters" aria-label="تصفية حسب الحالة">
      ${chip('', 'الكل', total)}
      ${['pending', 'approved', 'returned', 'rejected', 'cancelled'].filter((s) => counts[s]).map((s) => chip(s, STATUS[s], counts[s]))}
    </nav>
    <form method="get" action="/" class="search" role="search">
      ${status ? html`<input type="hidden" name="status" value="${status}">` : ''}
      <input type="search" name="q" value="${q}" placeholder="ابحث برقم الطلب أو الصنف أو المورد" aria-label="بحث">
      <button class="btn">بحث</button>
    </form>
  </div>`;
  return html`${pageHead(title, {
    sub: counts.pending ? html`${counts.pending} طلب بانتظار الاعتماد، بقيمة ${sar(pendingSum)} في هذه القائمة` : `${total} طلب`,
    actions: canCreate ? html`<a class="btn primary" href="/requests/new">+ طلب جديد</a>` : '',
  })}
${total ? tableCard({ tools }, rows.length ? requestTable(rows, { requester: user.role !== 'employee' })
    : empty('لا توجد طلبات تطابق البحث.', html`<a class="btn" href="/">عرض كل الطلبات</a>`))
    : empty('لا توجد طلبات بعد.', canCreate ? html`<a class="btn primary" href="/requests/new">+ طلب جديد</a>` : '')}`;
}

function inbox({ rows }) {
  const sum = rows.reduce((t, r) => t + r.amount, 0);
  return html`${pageHead('بانتظار قرارك', { sub: rows.length ? html`${rows.length} طلب بقيمة ${sar(sum)}، الأقدم أولًا` : '' })}
${rows.length ? tableCard({}, requestTable(rows, { stageColumn: true })) : empty('لا توجد طلبات بانتظارك. كل شيء محسوم.')}`;
}

function newRequest({ user, projects, suppliers, values = {}, error }) {
  const v = (k) => values[k] || '';
  return html`<div class="narrow-page">
${pageHead('طلب شراء جديد', { sub: 'يأخذ الطلب رقمًا فور رفعه، ويصل لمن يعتمده حسب المبلغ.' })}
${error ? html`<p class="flash err" role="alert">${error}</p>` : ''}
<form method="post" action="/requests/new" enctype="multipart/form-data" class="form panel">
  ${values.replaces_request_id ? html`<input type="hidden" name="replaces_request_id" value="${values.replaces_request_id}">
    <p class="note">يحل محل طلب سابق أُرجع أو رُفض.</p>` : ''}
  ${user.role === 'pm' ? html`<label>المشروع
    <select name="project_id" required>${projects.map((p) => html`<option value="${p.id}" ${String(v('project_id')) === String(p.id) ? 'selected' : ''}>${p.name}</option>`)}</select></label>`
    : html`<p class="note">المشروع: <strong>${projects[0] ? projects[0].name : '—'}</strong></p>`}
  <label>المورد
    <select name="supplier_id" required>
      <option value="">اختر المورد</option>
      ${suppliers.map((s) => html`<option value="${s.id}" ${String(v('supplier_id')) === String(s.id) ? 'selected' : ''}>${s.name}</option>`)}
    </select>
    <small class="hint">المورد غير موجود؟ اطلب من المشتريات إضافته.</small></label>
  <label>الصنف <input name="item" value="${v('item')}" maxlength="200" required></label>
  <div class="row">
    <label>الكمية <input name="quantity" value="${v('quantity')}" inputmode="decimal" required></label>
    <label>الوحدة <input name="unit" value="${v('unit')}" placeholder="كيس، طن، حبة"></label>
  </div>
  <label>المبلغ الإجمالي شامل الضريبة (ر.س)
    <input name="amount" value="${v('amount')}" inputmode="decimal" required data-amount data-cfo-from="${CFO_FROM}" data-ceo-from="${CEO_FROM}" data-deputy-from="${DEPUTY_FROM}">
    <small class="hint preview" data-amount-preview>اكتبه كما في عرض السعر.</small></label>
  <label>عرض السعر (صورة أو PDF)
    <input type="file" name="quotation" accept="image/*,application/pdf" required></label>
  <label>ملاحظات <textarea name="notes" rows="2" maxlength="1000">${v('notes')}</textarea></label>
  <button class="btn primary block">رفع الطلب</button>
</form>
</div>`;
}

// The approval path as a row of stamps: the page's one distinctive element.
function stageTrack(request, approvals, waitingStages) {
  return html`<ol class="track">${request.required_stages.map((s) => {
    const a = approvals.find((x) => x.stage === s);
    const state = a ? a.decision : waitingStages.includes(s) ? 'waiting' : 'todo';
    const symbol = { approved: '✓', rejected: '✕', returned: '↺', waiting: '…', todo: '' }[state];
    return html`<li class="step step-${state}">
      <span class="stamp" aria-hidden="true">${symbol}</span>
      <span class="step-name">${STAGE[s]}</span>
      ${a ? html`<span class="step-by">${DECISION[a.decision]}: ${a.user_name}${a.on_behalf_name ? html` بالنيابة عن ${a.on_behalf_name}` : ''}</span>
        <time class="step-time">${dateTime(a.created_at)}</time>`
    : state === 'waiting' ? html`<span class="step-by">بانتظار القرار</span>` : html`<span class="step-by muted">لم يصل بعد</span>`}
    </li>`;
  })}</ol>`;
}

function flagBox(flags, related) {
  if (!flags.length) return '';
  return html`${flags.map((f) => html`<section class="flag flag-${f.type}" role="note">
  <p>${f.type === 'split'
    ? html`<strong>تنبيه تجزئة محتملة (الحكم 1):</strong> هذا الطلب مع طلبات حديثة من المورد نفسه مجموعها ${sar(f.combined)}، ويتطلب اعتماد ${f.required_level === 3 ? 'الرئيس التنفيذي' : 'المدير المالي'}. لذلك رُفع مستوى اعتماد هذا الطلب.`
    : html`<strong>تنبيه تكرار محتمل:</strong> طلب بالمبلغ نفسه تقريبًا من الطالب والمورد نفسيهما خلال 3 أيام.`}</p>
  <table class="mini"><tbody>${f.related_ids.map((id) => related.get(id)).filter(Boolean).map((r) => html`<tr>
    <td><a href="/requests/${r.id}">${r.request_no}</a></td><td>${r.item}</td><td class="num"><span class="amount">${formatSar(r.amount)}</span></td><td>${STATUS[r.status]}</td>
  </tr>`)}</tbody></table>
</section>`)}`;
}

function requestDetail({ user, request, approvals, flags, related, previous, replacedBy, attachments, waiting, waitingStages, decision, canCancel, canResubmit, canInvite, suppliers, invites, history }) {
  const side = [];
  if (decision && decision.allowed) {
    side.push(html`<section class="panel decide">
  <h2>قرارك (${STAGE[decision.stage]}${decision.actingForUserId ? ' بالنيابة' : ''})</h2>
  <form method="post" action="/requests/${request.id}/approve"><button class="btn primary block">اعتماد</button></form>
  <details class="more">
    <summary>إرجاع للتعديل</summary>
    <form method="post" action="/requests/${request.id}/return" class="form">
      <textarea name="comment" rows="2" placeholder="سبب الإرجاع (مطلوب)" required></textarea>
      <button class="btn block">إرجاع للتعديل</button></form>
  </details>
  <details class="more">
    <summary>رفض</summary>
    <form method="post" action="/requests/${request.id}/reject" class="form" data-confirm="تأكيد رفض الطلب؟">
      <textarea name="comment" rows="2" placeholder="سبب الرفض (مطلوب)" required></textarea>
      <button class="btn danger block">رفض</button></form>
  </details>
</section>`);
  } else if (decision && decision.reason && request.status === 'pending' && user.role !== 'employee') {
    side.push(html`<p class="note">${decision.reason}</p>`);
  }
  if (canCancel) side.push(html`<form method="post" action="/requests/${request.id}/cancel" data-confirm="إلغاء الطلب؟"><button class="btn block">إلغاء الطلب</button></form>`);
  if (canResubmit) side.push(html`<a class="btn primary block" href="/requests/new?replaces=${request.id}">إعادة الرفع بطلب جديد</a>`);
  side.push(html`<section class="panel"><h2>المرفقات</h2>
  ${attachments.length ? html`<ul class="files">${attachments.map((a) => html`<li><a href="/files/${a.id}">${a.original_name}</a>
    <small>${a.kind === 'quotation' ? 'عرض السعر' : 'عرض المورد'}، ${Math.ceil(a.size / 1024)} KB</small></li>`)}</ul>` : html`<p class="muted">لا توجد مرفقات.</p>`}
</section>`);
  if (canInvite) {
    side.push(html`<section class="panel"><h2>دعوة مورد لتقديم عرض</h2>
  ${invites.length ? html`<p class="muted">مدعوون: ${invites.map((i) => i.name).join('، ')}</p>` : ''}
  <form method="post" action="/requests/${request.id}/invite" class="form">
    <select name="supplier_id" required aria-label="المورد">${suppliers.map((s) => html`<option value="${s.id}">${s.name}</option>`)}</select>
    <button class="btn block">دعوة</button>
  </form>
</section>`);
  }

  return html`<a class="back" href="/">رجوع إلى الطلبات</a>
<header class="req-title">
  <div><p class="req-no">${request.request_no}</p><h1>${request.item}</h1></div>
  ${badge(request.status)}
</header>
<div class="detail">
  <div class="d-summary">
    <section class="panel">
      <dl class="facts">
        <div class="fact fact-amount"><dt>المبلغ</dt><dd>${sar(request.amount)}</dd></div>
        <div class="fact"><dt>الكمية</dt><dd>${request.quantity} ${request.unit}</dd></div>
        <div class="fact"><dt>المشروع</dt><dd>${request.project_name}</dd></div>
        <div class="fact"><dt>المورد</dt><dd>${request.supplier_name}</dd></div>
        <div class="fact"><dt>الطالب</dt><dd>${request.requester_name}</dd></div>
        <div class="fact"><dt>التاريخ</dt><dd>${dateTime(request.created_at)}</dd></div>
        ${previous ? html`<div class="fact"><dt>يحل محل</dt><dd><a href="/requests/${previous.id}">${previous.request_no}</a></dd></div>` : ''}
        ${replacedBy ? html`<div class="fact"><dt>أُعيد رفعه</dt><dd><a href="/requests/${replacedBy.id}">${replacedBy.request_no}</a></dd></div>` : ''}
      </dl>
      ${request.notes ? html`<p class="notes"><strong>ملاحظات:</strong> ${request.notes}</p>` : ''}
    </section>
    ${flagBox(flags, related)}
    <section class="panel">
      <h2>مسار الاعتماد</h2>
      ${waiting ? html`<p class="waiting">بانتظار: ${waiting}</p>` : ''}
      ${stageTrack(request, approvals, waitingStages)}
      ${approvals.filter((a) => a.comment).map((a) => html`<blockquote class="comment"><strong>${a.user_name}:</strong> ${a.comment}</blockquote>`)}
    </section>
  </div>
  <aside class="d-side">${side}</aside>
  <section class="panel d-rest">
    <h2>السجل</h2>
    <table class="mini history"><tbody>${history.map((h) => html`<tr><td class="date">${dateTime(h.created_at)}</td><td>${h.user_name || ''}</td><td>${ACTION[h.action] || h.action}</td></tr>`)}</tbody></table>
  </section>
</div>`;
}

function dashboard({ month, byProject, bySupplier, totals, openFlags, rows }) {
  const sum = (list, k) => list.reduce((t, x) => t + x[k], 0);
  // Each row carries a bar of its share: approved (green) then pending (blue).
  const groupTable = (title, label, list) => {
    const max = Math.max(1, ...list.map((p) => p.approved + p.pending));
    const pct = (v) => Math.round((v / max) * 1000) / 10;
    return tableCard({ title, count: list.length }, list.length ? html`<table class="data compact">
    <thead><tr><th scope="col">${label}</th><th scope="col" class="share-col"><span class="sr">الحصة</span></th><th scope="col" class="num">معتمد</th><th scope="col" class="num">بانتظار الاعتماد</th><th scope="col" class="num">الطلبات</th></tr></thead>
    <tbody>${list.map((p) => html`<tr><td data-label="${label}" class="name-cell">${p.name}</td>
      <td class="share-col" aria-hidden="true"><svg class="share" viewBox="0 0 100 8" preserveAspectRatio="none" focusable="false">
        <rect class="share-track" x="0" y="0" width="100" height="8" rx="4"></rect>
        <rect class="share-approved" x="${100 - pct(p.approved)}" y="0" width="${pct(p.approved)}" height="8" rx="4"></rect>
        <rect class="share-pending" x="${100 - pct(p.approved) - pct(p.pending)}" y="0" width="${pct(p.pending)}" height="8" rx="4"></rect>
      </svg></td>
      <td data-label="معتمد" class="num"><span class="amount">${formatSar(p.approved)}</span></td>
      <td data-label="بانتظار" class="num"><span class="amount">${formatSar(p.pending)}</span></td>
      <td data-label="الطلبات" class="num">${p.n}</td></tr>`)}</tbody>
    <tfoot><tr><th scope="row">الإجمالي</th><td class="share-col"></td><td class="num" data-label="معتمد"><span class="amount">${formatSar(sum(list, 'approved'))}</span></td>
      <td class="num" data-label="بانتظار"><span class="amount">${formatSar(sum(list, 'pending'))}</span></td><td class="num" data-label="الطلبات">${sum(list, 'n')}</td></tr></tfoot>
  </table>` : empty('لا توجد طلبات في هذا الشهر.'));
  };
  return html`${pageHead('لوحة المتابعة', {
    sub: 'ما اعتُمد وما ينتظر الاعتماد في الشهر، قبل أن يُصرف.',
    actions: html`<form method="get" action="/dashboard" class="inline-form">
      <label class="sr" for="month">الشهر</label><input id="month" type="month" name="month" value="${month}">
      <button class="btn">عرض</button>
      <a class="btn" href="/dashboard.csv?month=${month}">تنزيل CSV</a>
    </form>`,
  })}
<dl class="figures">
  <div><dt>معتمد</dt><dd>${sar(totals.approved)}</dd></div>
  <div><dt>بانتظار الاعتماد</dt><dd>${sar(totals.pending)}</dd></div>
  <div><dt>طلبات الشهر</dt><dd><span class="amount">${rows ? rows.length : sum(byProject, 'n')}</span></dd></div>
  <div class="${openFlags.length ? 'attention' : ''}"><dt>تنبيهات على طلبات مفتوحة</dt><dd><span class="amount">${openFlags.length}</span></dd></div>
</dl>
<p class="legend"><span><i class="lg-approved"></i>معتمد</span><span><i class="lg-pending"></i>بانتظار الاعتماد</span></p>
<div class="grid-2">
  ${groupTable('حسب المشروع', 'المشروع', byProject)}
  ${groupTable('حسب المورد', 'المورد', bySupplier)}
</div>
${tableCard({ title: 'تنبيهات على طلبات لم يُبت فيها', count: openFlags.length }, openFlags.length ? html`<table class="data compact">
    <thead><tr><th scope="col">رقم الطلب</th><th scope="col">التنبيه</th><th scope="col">الطالب</th><th scope="col">الصنف</th><th scope="col" class="num">مجموع الطلبات المتقاربة</th><th scope="col" class="go"><span class="sr">فتح</span></th></tr></thead>
    <tbody>${openFlags.map((f) => html`<tr>
      <td data-label="رقم الطلب"><a class="row-link req-no" href="/requests/${f.request_id}">${f.request_no}</a></td>
      <td data-label="التنبيه">${flagChips([f.type])}</td><td data-label="الطالب">${person(f.requester_name)}</td><td data-label="الصنف">${f.item}</td>
      <td data-label="المجموع" class="num">${f.combined ? html`<span class="amount">${formatSar(f.combined)}</span> <small class="cur">ر.س</small>` : '—'}</td>
      <td class="go" aria-hidden="true">‹</td></tr>`)}</tbody>
  </table>` : empty('لا توجد تنبيهات مفتوحة.'))}`;
}

function delegations({ user, rows, candidates, today, error, canCreate, values = {} }) {
  const state = (d) => (d.ended_early_at ? ['أُنهي مبكرًا', 'cancelled'] : d.ends_on < today ? ['منتهٍ', 'cancelled'] : d.starts_on > today ? ['قادم', 'pending'] : ['نشط', 'approved']);
  return html`${pageHead('تفويض صلاحية المدير المالي', { sub: 'الحكم 4: تفويض مكتوب لمدة محددة، يُبلَّغ به الفريق، وينتهي تلقائيًا. خلال التفويض يعتمد المفوَّض وحده مرحلة المدير المالي.' })}
${error ? html`<p class="flash err" role="alert">${error}</p>` : ''}
<div class="${canCreate ? 'grid-side' : ''}">
${canCreate ? html`<form method="post" action="/delegations" class="form panel">
  <h2>تفويض جديد</h2>
  <label>المفوَّض إليه <select name="to_user_id" required>${candidates.map((u) => html`<option value="${u.id}" ${String(values.to_user_id) === String(u.id) ? 'selected' : ''}>${u.name} (${ROLE[u.role]})</option>`)}</select></label>
  <div class="row">
    <label>من <input type="date" name="starts_on" value="${values.starts_on || today}" min="${today}" required></label>
    <label>إلى <input type="date" name="ends_on" value="${values.ends_on || ''}" min="${today}" required></label>
  </div>
  <label>السبب <input name="reason" value="${values.reason || ''}" maxlength="200" placeholder="إجازة"></label>
  <button class="btn primary block">حفظ التفويض</button>
</form>` : ''}
${tableCard({ title: 'التفويضات', count: rows.length }, rows.length ? html`<table class="data compact">
<thead><tr><th scope="col">المفوِّض</th><th scope="col">المفوَّض إليه</th><th scope="col">الفترة</th><th scope="col">السبب</th><th scope="col">الحالة</th><th scope="col"><span class="sr">إجراء</span></th></tr></thead>
<tbody>${rows.map((d) => {
    const [label, tone] = state(d);
    return html`<tr>
  <td data-label="المفوِّض">${person(d.from_name)}</td><td data-label="المفوَّض إليه">${person(d.to_name)}</td>
  <td data-label="الفترة"><span class="range"><span class="date">${d.starts_on}</span><span class="range-sep" aria-label="إلى">إلى</span><span class="date">${d.ends_on}</span></span></td>
  <td data-label="السبب">${d.reason || html`<span class="muted">—</span>`}</td>
  <td data-label="الحالة"><span class="badge badge-${tone}"><i class="dot" aria-hidden="true"></i>${label}</span></td>
  <td class="actions-cell">${canCreate && !d.ended_early_at && d.ends_on >= today ? html`<form method="post" action="/delegations/${d.id}/end" data-confirm="إنهاء التفويض الآن؟"><button class="btn small">إنهاء الآن</button></form>` : ''}</td>
</tr>`;
  })}</tbody></table>` : empty('لا توجد تفويضات بعد.'))}
</div>`;
}

function suppliers({ list, supplierUsers, newCredentials, error }) {
  const accounts = new Map();
  for (const u of supplierUsers) accounts.set(u.supplier_name, (accounts.get(u.supplier_name) || 0) + (u.active ? 1 : 0));
  return html`${pageHead('الموردون', { sub: `${list.length} مورد` })}
${error ? html`<p class="flash err" role="alert">${error}</p>` : ''}
${newCredentials ? html`<div class="flash ok" role="status">حساب المورد: <strong>${newCredentials.username}</strong>، كلمة المرور: <code>${newCredentials.password}</code><br>تظهر مرة واحدة فقط. أرسلها للمورد بطريقة آمنة.</div>` : ''}
<div class="grid-2">
  <form method="post" action="/suppliers" class="form panel">
    <h2>إضافة مورد</h2>
    <label>اسم شركة المورد <input name="name" maxlength="120" required></label>
    <button class="btn primary block">إضافة</button>
  </form>
  <form method="post" action="/suppliers/users" class="form panel">
    <h2>حساب دخول لمورد</h2>
    <label>المورد <select name="supplier_id" required>${list.map((s) => html`<option value="${s.id}">${s.name}</option>`)}</select></label>
    <label>اسم المستخدم <input name="username" pattern="[a-z0-9_.-]{3,30}" required dir="ltr" placeholder="supplier2">
      <small class="hint">حروف إنجليزية صغيرة وأرقام، من 3 إلى 30.</small></label>
    <button class="btn block">إنشاء الحساب</button>
  </form>
</div>
${tableCard({ title: 'حسابات الموردين', count: supplierUsers.length }, supplierUsers.length ? html`<table class="data compact">
<thead><tr><th scope="col">اسم المستخدم</th><th scope="col">المورد</th><th scope="col">الحالة</th><th scope="col"><span class="sr">إجراء</span></th></tr></thead>
<tbody>${supplierUsers.map((u) => html`<tr><td data-label="اسم المستخدم"><span dir="ltr" class="code">${u.username}</span></td><td data-label="المورد">${u.supplier_name}</td>
<td data-label="الحالة">${u.active ? html`<span class="badge badge-approved"><i class="dot" aria-hidden="true"></i>نشط</span>` : html`<span class="badge badge-cancelled"><i class="dot" aria-hidden="true"></i>موقوف</span>`}</td>
<td class="actions-cell">${u.active ? html`<form method="post" action="/suppliers/users/${u.id}/deactivate" data-confirm="إيقاف حساب ${u.username}؟"><button class="btn small">إيقاف</button></form>` : ''}</td></tr>`)}</tbody></table>`
    : empty('لا توجد حسابات بعد.'))}
${tableCard({ title: 'قائمة الموردين', count: list.length }, html`<table class="data compact">
<thead><tr><th scope="col">المورد</th><th scope="col" class="num">حسابات دخول نشطة</th></tr></thead>
<tbody>${list.map((s) => html`<tr><td data-label="المورد" class="name-cell">${s.name}</td><td data-label="حسابات نشطة" class="num">${accounts.get(s.name) || html`<span class="muted">0</span>`}</td></tr>`)}</tbody></table>`)}`;
}

// ---------- projects and users (admin) ----------

const activeBadge = (active) => (active
  ? html`<span class="badge badge-approved"><i class="dot" aria-hidden="true"></i>نشط</span>`
  : html`<span class="badge badge-cancelled"><i class="dot" aria-hidden="true"></i>موقوف</span>`);

function projects({ list, pms, error }) {
  const pmOptions = (selected) => pms.map((u) => html`<option value="${u.id}" ${u.id === selected ? 'selected' : ''}>${u.name}</option>`);
  return html`${pageHead('المشاريع', { sub: 'كل مشروع له مدير مشروع واحد يعتمد مرحلته. مهندسو الموقع يُربطون بمشاريعهم من صفحة المستخدمين.' })}
${error ? html`<p class="flash err" role="alert">${error}</p>` : ''}
<form method="post" action="/projects" class="form panel form-card">
  <h2>إضافة مشروع</h2>
  <label>اسم المشروع <input name="name" maxlength="80" required></label>
  <label>مدير المشروع <select name="pm_user_id" required><option value="">اختر</option>${pmOptions(null)}</select>
    <small class="hint">إن لم يكن له حساب بعد، أنشئه من «المستخدمون» بصلاحية مدير مشروع.</small></label>
  <button class="btn primary block">إضافة المشروع</button>
</form>
${tableCard({ title: 'المشاريع', count: list.length }, html`<table class="data compact">
<thead><tr><th scope="col">المشروع</th><th scope="col">مدير المشروع</th><th scope="col" class="num">مهندسو الموقع</th><th scope="col" class="num">طلبات بانتظار الاعتماد</th><th scope="col">تغيير المدير</th></tr></thead>
<tbody>${list.map((p) => html`<tr><td data-label="المشروع" class="name-cell">${p.name}</td>
<td data-label="مدير المشروع">${p.pm_name ? person(p.pm_name) : html`<span class="muted">—</span>`}</td>
<td data-label="مهندسو الموقع" class="num">${p.engineers}</td>
<td data-label="بانتظار الاعتماد" class="num">${p.pending}</td>
<td data-label="تغيير المدير"><form method="post" action="/projects/${p.id}/pm" class="inline-form" data-confirm="تغيير مدير مشروع ${p.name}؟ الطلبات المنتظرة اعتماد مدير المشروع تنتقل للمدير الجديد.">
  <select name="pm_user_id" aria-label="المدير الجديد لمشروع ${p.name}" required>${pmOptions(p.pm_user_id)}</select> <button class="btn small">حفظ</button></form></td></tr>`)}</tbody></table>`)}`;
}

function users({ list, projectList, roles, me, newCredentials, error, values = {} }) {
  const v = (k) => (values[k] === undefined ? '' : String(values[k]));
  return html`${pageHead('المستخدمون', { sub: 'حسابات الموظفين. حسابات الموردين في صفحة «الموردون».' })}
${error ? html`<p class="flash err" role="alert">${error}</p>` : ''}
${newCredentials ? html`<div class="flash ok" role="status">الحساب: <strong>${newCredentials.username}</strong>، كلمة المرور: <code>${newCredentials.password}</code><br>تظهر مرة واحدة فقط. أرسلها لصاحبها بطريقة آمنة.</div>` : ''}
<form method="post" action="/users" class="form panel form-card">
  <h2>إضافة مستخدم</h2>
  <label>الاسم <input name="name" maxlength="60" required value="${v('name')}"></label>
  <label>اسم المستخدم <input name="username" pattern="[a-z0-9_.-]{3,30}" required dir="ltr" value="${v('username')}">
    <small class="hint">حروف إنجليزية صغيرة وأرقام، من 3 إلى 30.</small></label>
  <label>الصلاحية <select name="role" required>${roles.map((r) => html`<option value="${r}" ${v('role') === r ? 'selected' : ''}>${ROLE[r]}</option>`)}</select></label>
  <label>المشروع (لمهندس الموقع) <select name="project_id"><option value="">—</option>${projectList.map((p) => html`<option value="${p.id}" ${v('project_id') === String(p.id) ? 'selected' : ''}>${p.name}</option>`)}</select>
    <small class="hint">مدير المشروع يُربط بمشروعه من صفحة «المشاريع».</small></label>
  <button class="btn primary block">إنشاء الحساب</button>
</form>
${tableCard({ title: 'المستخدمون', count: list.length }, html`<table class="data compact">
<thead><tr><th scope="col">الاسم</th><th scope="col">اسم المستخدم</th><th scope="col">الصلاحية</th><th scope="col">المشروع</th><th scope="col">الحالة</th><th scope="col"><span class="sr">إجراء</span></th></tr></thead>
<tbody>${list.map((u) => html`<tr><td data-label="الاسم">${person(u.name)}</td>
<td data-label="اسم المستخدم"><span dir="ltr" class="code">${u.username}</span></td>
<td data-label="الصلاحية">${ROLE[u.role]}</td>
<td data-label="المشروع">${u.role === 'employee' && u.active
    ? html`<form method="post" action="/users/${u.id}/project" class="inline-form"><select name="project_id" aria-label="مشروع ${u.name}">${projectList.map((p) => html`<option value="${p.id}" ${p.id === u.project_id ? 'selected' : ''}>${p.name}</option>`)}</select> <button class="btn small">نقل</button></form>`
    : u.managed ? u.managed : html`<span class="muted">—</span>`}</td>
<td data-label="الحالة">${activeBadge(u.active)}</td>
<td class="actions-cell">${u.active && u.id !== me ? html`<form method="post" action="/users/${u.id}/deactivate" data-confirm="إيقاف حساب ${u.name}؟"><button class="btn small">إيقاف</button></form>` : ''}</td></tr>`)}</tbody></table>`)}`;
}

function supplierHome({ requests }) {
  return html`${pageHead('طلبات عروض الأسعار', { sub: 'الطلبات التي دُعيت لتقديم عرض سعر عليها.' })}
${requests.length ? tableCard({}, html`<table class="data">
<thead><tr><th scope="col">رقم الطلب</th><th scope="col">الصنف</th><th scope="col" class="num">الكمية</th><th scope="col">المشروع</th><th scope="col" class="go"><span class="sr">فتح</span></th></tr></thead>
<tbody>${requests.map((r) => html`<tr><td data-label="رقم الطلب"><a class="row-link req-no" href="/supplier/requests/${r.id}">${r.request_no}</a></td>
<td data-label="الصنف" class="item-cell"><span class="item">${r.item}</span></td><td data-label="الكمية" class="num">${r.quantity} ${r.unit}</td><td data-label="المشروع">${r.project_name}</td><td class="go" aria-hidden="true">‹</td></tr>`)}</tbody></table>`)
    : empty('لا توجد دعوات حاليًا.')}`;
}

function supplierRequest({ request, myQuotes, error }) {
  return html`<div class="narrow-page">
<a class="back" href="/supplier">رجوع إلى الطلبات</a>
<header class="req-title"><div><p class="req-no">${request.request_no}</p><h1>${request.item}</h1></div></header>
<section class="panel"><dl class="facts">
  <div class="fact"><dt>الكمية</dt><dd>${request.quantity} ${request.unit}</dd></div>
  <div class="fact"><dt>المشروع</dt><dd>${request.project_name}</dd></div>
</dl></section>
${error ? html`<p class="flash err" role="alert">${error}</p>` : ''}
<form method="post" action="/supplier/requests/${request.id}/quote" enctype="multipart/form-data" class="form panel">
  <h2>رفع عرض سعر</h2>
  <label>عرض السعر (PDF أو صورة) <input type="file" name="quote" accept="image/*,application/pdf" required></label>
  <button class="btn primary block">رفع العرض</button>
</form>
${myQuotes.length ? html`<section class="panel"><h2>عروضك المرفوعة</h2><ul class="files">${myQuotes.map((a) => html`<li><a href="/files/${a.id}">${a.original_name}</a> <small>${dateTime(a.created_at)}</small></li>`)}</ul></section>` : ''}
</div>`;
}

// Audit details are stored as JSON; the log shows them split into columns:
// stage, status, amount, notes.
const DETAIL_VALUE = { ...STATUS, ...STAGE, split: 'تجزئة', duplicate: 'تكرار' };
function auditColumns(json) {
  let d;
  try { d = JSON.parse(json || '{}'); } catch { return { note: json }; }
  const stage = d.stage ? STAGE[d.stage] || d.stage : Array.isArray(d.stages) && d.stages.length ? d.stages.map((s) => STAGE[s] || s).join('، ') : '';
  const statusKey = d.status || d.attempted || '';
  const status = statusKey ? STATUS[statusKey] || DETAIL_VALUE[statusKey] || statusKey : '';
  const amount = typeof d.amount === 'number' ? d.amount : null;
  const notes = [];
  if (d.comment) notes.push(d.comment);
  if (d.reason) notes.push(d.reason);
  if (d.username) notes.push(`اسم المستخدم: ${d.username}`);
  if (d.supplier) notes.push(`المورد: ${d.supplier}`);
  if (Array.isArray(d.flags) && d.flags.length) notes.push(`تنبيه ${d.flags.map((f) => DETAIL_VALUE[f] || f).join('، ')}`);
  if (d.on_behalf_of) notes.push('بالنيابة');
  return { stage, status, statusKey, amount, note: notes.join('. ') };
}

function auditPage({ rows, q, all = false }) {
  // Rows arrive newest first; a heading row opens each Riyadh day.
  const body = [];
  let day = null;
  for (const r of rows) {
    const d = riyadhDateOf(r.created_at);
    if (d !== day) {
      day = d;
      body.push(html`<tr class="day-row"><th colspan="8" scope="rowgroup"><strong>${dayLabel(r.created_at)}</strong> <span dir="ltr">${d}</span></th></tr>`);
    }
    const c = auditColumns(r.details);
    const dash = html`<span class="muted">—</span>`;
    body.push(html`<tr class="${ACTION_TONE[r.action] === 'bad' ? 'row-bad' : ''}">
  <td data-label="الوقت" class="time">${dateTime(r.created_at).slice(11)}</td>
  <td data-label="المستخدم">${r.user_name ? person(r.user_name) : dash}</td>
  <td data-label="العملية"><span class="tag ${ACTION_TONE[r.action] ? `tag-${ACTION_TONE[r.action]}` : ''}"><i class="dot" aria-hidden="true"></i>${ACTION[r.action] || r.action}</span></td>
  <td data-label="الطلب">${r.request_no ? html`<a class="req-no" href="/requests/${r.request_id}">${r.request_no}</a>` : dash}</td>
  <td data-label="المرحلة">${c.stage || dash}</td>
  <td data-label="الحالة">${c.status ? (STATUS[c.statusKey] ? badge(c.statusKey) : c.status) : dash}</td>
  <td data-label="المبلغ" class="num">${c.amount !== null ? html`<span class="amount">${formatSar(c.amount)}</span>` : dash}</td>
  <td data-label="ملاحظات" class="note-cell">${c.note || dash}</td>
</tr>`);
  }
  const toggle = new URLSearchParams();
  if (q) toggle.set('q', q);
  if (!all) toggle.set('all', '1');
  const tools = html`<div class="tc-tools-inline">
  <a class="filter-toggle" href="/audit${toggle.toString() ? `?${toggle}` : ''}" aria-pressed="${all ? 'true' : 'false'}">${all ? 'إخفاء تسجيلات الدخول والخروج' : 'إظهار تسجيلات الدخول والخروج'}</a>
  <form method="get" action="/audit" class="search" role="search">
    ${all ? html`<input type="hidden" name="all" value="1">` : ''}
    <input type="search" name="q" value="${q}" placeholder="ابحث برقم الطلب" aria-label="رقم الطلب">
    <button class="btn">بحث</button>
    ${q ? html`<a class="btn ghost" href="/audit${all ? '?all=1' : ''}">مسح</a>` : ''}
  </form>
  </div>`;
  return html`${pageHead('سجل العمليات', { sub: 'كل عملية باسم صاحبها ووقتها، ومعها المحاولات المرفوضة. لا يمكن للتطبيق تعديل هذا السجل أو حذفه.' })}
${tableCard({ title: q ? `نتائج ${q}` : 'آخر العمليات', count: rows.length, tools }, rows.length ? html`<table class="data audit">
<thead><tr><th scope="col">الوقت</th><th scope="col">المستخدم</th><th scope="col">العملية</th><th scope="col">الطلب</th><th scope="col">المرحلة</th><th scope="col">الحالة بعدها</th><th scope="col" class="num">المبلغ (ر.س)</th><th scope="col">ملاحظات</th></tr></thead>
<tbody>${body}</tbody></table>` : empty('لا توجد عمليات تطابق البحث.'))}`;
}

function errorPage({ status, message, home = '/' }) {
  return html`<section class="panel narrow error-page">
<h1>${status === 404 ? 'غير موجود' : status === 403 ? 'غير مسموح' : 'تعذّر إتمام الطلب'}</h1>
<p>${message}</p><p><a class="btn" href="${home}">العودة للرئيسية</a></p></section>`;
}

module.exports = { login, home, inbox, newRequest, requestDetail, dashboard, delegations, suppliers, projects, users, supplierHome, supplierRequest, auditPage, errorPage };
