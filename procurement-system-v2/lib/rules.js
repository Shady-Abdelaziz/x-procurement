'use strict';
// The approval matrix as plain functions. No database, no HTTP.
// Every route that approves, rejects or returns a request calls canDecide();
// pages call it only to decide whether to show buttons.

const STAGES = ['pm', 'cfo', 'ceo', 'deputy_ceo'];
const STAGE_LABEL = { pm: 'مدير المشروع', cfo: 'المدير المالي', ceo: 'الرئيس التنفيذي', deputy_ceo: 'نائب الرئيس التنفيذي' };

// Stages decided together: both must approve, in either order.
const TOGETHER = ['ceo', 'deputy_ceo'];

/**
 * Approval policies by the Riyadh date they take effect. Each limit (in
 * halalas) adds the next stage from that amount up. A request is judged by the
 * policy in force when it is submitted; its stages are saved with it and never
 * change. Old data (the Excel sheet) is judged by the policy of its own date.
 */
const POLICIES = [
  { name: 'FIN-POL-007', from: '0000-01-01', limits: [1_000_000, 5_000_000] }, // 10,000 / 50,000
  // Sara, 2026-11-16: first limit 7,500; from 300,000 the CEO and the deputy CEO together.
  { name: 'FIN-POL-007 (تعديل 16 نوفمبر 2026)', from: '2026-11-16', limits: [750_000, 5_000_000, 30_000_000] },
];
const CURRENT = POLICIES[POLICIES.length - 1];

/** The policy in force on a YYYY-MM-DD date. */
function policyOn(date) {
  return [...POLICIES].reverse().find((p) => p.from <= date) || POLICIES[0];
}

const [CFO_FROM, CEO_FROM, DEPUTY_FROM] = CURRENT.limits;

/** 1 = PM, 2 = + CFO, 3 = + CEO, 4 = + deputy CEO (with the CEO). */
function levelFor(halalas, policy = CURRENT) {
  return 1 + policy.limits.filter((limit) => halalas >= limit).length;
}

/**
 * Stages a request needs, in order.
 * level: the higher of the request's own level and any split-flag level.
 * requesterIsPm: the requester manages this project. Nobody approves their own
 * request, and each project has one PM, so a PM's own request skips the PM
 * stage and starts at the CFO.
 */
function requiredStages(level, requesterIsPm = false) {
  const stages = STAGES.slice(0, level);
  if (!requesterIsPm) return stages;
  const rest = stages.filter((s) => s !== 'pm');
  return rest.length ? rest : ['cfo'];
}

/**
 * Stages open for a decision now: the first stage without an approval, or,
 * when that is the CEO or the deputy, every one of the pair still unsigned.
 */
function openStages(stages, approvals) {
  const done = new Set(approvals.filter((a) => a.decision === 'approved').map((a) => a.stage));
  const open = stages.filter((s) => !done.has(s));
  if (!open.length) return [];
  return TOGETHER.includes(open[0]) ? open.filter((s) => TOGETHER.includes(s)) : [open[0]];
}

/** First open stage, or null when every stage is approved. */
function nextStage(stages, approvals) {
  return openStages(stages, approvals)[0] || null;
}

/**
 * May `user` approve, reject or return `request` now?
 * request: { requester_id, status, required_stages: ['pm', ...] }
 * project: { pm_user_id }
 * approvals: rows already recorded for this request
 * delegation: the CFO delegation active today, or null
 * Returns { allowed, stage, actingForUserId, reason }.
 */
function canDecide({ user, request, project, approvals, delegation }) {
  const refuse = (reason, stage = null) => ({ allowed: false, stage, actingForUserId: null, reason });
  const allow = (stage, actingForUserId = null) => ({ allowed: true, stage, actingForUserId, reason: '' });

  if (!user || user.role === 'supplier') return refuse('غير مسموح');
  if (request.status !== 'pending') return refuse('الطلب ليس بانتظار الاعتماد');

  const open = openStages(request.required_stages, approvals);
  if (!open.length) return refuse('اكتملت اعتمادات الطلب');

  if (user.id === request.requester_id) return refuse('لا يجوز اعتماد طلب قدّمته بنفسك (الحكم 2)', open[0]);
  if (approvals.some((a) => a.user_id === user.id)) {
    return refuse('سبق أن اعتمدت مرحلة من هذا الطلب، ولا يعتمد شخص واحد مرحلتين', open[0]);
  }

  const check = (stage) => {
    if (stage === 'pm') {
      if (user.role === 'pm' && project && project.pm_user_id === user.id) return allow(stage);
      return refuse('هذه المرحلة لمدير مشروع هذا الطلب فقط', stage);
    }
    if (stage === 'cfo') {
      if (delegation) {
        if (user.id === delegation.to_user_id) return allow(stage, delegation.from_user_id);
        if (user.role === 'cfo') return refuse('صلاحيتك مفوَّضة حاليًا، والاعتماد للمفوَّض حتى نهاية التفويض', stage);
        return refuse('هذه المرحلة للمفوَّض عن المدير المالي', stage);
      }
      if (user.role === 'cfo') return allow(stage);
      return refuse('هذه المرحلة للمدير المالي', stage);
    }
    if (user.role === stage) return allow(stage); // 'ceo' and 'deputy_ceo' are both role and stage
    return refuse(open.length > 1 ? 'هذه المرحلة للرئيس التنفيذي ونائبه معًا' : `هذه المرحلة لـ${STAGE_LABEL[stage]}`, stage);
  };

  const results = open.map(check);
  return results.find((r) => r.allowed) || results[0];
}

module.exports = {
  CFO_FROM, CEO_FROM, DEPUTY_FROM, STAGES, STAGE_LABEL, TOGETHER, POLICIES, CURRENT,
  policyOn, levelFor, requiredStages, openStages, nextStage, canDecide,
};
