/**
 * public/app.js
 * ---------------------------------------------
 * Frontend logic for the Purchase Requests System.
 * Plain JavaScript (no framework) to keep things simple.
 *
 * Views:
 *   login, my requests, inbox, request detail, new request, delegation, reports
 * ---------------------------------------------
 */

// ---------------------------------------------
// State
// ---------------------------------------------
const state = {
  token: localStorage.getItem('token') || null,
  user: JSON.parse(localStorage.getItem('user') || 'null'),
  currentRequest: null,
};

// Arabic labels for statuses
const STATUS_LABELS = {
  pending_pm: 'بانتظار مدير المشروع',
  pending_cfo: 'بانتظار المدير المالي',
  pending_ceo: 'بانتظار الرئيس التنفيذي',
  approved: 'معتمد',
  rejected: 'مرفوض',
};

// ---------------------------------------------
// Helpers
// ---------------------------------------------

/**
 * Wrapper around fetch that adds the token and parses JSON
 */
async function api(url, options = {}) {
  const headers = options.headers || {};
  if (state.token) headers['Authorization'] = 'Bearer ' + state.token;
  if (options.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(options.body);
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    logout();
    throw new Error(data.error || 'Unauthorized');
  }
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

/**
 * Format a number as SAR currency
 */
function formatAmount(n) {
  return Number(n).toLocaleString('en-US') + ' ر.س';
}

function $(id) {
  return document.getElementById(id);
}

/**
 * Show one view and hide the rest
 */
function showView(name) {
  document.querySelectorAll('main > section').forEach((s) => s.classList.add('hidden'));
  const el = $('view-' + name);
  if (el) el.classList.remove('hidden');
}

/**
 * Decide if the current user can approve a request.
 * PM approves first, then CFO (10,000 and above), then CEO (above 50,000).
 */
function canApprove(user, r) {
  if (!user || !r) return false;
  if (r.status === 'pending_pm' && user.role === 'pm' && user.project === r.project) return true;
  if (r.status === 'pending_cfo' && user.role === 'cfo') return true;
  if (r.status === 'pending_ceo' && user.role === 'ceo') return true;
  // TODO: delegated users (e.g. Saad) should also see the buttons
  return false;
}

// ---------------------------------------------
// Auth
// ---------------------------------------------
async function login(e) {
  e.preventDefault();
  $('loginError').textContent = '';
  try {
    const data = await api('/api/auth/login', {
      method: 'POST',
      body: { username: $('username').value, password: $('password').value },
    });
    state.token = data.token;
    state.user = data.user;
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
    afterLogin();
  } catch (err) {
    $('loginError').textContent = err.message;
  }
}

function logout() {
  state.token = null;
  state.user = null;
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  $('nav').classList.add('hidden');
  $('userbox').classList.add('hidden');
  showView('login');
}

function afterLogin() {
  $('nav').classList.remove('hidden');
  $('userbox').classList.remove('hidden');
  $('userName').textContent = state.user.full_name + ' (' + state.user.role + ')';
  loadMyRequests();
}

// ---------------------------------------------
// My requests
// ---------------------------------------------
async function loadMyRequests() {
  showView('my');
  const data = await api('/api/requests');
  renderRequestRows($('myTable'), data.requests, false);
}

function renderRequestRows(tbody, rows, withRequester) {
  tbody.innerHTML = '';
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="muted">لا توجد طلبات</td></tr>';
    return;
  }
  rows.forEach((r) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${r.request_no || '-'}</td>
      ${withRequester ? `<td>${r.requester_name || ''}</td>` : ''}
      <td>${r.project}</td>
      <td>${r.item}</td>
      <td>${formatAmount(r.amount)}</td>
      <td><span class="badge badge-${r.status}">${STATUS_LABELS[r.status] || r.status}</span></td>
      <td><button class="btn btn-light btn-sm" data-id="${r.id}">عرض</button></td>
    `;
    tr.querySelector('button').addEventListener('click', () => openRequest(r.id));
    tbody.appendChild(tr);
  });
}

async function search() {
  const q = $('searchBox').value.trim();
  if (!q) return loadMyRequests();
  try {
    const data = await api('/api/requests/search?q=' + encodeURIComponent(q));
    renderRequestRows($('myTable'), data.results, false);
  } catch (err) {
    alert('خطأ في البحث: ' + err.message);
  }
}

// ---------------------------------------------
// Inbox
// ---------------------------------------------
async function loadInbox() {
  showView('inbox');
  const data = await api('/api/requests/inbox');
  renderRequestRows($('inboxTable'), data.requests, true);
}

// ---------------------------------------------
// Request detail
// ---------------------------------------------
async function openRequest(id) {
  showView('detail');
  const data = await api('/api/requests/' + id);
  state.currentRequest = data.request;
  const r = data.request;

  const approvalsHtml = data.approvals
    .map(
      (a) => `<li>
        <strong>${a.approver_name}</strong>
        ${a.on_behalf_name ? '(بالنيابة عن ' + a.on_behalf_name + ')' : ''}
        - ${a.decision === 'approved' ? 'اعتمد' : 'رفض'} (${a.stage})
        - <span class="muted">${a.created_at}</span>
        ${a.comment ? '<div class="comment">' + a.comment + '</div>' : ''}
      </li>`
    )
    .join('');

  $('detailBox').innerHTML = `
    <h2>طلب رقم ${r.request_no}</h2>
    <div class="grid">
      <div><label>الطالب</label><div>${r.requester_name}</div></div>
      <div><label>المشروع</label><div>${r.project}</div></div>
      <div><label>الصنف</label><div>${r.item}</div></div>
      <div><label>الكمية</label><div>${r.quantity}</div></div>
      <div><label>المبلغ</label><div>${formatAmount(r.amount)}</div></div>
      <div><label>المورد</label><div>${r.vendor || '-'}</div></div>
      <div><label>الحالة</label><div>${STATUS_LABELS[r.status] || r.status}</div></div>
      <div><label>تاريخ الإنشاء</label><div>${r.created_at}</div></div>
    </div>
    <h3>الملاحظات</h3>
    <div class="notes">${r.notes || '<span class="muted">لا توجد ملاحظات</span>'}</div>
    <h3>سجل الاعتمادات</h3>
    <ul class="approvals">${approvalsHtml || '<li class="muted">لا يوجد</li>'}</ul>
  `;

  $('notesInput').value = r.notes || '';

  // Only show approve / reject buttons to the right person
  if (canApprove(state.user, r)) {
    $('approveBox').classList.remove('hidden');
  } else {
    $('approveBox').classList.add('hidden');
  }

  renderAttachments(data.attachments);
}

function renderAttachments(list) {
  const ul = $('attachmentsList');
  ul.innerHTML = '';
  if (!list.length) {
    ul.innerHTML = '<li class="muted">لا توجد مرفقات</li>';
    return;
  }
  list.forEach((a) => {
    const li = document.createElement('li');
    const fileName = a.stored_path ? a.stored_path.split('/').pop() : a.original_name;
    li.innerHTML = `<a href="/api/attachments/file/${encodeURIComponent(fileName)}" target="_blank">${a.original_name}</a>
      <span class="muted">(${Math.round((a.size || 0) / 1024)} KB)</span>`;
    ul.appendChild(li);
  });
}

async function approve() {
  const r = state.currentRequest;
  if (!r) return;
  if (!confirm('تأكيد اعتماد الطلب ' + r.request_no + '؟')) return;
  await api('/api/requests/' + r.id + '/approve', {
    method: 'POST',
    body: { comment: $('approveComment').value },
  });
  $('approveComment').value = '';
  openRequest(r.id);
}

async function reject() {
  const r = state.currentRequest;
  if (!r) return;
  const reason = $('approveComment').value || prompt('سبب الرفض؟') || '';
  await api('/api/requests/' + r.id + '/reject', { method: 'POST', body: { comment: reason } });
  $('approveComment').value = '';
  openRequest(r.id);
}

async function uploadFile(e) {
  e.preventDefault();
  const r = state.currentRequest;
  const file = $('fileInput').files[0];
  if (!r || !file) return alert('اختر ملفاً أولاً');
  const fd = new FormData();
  fd.append('file', file);
  await api('/api/attachments/' + r.id, { method: 'POST', body: fd });
  $('fileInput').value = '';
  openRequest(r.id);
}

async function saveNotes() {
  const r = state.currentRequest;
  if (!r) return;
  await api('/api/requests/' + r.id + '/notes', { method: 'PUT', body: { notes: $('notesInput').value } });
  openRequest(r.id);
}

// ---------------------------------------------
// New request
// ---------------------------------------------
async function createRequest(e) {
  e.preventDefault();
  try {
    const data = await api('/api/requests', {
      method: 'POST',
      body: {
        project: $('nProject').value,
        item: $('nItem').value,
        quantity: $('nQty').value,
        amount: $('nAmount').value,
        vendor: $('nVendor').value,
        notes: $('nNotes').value,
      },
    });
    alert('تم إنشاء الطلب رقم ' + data.request_no);
    $('newForm').reset();
    openRequest(data.id);
  } catch (err) {
    alert(err.message);
  }
}

// ---------------------------------------------
// Delegation
// ---------------------------------------------
async function loadDelegation() {
  showView('delegation');
  const [users, dels] = await Promise.all([api('/api/auth/users'), api('/api/delegations')]);

  const options = users.users.map((u) => `<option value="${u.id}">${u.full_name} (${u.role})</option>`).join('');
  $('dFrom').innerHTML = options;
  $('dTo').innerHTML = options;
  // default "from" = me
  $('dFrom').value = state.user.id;

  const tbody = $('delegationTable');
  tbody.innerHTML = '';
  dels.delegations.forEach((d) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${d.from_name}</td><td>${d.to_name}</td><td>${d.created_at}</td>
      <td><button class="btn btn-danger btn-sm">حذف</button></td>`;
    tr.querySelector('button').addEventListener('click', async () => {
      if (!confirm('حذف التفويض؟')) return;
      await api('/api/delegations/' + d.id, { method: 'DELETE' });
      loadDelegation();
    });
    tbody.appendChild(tr);
  });
}

