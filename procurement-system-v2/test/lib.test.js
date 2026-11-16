'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const { parseAmount, formatSar } = require('../lib/money');
const { todayRiyadh, addDays, daysBetween } = require('../lib/dates');
const { levelFor, requiredStages, nextStage, openStages, canDecide, policyOn, POLICIES } = require('../lib/rules');
const OLD = POLICIES[0]; // FIN-POL-007 before 2026-11-16: 10,000 / 50,000
const { activeDelegation, validateNew } = require('../lib/delegation');
const { detect, effectiveLevel } = require('../lib/flags');

// ---------- money ----------
test('parseAmount handles every format found in the Excel file', () => {
  const cases = [
    ['47k', 4_700_000], ['6.5k', 650_000], ['3.5 ألف', 350_000], ['16 ألف', 1_600_000],
    ['١٢٣٢٠٤٫٩٠', 12_320_490], ['١٠٨٠', 108_000], ['112,840.00 ر.س', 11_284_000],
    ['1,080 ر.س', 108_000], ['1204 ريال', 120_400], [563.44, 56_344], [7600, 760_000],
  ];
  for (const [input, expected] of cases) assert.equal(parseAmount(input), expected, String(input));
});

test('parseAmount rejects non-amounts', () => {
  for (const bad of ['abc', '', '0', '-5', null, undefined, '12..3', 'k']) assert.equal(parseAmount(bad), null, String(bad));
});

test('formatSar', () => {
  assert.equal(formatSar(2_835_571), '28,355.71');
});

// ---------- dates ----------
test('Riyadh date crosses midnight 3 hours before UTC', () => {
  assert.equal(todayRiyadh(new Date('2026-10-31T21:30:00Z')), '2026-11-01');
  assert.equal(todayRiyadh(new Date('2026-10-31T20:59:00Z')), '2026-10-31');
});

test('addDays and daysBetween', () => {
  assert.equal(addDays('2026-10-31', 1), '2026-11-01');
  assert.equal(daysBetween('2026-10-20', '2026-10-27'), 7);
});

// ---------- rules ----------
test('approval levels at the exact boundaries', () => {
  assert.equal(levelFor(749_999), 1);
  assert.equal(levelFor(750_000), 2);
  assert.equal(levelFor(4_999_999), 2);
  assert.equal(levelFor(5_000_000), 3);
  assert.equal(levelFor(29_999_999), 3);
  assert.equal(levelFor(30_000_000), 4);
});

test('the old policy still judges old data: 10,000 and 50,000, no fourth level', () => {
  assert.equal(policyOn('2026-09-10'), OLD);
  assert.equal(policyOn('2026-11-15'), OLD);
  assert.equal(policyOn('2026-11-16').limits[0], 750_000);
  assert.equal(levelFor(999_999, OLD), 1);
  assert.equal(levelFor(1_000_000, OLD), 2);
  assert.equal(levelFor(5_000_000, OLD), 3);
  assert.equal(levelFor(90_000_000, OLD), 3);
});

test('required stages, including a PM\'s own request', () => {
  assert.deepEqual(requiredStages(1), ['pm']);
  assert.deepEqual(requiredStages(3), ['pm', 'cfo', 'ceo']);
  assert.deepEqual(requiredStages(1, true), ['cfo']);
  assert.deepEqual(requiredStages(2, true), ['cfo']);
  assert.deepEqual(requiredStages(3, true), ['cfo', 'ceo']);
  assert.deepEqual(requiredStages(4), ['pm', 'cfo', 'ceo', 'deputy_ceo']);
  assert.deepEqual(requiredStages(4, true), ['cfo', 'ceo', 'deputy_ceo']);
});

test('nextStage follows the order', () => {
  const stages = ['pm', 'cfo', 'ceo'];
  assert.equal(nextStage(stages, []), 'pm');
  assert.equal(nextStage(stages, [{ stage: 'pm', decision: 'approved' }]), 'cfo');
  assert.equal(nextStage(stages, [{ stage: 'pm', decision: 'approved' }, { stage: 'cfo', decision: 'approved' }, { stage: 'ceo', decision: 'approved' }]), null);
});

const U = {
  bandar: { id: 1, role: 'pm' }, hani: { id: 2, role: 'pm' }, fahd: { id: 3, role: 'cfo' },
  saad: { id: 4, role: 'finance' }, ceo: { id: 5, role: 'ceo' }, nawaf: { id: 6, role: 'employee' },
};
const project = { pm_user_id: 1 };
const req = (stages, extra = {}) => ({ requester_id: 6, status: 'pending', required_stages: stages, ...extra });
const delegation = { from_user_id: 3, to_user_id: 4 };

