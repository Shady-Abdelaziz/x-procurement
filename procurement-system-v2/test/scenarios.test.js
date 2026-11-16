'use strict';
// End-to-end scenarios over HTTP: every account and page, the approval limits,
// splits and duplicates, delegation, suppliers, sessions and bad input.
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, requestForm, PASSWORD } = require('./helpers');
const { todayRiyadh, addDays, isDate } = require('../lib/dates');
const { USERS } = require('../scripts/seed');

let app;
test.before(async () => { app = await startApp(); });
test.after(async () => { await app.close(); });

const cookies = new Map();
const as = async (u) => { if (!cookies.has(u)) cookies.set(u, await app.login(u)); return cookies.get(u); };
const get = async (u, url) => app.request('GET', url, { cookie: u ? await as(u) : undefined });
const post = async (u, url, body) => app.request('POST', url, { cookie: u ? await as(u) : undefined, body });
const row = (id) => app.db.prepare('SELECT * FROM requests WHERE id = ?').get(id);
const count = (sql, ...p) => app.db.prepare(sql).get(...p).n;
const uploadsOnDisk = () => fs.readdirSync(path.join(path.dirname(app.db.location()), 'uploads')).length;

let supplierSeq = 0;
/** A supplier no other test uses, so splits and duplicates stay predictable. */
async function freshSupplier() {
  const name = `مورد اختبار ${++supplierSeq}`;
  assert.equal((await post('reem', '/suppliers', { name })).status, 303);
  return app.supplierId(name);
}

async function create(user, fields, file, name) {
  return app.request('POST', '/requests/new', { cookie: await as(user), body: requestForm({ quantity: '1', item: 'صنف', ...fields }, file, name) });
}
async function createOk(user, fields) {
  const res = await create(user, fields);
  assert.equal(res.status, 303, `create by ${user} failed: ${res.status}`);
  return row(Number(res.headers.get('location').match(/\/requests\/(\d+)/)[1]));
}
const decide = (u, id, action, comment) => post(u, `/requests/${id}/${action}`, comment ? { comment } : {});

const ROLE = Object.fromEntries([...USERS.map(([u, , role]) => [u, role]), ['supplier1', 'supplier']]);
const ALL_USERS = Object.keys(ROLE);

// ---------------------------------------------------------------- every account, every page

test('all 20 accounts sign in with the demo password', async () => {
  assert.equal(ALL_USERS.length, 20);
  for (const u of ALL_USERS) {
    const res = await app.request('POST', '/login', { body: { username: u, password: PASSWORD } });
    assert.equal(res.status, 303, u);
    assert.equal(res.headers.get('location'), u === 'supplier1' ? '/supplier' : '/', u);
  }
});

test('each role reaches exactly its pages, and every link it is shown works', async () => {
  const allowed = {
    '/': (r) => r !== 'supplier',
    '/inbox': (r) => r !== 'supplier',
    '/requests/new': (r) => ['employee', 'pm'].includes(r),
    '/dashboard': (r) => ['cfo', 'ceo', 'deputy_ceo', 'finance', 'ops', 'admin'].includes(r),
    '/dashboard.csv': (r) => ['cfo', 'ceo', 'deputy_ceo', 'finance', 'ops', 'admin'].includes(r),
    '/projects': (r) => r === 'admin',
    '/users': (r) => r === 'admin',
    '/delegations': (r) => ['cfo', 'admin', 'finance'].includes(r),
    '/suppliers': (r) => ['procurement', 'admin'].includes(r),
    '/audit': (r) => ['cfo', 'ceo', 'deputy_ceo', 'ops', 'admin'].includes(r),
    '/audit?all=1': (r) => ['cfo', 'ceo', 'deputy_ceo', 'ops', 'admin'].includes(r),
    '/supplier': (r) => r === 'supplier',
  };
  for (const u of ALL_USERS) {
    for (const [url, ok] of Object.entries(allowed)) {
      const res = await get(u, url);
      assert.equal(res.status, ok(ROLE[u]) ? 200 : 403, `${u} ${url}`);
    }
    // No link on the user's start page leads to an error.
    const start = await (await get(u, u === 'supplier1' ? '/supplier' : '/')).text();
    const links = [...new Set([...start.matchAll(/href="(\/[^"#]*)"/g)].map((m) => m[1].replace(/&amp;/g, '&')))]
      .filter((h) => !h.startsWith('/style') && !h.startsWith('/app'));
    for (const href of links) assert.equal((await get(u, href)).status, 200, `${u} link ${href}`);
  }
});

test('request pages and files: visible exactly to who may see them, never a server error', async () => {
  const SEE_ALL = ['cfo', 'ceo', 'deputy_ceo', 'finance', 'procurement', 'ops', 'admin'];
  const requests = app.db.prepare('SELECT r.*, p.pm_user_id FROM requests r JOIN projects p ON p.id = r.project_id').all();
  const files = app.db.prepare('SELECT * FROM attachments').all();
  for (const u of ALL_USERS.filter((x) => x !== 'supplier1')) {
    const uid = app.id(u);
    const mayView = (r) => SEE_ALL.includes(ROLE[u]) || r.requester_id === uid || (ROLE[u] === 'pm' && r.pm_user_id === uid);
    for (const r of requests) {
      assert.equal((await get(u, `/requests/${r.id}`)).status, mayView(r) ? 200 : 404, `${u} request ${r.request_no}`);
    }
    for (const f of files) {
      const r = requests.find((x) => x.id === f.request_id);
      assert.equal((await get(u, `/files/${f.id}`)).status, mayView(r) ? 200 : 404, `${u} file ${f.id}`);
    }
  }
});

// ---------------------------------------------------------------- approval limits

test('limits at the exact boundaries, typed the ways people type amounts', async () => {
  const cases = [
    ['7499.99', 'pm', 749_999],
    ['٧٬٤٩٩٫٩٩', 'pm', 749_999],
    ['7500', 'pm,cfo', 750_000],
    ['7.5k', 'pm,cfo', 750_000],
    ['9999.99', 'pm,cfo', 999_999],
    ['49,999.99 ر.س', 'pm,cfo', 4_999_999],
    ['50 ألف', 'pm,cfo,ceo', 5_000_000],
    ['299,999.99 SAR', 'pm,cfo,ceo', 29_999_999],
    ['300 ألف', 'pm,cfo,ceo,deputy_ceo', 30_000_000],
    ['1,250,000', 'pm,cfo,ceo,deputy_ceo', 125_000_000],
  ];
  for (const [amount, stages, halalas] of cases) {
    const r = await createOk('mazen', { supplier_id: await freshSupplier(), amount });
    assert.equal(r.amount, halalas, amount);
    assert.equal(r.required_stages, stages, amount);
  }
});

test('bad amounts and missing fields are refused with a message, and nothing is saved', async () => {
  const sup = await freshSupplier();
  const before = { requests: count('SELECT COUNT(*) n FROM requests'), files: uploadsOnDisk() };
  const bad = [
    [{ supplier_id: sup, amount: '0' }, /المبلغ غير صحيح/],
    [{ supplier_id: sup, amount: '-500' }, /المبلغ غير صحيح/],
    [{ supplier_id: sup, amount: 'abc' }, /المبلغ غير صحيح/],
    [{ supplier_id: sup, amount: '1e5' }, /المبلغ غير صحيح/],
    [{ supplier_id: sup, amount: '' }, /المبلغ غير صحيح/],
    [{ supplier_id: sup, amount: '1.000.000' }, /المبلغ غير صحيح/],
    [{ supplier_id: sup, amount: '100000001' }, /كبير جدًا/],
    [{ supplier_id: sup, amount: '500', item: '' }, /اكتب الصنف/],
    [{ supplier_id: sup, amount: '500', item: 'x'.repeat(201) }, /اكتب الصنف/],
    [{ supplier_id: sup, amount: '500', quantity: '0' }, /الكمية غير صحيحة/],
    [{ supplier_id: sup, amount: '500', quantity: 'كثير' }, /الكمية غير صحيحة/],
    [{ supplier_id: 999999, amount: '500' }, /اختر المورد/],
    [{ amount: '500' }, /اختر المورد/],
  ];
  for (const [fields, message] of bad) {
    const res = await create('mazen', fields);
    assert.equal(res.status, 400, JSON.stringify(fields));
    const html = await res.text();
    assert.match(html, message, JSON.stringify(fields));
    if (fields.amount === 'abc') assert.match(html, /value="abc"/, 'the form keeps what was typed');
  }
  assert.equal((await create('mazen', { supplier_id: sup, amount: '500' }, null)).status, 400, 'no file');
  assert.equal((await create('mazen', { supplier_id: sup, amount: '500' }, Buffer.alloc(0))).status, 400, 'empty file');
  const big = await create('mazen', { supplier_id: sup, amount: '500' }, Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(10 * 1024 * 1024)]));
  assert.equal(big.status, 400);
  assert.match(await big.text(), /10 ميجابايت/);
  assert.equal(count('SELECT COUNT(*) n FROM requests'), before.requests);
  assert.equal(uploadsOnDisk(), before.files, 'a refused request leaves no file behind');
});

test('JPEG, PNG and HEIC quotations from a phone are accepted', async () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1]);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
  const heic = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic'), Buffer.alloc(8)]);
  for (const [buf, name, mime] of [[jpeg, 'IMG_1.jpg', 'image/jpeg'], [png, 'shot.png', 'image/png'], [heic, 'IMG_2.HEIC', 'image/heic']]) {
    const res = await create('wael', { supplier_id: await freshSupplier(), amount: '300' }, buf, name);
    assert.equal(res.status, 303, name);
    const id = Number(res.headers.get('location').match(/\d+/)[0]);
    assert.equal(app.db.prepare('SELECT mime FROM attachments WHERE request_id = ?').get(id).mime, mime);
  }
});

