import { Router } from 'express';
import prisma from '../config/prisma.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { roundMoney } from '../utils/financialMath.js';
import { computeLedgerBalances } from '../services/ledgerService.js';
import { authenticate } from '../middlewares/auth.js';
import {
  districtScopeWhere,
  groupScopeWhere,
  memberScopeWhere,
  talukaScopeWhere,
  villageScopeWhere,
} from '../utils/scopeFilters.js';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res, next) => {
  try {
    const user = req.user;

    if (user.roleCode === 'MEMBER') {
      const memberId = user.memberId || -1;
      const [savingsAgg, penaltyAgg, loans, recentPayments] = await Promise.all([
        prisma.savingsPayment.aggregate({
          where: { memberId },
          _sum: { amount: true },
        }),
        prisma.penalty.aggregate({
          where: { memberId },
          _sum: { amountCharged: true, amountCollected: true, amountWaived: true },
        }),
        prisma.loan.findMany({
          where: { memberId },
          include: {
            schedules: { orderBy: { installmentNumber: 'asc' } },
          },
        }),
        prisma.savingsPayment.findMany({
          where: { memberId },
          orderBy: { paymentDate: 'desc' },
          take: 10,
          include: { receipt: { select: { receiptNumber: true } } },
        }),
      ]);

      return res.status(200).json(
        new ApiResponse(200, {
          roleCode: user.roleCode,
          personalSavings: roundMoney(Number(savingsAgg._sum.amount || 0)),
          penalties: {
            charged: roundMoney(Number(penaltyAgg._sum.amountCharged || 0)),
            collected: roundMoney(Number(penaltyAgg._sum.amountCollected || 0)),
            waived: roundMoney(Number(penaltyAgg._sum.amountWaived || 0)),
          },
          loans,
          recentPayments,
        })
      );
    }

    const gScope = groupScopeWhere(user);

    const [
      totalDistricts,
      totalTalukas,
      totalVillages,
      totalGroups,
      totalMembers,
      ledgerBalances,
      interestAgg,
      pendingDuesAgg,
      loansDisbursedAgg,
      overdueInstallments,
      recentSavingsPayments,
    ] = await Promise.all([
      prisma.district.count({ where: districtScopeWhere(user) }),
      prisma.taluka.count({ where: talukaScopeWhere(user) }),
      prisma.village.count({ where: villageScopeWhere(user) }),
      prisma.group.count({ where: gScope }),
      prisma.member.count({ where: memberScopeWhere(user) }),
      computeLedgerBalances({ group: gScope }),
      prisma.bankInterestCredit.aggregate({
        where: { group: gScope, isEstimated: false },
        _sum: { actualInterestCredited: true },
      }),
      prisma.savingsDue.aggregate({
        where: { group: gScope, status: { in: ['PENDING', 'PARTIAL', 'OVERDUE'] } },
        _sum: { amountDue: true, amountPaid: true },
      }),
      prisma.loan.aggregate({
        where: { group: gScope },
        _sum: { principalAmount: true },
        _count: { id: true },
      }),
      prisma.loanRepaymentSchedule.count({
        where: {
          loan: { group: gScope },
          status: { in: ['PENDING', 'PARTIAL', 'OVERDUE'] },
          dueDate: { lt: new Date() },
        },
      }),
      prisma.savingsPayment.findMany({
        where: { group: gScope },
        orderBy: { paymentDate: 'asc' },
        take: 200,
        select: { paymentDate: true, amount: true },
      }),
    ]);

    const monthlyMap = new Map();
    for (const p of recentSavingsPayments) {
      const key = new Date(p.paymentDate).toISOString().slice(0, 7);
      monthlyMap.set(key, roundMoney((monthlyMap.get(key) || 0) + Number(p.amount)));
    }
    const monthlyTrend = Array.from(monthlyMap.entries()).map(([month, savings]) => ({
      month,
      savings,
    }));

    const pendingCollections = roundMoney(
      Number(pendingDuesAgg._sum.amountDue || 0) - Number(pendingDuesAgg._sum.amountPaid || 0)
    );

    return res.status(200).json(
      new ApiResponse(200, {
        roleCode: user.roleCode,
        counts: {
          districts: totalDistricts,
          talukas: totalTalukas,
          villages: totalVillages,
          groups: totalGroups,
          members: totalMembers,
          loansDisbursedCount: loansDisbursedAgg._count.id || 0,
          overdueRepayments: overdueInstallments,
        },
        financials: {
          totalSavings: ledgerBalances.MEMBER_SAVINGS_LIABILITY.balance,
          cashBalance: ledgerBalances.CASH_BALANCE.balance,
          bankBalance: ledgerBalances.BANK_BALANCE.balance,
          bankInterest: roundMoney(Number(interestAgg._sum.actualInterestCredited || 0)),
          bankCharges: ledgerBalances.BANK_EXPENSES.balance,
          loansDisbursedAmount: roundMoney(Number(loansDisbursedAgg._sum.principalAmount || 0)),
          outstandingLoans: ledgerBalances.OUTSTANDING_LOAN_PRINCIPAL.balance,
          pendingCollections,
          penaltyReceivable: ledgerBalances.PENALTY_RECEIVABLE.balance,
        },
        monthlyTrend,
      })
    );
  } catch (err) {
    return next(err);
  }
});

export default router;