async function addDelegation(e) {
  e.preventDefault();
  try {
    await api('/api/delegations', {
      method: 'POST',
      body: { from_user_id: $('dFrom').value, to_user_id: $('dTo').value },
    });
    loadDelegation();
  } catch (err) {
    alert(err.message);
  }
}

// ---------------------------------------------
// Reports
// ---------------------------------------------
async function loadReports() {
  showView('reports');
  const [t, v] = await Promise.all([api('/api/reports/totals'), api('/api/reports/by-vendor')]);
  const projectRows = Object.entries(t.totals)
    .map(([p, total]) => `<tr><td>${p}</td><td>${total}</td></tr>`)
    .join('');
  const vendorRows = v.vendors.map((x) => `<tr><td>${x.vendor}</td><td>${x.count}</td><td>${x.total}</td></tr>`).join('');
  $('reportsBox').innerHTML = `
    <h3>إجمالي المعتمد حسب المشروع</h3>
    <table class="table"><tr><th>المشروع</th><th>الإجمالي</th></tr>${projectRows}
      <tr class="total"><td>الإجمالي</td><td>${t.grand_total}</td></tr>
      <tr><td>الضريبة 15%</td><td>${t.vat}</td></tr>
      <tr class="total"><td>الإجمالي مع الضريبة</td><td>${t.grand_total_with_vat}</td></tr>
    </table>
    <h3>حسب المورد</h3>
    <table class="table"><tr><th>المورد</th><th>عدد الطلبات</th><th>الإجمالي</th></tr>${vendorRows}</table>
  `;
}

// ---------------------------------------------
// Init
// ---------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
  $('loginForm').addEventListener('submit', login);
  $('logoutBtn').addEventListener('click', logout);
  $('searchBtn').addEventListener('click', search);
  $('searchBox').addEventListener('keydown', (e) => e.key === 'Enter' && search());
  $('approveBtn').addEventListener('click', approve);
  $('rejectBtn').addEventListener('click', reject);
  $('uploadForm').addEventListener('submit', uploadFile);
  $('saveNotesBtn').addEventListener('click', saveNotes);
  $('newForm').addEventListener('submit', createRequest);
  $('delegationForm').addEventListener('submit', addDelegation);

  document.querySelectorAll('#nav a').forEach((a) =>
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const v = a.dataset.view;
      if (v === 'my') loadMyRequests();
      if (v === 'inbox') loadInbox();
      if (v === 'new') showView('new');
      if (v === 'delegation') loadDelegation();
      if (v === 'reports') loadReports();
    })
  );

  if (state.token && state.user) afterLogin();
  else showView('login');
});
