'use strict';
const { html } = require('../lib/html');
const { formatSar } = require('../lib/money');
const { CFO_FROM, CEO_FROM } = require('../lib/rules');
const { sar, badge, dateTime, ROLE, STAGE, STATUS } = require('./layout');

const ACTION = {
  login: 'تسجيل دخول', login_failed: 'محاولة دخول فاشلة', logout: 'تسجيل خروج', request_created: 'رفع طلب',
  request_approved: 'اعتماد', request_rejected: 'رفض', request_returned: 'إرجاع للتعديل', request_cancelled: 'إلغاء',
  access_denied: 'محاولة مرفوضة', delegation_created: 'إنشاء تفويض', delegation_ended: 'إنهاء تفويض مبكرًا',
  supplier_created: 'إضافة مورد', user_created: 'إنشاء حساب', user_deactivated: 'إيقاف حساب',
  supplier_invited: 'دعوة مورد', supplier_quote_uploaded: 'عرض سعر من مورد',
};

function login({ error, username = '' }) {
  return html`<section class="card narrow">
  <h1>تسجيل الدخول</h1>
  ${error ? html`<p class="flash err">${error}</p>` : ''}
  <form method="post" action="/login" class="form">
    <label>اسم المستخدم <input name="username" value="${username}" autocomplete="username" autocapitalize="none" required></label>
    <label>كلمة المرور <input name="password" type="password" autocomplete="current-password" required></label>
    <button class="btn primary">دخول</button>
  </form>
</section>`;
}

function requestCard(r, waiting) {
  return html`<a class="card req" href="/requests/${r.id}">
  <div class="req-head"><strong>${r.request_no}</strong> ${badge(r.status)}</div>
  <div class="req-item">${r.item}</div>
  <div class="req-meta">${r.project_name} · ${r.supplier_name}</div>
  <div class="req-foot">${sar(r.amount)} ${waiting ? html`<span class="waiting">بانتظار: ${waiting}</span>` : ''}</div>
</a>`;
}

function home({ user, requests, waiting, inboxCount }) {
  return html`
${inboxCount ? html`<a class="card callout" href="/inbox">لديك ${inboxCount} طلب بانتظار قرارك ←</a>` : ''}
<h1>${user.role === 'employee' ? 'طلباتي' : user.role === 'pm' ? 'طلبات مشروعي' : 'كل الطلبات'}</h1>
${['employee', 'pm'].includes(user.role) ? html`<a class="btn primary block" href="/requests/new">+ طلب شراء جديد</a>` : ''}
${requests.length ? html`<div class="list">${requests.map((r) => requestCard(r, waiting.get(r.id)))}</div>` : html`<p class="muted">لا توجد طلبات بعد.</p>`}`;
}

function inbox({ requests, waiting }) {
  return html`<h1>بانتظار قرارك</h1>
${requests.length ? html`<div class="list">${requests.map((r) => requestCard(r, waiting.get(r.id)))}</div>` : html`<p class="muted">لا توجد طلبات بانتظارك.</p>`}`;
}

function newRequest({ user, projects, suppliers, values = {}, error }) {
  const v = (k) => values[k] || '';
  return html`<h1>طلب شراء جديد</h1>
${error ? html`<p class="flash err">${error}</p>` : ''}
<form method="post" action="/requests/new" enctype="multipart/form-data" class="form card">
  ${values.replaces_request_id ? html`<input type="hidden" name="replaces_request_id" value="${values.replaces_request_id}">
    <p class="muted">يحل محل طلب سابق أُرجع أو رُفض.</p>` : ''}
  ${user.role === 'pm' ? html`<label>المشروع
    <select name="project_id" required>${projects.map((p) => html`<option value="${p.id}" ${String(v('project_id')) === String(p.id) ? 'selected' : ''}>${p.name}</option>`)}</select></label>`
    : html`<p class="muted">المشروع: <strong>${projects[0] ? projects[0].name : '—'}</strong></p>`}
  <label>المورد
    <select name="supplier_id" required>
      <option value="">اختر المورد</option>
      ${suppliers.map((s) => html`<option value="${s.id}" ${String(v('supplier_id')) === String(s.id) ? 'selected' : ''}>${s.name}</option>`)}
    </select>
    <small class="muted">المورد غير موجود؟ اطلب من المشتريات إضافته.</small></label>
  <label>الصنف <input name="item" value="${v('item')}" maxlength="200" required></label>
  <div class="row">
    <label>الكمية <input name="quantity" value="${v('quantity')}" inputmode="decimal" required></label>
    <label>الوحدة <input name="unit" value="${v('unit')}" placeholder="كيس، طن، حبة"></label>
  </div>
  <label>المبلغ الإجمالي شامل الضريبة (ر.س)
    <input name="amount" value="${v('amount')}" inputmode="decimal" required data-amount data-cfo-from="${CFO_FROM}" data-ceo-from="${CEO_FROM}">
    <small class="muted" data-amount-preview>اكتبه كما في عرض السعر.</small></label>
  <label>عرض السعر (صورة أو PDF)
    <input type="file" name="quotation" accept="image/*,application/pdf" required></label>
  <label>ملاحظات <textarea name="notes" rows="2" maxlength="1000">${v('notes')}</textarea></label>
  <button class="btn primary block">رفع الطلب</button>
</form>`;
}

