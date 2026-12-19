import prisma from '../config/prisma.js';
import { roundMoney } from '../utils/financialMath.js';

/**
 * Evaluates a member's loan eligibility against the group's active GroupPolicy.
 */
export async function checkLoanEligibility({
  groupId,
  memberId,
  requestedAmount,
  interestMethod,
}) {
  const [policy, membership, paidMonthsCount, savingsAgg, defaultedCount] = await Promise.all([
    prisma.groupPolicy.findFirst({ where: { groupId, isActive: true } }),
    prisma.groupMembership.findFirst({ where: { groupId, memberId, status: 'ACTIVE' } }),
    prisma.savingsDue.count({ where: { groupId, memberId, status: 'PAID' } }),
    prisma.savingsPayment.aggregate({ where: { groupId, memberId }, _sum: { amount: true } }),
    prisma.loan.count({ where: { memberId, status: 'DEFAULTED' } }),
  ]);

  const reasons = [];

  if (!membership) {
    reasons.push('Member is not an active member of this group.');
  }
  if (!policy) {
    reasons.push('Group does not have an active financial policy.');
  }
  if (defaultedCount > 0) {
    reasons.push('Member has a defaulted loan.');
  }

  const totalSavings = roundMoney(Number(savingsAgg._sum.amount || 0));

  if (policy) {
    if (paidMonthsCount < policy.minSavingsMonthsForLoan) {
      reasons.push(
        `Requires ${policy.minSavingsMonthsForLoan} paid savings months (has ${paidMonthsCount}).`
      );
    }
    const maxEligible = roundMoney(totalSavings * Number(policy.maxLoanMultiplier || 0));
    if (Number(policy.maxLoanMultiplier) > 0 && Number(requestedAmount) > maxEligible) {
      reasons.push(
        `Requested amount (₹${requestedAmount}) exceeds max eligible limit (₹${maxEligible}).`
      );
    }
    const allowedMethods = (policy.allowedInterestMethods || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (interestMethod && allowedMethods.length > 0 && !allowedMethods.includes(interestMethod)) {
      reasons.push(`Interest method ${interestMethod} is not allowed by group policy.`);
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    metrics: {
      paidMonthsCount,
      requiredMonths: policy?.minSavingsMonthsForLoan ?? null,
      totalSavings,
      maxEligibleAmount: policy ? roundMoney(totalSavings * Number(policy.maxLoanMultiplier || 0)) : 0,
    },
  };
}

function addMonths(baseDate, monthsToAdd) {
  const d = new Date(baseDate);
  d.setUTCMonth(d.getUTCMonth() + monthsToAdd);
  return d;
}

/**
 * Generates repayment schedule rows for FLAT, REDUCING_BALANCE, EMI, or CUSTOM loans.
 * annualInterestRate is in percent (e.g. 12 for 12% p.a.).
 */
export function generateRepaymentSchedule({
  principalAmount,
  annualInterestRate,
  tenureMonths,
  interestMethod,
  disbursementDate,
  customSchedule = null,
}) {
  const P = roundMoney(principalAmount);
  const rAnnual = Number(annualInterestRate || 0);
  const n = Number(tenureMonths);

  if (interestMethod === 'CUSTOM' && Array.isArray(customSchedule) && customSchedule.length > 0) {
    return customSchedule.map((row) => {
      const pDue = roundMoney(row.principalDue);
      const iDue = roundMoney(row.interestDue);
      return {
        installmentNumber: row.installmentNumber,
        dueDate: new Date(row.dueDate),
        principalDue: pDue,
        interestDue: iDue,
        totalDue: roundMoney(pDue + iDue),
      };
    });
  }

  const rows = [];
  const monthlyRate = rAnnual / 12 / 100;

  if (interestMethod === 'FLAT') {
    const totalInterest = roundMoney((P * rAnnual * (n / 12)) / 100);
    const basePrincipal = roundMoney(P / n);
    const baseInterest = roundMoney(totalInterest / n);
    let remP = P;
    let remI = totalInterest;

    for (let i = 1; i <= n; i += 1) {
      const pDue = i === n ? roundMoney(remP) : basePrincipal;
      const iDue = i === n ? roundMoney(remI) : baseInterest;
      remP = roundMoney(remP - pDue);
      remI = roundMoney(remI - iDue);
      rows.push({
        installmentNumber: i,
        dueDate: addMonths(disbursementDate, i),
        principalDue: pDue,
        interestDue: iDue,
        totalDue: roundMoney(pDue + iDue),
      });
    }
    return rows;
  }

  if (interestMethod === 'EMI') {
    let emi = 0;
    if (monthlyRate === 0) {
      emi = roundMoney(P / n);
    } else {
      const factor = Math.pow(1 + monthlyRate, n);
      emi = roundMoney((P * monthlyRate * factor) / (factor - 1));
    }

    let balance = P;
    for (let i = 1; i <= n; i += 1) {
      const iDue = roundMoney(balance * monthlyRate);
      let pDue = i === n ? roundMoney(balance) : roundMoney(emi - iDue);
      if (pDue < 0) pDue = 0;
      balance = roundMoney(balance - pDue);
      rows.push({
        installmentNumber: i,
        dueDate: addMonths(disbursementDate, i),
        principalDue: pDue,
        interestDue: iDue,
        totalDue: roundMoney(pDue + iDue),
      });
    }
    return rows;
  }

  // REDUCING_BALANCE (equal principal + interest on remaining balance)
  const basePrincipal = roundMoney(P / n);
  let balance = P;
  for (let i = 1; i <= n; i += 1) {
    const iDue = roundMoney(balance * monthlyRate);
    const pDue = i === n ? roundMoney(balance) : basePrincipal;
    balance = roundMoney(balance - pDue);
    rows.push({
      installmentNumber: i,
      dueDate: addMonths(disbursementDate, i),
      principalDue: pDue,
      interestDue: iDue,
      totalDue: roundMoney(pDue + iDue),
    });
  }
  return rows;
}