test('an engineer cannot file under another project; a PM only under their own', async () => {
  const otherProject = app.db.prepare("SELECT id FROM projects WHERE name = 'النخيل'").get().id;
  const own = app.db.prepare("SELECT id FROM projects WHERE name = 'الواحة'").get().id;
  const r = await createOk('mazen', { supplier_id: await freshSupplier(), amount: '200', project_id: otherProject });
  assert.equal(r.project_id, own, 'project_id from the form is ignored for engineers');
  const res = await create('hani', { supplier_id: await freshSupplier(), amount: '200', project_id: otherProject });
  assert.equal(res.status, 400);
  assert.match(await res.text(), /المشاريع التي تديرها/);
});

test('only site engineers and PMs can file requests', async () => {
  for (const u of ['fahd', 'saad', 'ceo', 'reem', 'sara', 'admin', 'test']) {
    assert.equal((await create(u, { supplier_id: 1, amount: '100' })).status, 403, u);
  }
});

// ---------------------------------------------------------------- decisions

test('reject and return need a reason; nothing is recorded without one', async () => {
  const r = await createOk('fares', { supplier_id: await freshSupplier(), amount: '700' });
  for (const action of ['reject', 'return']) {
    const res = await decide('khalid', r.id, action, '   ');
    assert.equal(res.status, 400, action);
    assert.match(await res.text(), /اكتب سبب/);
  }
  assert.equal(count('SELECT COUNT(*) n FROM approvals WHERE request_id = ?', r.id), 0);
  assert.equal(row(r.id).status, 'pending');
});

test('a CFO rejection closes the request; nobody can act on it after, and it can be refiled', async () => {
  const r = await createOk('fares', { supplier_id: await freshSupplier(), amount: '60000' });
  assert.equal((await decide('khalid', r.id, 'approve')).status, 303);
  assert.equal((await decide('fahd', r.id, 'reject', 'السعر أعلى من السوق')).status, 303);
  assert.equal(row(r.id).status, 'rejected');
  assert.ok(row(r.id).decided_at);
  assert.equal((await decide('ceo', r.id, 'approve')).status, 403);
  assert.equal((await post('fares', `/requests/${r.id}/cancel`)).status, 403);
  const page = await (await get('fares', `/requests/${r.id}`)).text();
  assert.match(page, /السعر أعلى من السوق/);
  assert.match(page, /replaces=/, 'the requester is offered to file it again');
});

test('a request returned at the CFO stage starts again from the PM when refiled', async () => {
  const r = await createOk('wael', { supplier_id: await freshSupplier(), amount: '15000' });
  await decide('khalid', r.id, 'approve');
  assert.equal((await decide('fahd', r.id, 'return', 'أرفق عرضًا ثانيًا')).status, 303);
  assert.equal(row(r.id).status, 'returned');
  const form = await (await get('wael', `/requests/new?replaces=${r.id}`)).text();
  assert.match(form, /value="15000.00"/, 'the form is filled from the returned request');
  const again = await createOk('wael', { supplier_id: r.supplier_id, amount: '14500', replaces_request_id: r.id });
  assert.equal(again.replaces_request_id, r.id);
  assert.equal(again.required_stages, 'pm,cfo');
  assert.equal((await decide('fahd', again.id, 'approve')).status, 403, 'the PM decides first again');
  // A returned request does not count as a duplicate of its replacement.
  assert.equal(count("SELECT COUNT(*) n FROM flags WHERE request_id = ? AND type = 'duplicate'", again.id), 0);
  // Someone else cannot prefill from, or replace, Wael's request.
  const other = await (await get('mazen', `/requests/new?replaces=${r.id}`)).text();
  assert.doesNotMatch(other, /value="15000.00"/);
});

