import { Router } from 'express';
import prisma from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { logAudit } from '../utils/auditLogger.js';
import { generateCode, roundMoney } from '../utils/financialMath.js';
import { checkLoanEligibility, generateRepaymentSchedule } from '../services/loanScheduleService.js';
import { authenticate, authorizePermissions } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { groupScopeWhere } from '../utils/scopeFilters.js';
import {
  createLoanApplicationSchema,
  decideLoanApplicationSchema,
  disburseLoanSchema,
  recordLoanRepaymentSchema,
} from '../validators/loan.validators.js';

const router = Router();
router.use(authenticate);

function loanScopeWhere(user) {
  if (user.roleCode === 'MEMBER') {
    return user.memberId ? { memberId: user.memberId } : { id: -1 };
  }
  return { group: groupScopeWhere(user) };
}

router.get('/eligibility', authorizePermissions('loans:apply'), async (req, res, next) => {
  try {
    const groupId = Number(req.query.groupId);
    const memberId = Number(req.query.memberId);
    const requestedAmount = Number(req.query.requestedAmount || 0);
    const interestMethod = req.query.interestMethod ? String(req.query.interestMethod) : null;

    if (!groupId || !memberId) {
      return next(new ApiError(400, 'groupId and memberId are required'));
    }

    const group = await prisma.group.findFirst({
      where: { id: groupId, ...groupScopeWhere(req.user) },
    });
    if (!group) {
      return next(new ApiError(403, 'Group not found or outside your authorized scope'));
    }

    const result = await checkLoanEligibility({
      groupId,
      memberId,
      requestedAmount,
      interestMethod,
    });

    return res.status(200).json(new ApiResponse(200, result));
  } catch (err) {
    return next(err);
  }
});