function stageChain(request, approvals, waitingStage) {
  return html`<ol class="chain">${request.required_stages.map((s) => {
    const a = approvals.find((x) => x.stage === s);
    const state = a ? a.decision : s === waitingStage ? 'waiting' : 'todo';
    return html`<li class="chain-${state}"><strong>${STAGE[s]}</strong>
      ${a ? html`<span>${a.decision === 'approved' ? 'اعتمد' : a.decision === 'rejected' ? 'رفض' : 'أرجع'}: ${a.user_name}${a.on_behalf_name ? html` بالنيابة عن ${a.on_behalf_name}` : ''}</span>` : state === 'waiting' ? html`<span>بانتظار القرار</span>` : ''}
    </li>`;
  })}</ol>`;
}

function flagBox(flags, related) {
  if (!flags.length) return '';
  return html`${flags.map((f) => html`<div class="flag flag-${f.type}">
  ${f.type === 'split'
    ? html`<strong>تنبيه تجزئة محتملة (الحكم 1):</strong> هذا الطلب مع طلبات حديثة من المورد نفسه مجموعها ${sar(f.combined)}، ويتطلب اعتماد ${f.required_level === 3 ? 'الرئيس التنفيذي' : 'المدير المالي'}. لذلك رُفع مستوى اعتماد هذا الطلب.`
    : html`<strong>تنبيه تكرار محتمل:</strong> طلب بالمبلغ نفسه تقريبًا من الطالب والمورد نفسيهما خلال 3 أيام.`}
  <ul>${f.related_ids.map((id) => related.get(id)).filter(Boolean).map((r) => html`<li><a href="/requests/${r.id}">${r.request_no}</a> · ${r.item} · ${sar(r.amount)} · ${STATUS[r.status]}</li>`)}</ul>
</div>`)}`;
}