test('approving twice, acting on closed or missing requests, and bad ids', async () => {
  const r = await createOk('mazen', { supplier_id: await freshSupplier(), amount: '900' });
  assert.equal((await decide('khalid', r.id, 'approve')).status, 303);
  assert.equal(row(r.id).status, 'approved');
  assert.equal((await decide('khalid', r.id, 'approve')).status, 403);
  assert.equal((await decide('khalid', r.id, 'reject', 'متأخر')).status, 403);
  assert.equal(count('SELECT COUNT(*) n FROM approvals WHERE request_id = ?', r.id), 1);
  for (const bad of ['999999', '0', '-1', 'abc', '1.5', '1e3']) {
    assert.equal((await decide('khalid', bad, 'approve')).status, 404, bad);
    assert.equal((await get('khalid', `/requests/${bad}`)).status, 404, bad);
    assert.equal((await get('khalid', `/files/${bad}`)).status, 404, bad);
  }
});

test('two approvals sent at the same moment record only one', async () => {
  const r = await createOk('mazen', { supplier_id: await freshSupplier(), amount: '800' });
  const cookie = await as('khalid');
  const results = await Promise.all([1, 2, 3].map(() => app.request('POST', `/requests/${r.id}/approve`, { cookie })));
  assert.deepEqual(results.map((x) => x.status).sort(), [303, 403, 403]);
  assert.equal(count('SELECT COUNT(*) n FROM approvals WHERE request_id = ?', r.id), 1);
});

test('cancel: only the requester, only while pending, only once', async () => {
  const r = await createOk('fares', { supplier_id: await freshSupplier(), amount: '30000' });
  await decide('khalid', r.id, 'approve');
  assert.equal((await post('wael', `/requests/${r.id}/cancel`)).status, 403, 'not the requester');
  assert.equal((await post('khalid', `/requests/${r.id}/cancel`)).status, 403, 'not even the PM');
  assert.equal((await post('fares', `/requests/${r.id}/cancel`)).status, 303);
  assert.equal(row(r.id).status, 'cancelled');
  assert.equal((await post('fares', `/requests/${r.id}/cancel`)).status, 403);
  assert.equal((await decide('fahd', r.id, 'approve')).status, 403, 'a cancelled request cannot be approved');
});

test('the request page shows who it waits for and offers buttons only to that person', async () => {
  const r = await createOk('hisham', { supplier_id: await freshSupplier(), amount: '12000' });
  const forPm = await (await get('bandar', `/requests/${r.id}`)).text();
  assert.match(forPm, /action="\/requests\/\d+\/approve"/);
  for (const u of ['hisham', 'fahd', 'ceo', 'sara', 'hani']) {
    const page = await get(u, `/requests/${r.id}`);
    if (page.status !== 200) continue;
    assert.doesNotMatch(await page.text(), /action="\/requests\/\d+\/approve"/, u);
  }
  assert.match(forPm, /م\. بندر/);
});

test('the inbox lists exactly what the user can decide now', async () => {
  for (const u of ALL_USERS.filter((x) => x !== 'supplier1')) {
    const html = await (await get(u, '/inbox')).text();
    const listed = new Set([...html.matchAll(/href="\/requests\/(\d+)"/g)].map((m) => Number(m[1])));
    const pending = app.db.prepare("SELECT id FROM requests WHERE status = 'pending'").all().map((x) => x.id);
    const svc = require('../lib/requests');
    const rules = require('../lib/rules');
    const user = app.db.prepare('SELECT * FROM users WHERE username = ?').get(u);
    const expected = pending.filter((id) => {
      const req = svc.getRequest(app.db, id);
      return rules.canDecide({ user, request: req, project: { pm_user_id: req.pm_user_id }, approvals: svc.approvalsFor(app.db, id), delegation: svc.currentDelegation(app.db) }).allowed;
    });
    assert.deepEqual([...listed].sort(), expected.sort(), u);
  }
});

// ---------------------------------------------------------------- splitting and duplicates

test('three small orders to one supplier on one day are raised to the CFO', async () => {
  const sup = await freshSupplier();
  const a = await createOk('fares', { supplier_id: sup, amount: '2500', item: 'قطعة 1' });
  const b = await createOk('fares', { supplier_id: sup, amount: '2500.50', item: 'قطعة 2' });
  const c = await createOk('wael', { supplier_id: sup, amount: '2600', item: 'قطعة 3' }); // same project, other engineer
  assert.equal(a.required_stages, 'pm');
  assert.equal(b.required_stages, 'pm', '5,000.50 together is still under 7,500');
  assert.equal(c.required_stages, 'pm,cfo');
  const flag = app.db.prepare("SELECT * FROM flags WHERE request_id = ? AND type = 'split'").get(c.id);
  assert.equal(flag.combined, 760_050);
  assert.deepEqual(JSON.parse(flag.related_ids).sort(), [a.id, b.id].sort());
  const page = await (await get('khalid', `/requests/${c.id}`)).text();
  assert.match(page, /تجزئة/);
  const dash = await (await get('fahd', '/dashboard')).text();
  assert.ok(dash.includes(c.request_no), 'the open flag is on the dashboard');
});

test('two CFO-level pieces that add up past 50,000 go to the CEO', async () => {
  const sup = await freshSupplier();
  await createOk('hamad', { supplier_id: sup, amount: '30000' });
  const second = await createOk('hamad', { supplier_id: sup, amount: '29000' });
  assert.equal(second.required_stages, 'pm,cfo,ceo');
});

test('splits: a cancelled piece, another project, or a larger earlier order do not count', async () => {
  const sup = await freshSupplier();
  const cancelled = await createOk('fares', { supplier_id: sup, amount: '5000' });
  assert.equal((await post('fares', `/requests/${cancelled.id}/cancel`)).status, 303);
  const next = await createOk('fares', { supplier_id: sup, amount: '5000' });
  assert.equal(next.required_stages, 'pm');
  assert.equal(count('SELECT COUNT(*) n FROM flags WHERE request_id = ?', next.id), 0);

  const otherProject = await createOk('hisham', { supplier_id: sup, amount: '5000' });
  assert.equal(otherProject.required_stages, 'pm', 'other project and other requester');

  const sup2 = await freshSupplier();
  await createOk('mansour', { supplier_id: sup2, amount: '40000' });
  const small = await createOk('mansour', { supplier_id: sup2, amount: '500' });
  assert.equal(small.required_stages, 'pm', 'a small add-on to a large order is not a split');
});

