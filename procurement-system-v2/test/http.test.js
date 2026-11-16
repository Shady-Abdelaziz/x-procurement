'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, requestForm } = require('./helpers');
const { todayRiyadh, addDays } = require('../lib/dates');

let app;
test.before(async () => { app = await startApp(); });
test.after(async () => { await app.close(); });

const reqId = (no) => app.db.prepare('SELECT id FROM requests WHERE request_no = ?').get(no).id;
const byItem = (item) => app.db.prepare('SELECT * FROM requests WHERE item = ?').get(item);
const lastAudit = () => app.db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 1').get();

test('pages need a login; files redirect to /login', async () => {
  const res = await app.request('GET', '/');
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/login');
  const file = await app.request('GET', '/files/1');
  assert.equal(file.status, 302);
});

test('wrong password gives the same message as unknown user', async () => {
  const a = await (await app.request('POST', '/login', { body: { username: 'nawaf', password: 'nope' } })).text();
  const b = await (await app.request('POST', '/login', { body: { username: 'nobody', password: 'nope' } })).text();
  assert.match(a, /غير صحيحة/);
  assert.match(b, /غير صحيحة/);
});

test('a POST from another site is refused, and so is a POST with no Origin or Referer', async () => {
  const cookie = await app.login('bandar');
  const id = byItem('كيابل كهرباء 6 مم').id;
  assert.equal((await app.request('POST', `/requests/${id}/approve`, { cookie, origin: 'https://evil.example' })).status, 403);
  assert.equal((await app.request('POST', `/requests/${id}/approve`, { cookie, origin: null })).status, 403);
});

test('APP_ORIGIN can list several addresses', async () => {
  const { originCheck } = require('../middleware/security');
  const check = originCheck('http://localhost:3000, http://192.168.1.5:3000/');
  const run = (headers) => { let passed = false; let code = 200;
    check({ method: 'POST', headers }, { status(c) { code = c; return this; }, type() { return this; }, send() {} }, () => { passed = true; });
    return passed ? 'ok' : code; };
  assert.equal(run({ origin: 'http://localhost:3000' }), 'ok');
  assert.equal(run({ origin: 'http://192.168.1.5:3000' }), 'ok');
  assert.equal(run({ referer: 'http://192.168.1.5:3000/requests/1' }), 'ok');
  assert.equal(run({ origin: 'http://evil.example' }), 403);
  assert.equal(run({ referer: 'http://localhost:3000.evil.example/x' }), 403);
});

test('an engineer cannot approve, even their own request, by posting directly', async () => {
  const cookie = await app.login('hamad');
  const id = byItem('كيابل كهرباء 6 مم').id;
  const res = await app.request('POST', `/requests/${id}/approve`, { cookie });
  assert.equal(res.status, 403);
  assert.equal(lastAudit().action, 'access_denied');
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM approvals WHERE request_id = ?').get(id).n, 0);
});

test('a PM cannot approve another project\'s request', async () => {
  const cookie = await app.login('bandar'); // Al-Nakheel
  const id = byItem('كيابل كهرباء 6 مم').id; // Burj Al-Yasmin
  assert.equal((await app.request('POST', `/requests/${id}/approve`, { cookie })).status, 403);
});

test('an engineer cannot open another engineer\'s request (404)', async () => {
  const cookie = await app.login('wael');
  const id = byItem('كيابل كهرباء 6 مم').id;
  assert.equal((await app.request('GET', `/requests/${id}`, { cookie })).status, 404);
});

test('129,000 SAR request needs PM, then CFO, then CEO', async () => {
  const nawaf = await app.login('nawaf');
  const form = requestForm({ supplier_id: app.supplierId('شركة إل 31 للمصاعد'), item: 'مصعد خدمة', quantity: '1', unit: 'حبة', amount: '129,000' });
  const res = await app.request('POST', '/requests/new', { cookie: nawaf, body: form });
  assert.equal(res.status, 303);
  const r = byItem('مصعد خدمة');
  assert.equal(r.required_stages, 'pm,cfo,ceo');

  const steps = [['fahd', 403], ['bandar', 303], ['bandar', 403], ['ceo', 403], ['fahd', 303], ['ceo', 303]];
  for (const [who, expected] of steps) {
    const res2 = await app.request('POST', `/requests/${r.id}/approve`, { cookie: await app.login(who) });
    assert.equal(res2.status, expected, `${who} expected ${expected}`);
  }
  assert.equal(byItem('مصعد خدمة').status, 'approved');
});

test('since the 7,500 limit each tile order needs the CFO on its own; split pipes are raised', () => {
  const tiles = app.db.prepare("SELECT required_stages FROM requests WHERE item LIKE 'بلاط بورسلان%'").all();
  assert.deepEqual(tiles.map((t) => t.required_stages), ['pm,cfo', 'pm,cfo', 'pm,cfo']);
  assert.equal(byItem('مواسير PPR - الدور الثاني').required_stages, 'pm');
  const third = byItem('مواسير PPR - الدور الثالث');
  assert.equal(third.required_stages, 'pm,cfo');
  const flag = app.db.prepare("SELECT * FROM flags WHERE request_id = ? AND type = 'split'").get(third.id);
  assert.equal(flag.combined, 885_000);
});