function requestDetail({ user, request, approvals, flags, related, previous, replacedBy, attachments, waiting, waitingStage, decision, canCancel, canResubmit, canInvite, suppliers, invites, history }) {
  return html`<p><a href="/">← رجوع</a></p>
<section class="card">
  <div class="req-head"><h1>${request.request_no}</h1> ${badge(request.status)}</div>
  <p class="big">${request.item}</p>
  <dl class="facts">
    <dt>المبلغ</dt><dd>${sar(request.amount)}</dd>
    <dt>الكمية</dt><dd>${request.quantity} ${request.unit}</dd>
    <dt>المشروع</dt><dd>${request.project_name}</dd>
    <dt>المورد</dt><dd>${request.supplier_name}</dd>
    <dt>الطالب</dt><dd>${request.requester_name}</dd>
    <dt>التاريخ</dt><dd>${dateTime(request.created_at)}</dd>
    ${request.notes ? html`<dt>ملاحظات</dt><dd>${request.notes}</dd>` : ''}
    ${previous ? html`<dt>يحل محل</dt><dd><a href="/requests/${previous.id}">${previous.request_no}</a></dd>` : ''}
    ${replacedBy ? html`<dt>أُعيد رفعه</dt><dd><a href="/requests/${replacedBy.id}">${replacedBy.request_no}</a></dd>` : ''}
  </dl>
  ${waiting ? html`<p class="waiting">بانتظار: ${waiting}</p>` : ''}
</section>

${flagBox(flags, related)}

<section class="card">
  <h2>مسار الاعتماد</h2>
  ${stageChain(request, approvals, waitingStage)}
  ${approvals.filter((a) => a.comment).map((a) => html`<p class="comment"><strong>${a.user_name}:</strong> ${a.comment}</p>`)}
</section>

<section class="card">
  <h2>المرفقات</h2>
  <ul>${attachments.map((a) => html`<li><a href="/files/${a.id}">${a.kind === 'quotation' ? 'عرض السعر' : 'عرض المورد'}: ${a.original_name}</a> <small class="muted">${Math.ceil(a.size / 1024)} KB</small></li>`)}</ul>
</section>

${decision && decision.allowed ? html`<section class="card actions">
  <h2>قرارك (${STAGE[decision.stage]}${decision.actingForUserId ? ' بالنيابة' : ''})</h2>
  <form method="post" action="/requests/${request.id}/approve"><button class="btn primary block">اعتماد</button></form>
  <form method="post" action="/requests/${request.id}/return" class="form">
    <textarea name="comment" rows="2" placeholder="سبب الإرجاع (مطلوب)" required></textarea>
    <button class="btn block">إرجاع للتعديل</button></form>
  <form method="post" action="/requests/${request.id}/reject" class="form" data-confirm="تأكيد رفض الطلب؟">
    <textarea name="comment" rows="2" placeholder="سبب الرفض (مطلوب)" required></textarea>
    <button class="btn danger block">رفض</button></form>
</section>` : decision && decision.reason && request.status === 'pending' && user.role !== 'employee' ? html`<p class="muted">${decision.reason}</p>` : ''}

${canCancel ? html`<form method="post" action="/requests/${request.id}/cancel" data-confirm="إلغاء الطلب؟"><button class="btn block">إلغاء الطلب</button></form>` : ''}
${canResubmit ? html`<a class="btn primary block" href="/requests/new?replaces=${request.id}">إعادة الرفع بطلب جديد</a>` : ''}

${canInvite ? html`<section class="card">
  <h2>دعوة مورد لتقديم عرض</h2>
  ${invites.length ? html`<p class="muted">مدعوون: ${invites.map((i) => i.name).join('، ')}</p>` : ''}
  <form method="post" action="/requests/${request.id}/invite" class="form row">
    <select name="supplier_id" required>${suppliers.map((s) => html`<option value="${s.id}">${s.name}</option>`)}</select>
    <button class="btn">دعوة</button>
  </form>
</section>` : ''}

<section class="card">
  <h2>السجل</h2>
  <ul class="history">${history.map((h) => html`<li><small>${dateTime(h.created_at)}</small> ${h.user_name || ''}: ${ACTION[h.action] || h.action}</li>`)}</ul>
</section>`;
}

function dashboard({ month, byProject, bySupplier, totals, openFlags }) {
  return html`<h1>لوحة المتابعة</h1>
<form method="get" action="/dashboard" class="form row">
  <label>الشهر <input type="month" name="month" value="${month}"></label>
  <button class="btn">عرض</button>
  <a class="btn" href="/dashboard.csv?month=${month}">تنزيل CSV</a>
</form>
<div class="stats">
  <div class="stat"><span>معتمد</span>${sar(totals.approved)}</div>
  <div class="stat"><span>بانتظار الاعتماد</span>${sar(totals.pending)}</div>
  <div class="stat"><span>تنبيهات مفتوحة</span><span class="amount">${openFlags.length}</span></div>
</div>
<section class="card"><h2>حسب المشروع</h2>
<table><thead><tr><th>المشروع</th><th>معتمد</th><th>بانتظار</th><th>عدد</th></tr></thead>
<tbody>${byProject.map((p) => html`<tr><td>${p.name}</td><td>${formatSar(p.approved)}</td><td>${formatSar(p.pending)}</td><td>${p.n}</td></tr>`)}</tbody></table></section>
<section class="card"><h2>حسب المورد</h2>
<table><thead><tr><th>المورد</th><th>معتمد</th><th>بانتظار</th><th>عدد</th></tr></thead>
<tbody>${bySupplier.map((p) => html`<tr><td>${p.name}</td><td>${formatSar(p.approved)}</td><td>${formatSar(p.pending)}</td><td>${p.n}</td></tr>`)}</tbody></table></section>
<section class="card"><h2>تنبيهات على طلبات لم يُبت فيها</h2>
${openFlags.length ? html`<ul>${openFlags.map((f) => html`<li><a href="/requests/${f.request_id}">${f.request_no}</a> · ${f.type === 'split' ? 'تجزئة محتملة' : 'تكرار محتمل'} · ${f.requester_name} · ${f.item}${f.combined ? html` · المجموع ${sar(f.combined)}` : ''}</li>`)}</ul>` : html`<p class="muted">لا توجد.</p>`}
</section>`;
}