test('splits over 8 days apart are not joined; within 7 days they are', async () => {
  const sup = await freshSupplier();
  const old = await createOk('malik', { supplier_id: sup, amount: '5000' });
  // Move the first order back in time (test only: the app itself never edits requests).
  app.db.exec('DROP TRIGGER requests_frozen');
  app.db.prepare('UPDATE requests SET created_at = ? WHERE id = ?').run(new Date(Date.now() - 8 * 86400000).toISOString(), old.id);
  const far = await createOk('malik', { supplier_id: sup, amount: '5000' });
  assert.equal(far.required_stages, 'pm', '8 days apart');
  app.db.prepare('UPDATE requests SET created_at = ? WHERE id = ?').run(new Date(Date.now() - 6 * 86400000).toISOString(), old.id);
  const near = await createOk('malik', { supplier_id: sup, amount: '5000' });
  assert.equal(near.required_stages, 'pm,cfo', '6 days apart');
  app.db.exec(`CREATE TRIGGER requests_frozen BEFORE UPDATE OF request_no, requester_id, project_id, supplier_id, item, quantity, unit, amount, required_stages, created_at ON requests
    BEGIN SELECT RAISE(ABORT, 'a submitted request cannot be edited'); END`);
});

test('the same order sent twice is flagged as a duplicate without raising its level', async () => {
  const sup = await freshSupplier();
  const first = await createOk('nawaf', { supplier_id: sup, amount: '2500', item: 'خشب' });
  const copy = await createOk('nawaf', { supplier_id: sup, amount: '2,500.00', item: 'الواح خشب' });
  assert.equal(copy.required_stages, 'pm');
  const flag = app.db.prepare("SELECT * FROM flags WHERE request_id = ? AND type = 'duplicate'").get(copy.id);
  assert.deepEqual(JSON.parse(flag.related_ids), [first.id]);
  assert.match(await (await get('bandar', `/requests/${copy.id}`)).text(), /تكرار/);
  const near = await createOk('nawaf', { supplier_id: sup, amount: '2510', item: 'خشب 2' });
  assert.equal(count("SELECT COUNT(*) n FROM flags WHERE request_id = ? AND type = 'duplicate'", near.id), 0, '0.4% apart is not a copy');
});

// ---------------------------------------------------------------- delegation (Fahd on leave)