router.get('/applications', authorizePermissions('loans:apply'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const status = req.query.status ? String(req.query.status) : null;
    const groupId = req.query.groupId ? Number(req.query.groupId) : null;

    const where = {
      ...loanScopeWhere(req.user),
      ...(status ? { status } : {}),
      ...(groupId ? { groupId } : {}),
    };

    const [total, items] = await Promise.all([
      prisma.loanApplication.count({ where }),
      prisma.loanApplication.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { appliedAt: 'desc' },
        include: {
          member: { select: { id: true, memberCode: true, fullName: true } },
          group: { select: { id: true, groupCode: true, name: true } },
          approvals: {
            orderBy: { decidedAt: 'desc' },
            take: 1,
            include: { approvedBy: { select: { id: true, fullName: true } } },
          },
          loan: { select: { id: true, loanNumber: true, status: true } },
        },
      }),
    ]);

    return res.status(200).json(
      new ApiResponse(200, {
        items,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      })
    );
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/applications',
  authorizePermissions('loans:apply'),
  validate(createLoanApplicationSchema),
  async (req, res, next) => {
    try {
      const {
        groupId,
        memberId,
        purpose,
        purposeDetails,
        requestedAmount,
        requestedTenureMonths,
        interestMethod,
      } = req.body;

      if (req.user.roleCode === 'MEMBER' && req.user.memberId !== memberId) {
        return next(new ApiError(403, 'Members can only apply for their own loans'));
      }

      const group = await prisma.group.findFirst({
        where: { id: groupId, ...groupScopeWhere(req.user) },
      });
      if (!group) {
        return next(new ApiError(403, 'Group not found or outside your authorized scope'));
      }

      const eligibility = await checkLoanEligibility({
        groupId,
        memberId,
        requestedAmount,
        interestMethod,
      });

      const application = await prisma.loanApplication.create({
        data: {
          applicationNumber: generateCode('APP'),
          groupId,
          memberId,
          purpose,
          purposeDetails: purposeDetails || null,
          requestedAmount: roundMoney(requestedAmount),
          requestedTenureMonths,
          interestMethod,
          eligibilityPassed: eligibility.eligible,
          eligibilityNotes: eligibility.reasons.length > 0 ? eligibility.reasons.join(' ') : 'Eligible',
          status: 'SUBMITTED',
        },
      });

      await logAudit({
        userId: req.user.id,
        action: 'LOAN_APPLICATION_SUBMITTED',
        entityType: 'LoanApplication',
        entityId: application.id,
        newValues: { groupId, memberId, requestedAmount, eligibilityPassed: eligibility.eligible },
        req,
      });

      return res
        .status(201)
        .json(new ApiResponse(201, { application, eligibility }, 'Loan application submitted'));
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/applications/:id/decide',
  authorizePermissions('loans:approve'),
  validate(decideLoanApplicationSchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(new ApiError(400, 'Invalid application ID'));
      }

      const appRecord = await prisma.loanApplication.findFirst({
        where: { id, ...loanScopeWhere(req.user) },
      });
      if (!appRecord) {
        return next(new ApiError(404, 'Loan application not found or outside your authorized scope'));
      }
      if (!['SUBMITTED', 'UNDER_REVIEW'].includes(appRecord.status)) {
        return next(new ApiError(400, `Cannot decide application in status ${appRecord.status}`));
      }

      const { decision, approvedAmount, interestRate, tenureMonths, interestMethod, remarks } = req.body;

      if (decision === 'APPROVED') {
        if (interestRate === undefined || interestRate === null) {
          return next(new ApiError(400, 'interestRate is required when approving a loan'));
        }
      }

      const result = await prisma.$transaction(async (tx) => {
        const approval = await tx.loanApproval.create({
          data: {
            loanApplicationId: appRecord.id,
            approvedById: req.user.id,
            decision,
            approvedAmount:
              decision === 'APPROVED'
                ? roundMoney(approvedAmount ?? Number(appRecord.requestedAmount))
                : null,
            interestRate: decision === 'APPROVED' ? interestRate : null,
            tenureMonths:
              decision === 'APPROVED' ? tenureMonths ?? appRecord.requestedTenureMonths : null,
            interestMethod:
              decision === 'APPROVED' ? interestMethod ?? appRecord.interestMethod : null,
            remarks: remarks || null,
          },
        });

        const updatedApp = await tx.loanApplication.update({
          where: { id: appRecord.id },
          data: { status: decision === 'APPROVED' ? 'APPROVED' : 'REJECTED' },
        });

        return { approval, application: updatedApp };
      });

      await logAudit({
        userId: req.user.id,
        action: `LOAN_APPLICATION_${decision}`,
        entityType: 'LoanApplication',
        entityId: appRecord.id,
        newValues: { decision, approvedAmount, interestRate, remarks },
        req,
      });

      return res
        .status(200)
        .json(new ApiResponse(200, result, `Loan application ${decision.toLowerCase()}`));
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/applications/:id/disburse',
  authorizePermissions('loans:disburse'),
  validate(disburseLoanSchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(new ApiError(400, 'Invalid application ID'));
      }

      const appRecord = await prisma.loanApplication.findFirst({
        where: { id, ...loanScopeWhere(req.user) },
        include: {
          approvals: { where: { decision: 'APPROVED' }, orderBy: { decidedAt: 'desc' }, take: 1 },
          loan: { select: { id: true } },
        },
      });

      if (!appRecord) {
        return next(new ApiError(404, 'Loan application not found or outside your authorized scope'));
      }
      if (appRecord.status !== 'APPROVED' || appRecord.loan) {
        return next(new ApiError(400, 'Only approved, undisbursed applications can be disbursed'));
      }

      const approval = appRecord.approvals[0];
      if (!approval) {
        return next(new ApiError(400, 'Approved loan terms not found'));
      }

      const { disbursementDate, disbursementMethod, customSchedule } = req.body;
      const principalAmount = roundMoney(Number(approval.approvedAmount));
      const interestRate = Number(approval.interestRate);
      const tenureMonths = Number(approval.tenureMonths);
      const interestMethod = approval.interestMethod;

      const scheduleRows = generateRepaymentSchedule({
        principalAmount,
        annualInterestRate: interestRate,
        tenureMonths,
        interestMethod,
        disbursementDate,
        customSchedule,
      });

      const createdLoan = await prisma.$transaction(async (tx) => {
        const loan = await tx.loan.create({
          data: {
            loanNumber: generateCode('LN'),
            loanApplicationId: appRecord.id,
            groupId: appRecord.groupId,
            memberId: appRecord.memberId,
            principalAmount,
            interestRate,
            interestMethod,
            tenureMonths,
            disbursementDate: new Date(disbursementDate),
            disbursementMethod,
            status: 'ACTIVE',
          },
        });

        await tx.loanRepaymentSchedule.createMany({
          data: scheduleRows.map((row) => ({
            loanId: loan.id,
            ...row,
            status: 'PENDING',
          })),
        });

        await tx.loanApplication.update({
          where: { id: appRecord.id },
          data: { status: 'DISBURSED' },
        });

        const assetCategory = disbursementMethod === 'CASH' ? 'CASH_BALANCE' : 'BANK_BALANCE';
        await tx.financialTransaction.createMany({
          data: [
            {
              transactionCode: generateCode('TXN-LN-D'),
              transactionDate: new Date(disbursementDate),
              groupId: appRecord.groupId,
              memberId: appRecord.memberId,
              transactionType: 'LOAN_DISBURSEMENT',
              accountCategory: 'OUTSTANDING_LOAN_PRINCIPAL',
              entryType: 'DEBIT',
              amount: principalAmount,
              paymentMethod: disbursementMethod,
              referenceNumber: loan.loanNumber,
              description: `Loan disbursed (${loan.loanNumber})`,
              loanId: loan.id,
              recordedById: req.user.id,
            },
            {
              transactionCode: generateCode('TXN-LN-C'),
              transactionDate: new Date(disbursementDate),
              groupId: appRecord.groupId,
              memberId: appRecord.memberId,
              transactionType: 'LOAN_DISBURSEMENT',
              accountCategory: assetCategory,
              entryType: 'CREDIT',
              amount: principalAmount,
              paymentMethod: disbursementMethod,
              referenceNumber: loan.loanNumber,
              description: `Loan disbursed (${loan.loanNumber})`,
              loanId: loan.id,
              recordedById: req.user.id,
            },
          ],
        });

        return loan;
      });

      await logAudit({
        userId: req.user.id,
        action: 'LOAN_DISBURSED',
        entityType: 'Loan',
        entityId: createdLoan.id,
        newValues: { loanNumber: createdLoan.loanNumber, principalAmount, disbursementMethod },
        req,
      });

      return res
        .status(201)
        .json(new ApiResponse(201, { loan: createdLoan, installments: scheduleRows.length }, 'Loan disbursed'));
    } catch (err) {
      return next(err);
    }
  }
);