test('only the project PM decides the PM stage', () => {
  assert.equal(canDecide({ user: U.bandar, request: req(['pm']), project, approvals: [] }).allowed, true);
  assert.equal(canDecide({ user: U.hani, request: req(['pm']), project, approvals: [] }).allowed, false);
  assert.equal(canDecide({ user: U.fahd, request: req(['pm']), project, approvals: [] }).allowed, false);
});

test('a requester never decides their own request', () => {
  const own = req(['cfo'], { requester_id: 1 });
  assert.equal(canDecide({ user: U.bandar, request: own, project, approvals: [] }).allowed, false);
  assert.equal(canDecide({ user: U.nawaf, request: req(['pm']), project, approvals: [] }).allowed, false);
});

test('CFO stage under delegation goes to the delegate, recorded for the CFO', () => {
  const r = req(['pm', 'cfo']);
  const approvals = [{ stage: 'pm', decision: 'approved', user_id: 1 }];
  const bySaad = canDecide({ user: U.saad, request: r, project, approvals, delegation });
  assert.equal(bySaad.allowed, true);
  assert.equal(bySaad.actingForUserId, 3);
  assert.equal(canDecide({ user: U.fahd, request: r, project, approvals, delegation }).allowed, false);
  assert.equal(canDecide({ user: U.fahd, request: r, project, approvals, delegation: null }).allowed, true);
  assert.equal(canDecide({ user: U.saad, request: r, project, approvals, delegation: null }).allowed, false);
});

test('one person cannot decide two stages of one request', () => {
  const r = req(['pm', 'cfo'], { requester_id: 6 });
  const approvals = [{ stage: 'pm', decision: 'approved', user_id: 3 }];
  assert.equal(canDecide({ user: U.fahd, request: r, project, approvals }).allowed, false);
});

test('CEO stage only for the CEO; finished or closed requests refuse everyone', () => {
  const approvals = [{ stage: 'pm', decision: 'approved', user_id: 1 }, { stage: 'cfo', decision: 'approved', user_id: 3 }];
  assert.equal(canDecide({ user: U.ceo, request: req(['pm', 'cfo', 'ceo']), project, approvals }).allowed, true);
  assert.equal(canDecide({ user: U.fahd, request: req(['pm', 'cfo', 'ceo']), project, approvals }).allowed, false);
  assert.equal(canDecide({ user: U.bandar, request: req(['pm'], { status: 'rejected' }), project, approvals: [] }).allowed, false);
});

test('from 300,000: the CEO and the deputy decide together, in either order', () => {
  const D = { id: 7, role: 'deputy_ceo' };
  const stages = ['pm', 'cfo', 'ceo', 'deputy_ceo'];
  const upToCfo = [{ stage: 'pm', decision: 'approved', user_id: 1 }, { stage: 'cfo', decision: 'approved', user_id: 3 }];
  assert.deepEqual(openStages(stages, upToCfo), ['ceo', 'deputy_ceo']);
  assert.deepEqual(openStages(stages, [upToCfo[0]]), ['cfo'], 'not before the CFO');
  assert.equal(canDecide({ user: D, request: req(stages), project, approvals: [upToCfo[0]] }).allowed, false);
  const byDeputy = canDecide({ user: D, request: req(stages), project, approvals: upToCfo });
  assert.equal(byDeputy.allowed, true);
  assert.equal(byDeputy.stage, 'deputy_ceo');
  assert.equal(canDecide({ user: U.ceo, request: req(stages), project, approvals: upToCfo }).stage, 'ceo');
  const deputyFirst = [...upToCfo, { stage: 'deputy_ceo', decision: 'approved', user_id: 7 }];
  assert.deepEqual(openStages(stages, deputyFirst), ['ceo']);
  assert.equal(canDecide({ user: D, request: req(stages), project, approvals: deputyFirst }).allowed, false);
  assert.equal(canDecide({ user: U.ceo, request: req(stages), project, approvals: deputyFirst }).allowed, true);
  assert.equal(nextStage(stages, [...deputyFirst, { stage: 'ceo', decision: 'approved', user_id: 5 }]), null);
  // Below 300,000 the deputy has no stage.
  assert.equal(canDecide({ user: D, request: req(['pm', 'cfo', 'ceo']), project, approvals: upToCfo }).allowed, false);
  assert.equal(canDecide({ user: U.fahd, request: req(stages), project, approvals: upToCfo }).allowed, false);
});

// ---------- delegation ----------
test('delegation is active from the first to the last day, and not after ending early', () => {
  const d = { from_user_id: 3, to_user_id: 4, starts_on: '2026-10-20', ends_on: '2026-10-31' };
  assert.equal(activeDelegation([d], '2026-10-19'), null);
  assert.equal(activeDelegation([d], '2026-10-20'), d);
  assert.equal(activeDelegation([d], '2026-10-31'), d);
  assert.equal(activeDelegation([d], '2026-11-01'), null);
  assert.equal(activeDelegation([{ ...d, ended_early_at: '2026-10-25T08:00:00Z' }], '2026-10-26'), null);
});