test('delegation input: wrong people, wrong dates, overlaps, and who may create one', async () => {
  const today = todayRiyadh();
  const tryCreate = (u, body) => post(u, '/delegations', { starts_on: today, ends_on: addDays(today, 3), ...body });
  const refused = [
    [{ to_user_id: app.id('hani') }, /مدير مشروع/],
    [{ to_user_id: app.id('ceo') }, /مدير مشروع/],
    [{ to_user_id: app.id('nawaf') }, /مدير مشروع/],
    [{ to_user_id: app.id('supplier1') }, /مدير مشروع/],
    [{ to_user_id: app.id('fahd') }, /للشخص نفسه/],
    [{ to_user_id: 999999 }, /اختر المفوَّض إليه/],
    [{ to_user_id: app.id('saad'), ends_on: addDays(today, -1) }, /قبل تاريخ البداية/],
    [{ to_user_id: app.id('saad'), starts_on: '', ends_on: '' }, /أدخل تاريخ/],
    [{ to_user_id: app.id('saad'), starts_on: '2027-02-30', ends_on: '2027-03-02' }, /أدخل تاريخ/],
    [{ to_user_id: app.id('saad'), starts_on: '15/11/2026' }, /أدخل تاريخ/],
  ];
  for (const [body, message] of refused) {
    const res = await tryCreate('fahd', body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.match(await res.text(), message, JSON.stringify(body));
  }
  for (const u of ['saad', 'sara', 'reem', 'ceo', 'hani', 'nawaf']) {
    assert.equal((await tryCreate(u, { to_user_id: app.id('saad') })).status, 403, u);
  }
  // A delegate who is no longer active cannot be chosen.
  app.db.prepare("UPDATE users SET active = 0 WHERE username = 'reem'").run();
  assert.equal((await tryCreate('fahd', { to_user_id: app.id('reem') })).status, 400);
  app.db.prepare("UPDATE users SET active = 1 WHERE username = 'reem'").run();
  assert.equal(count('SELECT COUNT(*) n FROM delegations'), 0);
});

test('a delegation that starts tomorrow changes nothing today', async () => {
  const r = await createOk('mansour', { supplier_id: await freshSupplier(), amount: '11000' });
  await decide('hani', r.id, 'approve');
  const tomorrow = addDays(todayRiyadh(), 1);
  assert.equal((await post('fahd', '/delegations', { to_user_id: app.id('saad'), starts_on: tomorrow, ends_on: addDays(tomorrow, 5) })).status, 303);
  assert.equal((await decide('saad', r.id, 'approve')).status, 403);
  assert.equal((await decide('fahd', r.id, 'approve')).status, 303);
  // An overlapping second delegation is refused.
  const res = await post('admin', '/delegations', { to_user_id: app.id('reem'), starts_on: addDays(tomorrow, 2), ends_on: addDays(tomorrow, 9) });
  assert.equal(res.status, 400);
  assert.match(await res.text(), /يتداخل/);
  const d = app.db.prepare('SELECT id FROM delegations ORDER BY id DESC LIMIT 1').get();
  assert.equal((await post('fahd', `/delegations/${d.id}/end`)).status, 303);
});

test('during the leave: Saad decides the CFO stage only, Fahd is refused, everyone sees it', async () => {
  const today = todayRiyadh();
  // Fahd cannot be reached, so the admin records the delegation.
  assert.equal((await post('admin', '/delegations', { to_user_id: app.id('saad'), starts_on: today, ends_on: addDays(today, 14), reason: 'إجازة' })).status, 303);
  const big = await createOk('mansour', { supplier_id: await freshSupplier(), amount: '70000' });
  assert.equal((await decide('saad', big.id, 'approve')).status, 403, 'not the PM stage');
  await decide('hani', big.id, 'approve');
  const saadInbox = await (await get('saad', '/inbox')).text();
  assert.ok(saadInbox.includes(big.request_no), "in Saad's inbox");
  assert.ok(!(await (await get('fahd', '/inbox')).text()).includes(big.request_no), "not in Fahd's");
  const page = await (await get('mansour', `/requests/${big.id}`)).text();
  assert.match(page, /سعد \(بالنيابة عن المدير المالي\)/);
  assert.match(page, /تفويض نشط/);
  assert.equal((await decide('fahd', big.id, 'approve')).status, 403);
  assert.equal((await decide('saad', big.id, 'approve')).status, 303);
  assert.equal((await decide('saad', big.id, 'approve')).status, 403, 'not the CEO stage');
  assert.equal((await decide('ceo', big.id, 'approve')).status, 303);
  assert.equal(row(big.id).status, 'approved');
  const cfo = app.db.prepare("SELECT * FROM approvals WHERE request_id = ? AND stage = 'cfo'").get(big.id);
  assert.equal(cfo.on_behalf_of_id, app.id('fahd'));
  const denied = app.db.prepare("SELECT details FROM audit_log WHERE action = 'access_denied' AND user_id = ? ORDER BY id DESC LIMIT 1").get(app.id('fahd'));
  assert.match(denied.details, /مفوَّضة/);
  // Ending it early hands authority back at once; a second tap is harmless.
  const d = app.db.prepare('SELECT id FROM delegations WHERE ended_early_at IS NULL ORDER BY id DESC LIMIT 1').get();
  assert.equal((await post('admin', `/delegations/${d.id}/end`)).status, 303);
  assert.equal((await post('admin', `/delegations/${d.id}/end`)).status, 303);
  assert.equal(count("SELECT COUNT(*) n FROM audit_log WHERE action = 'delegation_ended' AND details LIKE ?", `%"id":${d.id}%`), 1);
  assert.equal((await post('admin', '/delegations/999999/end')).status, 404);
  assert.doesNotMatch(await (await get('mansour', '/')).text(), /تفويض نشط/);
});

test('a delegation whose last day has passed is no longer active', async () => {
  const today = todayRiyadh();
  app.db.prepare('INSERT INTO delegations (from_user_id, to_user_id, starts_on, ends_on, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(app.id('fahd'), app.id('saad'), addDays(today, -10), addDays(today, -1), app.id('admin'), new Date().toISOString());
  const r = await createOk('hamad', { supplier_id: await freshSupplier(), amount: '20000' });
  await decide('hani', r.id, 'approve');
  assert.equal((await decide('saad', r.id, 'approve')).status, 403);
  assert.equal((await decide('fahd', r.id, 'approve')).status, 303);
});

// ---------------------------------------------------------------- suppliers

test('supplier invitations and quotes: only procurement invites, suppliers see only their own', async () => {
  const r = await createOk('hamad', { supplier_id: await freshSupplier(), amount: '5000' });
  const d52 = app.supplierId('مؤسسة دي 52 للكهربائيات');
  for (const u of ['saad', 'fahd', 'hamad', 'hani']) {
    assert.equal((await post(u, `/requests/${r.id}/invite`, { supplier_id: d52 })).status, 403, u);
  }
  assert.equal((await post('reem', `/requests/${r.id}/invite`, { supplier_id: 999999 })).status, 400);
  assert.equal((await post('reem', `/requests/${r.id}/invite`, { supplier_id: d52 })).status, 303);
  assert.equal((await post('reem', `/requests/${r.id}/invite`, { supplier_id: d52 })).status, 303, 'twice is harmless');
  assert.equal(count('SELECT COUNT(*) n FROM supplier_invites WHERE request_id = ?', r.id), 1);
  assert.ok((await (await get('supplier1', '/supplier')).text()).includes(r.request_no));

  // A second supplier account, created by procurement.
  const create2 = await post('reem', '/suppliers/users', { username: 'aluminium', supplier_id: app.supplierId('مؤسسة إم 85 للألمنيوم') });
  const html = await create2.text();
  const password = html.match(/<code[^>]*>([A-Za-z0-9_-]{12})<\/code>/)?.[1];
  assert.ok(password, 'the new password is shown once');
  const login2 = await app.request('POST', '/login', { body: { username: 'aluminium', password } });
  assert.equal(login2.status, 303);
  const sup2 = login2.headers.getSetCookie()[0].split(';')[0];
  assert.equal((await app.request('GET', `/supplier/requests/${r.id}`, { cookie: sup2 })).status, 404, 'not invited');

  const fd = () => { const f = new FormData(); f.append('quote', new Blob([Buffer.from('%PDF-1.4\n%%EOF\n')]), 'عرض.pdf'); return f; };
  assert.equal((await app.request('POST', `/supplier/requests/${r.id}/quote`, { cookie: sup2, body: fd() })).status, 404);
  assert.equal((await post('supplier1', `/supplier/requests/${r.id}/quote`, fd())).status, 303);
  const quote = app.db.prepare("SELECT * FROM attachments WHERE request_id = ? AND kind = 'supplier_quote'").get(r.id);
  assert.equal(quote.original_name, 'عرض.pdf', 'Arabic file names survive');
  assert.equal((await app.request('GET', `/files/${quote.id}`, { cookie: sup2 })).status, 404, "another supplier's quote");
  assert.equal((await get('hamad', `/files/${quote.id}`)).status, 200, 'the requester sees the quote');
  assert.equal((await get('wael', `/files/${quote.id}`)).status, 404, 'an engineer on another project does not');

  // Bad account data, then deactivation ends the session at once.
  assert.equal((await post('reem', '/suppliers/users', { username: 'A B', supplier_id: d52 })).status, 400);
  assert.equal((await post('reem', '/suppliers/users', { username: 'aluminium', supplier_id: d52 })).status, 400);
  assert.equal((await post('reem', '/suppliers', { name: 'مورد اختبار 1' })).status, 400, 'duplicate supplier name');
  assert.equal((await post('reem', '/suppliers', { name: '   ' })).status, 400);
  const uid = app.id('aluminium');
  assert.equal((await post('reem', `/suppliers/users/${uid}/deactivate`)).status, 303);
  assert.equal((await app.request('GET', '/supplier', { cookie: sup2 })).status, 302);
  assert.equal((await app.request('POST', '/login', { body: { username: 'aluminium', password } })).status, 401);
  assert.equal((await post('reem', `/suppliers/users/${app.id('fahd')}/deactivate`)).status, 404, 'only supplier accounts');
});

test('a supplier cannot reach internal pages or act on requests', async () => {
  const r = app.db.prepare("SELECT id FROM requests WHERE status = 'pending' LIMIT 1").get();
  for (const [method, url] of [['GET', '/requests/new'], ['GET', '/suppliers'], ['GET', '/dashboard.csv'],
    ['POST', `/requests/${r.id}/approve`], ['POST', `/requests/${r.id}/cancel`], ['POST', '/delegations'], ['POST', '/suppliers']]) {
    const res = await app.request(method, url, { cookie: await as('supplier1'), body: method === 'POST' ? {} : undefined });
    assert.equal(res.status, 403, `${method} ${url}`);
  }
  // The error page and the logo lead back to the supplier portal, not to a page that refuses them.
  const errorPage = await (await get('supplier1', '/dashboard')).text();
  assert.doesNotMatch(errorPage, /href="\/"/);
  assert.match(errorPage, /class="btn" href="\/supplier"/);
});

// ---------------------------------------------------------------- sessions and security

test('sessions: logout, a forged or expired cookie, and case-insensitive usernames', async () => {
  const cookie = await app.login('sara');
  assert.equal((await app.request('GET', '/', { cookie })).status, 200);
  assert.equal((await app.request('POST', '/logout', { cookie })).status, 303);
  assert.equal((await app.request('GET', '/', { cookie })).status, 302, 'the old cookie is dead');
  assert.equal((await app.request('GET', '/', { cookie: 'sid=forged' })).status, 302);
  const c2 = await app.login('sara');
  app.db.prepare("UPDATE sessions SET expires_at = '2000-01-01T00:00:00.000Z'").run();
  assert.equal((await app.request('GET', '/', { cookie: c2 })).status, 302, 'expired');
  cookies.clear();
  assert.equal((await app.request('POST', '/login', { body: { username: '  FAHD ', password: PASSWORD } })).status, 303);
  assert.equal((await app.request('POST', '/requests/1/approve', {})).status, 401, 'a POST without login');
});

test('the session cookie is HttpOnly and SameSite; pages send security headers', async () => {
  const res = await app.request('POST', '/login', { body: { username: 'ceo', password: PASSWORD } });
  const set = res.headers.getSetCookie()[0];
  assert.match(set, /HttpOnly/);
  assert.match(set, /SameSite=Lax/);
  const page = await get('ceo', '/');
  assert.match(page.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(page.headers.get('x-frame-options'), 'DENY');
  assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(page.headers.get('x-powered-by'), null);
});

test('five wrong passwords lock that username for 15 minutes, even with the right one', async () => {
  for (let i = 0; i < 5; i++) {
    assert.equal((await app.request('POST', '/login', { body: { username: 'mazen', password: 'wrong' } })).status, 401);
  }
  const locked = await app.request('POST', '/login', { body: { username: 'mazen', password: PASSWORD } });
  assert.equal(locked.status, 429);
  assert.match(await locked.text(), /15 دقيقة/);
  assert.equal((await app.request('POST', '/login', { body: { username: 'wael', password: PASSWORD } })).status, 303, 'other users are not affected');
  assert.ok(count("SELECT COUNT(*) n FROM audit_log WHERE action = 'login_failed'") >= 5);
});

test('SQL-looking input is just text: search, audit filter and login', async () => {
  for (const q of ["' OR 1=1 --", '%', '_', '"; DROP TABLE requests; --']) {
    const home = await get('admin', `/?q=${encodeURIComponent(q)}`);
    assert.equal(home.status, 200, q);
    assert.equal((await get('admin', `/audit?q=${encodeURIComponent(q)}`)).status, 200, q);
  }
  assert.equal((await app.request('POST', '/login', { body: { username: "admin' --", password: 'x' } })).status, 401);
  assert.ok(count('SELECT COUNT(*) n FROM requests') > 0);
});

test('oversized bodies, unknown pages and odd query strings do not break anything', async () => {
  const huge = await post('admin', '/suppliers', { name: 'x'.repeat(60_000) });
  assert.equal(huge.status, 413);
  assert.equal((await get('admin', '/no-such-page')).status, 404);
  assert.equal((await get('admin', '/files/..%2F..%2Fserver.js')).status, 404);
  for (const url of ['/?status=bogus', '/?status=pending&q=' + 'ب'.repeat(500), '/dashboard?month=2026-13',
    '/dashboard?month=abc', '/dashboard.csv?month=1999-01', '/audit?all=yes', '/requests/new?replaces=abc']) {
    const u = url.startsWith('/requests/new') ? 'nawaf' : 'admin';
    assert.equal((await get(u, url)).status, 200, url);
  }
});

// ---------------------------------------------------------------- lists, audit, dashboard

test('home filters by status and search, with counts that match', async () => {
  const html = await (await get('admin', '/?status=pending')).text();
  const pending = app.db.prepare("SELECT request_no FROM requests WHERE status = 'pending'").all().map((r) => r.request_no);
  const shown = [...new Set([...html.matchAll(/PR-\d{4}-\d{4}/g)].map((m) => m[0]))];
  assert.deepEqual(shown.sort(), pending.slice(0, 200).sort());
  const one = app.db.prepare('SELECT request_no FROM requests ORDER BY id LIMIT 1').get().request_no;
  const found = await (await get('admin', `/?q=${one}`)).text();
  assert.deepEqual([...new Set([...found.matchAll(/PR-\d{4}-\d{4}/g)].map((m) => m[0]))], [one]);
  const mine = await (await get('wael', '/')).text();
  const waelNos = app.db.prepare('SELECT request_no FROM requests WHERE requester_id = ?').all(app.id('wael')).map((r) => r.request_no);
  for (const no of new Set([...mine.matchAll(/PR-\d{4}-\d{4}/g)].map((m) => m[0]))) assert.ok(waelNos.includes(no), `wael sees only his own: ${no}`);
});

test('the audit log records every step, hides routine sign-ins by default, and filters by request', async () => {
  const r = await createOk('fares', { supplier_id: await freshSupplier(), amount: '400' });
  await decide('hani', r.id, 'approve'); // refused: another project's PM
  await decide('khalid', r.id, 'approve');
  const actions = app.db.prepare('SELECT action FROM audit_log WHERE request_id = ? ORDER BY id').all(r.id).map((a) => a.action);
  assert.deepEqual(actions, ['request_created', 'access_denied', 'request_approved']);
  const filtered = await (await get('sara', `/audit?q=${r.request_no}`)).text();
  assert.ok(filtered.includes(r.request_no));
  const plain = await (await get('sara', '/audit')).text();
  const withLogins = await (await get('sara', '/audit?all=1')).text();
  assert.ok(withLogins.length > plain.length);
  assert.doesNotMatch(plain, />تسجيل دخول</);
});

test('dashboard totals equal the database for this month', async () => {
  const month = todayRiyadh().slice(0, 7);
  const csv = (await (await get('ceo', `/dashboard.csv?month=${month}`)).text()).trim().split('\r\n');
  const start = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5) - 1, 1) - 3 * 3600e3).toISOString();
  const inMonth = count('SELECT COUNT(*) n FROM requests WHERE created_at >= ?', start);
  assert.equal(csv.length - 1, inMonth, 'one CSV line per request this month');
  const html = await (await get('ceo', `/dashboard?month=${month}`)).text();
  const approved = app.db.prepare("SELECT COALESCE(SUM(amount),0) s FROM requests WHERE status = 'approved' AND created_at >= ?").get(start).s;
  const sar = (approved / 100).toLocaleString('en-US', { minimumFractionDigits: 2 });
  assert.ok(html.includes(sar), `approved total ${sar} on the dashboard`);
});