// ==========================================
// ACTIVE LOANS, SCHEDULES, OVERDUE & REPAYMENTS
// ==========================================

router.get('/', authorizePermissions('loans:apply'), async (req, res, next) => {
  try {
    const groupId = req.query.groupId ? Number(req.query.groupId) : null;
    const status = req.query.status ? String(req.query.status) : null;

    const where = {
      ...loanScopeWhere(req.user),
      ...(groupId ? { groupId } : {}),
      ...(status ? { status } : {}),
    };

    const loans = await prisma.loan.findMany({
      where,
      orderBy: { disbursementDate: 'desc' },
      include: {
        member: { select: { id: true, memberCode: true, fullName: true } },
        group: { select: { id: true, groupCode: true, name: true } },
        schedules: {
          select: {
            principalDue: true,
            interestDue: true,
            principalPaid: true,
            interestPaid: true,
            status: true,
            dueDate: true,
          },
        },
      },
    });

    const today = new Date();
    const enriched = loans.map((l) => {
      let remainingPrincipal = 0;
      let remainingInterest = 0;
      let overdueCount = 0;

      for (const s of l.schedules) {
        remainingPrincipal += Math.max(0, Number(s.principalDue) - Number(s.principalPaid));
        remainingInterest += Math.max(0, Number(s.interestDue) - Number(s.interestPaid));
        if (s.status !== 'PAID' && new Date(s.dueDate) < today) {
          overdueCount += 1;
        }
      }

      const { schedules: _s, ...rest } = l;
      return {
        ...rest,
        remainingPrincipal: roundMoney(remainingPrincipal),
        remainingInterest: roundMoney(remainingInterest),
        overdueCount,
      };
    });

    return res.status(200).json(new ApiResponse(200, { items: enriched }));
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', authorizePermissions('loans:apply'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return next(new ApiError(400, 'Invalid loan ID'));
    }

    const loan = await prisma.loan.findFirst({
      where: { id, ...loanScopeWhere(req.user) },
      include: {
        member: { select: { id: true, memberCode: true, fullName: true, contactNumber: true } },
        group: { select: { id: true, groupCode: true, name: true } },
        schedules: { orderBy: { installmentNumber: 'asc' } },
        repayments: {
          orderBy: { paymentDate: 'desc' },
          include: { receipt: { select: { receiptNumber: true } } },
        },
      },
    });

    if (!loan) {
      return next(new ApiError(404, 'Loan not found or outside your authorized scope'));
    }

    return res.status(200).json(new ApiResponse(200, { loan }));
  } catch (err) {
    return next(err);
  }
});