test('a PM\'s own request skips the PM stage and goes to the CFO', async () => {
  const bandar = await app.login('bandar');
  const projectId = app.db.prepare("SELECT id FROM projects WHERE name = 'النخيل'").get().id;
  const form = requestForm({ project_id: projectId, supplier_id: app.supplierId('شركة بي 74 للصلب'), item: 'أدوات قياس', quantity: '2', amount: '800' });
  assert.equal((await app.request('POST', '/requests/new', { cookie: bandar, body: form })).status, 303);
  const r = byItem('أدوات قياس');
  assert.equal(r.required_stages, 'cfo');
  assert.equal((await app.request('POST', `/requests/${r.id}/approve`, { cookie: bandar })).status, 403);
  assert.equal((await app.request('POST', `/requests/${r.id}/approve`, { cookie: await app.login('fahd') })).status, 303);
});

test('delegation: Saad decides for Fahd, Fahd is refused, ending early hands back', async () => {
  const fahd = await app.login('fahd');
  const today = todayRiyadh();
  let res = await app.request('POST', '/delegations', { cookie: fahd, body: { to_user_id: app.id('saad'), starts_on: today, ends_on: addDays(today, 2), reason: 'إجازة' } });
  assert.equal(res.status, 303);

  const r = byItem('دهان خارجي'); // PM approved in seed, waiting for CFO
  assert.equal((await app.request('POST', `/requests/${r.id}/approve`, { cookie: fahd })).status, 403);
  const saad = await app.login('saad');
  assert.equal((await app.request('POST', `/requests/${r.id}/approve`, { cookie: saad })).status, 303);
  const a = app.db.prepare("SELECT * FROM approvals WHERE request_id = ? AND stage = 'cfo'").get(r.id);
  assert.equal(a.user_id, app.id('saad'));
  assert.equal(a.on_behalf_of_id, app.id('fahd'));

  const page = await (await app.request('GET', '/', { cookie: await app.login('nawaf') })).text();
  assert.match(page, /تفويض نشط/);

  const d = app.db.prepare('SELECT id FROM delegations ORDER BY id DESC LIMIT 1').get();
  assert.equal((await app.request('POST', `/delegations/${d.id}/end`, { cookie: fahd })).status, 303);
  const other = byItem('مجاري هواء'); // PM approved, waiting for CFO
  assert.equal((await app.request('POST', `/requests/${other.id}/approve`, { cookie: saad })).status, 403);
  assert.equal((await app.request('POST', `/requests/${other.id}/approve`, { cookie: fahd })).status, 303);
});

test('nobody can create a delegation to themselves, and an engineer cannot create one', async () => {
  const admin = await app.login('admin');
  const today = todayRiyadh();
  const res = await app.request('POST', '/delegations', { cookie: admin, body: { to_user_id: app.id('admin'), starts_on: today, ends_on: today } });
  assert.equal(res.status, 400);
  const eng = await app.login('wael');
  assert.equal((await app.request('POST', '/delegations', { cookie: eng, body: { to_user_id: app.id('saad'), starts_on: today, ends_on: today } })).status, 403);
});

test('supplier accounts reach nothing internal', async () => {
  const sup = await app.login('supplier1');
  for (const url of ['/', '/dashboard', '/inbox', '/delegations', '/audit', `/requests/${byItem('كيابل كهرباء 6 مم').id}`]) {
    assert.equal((await app.request('GET', url, { cookie: sup })).status, 403, url);
  }
  // Invited request is visible; any other request looks like it does not exist.
  assert.equal((await app.request('GET', `/supplier/requests/${byItem('كيابل كهرباء 6 مم').id}`, { cookie: sup })).status, 200);
  assert.equal((await app.request('GET', `/supplier/requests/${byItem('دهان خارجي').id}`, { cookie: sup })).status, 404);
  // The internal quotation file is not downloadable by the supplier.
  const internalFile = app.db.prepare("SELECT id FROM attachments WHERE kind = 'quotation' LIMIT 1").get().id;
  assert.equal((await app.request('GET', `/files/${internalFile}`, { cookie: sup })).status, 404);
});

test('a supplier can upload a quote file to an invited request', async () => {
  const sup = await app.login('supplier1');
  const id = byItem('كيابل كهرباء 6 مم').id;
  const fd = new FormData();
  fd.append('quote', new Blob([Buffer.from('%PDF-1.4\n%%EOF\n')]), 'offer.pdf');
  assert.equal((await app.request('POST', `/supplier/requests/${id}/quote`, { cookie: sup, body: fd })).status, 303);
  const fileId = app.db.prepare("SELECT id FROM attachments WHERE kind = 'supplier_quote'").get().id;
  assert.equal((await app.request('GET', `/files/${fileId}`, { cookie: sup })).status, 200);
});