test('dates: impossible calendar days are not dates', () => {
  for (const d of ['2026-02-30', '2026-02-29', '2026-04-31', '2026-13-01', '2026-00-10', '26-11-15']) assert.equal(isDate(d), false, d);
  for (const d of ['2028-02-29', '2026-11-15', '2026-12-31']) assert.equal(isDate(d), true, d);
});

test('demo seeding runs once and keeps the password next to the database', () => {
  const os = require('os');
  const { openDb } = require('../db');
  const { seedIfEmpty, readDemoPassword } = require('../scripts/seed');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-seed-'));
  const dbPath = path.join(dir, 'app.db');
  const db = openDb(dbPath);
  delete process.env.DEMO_PASSWORD;
  assert.equal(seedIfEmpty(db, { dbPath, uploadDir: path.join(dir, 'up') }), 'test');
  assert.equal(readDemoPassword(dbPath), 'test');
  assert.equal(seedIfEmpty(db, { dbPath, uploadDir: path.join(dir, 'up') }), null, 'second start does not seed again');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n, 20);
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

// ---------------------------------------------------------------- policy change of 2026-11-16

test('300,000 and above: CEO and deputy together, in either order, after PM and CFO', async () => {
  const sup = await freshSupplier();
  const a = await createOk('wael', { supplier_id: sup, amount: '300,000', item: 'خرسانة أ' });
  assert.equal(a.required_stages, 'pm,cfo,ceo,deputy_ceo');
  assert.equal((await decide('deputy', a.id, 'approve')).status, 403, 'not before the PM and CFO');
  await decide('khalid', a.id, 'approve');
  await decide('fahd', a.id, 'approve');
  const page = await (await get('wael', `/requests/${a.id}`)).text();
  assert.match(page, /أبو معن \(الرئيس التنفيذي\) ونائب الرئيس التنفيذي \(نائب الرئيس التنفيذي\)/);
  for (const u of ['ceo', 'deputy']) assert.ok((await (await get(u, '/inbox')).text()).includes(a.request_no), `${u} inbox`);
  assert.match(await (await get('deputy', '/inbox')).text(), /<span class="stage-pill">نائب الرئيس التنفيذي<\/span>/, 'each sees their own stage');
  assert.match(await (await get('ceo', '/inbox')).text(), /<span class="stage-pill">الرئيس التنفيذي<\/span>/);
  assert.equal((await decide('deputy', a.id, 'approve')).status, 303, 'the deputy may sign first');
  assert.equal(row(a.id).status, 'pending', 'one signature is not enough');
  assert.ok(!(await (await get('deputy', '/inbox')).text()).includes(a.request_no));
  assert.equal((await decide('deputy', a.id, 'approve')).status, 403, 'not twice');
  assert.equal((await decide('ceo', a.id, 'approve')).status, 303);
  assert.equal(row(a.id).status, 'approved');

  const b = await createOk('wael', { supplier_id: await freshSupplier(), amount: '450000', item: 'خرسانة ب' });
  await decide('khalid', b.id, 'approve');
  await decide('fahd', b.id, 'approve');
  assert.equal((await decide('ceo', b.id, 'approve')).status, 303, 'or the CEO first');
  assert.equal((await decide('deputy', b.id, 'reject', 'السعر مرتفع')).status, 303);
  assert.equal(row(b.id).status, 'rejected', 'a refusal by either one closes the request');

  const c = await createOk('wael', { supplier_id: await freshSupplier(), amount: '80000', item: 'خرسانة ج' });
  await decide('khalid', c.id, 'approve');
  await decide('fahd', c.id, 'approve');
  assert.equal((await decide('deputy', c.id, 'approve')).status, 403, 'below 300,000 the deputy has no stage');
  assert.equal((await decide('ceo', c.id, 'approve')).status, 303);
  assert.equal(row(c.id).status, 'approved');
});

test("a PM's own 300,000 request, and pieces that together pass 300,000", async () => {
  const projectId = app.db.prepare("SELECT id FROM projects WHERE name = 'الواحة'").get().id;
  const own = await createOk('khalid', { project_id: projectId, supplier_id: await freshSupplier(), amount: '310000' });
  assert.equal(own.required_stages, 'cfo,ceo,deputy_ceo');
  const sup = await freshSupplier();
  await createOk('fares', { supplier_id: sup, amount: '200000' });
  const second = await createOk('fares', { supplier_id: sup, amount: '150000' });
  assert.equal(second.required_stages, 'pm,cfo,ceo,deputy_ceo');
  assert.equal(app.db.prepare("SELECT required_level FROM flags WHERE request_id = ? AND type = 'split'").get(second.id).required_level, 4);
});

test('requests filed before the change keep the path they were given', async () => {
  // As it was stored on 2026-11-15: 9,000 SAR needed the PM only.
  const { lastInsertRowid } = app.db.prepare(`INSERT INTO requests (request_no, requester_id, project_id, supplier_id, item, quantity, amount, required_stages, created_at)
    VALUES ('PR-2026-9001', ?, (SELECT project_id FROM users WHERE username = 'mazen'), ?, 'قبل التعديل', 1, 900000, 'pm', '2026-11-15T09:00:00.000Z')`)
    .run(app.id('mazen'), await freshSupplier());
  assert.equal((await decide('khalid', Number(lastInsertRowid), 'approve')).status, 303);
  assert.equal(row(Number(lastInsertRowid)).status, 'approved');
});

test('the new-request form previews the new limits', async () => {
  const form = await (await get('nawaf', '/requests/new')).text();
  assert.match(form, /data-cfo-from="750000" data-ceo-from="5000000" data-deputy-from="30000000"/);
});

test('the deputy CEO cannot be a CFO delegate and cannot file requests', async () => {
  assert.equal((await post('admin', '/delegations', { to_user_id: app.id('deputy'), starts_on: todayRiyadh(), ends_on: todayRiyadh() })).status, 400);
  assert.equal((await create('deputy', { supplier_id: 1, amount: '100' })).status, 403);
});

test('the fourth project: the admin adds it, its PM and its engineer, without touching code', async () => {
  for (const u of ['sara', 'fahd', 'reem', 'hani']) {
    assert.equal((await post(u, '/projects', { name: 'x', pm_user_id: app.id('hani') })).status, 403, u);
    assert.equal((await post(u, '/users', { name: 'x', username: 'xxx', role: 'employee' })).status, 403, u);
  }
  const shownPassword = async (res) => (await res.text()).match(/<code[^>]*>([A-Za-z0-9_-]{12})<\/code>/)[1];
  // A PM account first; the password is shown once.
  const pmRes = await post('admin', '/users', { name: 'م. ياسر', username: 'yasser', role: 'pm' });
  assert.equal(pmRes.status, 200);
  const pmPassword = await shownPassword(pmRes);

  assert.equal((await post('admin', '/projects', { name: '', pm_user_id: app.id('yasser') })).status, 400);
  assert.equal((await post('admin', '/projects', { name: 'المروج', pm_user_id: '' })).status, 400);
  assert.equal((await post('admin', '/projects', { name: 'المروج', pm_user_id: app.id('nawaf') })).status, 400, 'an engineer is not a PM');
  assert.equal((await post('admin', '/projects', { name: 'النخيل', pm_user_id: app.id('yasser') })).status, 400, 'name taken');
  assert.equal((await post('admin', '/projects', { name: 'المروج', pm_user_id: app.id('yasser') })).status, 303);
  const pid = app.db.prepare("SELECT id FROM projects WHERE name = 'المروج'").get().id;
  assert.ok((await (await get('admin', '/projects')).text()).includes('المروج'));

  assert.equal((await post('admin', '/users', { name: 'سامي', username: 'sami', role: 'employee' })).status, 400, 'an engineer needs a project');
  const engPassword = await shownPassword(await post('admin', '/users', { name: 'سامي', username: 'sami', role: 'employee', project_id: pid }));

  const login = async (username, password) => {
    const res = await app.request('POST', '/login', { body: { username, password } });
    assert.equal(res.status, 303, username);
    return res.headers.getSetCookie()[0].split(';')[0];
  };
  const sami = await login('sami', engPassword);
  const yasser = await login('yasser', pmPassword);
  const res = await app.request('POST', '/requests/new', { cookie: sami, body: requestForm({ supplier_id: await freshSupplier(), item: 'حديد تسليح', quantity: '2', amount: '3000' }) });
  assert.equal(res.status, 303);
  const r = row(Number(res.headers.get('location').match(/\d+/)[0]));
  assert.equal(r.project_id, pid);
  assert.ok((await (await app.request('GET', '/inbox', { cookie: yasser })).text()).includes(r.request_no), "in the new PM's inbox");
  assert.equal((await decide('hani', r.id, 'approve')).status, 403, 'another PM cannot');
  assert.equal((await app.request('POST', `/requests/${r.id}/approve`, { cookie: yasser })).status, 303);
  assert.equal(row(r.id).status, 'approved');

  // Moving an engineer: new requests go to the new project.
  assert.equal((await post('admin', `/users/${app.id('wael')}/project`, { project_id: pid })).status, 303);
  const moved = await createOk('wael', { supplier_id: await freshSupplier(), amount: '100' });
  assert.equal(moved.project_id, pid);

  // Changing a PM hands over the waiting requests.
  const waiting = await createOk('wael', { supplier_id: await freshSupplier(), amount: '200' });
  assert.equal((await post('admin', `/projects/${pid}/pm`, { pm_user_id: app.id('hani') })).status, 303);
  assert.equal((await decide('hani', waiting.id, 'approve')).status, 303);
  assert.equal((await app.request('POST', `/requests/${waiting.id}/approve`, { cookie: yasser })).status, 403);
});

test('user safeguards: one CFO/CEO/deputy at a time, no orphaned project, no self-lockout', async () => {
  const dupCeo = await post('admin', '/users', { name: 'رئيس ثان', username: 'ceo2', role: 'ceo' });
  assert.equal(dupCeo.status, 400);
  assert.match(await dupCeo.text(), /يوجد حساب نشط/);
  assert.equal((await post('admin', '/users', { name: 'x', username: 'A B', role: 'finance' })).status, 400);
  assert.equal((await post('admin', '/users', { name: 'x', username: 'fahd', role: 'finance' })).status, 400, 'username taken');
  assert.equal((await post('admin', '/users', { name: 'x', username: 'boss', role: 'supplier' })).status, 400, 'suppliers are made elsewhere');
  const pmBusy = await post('admin', `/users/${app.id('bandar')}/deactivate`);
  assert.equal(pmBusy.status, 400);
  assert.match(await pmBusy.text(), /عيّن مديرًا آخر/);
  assert.equal((await post('admin', `/users/${app.id('admin')}/deactivate`)).status, 400, 'not your own account');
  assert.equal((await post('admin', `/users/${app.id('supplier1')}/deactivate`)).status, 404, 'suppliers are handled on their page');
  const c = await app.login('malik');
  assert.equal((await post('admin', `/users/${app.id('malik')}/deactivate`)).status, 303);
  assert.equal((await app.request('GET', '/', { cookie: c })).status, 302, 'signed out at once');
  cookies.delete('malik');
});

test('a database created before the change is migrated in place, keeping every row', () => {
  const os = require('os');
  const { DatabaseSync } = require('node:sqlite');
  const { openDb } = require('../db');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-migrate-'));
  const file = path.join(dir, 'old.db');
  const oldSchema = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8')
    .replace("'ceo','deputy_ceo','finance'", "'ceo','finance'")
    .replace("'pm','cfo','ceo','deputy_ceo')", "'pm','cfo','ceo')")
    .replace('IN (2,3,4)', 'IN (2,3)');
  const old = new DatabaseSync(file);
  old.exec(oldSchema);
  old.exec(`INSERT INTO projects (name) VALUES ('p');
    INSERT INTO users (username, password_hash, name, role, project_id) VALUES ('e', 'x', 'e', 'employee', 1), ('m', 'x', 'm', 'pm', NULL);
    INSERT INTO suppliers (name) VALUES ('s');
    INSERT INTO requests (request_no, requester_id, project_id, supplier_id, item, quantity, amount, required_stages, created_at) VALUES ('PR-1', 1, 1, 1, 'i', 1, 100, 'pm', '2026-11-01');
    INSERT INTO approvals (request_id, stage, user_id, decision, created_at) VALUES (1, 'pm', 2, 'approved', '2026-11-02');
    INSERT INTO audit_log (action, created_at) VALUES ('x', '2026-11-02');`);
  assert.throws(() => old.exec("INSERT INTO users (username, password_hash, name, role) VALUES ('d', 'x', 'd', 'deputy_ceo')"), /CHECK/);
  old.close();

  const db = openDb(file);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM approvals').get().n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n, 2);
  db.exec("INSERT INTO users (username, password_hash, name, role) VALUES ('d', 'x', 'd', 'deputy_ceo')");
  db.exec("INSERT INTO approvals (request_id, stage, user_id, decision, created_at) VALUES (1, 'deputy_ceo', 3, 'approved', '2026-11-16')");
  assert.throws(() => db.prepare('DELETE FROM approvals').run(), /append-only/, 'triggers are back');
  assert.throws(() => db.prepare('UPDATE requests SET amount = 1').run(), /cannot be edited/);
  db.close();
  openDb(file).close(); // a second start does nothing
  fs.rmSync(dir, { recursive: true, force: true });
});
