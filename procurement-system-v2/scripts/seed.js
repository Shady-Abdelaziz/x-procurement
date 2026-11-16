'use strict';
// Demo data: the real people and suppliers found in the Excel file and chat,
// plus a few requests dated around today so the inbox, flags and dashboard
// have something to show. `npm start` runs it on first start; `npm run reset` starts over.

const fs = require('fs');
const path = require('path');
const { hashPasswordSync } = require('../lib/auth');
const { createRequest, decide } = require('../lib/requests');

const PROJECTS = ['برج الياسمين', 'النخيل', 'الواحة'];

const USERS = [
  ['hani', 'م. هاني', 'pm', 'برج الياسمين'],
  ['bandar', 'م. بندر', 'pm', 'النخيل'],
  ['khalid', 'م. خالد', 'pm', 'الواحة'],
  ['mansour', 'منصور', 'employee', 'برج الياسمين'],
  ['hamad', 'حمد', 'employee', 'برج الياسمين'],
  ['hisham', 'هشام', 'employee', 'النخيل'],
  ['malik', 'مالك', 'employee', 'النخيل'],
  ['nawaf', 'نواف', 'employee', 'النخيل'],
  ['fares', 'فارس', 'employee', 'الواحة'],
  ['wael', 'وائل', 'employee', 'الواحة'],
  ['mazen', 'مازن', 'employee', 'الواحة'],
  ['fahd', 'أ. فهد', 'cfo', null],
  ['saad', 'سعد', 'finance', null],
  ['ceo', 'أبو معن', 'ceo', null],
  ['deputy', 'نائب الرئيس التنفيذي', 'deputy_ceo', null], // added 2026-11-16 for the 300,000+ level; real name not given yet
  ['reem', 'ريم', 'procurement', null],
  ['sara', 'سارة', 'ops', null],
  ['admin', 'مسؤول النظام', 'admin', null],
  ['test', 'حساب التجربة', 'admin', null], // for whoever tries the demo: test / test
];

// The 16 suppliers in the data, one spelling each (Excel had 19 spellings).
const SUPPLIERS = [
  'شركة آي 27 للعوازل', 'شركة إس 46 للتوريدات', 'شركة إل 31 للمصاعد', 'شركة إن 52 للخرسانة الجاهزة',
  'شركة إي 85 للتكييف', 'شركة بي 74 للصلب', 'شركة جي 68 للمعدات', 'شركة يو 68 للنقليات',
  'مؤسسة آر 93 للإنارة', 'مؤسسة إتش 93 للسباكة', 'مؤسسة إف 46 للدهانات', 'مؤسسة إم 85 للألمنيوم',
  'مؤسسة إيه 31 لمواد البناء', 'مؤسسة تي 68 للأدوات الصحية', 'مؤسسة دي 52 للكهربائيات', 'معرض سي 27 للسيراميك',
];

// A tiny valid PDF used as the demo quotation.
const DEMO_PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const demoFile = () => ({ buffer: DEMO_PDF, size: DEMO_PDF.length, originalname: 'quotation.pdf' });