test('a file that is not PDF/JPEG/PNG/HEIC is refused', async () => {
  const cookie = await app.login('nawaf');
  const form = requestForm({ supplier_id: app.supplierId('شركة بي 74 للصلب'), item: 'حديد', quantity: '1', amount: '500' }, Buffer.from('MZ fake exe file....'), 'x.pdf');
  const res = await app.request('POST', '/requests/new', { cookie, body: form });
  assert.equal(res.status, 400);
  assert.match(await res.text(), /نوع الملف غير مقبول/);
});

test('HTML in a request is stored as typed and shown escaped', async () => {
  const cookie = await app.login('nawaf');
  const item = "<script>alert(1)</script>' OR 1=1 --";
  const form = requestForm({ supplier_id: app.supplierId('شركة بي 74 للصلب'), item, quantity: '1', amount: '300' });
  assert.equal((await app.request('POST', '/requests/new', { cookie, body: form })).status, 303);
  const r = byItem(item);
  assert.ok(r);
  const page = await (await app.request('GET', `/requests/${r.id}`, { cookie })).text();
  assert.ok(!page.includes('<script>alert(1)</script>'));
  assert.ok(page.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

test('returned requests are resubmitted as a new linked request', async () => {
  const cookie = await app.login('hisham');
  const old = byItem('سلك رباط');
  assert.equal(old.status, 'returned');
  const form = requestForm({ replaces_request_id: old.id, supplier_id: old.supplier_id, item: 'سلك رباط 1.2 مم', quantity: '200', amount: '7600' });
  assert.equal((await app.request('POST', '/requests/new', { cookie, body: form })).status, 303);
  assert.equal(byItem('سلك رباط 1.2 مم').replaces_request_id, old.id);
  // The old request can be replaced only once; a second copy is not linked to it.
  const again = requestForm({ replaces_request_id: old.id, supplier_id: old.supplier_id, item: 'سلك رباط نسخة ثانية', quantity: '200', amount: '7600' });
  assert.equal((await app.request('POST', '/requests/new', { cookie, body: again })).status, 303);
  assert.equal(byItem('سلك رباط نسخة ثانية').replaces_request_id, null);
});

test('a delegation cannot start on a past date', async () => {
  const fahd = await app.login('fahd');
  const today = todayRiyadh();
  const res = await app.request('POST', '/delegations', { cookie: fahd, body: { to_user_id: app.id('saad'), starts_on: addDays(today, -5), ends_on: addDays(today, 30) } });
  assert.equal(res.status, 400);
  assert.match(await res.text(), /بتاريخ مضى/);
});

test('operations can read the audit log; an engineer cannot', async () => {
  assert.equal((await app.request('GET', '/audit', { cookie: await app.login('sara') })).status, 200);
  assert.equal((await app.request('GET', '/audit', { cookie: await app.login('wael') })).status, 403);
});

test('approvals and audit rows cannot be changed', () => {
  assert.throws(() => app.db.prepare("UPDATE approvals SET decision = 'approved'").run(), /append-only/);
  assert.throws(() => app.db.prepare('DELETE FROM audit_log').run(), /append-only/);
  assert.throws(() => app.db.prepare('UPDATE requests SET amount = 1').run(), /cannot be edited/);
});

test('dashboard CSV starts with a BOM and neutralises formulas', async () => {
  const cookie = await app.login('nawaf');
  const form = requestForm({ supplier_id: app.supplierId('شركة بي 74 للصلب'), item: '=HYPERLINK("x")', quantity: '1', amount: '100' });
  await app.request('POST', '/requests/new', { cookie, body: form });
  const res = await app.request('GET', `/dashboard.csv?month=${todayRiyadh().slice(0, 7)}`, { cookie: await app.login('fahd') });
  assert.equal(res.status, 200);
  const bytes = Buffer.from(await res.arrayBuffer()); // res.text() would strip the BOM
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  const text = bytes.toString('utf8');
  assert.ok(text.includes(`"'=HYPERLINK(""x"")"`));
});

test('a supplier cannot upload a quote once the request is closed', async () => {
  const r = byItem('كيابل كهرباء 6 مم');
  assert.equal((await app.request('POST', `/requests/${r.id}/cancel`, { cookie: await app.login('hamad') })).status, 303);
  const fd = new FormData();
  fd.append('quote', new Blob([Buffer.from('%PDF-1.4\n%%EOF\n')]), 'late.pdf');
  const res = await app.request('POST', `/supplier/requests/${r.id}/quote`, { cookie: await app.login('supplier1'), body: fd });
  assert.equal(res.status, 400);
  assert.equal(app.db.prepare("SELECT COUNT(*) n FROM attachments WHERE original_name = 'late.pdf'").get().n, 0);
});

test('request numbers are unique and sequential', () => {
  const nos = app.db.prepare('SELECT request_no FROM requests ORDER BY id').all().map((r) => r.request_no);
  assert.equal(new Set(nos).size, nos.length);
  assert.match(nos[0], /^PR-\d{4}-0001$/);
  assert.ok(reqId(nos[0]));
});
