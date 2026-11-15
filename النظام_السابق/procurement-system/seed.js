/**
 * seed.js
 * ---------------------------------------------
 * Fills the database with users, roles and some sample purchase requests
 * so we can test the system without entering everything by hand.
 *
 * Usage:
 *   npm run seed          (deletes everything and seeds again)
 *   it also runs automatically from server.js when the DB is empty
 *
 * Default password for all users: 123456
 * ---------------------------------------------
 */

const path = require('path');

// When running directly (npm run seed) we need to load .env ourselves
if (require.main === module) {
  try {
    process.loadEnvFile(path.join(__dirname, '.env'));
  } catch (e) {
    /* ignore */
  }
}

const { db, initDb } = require('./db');
const { hashPassword } = require('./utils/hash');

const DEFAULT_PASSWORD = '123456';

// ---------------------------------------------
// Users & roles
// ---------------------------------------------
const USERS = [
  { username: 'admin', full_name: 'مدير النظام', role: 'admin', project: null },
  { username: 'sara', full_name: 'سارة', role: 'ops', project: null },
  { username: 'munira', full_name: 'منيرة', role: 'procurement', project: null },
  { username: 'khalid', full_name: 'خالد', role: 'pm', project: 'الواحة' },
  { username: 'hani', full_name: 'هاني', role: 'pm', project: 'النخيل' },
  { username: 'yasser', full_name: 'ياسر', role: 'pm', project: 'برج الياسمين' },
  { username: 'fahd', full_name: 'فهد', role: 'cfo', project: null },
  { username: 'saad', full_name: 'سعد', role: 'employee', project: null },
  { username: 'ceo', full_name: 'أبو معن', role: 'ceo', project: null },
  { username: 'jaber', full_name: 'جابر', role: 'employee', project: 'الواحة' },
  { username: 'hamza', full_name: 'حمزة', role: 'employee', project: 'النخيل' },
  { username: 'qusai', full_name: 'قصي', role: 'employee', project: 'برج الياسمين' },
  { username: 'nawaf', full_name: 'نواف', role: 'employee', project: 'الواحة' },
];

// ---------------------------------------------
// Sample requests
// status values: pending_pm | pending_cfo | pending_ceo | approved | rejected
// ---------------------------------------------
const REQUESTS = [
  { by: 'jaber', project: 'الواحة', item: 'اسمنت مقاوم 50 كجم', quantity: 200, amount: 3780.27, vendor: 'مؤسسة إيه 31 لمواد البناء', status: 'approved', notes: 'للصبة يوم الأحد' },
  { by: 'hamza', project: 'النخيل', item: 'حديد تسليح 16 مم', quantity: 12, amount: 33450.75, vendor: 'شركة بي 74 للصلب', status: 'approved', notes: 'حسب عرض السعر المرفق' },
  { by: 'qusai', project: 'برج الياسمين', item: 'بلاط بورسلان 60×60', quantity: 450, amount: 21870.3, vendor: 'معرض سي 27 للسيراميك', status: 'pending_cfo', notes: '' },
  { by: 'nawaf', project: 'الواحة', item: 'كيابل كهرباء 4 مم', quantity: 30, amount: 6240.1, vendor: 'مؤسسة دي 52 للكهربائيات', status: 'approved', notes: 'مستعجل' },
  { by: 'jaber', project: 'الواحة', item: 'مكيفات سبليت 24 ألف وحدة', quantity: 18, amount: 64980.45, vendor: 'شركة إي 85 للتكييف', status: 'pending_ceo', notes: 'للدور الأول والثاني' },
  { by: 'hamza', project: 'النخيل', item: 'دهان داخلي أبيض', quantity: 120, amount: 9870.2, vendor: 'مؤسسة إف 46', status: 'approved', notes: '' },
  { by: 'qusai', project: 'برج الياسمين', item: 'سقالات (إيجار شهر)', quantity: 1, amount: 14500.35, vendor: 'شركة جي 68 للمعدات', status: 'approved', notes: 'إيجار أكتوبر' },
  { by: 'nawaf', project: 'الواحة', item: 'مواسير PPR 32 مم', quantity: 300, amount: 4125.6, vendor: 'مؤسسة إتش 93', status: 'pending_pm', notes: '' },
  { by: 'hamza', project: 'النخيل', item: 'عزل مائي رولات', quantity: 80, amount: 11960.15, vendor: 'شركة آي 27 للعوازل', status: 'rejected', notes: 'السعر مرتفع' },
  { by: 'qusai', project: 'برج الياسمين', item: 'مولد كهرباء (إيجار)', quantity: 1, amount: 50000, vendor: 'شركة جي 68 للمعدات', status: 'pending_pm', notes: 'لمدة 3 أشهر' },
  { by: 'jaber', project: 'الواحة', item: 'بلك أسمنتي 20 سم', quantity: 4000, amount: 12360.4, vendor: 'مصنع جيه 46 للبلك', status: 'approved', notes: '' },
  { by: 'nawaf', project: 'الواحة', item: 'أبواب خشب داخلية', quantity: 24, amount: 28799.9, vendor: 'منجرة كيه 74', status: 'pending_pm', notes: 'مقاس 90×210' },
];