function delegations({ user, rows, candidates, today, error, canCreate, values = {} }) {
  return html`<h1>تفويض صلاحية المدير المالي</h1>
<p class="muted">الحكم 4: تفويض مكتوب لمدة محددة، يُبلَّغ به الفريق، وينتهي تلقائيًا. خلال التفويض يعتمد المفوَّض وحده مرحلة المدير المالي.</p>
${error ? html`<p class="flash err">${error}</p>` : ''}
${canCreate ? html`<form method="post" action="/delegations" class="form card">
  <label>المفوَّض إليه <select name="to_user_id" required>${candidates.map((u) => html`<option value="${u.id}" ${String(values.to_user_id) === String(u.id) ? 'selected' : ''}>${u.name} (${ROLE[u.role]})</option>`)}</select></label>
  <div class="row">
    <label>من <input type="date" name="starts_on" value="${values.starts_on || today}" min="${today}" required></label>
    <label>إلى <input type="date" name="ends_on" value="${values.ends_on || ''}" min="${today}" required></label>
  </div>
  <label>السبب <input name="reason" value="${values.reason || ''}" maxlength="200" placeholder="إجازة"></label>
  <button class="btn primary">حفظ التفويض</button>
</form>` : ''}
<section class="card"><h2>التفويضات</h2>
<table><thead><tr><th>من</th><th>إلى</th><th>الفترة</th><th>الحالة</th><th></th></tr></thead>
<tbody>${rows.map((d) => html`<tr>
  <td>${d.from_name}</td><td>${d.to_name}</td><td>${d.starts_on} → ${d.ends_on}</td>
  <td>${d.ended_early_at ? 'أُنهي مبكرًا' : d.ends_on < today ? 'منتهٍ' : d.starts_on > today ? 'قادم' : 'نشط'}</td>
  <td>${canCreate && !d.ended_early_at && d.ends_on >= today ? html`<form method="post" action="/delegations/${d.id}/end"><button class="btn small">إنهاء الآن</button></form>` : ''}</td>
</tr>`)}</tbody></table></section>`;
}

function suppliers({ list, supplierUsers, newCredentials, error }) {
  return html`<h1>الموردون</h1>
${error ? html`<p class="flash err">${error}</p>` : ''}
${newCredentials ? html`<div class="flash ok">حساب المورد: <strong>${newCredentials.username}</strong> / كلمة المرور: <code>${newCredentials.password}</code><br>تظهر مرة واحدة فقط. أرسلها للمورد بطريقة آمنة.</div>` : ''}
<form method="post" action="/suppliers" class="form card row">
  <label>اسم شركة المورد <input name="name" maxlength="120" required></label>
  <button class="btn primary">إضافة</button>
</form>
<form method="post" action="/suppliers/users" class="form card">
  <h2>حساب دخول لمورد</h2>
  <div class="row">
    <label>المورد <select name="supplier_id" required>${list.map((s) => html`<option value="${s.id}">${s.name}</option>`)}</select></label>
    <label>اسم المستخدم <input name="username" pattern="[a-z0-9_.-]{3,30}" required></label>
  </div>
  <button class="btn">إنشاء الحساب</button>
</form>
<section class="card"><h2>حسابات الموردين</h2>
<table><tbody>${supplierUsers.map((u) => html`<tr><td>${u.username}</td><td>${u.supplier_name}</td><td>${u.active ? 'نشط' : 'موقوف'}</td>
<td>${u.active ? html`<form method="post" action="/suppliers/users/${u.id}/deactivate"><button class="btn small">إيقاف</button></form>` : ''}</td></tr>`)}</tbody></table></section>
<section class="card"><h2>القائمة (${list.length})</h2><ul>${list.map((s) => html`<li>${s.name}</li>`)}</ul></section>`;
}

