'use strict';
// CFO delegation (FIN-POL-007 rule 4): written, for a fixed period, ends by itself.

const { isDate } = require('./dates');

/** The delegation covering `today` (YYYY-MM-DD), or null. Ended-early rows never count. */
function activeDelegation(delegations, today) {
  return delegations.find((d) => !d.ended_early_at && d.starts_on <= today && today <= d.ends_on) || null;
}

/**
 * Check a new delegation. Returns an Arabic error message, or null when valid.
 * input: { from_user_id, to_user_id, starts_on, ends_on, created_by }
 * users: Map id -> user
 */
function validateNew(input, existing, users, today = null) {
  const from = users.get(Number(input.from_user_id));
  const to = users.get(Number(input.to_user_id));
  if (!from || from.role !== 'cfo') return 'التفويض متاح للمدير المالي فقط (الحكم 4)';
  if (!to || !to.active) return 'اختر المفوَّض إليه';
  if (to.id === from.id) return 'لا يمكن التفويض للشخص نفسه';
  if (Number(input.created_by) === to.id) return 'لا يجوز أن ينشئ أحد تفويضًا لنفسه';
  if (['pm', 'ceo', 'deputy_ceo', 'employee', 'supplier', 'cfo'].includes(to.role)) {
    return 'لا يجوز التفويض لمدير مشروع أو للرئيس التنفيذي أو لموظف موقع أو لمورد، حتى لا يعتمد شخص واحد مرحلتين';
  }
  if (!isDate(input.starts_on) || !isDate(input.ends_on)) return 'أدخل تاريخ البداية والنهاية';
  if (input.ends_on < input.starts_on) return 'تاريخ النهاية قبل تاريخ البداية';
  // A backdated delegation would rewrite who held the authority on days already past.
  if (today && input.starts_on < today) return 'لا يبدأ التفويض بتاريخ مضى';
  const overlap = existing.find((d) => !d.ended_early_at && d.from_user_id === from.id
    && d.starts_on <= input.ends_on && input.starts_on <= d.ends_on);
  if (overlap) return `يتداخل مع تفويض قائم من ${overlap.starts_on} إلى ${overlap.ends_on}`;
  return null;
}

module.exports = { activeDelegation, validateNew };
