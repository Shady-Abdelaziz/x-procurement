'use strict';
// The approval matrix FIN-POL-007 as plain functions. No database, no HTTP.
// Every route that approves, rejects or returns a request calls canDecide();
// pages call it only to decide whether to show buttons.

const CFO_FROM = 1_000_000; // 10,000.00 SAR in halalas
const CEO_FROM = 5_000_000; // 50,000.00 SAR in halalas

const STAGES = ['pm', 'cfo', 'ceo'];
const STAGE_LABEL = { pm: 'مدير المشروع', cfo: 'المدير المالي', ceo: 'الرئيس التنفيذي' };

/** 1 = PM, 2 = PM + CFO, 3 = PM + CFO + CEO. */
function levelFor(halalas) {
  if (halalas >= CEO_FROM) return 3;
  if (halalas >= CFO_FROM) return 2;
  return 1;
}

/**
 * Stages a request needs, in order.
 * level: the higher of the request's own level and any split-flag level.
 * requesterIsPm: the requester manages this project. Nobody approves their own
 * request (rule 2), and each project has one PM, so a PM's own request skips
 * the PM stage and starts at the CFO.
 */
function requiredStages(level, requesterIsPm = false) {
  const stages = STAGES.slice(0, level);
  if (!requesterIsPm) return stages;
  const rest = stages.filter((s) => s !== 'pm');
  return rest.length ? rest : ['cfo'];
}

/** First stage in `stages` without an approval, or null when all are approved. */
function nextStage(stages, approvals) {
  const done = new Set(approvals.filter((a) => a.decision === 'approved').map((a) => a.stage));
  return stages.find((s) => !done.has(s)) || null;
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

  if (!user || user.role === 'supplier') return refuse('غير مسموح');
  if (request.status !== 'pending') return refuse('الطلب ليس بانتظار الاعتماد');

  const stage = nextStage(request.required_stages, approvals);
  if (!stage) return refuse('اكتملت اعتمادات الطلب');

  if (user.id === request.requester_id) return refuse('لا يجوز اعتماد طلب قدّمته بنفسك (الحكم 2)', stage);
  if (approvals.some((a) => a.user_id === user.id)) {
    return refuse('سبق أن اعتمدت مرحلة من هذا الطلب، ولا يعتمد شخص واحد مرحلتين', stage);
  }

  if (stage === 'pm') {
    if (user.role === 'pm' && project && project.pm_user_id === user.id) return { allowed: true, stage, actingForUserId: null, reason: '' };
    return refuse('هذه المرحلة لمدير مشروع هذا الطلب فقط', stage);
  }

  if (stage === 'cfo') {
    if (delegation) {
      if (user.id === delegation.to_user_id) return { allowed: true, stage, actingForUserId: delegation.from_user_id, reason: '' };
      if (user.role === 'cfo') return refuse('صلاحيتك مفوَّضة حاليًا، والاعتماد للمفوَّض حتى نهاية التفويض', stage);
      return refuse('هذه المرحلة للمفوَّض عن المدير المالي', stage);
    }
    if (user.role === 'cfo') return { allowed: true, stage, actingForUserId: null, reason: '' };
    return refuse('هذه المرحلة للمدير المالي', stage);
  }

  if (user.role === 'ceo') return { allowed: true, stage, actingForUserId: null, reason: '' };
  return refuse('هذه المرحلة للرئيس التنفيذي', stage);
}

module.exports = { CFO_FROM, CEO_FROM, STAGES, STAGE_LABEL, levelFor, requiredStages, nextStage, canDecide };
