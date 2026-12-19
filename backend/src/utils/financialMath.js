import crypto from 'node:crypto';

/**
 * Rounds a monetary number to 2 decimal places safely.
 */
export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

/**
 * Generates a unique human-readable code with a prefix (e.g., RCP, TXN, LN).
 */
export function generateCode(prefix) {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${datePart}-${rand}`;
}

/**
 * Calculates penalty amount using the group's active policy.
 * Returns 0 if within grace period or no outstanding amount.
 */
export function calculatePenaltyAmount({ policy, outstandingAmount, dueDate, asOfDate = new Date() }) {
  const outstanding = Number(outstandingAmount);
  if (outstanding <= 0) return 0;

  const due = new Date(dueDate);
  const current = new Date(asOfDate);
  const msPerDay = 24 * 60 * 60 * 1000;
  const daysOverdue = Math.floor((current.setHours(0, 0, 0, 0) - due.setHours(0, 0, 0, 0)) / msPerDay);

  const grace = Number(policy.gracePeriodDays || 0);
  if (daysOverdue <= grace) return 0;

  const chargeableDays = daysOverdue - grace;
  let penalty = 0;

  switch (policy.penaltyType) {
    case 'FIXED':
      penalty = Number(policy.penaltyAmount || 0);
      break;
    case 'DAILY':
      penalty = Number(policy.penaltyAmount || 0) * chargeableDays;
      break;
    case 'PERCENTAGE':
      penalty = (outstanding * Number(policy.penaltyRate || 0)) / 100;
      break;
    default:
      penalty = 0;
  }

  if (policy.maxPenaltyAmount !== null && policy.maxPenaltyAmount !== undefined) {
    penalty = Math.min(penalty, Number(policy.maxPenaltyAmount));
  }

  return roundMoney(Math.max(0, penalty));
}