/**
 * Seed the database
 * @param {boolean} reset - delete existing data first
 */
function seed(reset = false) {
  initDb();

  if (reset) {
    console.log('[seed] deleting existing data...');
    db.exec('DELETE FROM attachments; DELETE FROM approvals; DELETE FROM delegations; DELETE FROM requests; DELETE FROM users;');
    db.exec("DELETE FROM sqlite_sequence WHERE name IN ('users','requests','approvals','attachments','delegations');");
  }

  // Insert users
  const insertUser = db.prepare(
    'INSERT INTO users (username, password_hash, full_name, role, project) VALUES (?, ?, ?, ?, ?)'
  );
  const ids = {};
  for (const u of USERS) {
    const pwd = u.username === 'admin' ? process.env.ADMIN_PASSWORD || DEFAULT_PASSWORD : DEFAULT_PASSWORD;
    const r = insertUser.run(u.username, hashPassword(pwd), u.full_name, u.role, u.project);
    ids[u.username] = Number(r.lastInsertRowid);
  }
  console.log(`[seed] inserted ${USERS.length} users`);

  // Insert requests + approvals history that matches the status
  const insertReq = db.prepare(
    `INSERT INTO requests (request_no, requester_id, project, item, quantity, amount, vendor, notes, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertApproval = db.prepare(
    `INSERT INTO approvals (request_id, user_id, on_behalf_of, stage, decision, comment, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  const pmOf = { 'الواحة': 'khalid', 'النخيل': 'hani', 'برج الياسمين': 'yasser' };

  REQUESTS.forEach((r, i) => {
    const day = String(1 + i * 2).padStart(2, '0');
    const created = `2026-10-${day} 09:${String(10 + i).padStart(2, '0')}:00`;
    const no = `PR-2026-${String(i + 1).padStart(4, '0')}`;
    const res = insertReq.run(no, ids[r.by], r.project, r.item, r.quantity, r.amount, r.vendor, r.notes, r.status, created);
    const reqId = Number(res.lastInsertRowid);

    // approvals history (simplified)
    if (['pending_cfo', 'pending_ceo', 'approved'].includes(r.status)) {
      insertApproval.run(reqId, ids[pmOf[r.project]], null, 'pm', 'approved', 'تمام اعتمد', created);
    }
    if (['pending_ceo'].includes(r.status) || (r.status === 'approved' && r.amount >= 10000)) {
      insertApproval.run(reqId, ids.fahd, null, 'cfo', 'approved', 'موافق', created);
    }
    if (r.status === 'rejected') {
      insertApproval.run(reqId, ids[pmOf[r.project]], null, 'pm', 'rejected', 'السعر مرتفع، شوفوا مورد ثاني', created);
    }
  });
  console.log(`[seed] inserted ${REQUESTS.length} requests`);

  // Fahd delegated to Saad during his leave (October)
  db.prepare('INSERT INTO delegations (from_user_id, to_user_id, created_by) VALUES (?, ?, ?)').run(
    ids.fahd,
    ids.saad,
    ids.fahd
  );
  console.log('[seed] inserted delegation fahd -> saad');
  console.log(`[seed] done. default password for all users: ${DEFAULT_PASSWORD}`);
}

// Run directly: node seed.js --reset
if (require.main === module) {
  seed(process.argv.includes('--reset'));
}

module.exports = { seed };