function seed(db, { password, uploadDir, now = new Date() }) {
  if (!password) throw new Error('DEMO_PASSWORD is empty');
  if (db.prepare('SELECT COUNT(*) AS n FROM users').get().n) return { skipped: true };

  const hash = hashPasswordSync(password); // one hash reused: demo accounts share a password
  for (const name of PROJECTS) db.prepare('INSERT INTO projects (name) VALUES (?)').run(name);
  for (const name of SUPPLIERS) db.prepare('INSERT INTO suppliers (name) VALUES (?)').run(name);
  const projectId = (name) => db.prepare('SELECT id FROM projects WHERE name = ?').get(name).id;
  const supplierId = (name) => db.prepare('SELECT id FROM suppliers WHERE name = ?').get(name).id;

  for (const [username, name, role, project] of USERS) {
    db.prepare('INSERT INTO users (username, password_hash, name, role, project_id) VALUES (?, ?, ?, ?, ?)')
      .run(username, hash, name, role, role === 'employee' && project ? projectId(project) : null);
    if (role === 'pm') db.prepare('UPDATE projects SET pm_user_id = (SELECT id FROM users WHERE username = ?) WHERE name = ?').run(username, project);
  }
  db.prepare("INSERT INTO users (username, password_hash, name, role, supplier_id) VALUES ('supplier1', ?, ?, 'supplier', ?)")
    .run(hash, 'مؤسسة دي 52 للكهربائيات', supplierId('مؤسسة دي 52 للكهربائيات'));

  const user = (u) => db.prepare('SELECT * FROM users WHERE username = ?').get(u);
  const ago = (days, hours = 0) => new Date(now.getTime() - (days * 24 + hours) * 3600 * 1000);
  const make = (username, at, input) => createRequest(db, { user: user(username), input, file: demoFile(), uploadDir, now: at }).id;

  // Approved small request (PM only).
  const r1 = make('wael', ago(6), { supplier_id: supplierId('شركة إس 46 للتوريدات'), item: 'اسمنت مقاوم 50 كجم', quantity: '60', unit: 'كيس', amount: '1,080' });
  decide(db, { user: user('khalid'), requestId: r1, decision: 'approved' });

  // Needs PM + CFO + CEO; PM and CFO done, waiting for the CEO.
  const r2 = make('malik', ago(4), { supplier_id: supplierId('شركة إل 31 للمصاعد'), item: 'مصعد ركاب 8 أشخاص', quantity: '1', unit: 'حبة', amount: '129000' });
  decide(db, { user: user('bandar'), requestId: r2, decision: 'approved' });
  decide(db, { user: user('fahd'), requestId: r2, decision: 'approved' });

  // Nawaf's tiles, one per floor (from the Excel sheet). Under 10,000 each they were split to
  // avoid the CFO; since the 7,500 limit each one needs the CFO on its own.
  const tiles = supplierId('معرض سي 27 للسيراميك');
  make('nawaf', ago(1, 5), { supplier_id: tiles, item: 'بلاط بورسلان 60×60 - الدور الأول', quantity: '210', unit: 'م²', amount: '9465.71' });
  make('nawaf', ago(1, 4), { supplier_id: tiles, item: 'بلاط بورسلان 60×60 - الدور الثاني', quantity: '210', unit: 'م²', amount: '9490' });
  make('nawaf', ago(1, 3), { supplier_id: tiles, item: 'بلاط بورسلان 60×60 - الدور الثالث', quantity: '208', unit: 'م²', amount: '9400' });

  // Plumbing pipes, one order per floor, same supplier, same day: together past 7,500,
  // so the third is raised to CFO level.
  const pipes = supplierId('مؤسسة إتش 93 للسباكة');
  make('mazen', ago(0, 6), { supplier_id: pipes, item: 'مواسير PPR - الدور الأول', quantity: '40', unit: 'حبة', amount: '3100' });
  make('mazen', ago(0, 5), { supplier_id: pipes, item: 'مواسير PPR - الدور الثاني', quantity: '38', unit: 'حبة', amount: '2950' });
  make('mazen', ago(0, 4), { supplier_id: pipes, item: 'مواسير PPR - الدور الثالث', quantity: '36', unit: 'حبة', amount: '2800' });

  // 300,000 and above: PM and CFO done, waiting for the CEO and the deputy CEO together.
  const concrete = make('fares', ago(2), { supplier_id: supplierId('شركة إن 52 للخرسانة الجاهزة'), item: 'خرسانة جاهزة C40 للأساسات', quantity: '1250', unit: 'م³', amount: '320,000' });
  decide(db, { user: user('khalid'), requestId: concrete, decision: 'approved' });
  decide(db, { user: user('fahd'), requestId: concrete, decision: 'approved' });

  // Likely duplicate: same requester, supplier and amount, item spelled differently.
  const hvac = supplierId('شركة إي 85 للتكييف');
  const d1 = make('mansour', ago(2), { supplier_id: hvac, item: 'مجاري هواء', quantity: '240', unit: 'م.ط', amount: '24000' });
  decide(db, { user: user('hani'), requestId: d1, decision: 'approved' });
  make('mansour', ago(1), { supplier_id: hvac, item: 'دكت مجاري هواء', quantity: '240', unit: 'م.ط', amount: '24,000.00 ر.س' });

  // Waiting for a PM; a CFO-level request; one returned for changes.
  make('hamad', ago(0, 3), { supplier_id: supplierId('مؤسسة دي 52 للكهربائيات'), item: 'كيابل كهرباء 6 مم', quantity: '4', unit: 'لفة', amount: '1204' });
  const r7 = make('fares', ago(3), { supplier_id: supplierId('مؤسسة إف 46 للدهانات'), item: 'دهان خارجي', quantity: '220', unit: 'جالون', amount: '25740' });
  decide(db, { user: user('khalid'), requestId: r7, decision: 'approved' });
  const r8 = make('hisham', ago(2), { supplier_id: supplierId('شركة بي 74 للصلب'), item: 'سلك رباط', quantity: '200', unit: 'لفة', amount: '7600' });
  decide(db, { user: user('bandar'), requestId: r8, decision: 'returned', comment: 'اكتب الكمية بالضبط وأرفق عرض سعر ثانٍ' });

  // Invite the demo supplier to quote on the cable request.
  const cable = db.prepare("SELECT id FROM requests WHERE item = 'كيابل كهرباء 6 مم'").get().id;
  db.prepare('INSERT INTO supplier_invites (request_id, supplier_id, invited_by, created_at) VALUES (?, ?, ?, ?)')
    .run(cable, supplierId('مؤسسة دي 52 للكهربائيات'), user('reem').id, now.toISOString());

  return { skipped: false };
}