function supplierHome({ requests }) {
  return html`<h1>طلبات عروض الأسعار</h1>
${requests.length ? html`<div class="list">${requests.map((r) => html`<a class="card req" href="/supplier/requests/${r.id}">
  <div class="req-head"><strong>${r.request_no}</strong></div>
  <div class="req-item">${r.item}</div><div class="req-meta">${r.quantity} ${r.unit} · ${r.project_name}</div></a>`)}</div>`
    : html`<p class="muted">لا توجد دعوات حاليًا.</p>`}`;
}

function supplierRequest({ request, myQuotes, error }) {
  return html`<p><a href="/supplier">← رجوع</a></p>
<section class="card"><h1>${request.request_no}</h1>
<p class="big">${request.item}</p>
<dl class="facts"><dt>الكمية</dt><dd>${request.quantity} ${request.unit}</dd><dt>المشروع</dt><dd>${request.project_name}</dd></dl></section>
${error ? html`<p class="flash err">${error}</p>` : ''}
<form method="post" action="/supplier/requests/${request.id}/quote" enctype="multipart/form-data" class="form card">
  <label>عرض السعر (PDF أو صورة) <input type="file" name="quote" accept="image/*,application/pdf" required></label>
  <button class="btn primary">رفع العرض</button>
</form>
${myQuotes.length ? html`<section class="card"><h2>عروضك المرفوعة</h2><ul>${myQuotes.map((a) => html`<li><a href="/files/${a.id}">${a.original_name}</a> <small>${dateTime(a.created_at)}</small></li>`)}</ul></section>` : ''}`;
}

// Audit details are stored as JSON; show them readably, without the empty ones.
const DETAIL_LABEL = { stage: 'المرحلة', stages: 'المراحل', status: 'الحالة', comment: 'التعليق', amount: 'المبلغ',
  flags: 'تنبيهات', attempted: 'المحاولة', reason: 'السبب', on_behalf_of: 'بالنيابة عن', supplier: 'المورد' };
const DETAIL_VALUE = { ...STATUS, ...STAGE, split: 'تجزئة', duplicate: 'تكرار' };
function auditDetails(json) {
  let d;
  try { d = JSON.parse(json || '{}'); } catch { return json; }
  const show = (k, v) => (k === 'amount' ? `${formatSar(v)} ر.س` : DETAIL_VALUE[v] || v);
  return Object.entries(d).filter(([k, v]) => k !== 'request_no' && v !== null && v !== '' && !(Array.isArray(v) && !v.length))
    .map(([k, v]) => `${DETAIL_LABEL[k] || k}: ${Array.isArray(v) ? v.map((x) => show(k, x)).join('، ') : typeof v === 'object' ? JSON.stringify(v) : show(k, v)}`)
    .join(' · ');
}

function auditPage({ rows, q }) {
  return html`<h1>سجل العمليات</h1>
<p class="muted">لا يمكن للتطبيق تعديل هذا السجل أو حذفه.</p>
<form method="get" action="/audit" class="form row"><input name="q" value="${q}" placeholder="رقم الطلب"><button class="btn">بحث</button></form>
<table class="audit"><thead><tr><th>الوقت</th><th>المستخدم</th><th>العملية</th><th>الطلب</th><th>تفاصيل</th></tr></thead>
<tbody>${rows.map((r) => html`<tr><td>${dateTime(r.created_at)}</td><td>${r.user_name || ''}</td><td>${ACTION[r.action] || r.action}</td>
<td>${r.request_no ? html`<a href="/requests/${r.request_id}">${r.request_no}</a>` : ''}</td><td><small>${auditDetails(r.details)}</small></td></tr>`)}</tbody></table>`;
}

function errorPage({ status, message }) {
  return html`<section class="card narrow"><h1>${status === 404 ? 'غير موجود' : status === 403 ? 'غير مسموح' : 'تعذّر إتمام الطلب'}</h1>
<p>${message}</p><p><a href="/">العودة للرئيسية</a></p></section>`;
}

module.exports = { login, home, inbox, newRequest, requestDetail, dashboard, delegations, suppliers, supplierHome, supplierRequest, auditPage, errorPage };