router.post('/overdue/mark', authorizePermissions('loans:repay'), async (req, res, next) => {
  try {
    const today = new Date();
    const result = await prisma.loanRepaymentSchedule.updateMany({
      where: {
        loan: loanScopeWhere(req.user),
        status: { in: ['PENDING', 'PARTIAL'] },
        dueDate: { lt: today },
      },
      data: { status: 'OVERDUE' },
    });

    return res
      .status(200)
      .json(new ApiResponse(200, { updatedCount: result.count }, `Marked ${result.count} overdue installments`));
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/:id/repayments',
  authorizePermissions('loans:repay'),
  validate(recordLoanRepaymentSchema),
  async (req, res, next) => {
    try {
      const loanId = Number(req.params.id);
      if (!Number.isInteger(loanId) || loanId <= 0) {
        return next(new ApiError(400, 'Invalid loan ID'));
      }

      const {
        scheduleId,
        totalAmountPaid,
        principalComponent,
        interestComponent,
        penaltyComponent,
        paymentDate,
        paymentMethod,
        referenceNumber,
        idempotencyKey,
        notes,
      } = req.body;

      const sumComponents = roundMoney(
        Number(principalComponent) + Number(interestComponent) + Number(penaltyComponent)
      );
      if (sumComponents !== roundMoney(totalAmountPaid)) {
        return next(
          new ApiError(
            400,
            `Component sum (${sumComponents}) must equal totalAmountPaid (${totalAmountPaid})`
          )
        );
      }

      if (idempotencyKey) {
        const dup = await prisma.loanRepayment.findUnique({ where: { idempotencyKey } });
        if (dup) {
          return next(new ApiError(409, 'Duplicate repayment detected (idempotencyKey already used)'));
        }
      }

      const loan = await prisma.loan.findFirst({
        where: { id: loanId, ...loanScopeWhere(req.user) },
        include: { schedules: { orderBy: { installmentNumber: 'asc' } } },
      });

      if (!loan) {
        return next(new ApiError(404, 'Loan not found or outside your authorized scope'));
      }
      if (loan.status === 'CLOSED') {
        return next(new ApiError(400, 'This loan is already closed'));
      }

      let targetSchedule = null;
      if (scheduleId) {
        targetSchedule = loan.schedules.find((s) => s.id === scheduleId);
        if (!targetSchedule) {
          return next(new ApiError(404, 'Schedule installment not found for this loan'));
        }
      } else {
        targetSchedule = loan.schedules.find((s) => s.status !== 'PAID') || null;
      }

      const totalRemPrincipal = roundMoney(
        loan.schedules.reduce(
          (acc, s) => acc + Math.max(0, Number(s.principalDue) - Number(s.principalPaid)),
          0
        )
      );
      const totalRemInterest = roundMoney(
        loan.schedules.reduce(
          (acc, s) => acc + Math.max(0, Number(s.interestDue) - Number(s.interestPaid)),
          0
        )
      );

      if (roundMoney(principalComponent) > totalRemPrincipal) {
        return next(
          new ApiError(
            400,
            `Principal component (${principalComponent}) exceeds remaining loan principal (${totalRemPrincipal})`
          )
        );
      }
      if (roundMoney(interestComponent) > totalRemInterest) {
        return next(
          new ApiError(
            400,
            `Interest component (${interestComponent}) exceeds remaining scheduled interest (${totalRemInterest})`
          )
        );
      }

      const result = await prisma.$transaction(async (tx) => {
        const receipt = await tx.receipt.create({
          data: {
            receiptNumber: generateCode('RCP-LN'),
            groupId: loan.groupId,
            memberId: loan.memberId,
            receiptType: 'LOAN_REPAYMENT',
            amount: roundMoney(totalAmountPaid),
            issuedById: req.user.id,
          },
        });

        const repayment = await tx.loanRepayment.create({
          data: {
            loanId: loan.id,
            scheduleId: targetSchedule ? targetSchedule.id : null,
            groupId: loan.groupId,
            memberId: loan.memberId,
            totalAmountPaid: roundMoney(totalAmountPaid),
            principalComponent: roundMoney(principalComponent),
            interestComponent: roundMoney(interestComponent),
            penaltyComponent: roundMoney(penaltyComponent),
            paymentDate: new Date(paymentDate),
            paymentMethod,
            referenceNumber: referenceNumber || null,
            idempotencyKey: idempotencyKey || null,
            receiptId: receipt.id,
            recordedById: req.user.id,
            notes: notes || null,
          },
        });

        if (targetSchedule) {
          const newP = roundMoney(Number(targetSchedule.principalPaid) + Number(principalComponent));
          const newI = roundMoney(Number(targetSchedule.interestPaid) + Number(interestComponent));
          const newPen = roundMoney(Number(targetSchedule.penaltyPaid) + Number(penaltyComponent));
          const isPaid =
            newP >= roundMoney(Number(targetSchedule.principalDue)) &&
            newI >= roundMoney(Number(targetSchedule.interestDue));

          await tx.loanRepaymentSchedule.update({
            where: { id: targetSchedule.id },
            data: {
              principalPaid: newP,
              interestPaid: newI,
              penaltyPaid: newPen,
              status: isPaid ? 'PAID' : 'PARTIAL',
            },
          });
        }

        const newRemPrincipal = roundMoney(totalRemPrincipal - Number(principalComponent));
        const newRemInterest = roundMoney(totalRemInterest - Number(interestComponent));
        if (newRemPrincipal <= 0 && newRemInterest <= 0) {
          await tx.loan.update({
            where: { id: loan.id },
            data: { status: 'CLOSED', closedAt: new Date() },
          });
        }

        const assetCategory = paymentMethod === 'CASH' ? 'CASH_BALANCE' : 'BANK_BALANCE';
        const ledgerEntries = [
          {
            transactionCode: generateCode('TXN-REP-D'),
            transactionDate: new Date(paymentDate),
            groupId: loan.groupId,
            memberId: loan.memberId,
            transactionType: 'LOAN_REPAYMENT',
            accountCategory: assetCategory,
            entryType: 'DEBIT',
            amount: roundMoney(totalAmountPaid),
            paymentMethod,
            referenceNumber: referenceNumber || receipt.receiptNumber,
            description: `Loan repayment (${loan.loanNumber})`,
            loanId: loan.id,
            recordedById: req.user.id,
          },
        ];

        if (Number(principalComponent) > 0) {
          ledgerEntries.push({
            transactionCode: generateCode('TXN-REP-P'),
            transactionDate: new Date(paymentDate),
            groupId: loan.groupId,
            memberId: loan.memberId,
            transactionType: 'LOAN_REPAYMENT_PRINCIPAL',
            accountCategory: 'OUTSTANDING_LOAN_PRINCIPAL',
            entryType: 'CREDIT',
            amount: roundMoney(principalComponent),
            paymentMethod,
            referenceNumber: referenceNumber || receipt.receiptNumber,
            description: `Principal repayment (${loan.loanNumber})`,
            loanId: loan.id,
            recordedById: req.user.id,
          });
        }

        if (Number(interestComponent) > 0) {
          ledgerEntries.push({
            transactionCode: generateCode('TXN-REP-I'),
            transactionDate: new Date(paymentDate),
            groupId: loan.groupId,
            memberId: loan.memberId,
            transactionType: 'LOAN_REPAYMENT_INTEREST',
            accountCategory: 'INTEREST_RECEIVABLE',
            entryType: 'CREDIT',
            amount: roundMoney(interestComponent),
            paymentMethod,
            referenceNumber: referenceNumber || receipt.receiptNumber,
            description: `Interest repayment (${loan.loanNumber})`,
            loanId: loan.id,
            recordedById: req.user.id,
          });
        }

        if (Number(penaltyComponent) > 0) {
          ledgerEntries.push({
            transactionCode: generateCode('TXN-REP-PEN'),
            transactionDate: new Date(paymentDate),
            groupId: loan.groupId,
            memberId: loan.memberId,
            transactionType: 'LOAN_REPAYMENT_PENALTY',
            accountCategory: 'PENALTY_RECEIVABLE',
            entryType: 'CREDIT',
            amount: roundMoney(penaltyComponent),
            paymentMethod,
            referenceNumber: referenceNumber || receipt.receiptNumber,
            description: `Penalty repayment (${loan.loanNumber})`,
            loanId: loan.id,
            recordedById: req.user.id,
          });
        }

        await tx.financialTransaction.createMany({ data: ledgerEntries });

        return { repayment, receipt };
      });

      await logAudit({
        userId: req.user.id,
        action: 'LOAN_REPAYMENT_RECORDED',
        entityType: 'LoanRepayment',
        entityId: result.repayment.id,
        newValues: {
          loanId,
          totalAmountPaid,
          principalComponent,
          interestComponent,
          penaltyComponent,
          receiptNumber: result.receipt.receiptNumber,
        },
        req,
      });

      return res.status(201).json(new ApiResponse(201, result, 'Loan repayment recorded'));
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