test('delegation validation', () => {
  const users = new Map([
    [3, { id: 3, role: 'cfo', active: 1 }], [4, { id: 4, role: 'finance', active: 1 }],
    [1, { id: 1, role: 'pm', active: 1 }], [9, { id: 9, role: 'admin', active: 1 }],
  ]);
  const ok = { from_user_id: 3, to_user_id: 4, starts_on: '2026-10-20', ends_on: '2026-10-31', created_by: 3 };
  assert.equal(validateNew(ok, [], users), null);
  assert.match(validateNew({ ...ok, from_user_id: 4, to_user_id: 9 }, [], users), /للمدير المالي فقط/);
  assert.match(validateNew({ ...ok, to_user_id: 1 }, [], users), /مدير مشروع/);
  assert.match(validateNew({ ...ok, to_user_id: 9, created_by: 9 }, [], users), /لنفسه/);
  assert.match(validateNew({ ...ok, ends_on: '2026-10-19' }, [], users), /قبل/);
  assert.match(validateNew(ok, [], users, '2026-10-21'), /مضى/);
  assert.equal(validateNew(ok, [], users, '2026-10-20'), null);
  assert.match(validateNew(ok, [{ ...ok, starts_on: '2026-10-25', ends_on: '2026-11-02' }], users), /يتداخل/);
});

// ---------- flags ----------
const r = (id, amount, date, extra = {}) => ({ id, requester_id: 6, project_id: 2, supplier_id: 7, amount, date, ...extra });

test('Nawaf\'s three tile requests raise the level to CFO', () => {
  const recent = [r(1, 946_571, '2026-09-10'), r(2, 949_000, '2026-09-10')];
  const flags = detect(r(3, 940_000, '2026-09-10'), recent, OLD);
  const split = flags.find((f) => f.type === 'split');
  assert.ok(split);
  assert.deepEqual(split.relatedIds, [1, 2]);
  assert.equal(split.combined, 2_835_571);
  assert.equal(split.requiredLevel, 2);
  assert.equal(effectiveLevel(940_000, flags, OLD), 2);
  // Under the new policy each piece already needs the CFO, so nothing is raised.
  assert.equal(detect(r(3, 940_000, '2026-09-10'), recent).some((f) => f.type === 'split'), false);
});

test('Hamad\'s two cable requests raise the level to CFO', () => {
  const flags = detect(r(2, 954_000, '2026-10-05'), [r(1, 942_000, '2026-10-05')], OLD);
  assert.equal(effectiveLevel(954_000, flags, OLD), 2);
});

test('a small order next to a large approved one is not escalated', () => {
  const flags = detect(r(2, 500_000, '2026-10-05'), [r(1, 6_000_000, '2026-10-03')]);
  assert.equal(flags.length, 0);
});

test('split window is 7 calendar days inclusive', () => {
  assert.equal(detect(r(2, 600_000, '2026-10-08'), [r(1, 600_000, '2026-10-01', { amount: 500_000 })]).some((f) => f.type === 'split'), true);
  assert.equal(detect(r(2, 600_000, '2026-10-09'), [r(1, 500_000, '2026-10-01')]).some((f) => f.type === 'split'), false);
});

test('same project, different requester, still counts as a split', () => {
  const flags = detect(r(2, 600_000, '2026-10-05'), [r(1, 500_000, '2026-10-05', { requester_id: 99 })]);
  assert.ok(flags.some((f) => f.type === 'split'));
});

test('duplicates: within 0.1% and 3 days; per-floor orders are not duplicates', () => {
  assert.ok(detect(r(2, 2_400_000, '2026-08-20'), [r(1, 2_400_000, '2026-08-20')]).some((f) => f.type === 'duplicate'));
  assert.ok(detect(r(2, 1_001_000, '2026-08-22'), [r(1, 1_000_000, '2026-08-20')]).some((f) => f.type === 'duplicate'));
  assert.ok(!detect(r(2, 1_002_000, '2026-08-20'), [r(1, 1_000_000, '2026-08-20')]).some((f) => f.type === 'duplicate'));
  assert.ok(!detect(r(2, 949_000, '2026-09-10'), [r(1, 946_571, '2026-09-10')]).some((f) => f.type === 'duplicate'));
  assert.ok(!detect(r(2, 1_000_000, '2026-08-24'), [r(1, 1_000_000, '2026-08-20')]).some((f) => f.type === 'duplicate'));
});