// Demo accounts share one password: DEMO_PASSWORD if set, otherwise "test".
// It is also kept next to the database (data/, not in git).
const DEFAULT_DEMO_PASSWORD = 'test';
const passwordFile = (dbPath) => path.join(path.dirname(dbPath), 'demo-password.txt');

function readDemoPassword(dbPath) {
  try { return fs.readFileSync(passwordFile(dbPath), 'utf8').trim(); } catch { return null; }
}

/** Seed the demo data when the database has no users. Returns the password, or null when nothing was seeded. */
function seedIfEmpty(db, { dbPath, uploadDir }) {
  if (db.prepare('SELECT COUNT(*) AS n FROM users').get().n) return null;
  const password = process.env.DEMO_PASSWORD || DEFAULT_DEMO_PASSWORD;
  fs.mkdirSync(uploadDir, { recursive: true });
  seed(db, { password, uploadDir });
  fs.writeFileSync(passwordFile(dbPath), `${password}\n`);
  return password;
}

function printPassword(password, dbPath) {
  console.log(`\n  Demo accounts password / كلمة مرور الحسابات التجريبية:  ${password}`);
  console.log(`  (saved in ${path.relative(process.cwd(), passwordFile(dbPath))})\n`);
}

if (require.main === module) {
  const root = path.join(__dirname, '..');
  try { process.loadEnvFile(path.join(root, '.env')); } catch { /* optional */ }
  if (process.env.NODE_ENV === 'production') { console.error('Refusing to seed demo data in production.'); process.exit(1); }
  const { openDb } = require('../db');
  const dbPath = path.resolve(root, process.env.DB_PATH || 'data/app.db');
  const uploadDir = path.resolve(root, process.env.UPLOAD_DIR || 'uploads');
  if (process.argv.includes('--reset')) {
    // Demo only: wipe the database and uploaded files, then seed again. Stop the server first.
    for (const f of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`, passwordFile(dbPath)]) fs.rmSync(f, { force: true });
    fs.rmSync(uploadDir, { recursive: true, force: true });
    console.log('Removed the old demo data.');
  }
  const password = seedIfEmpty(openDb(dbPath), { dbPath, uploadDir });
  if (password) printPassword(password, dbPath);
  else console.log('Demo data already exists. To start over: npm run reset');
}

module.exports = { seed, seedIfEmpty, readDemoPassword, printPassword, USERS, SUPPLIERS };
