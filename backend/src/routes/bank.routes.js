import { Router } from 'express';
import prisma from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { logAudit } from '../utils/auditLogger.js';
import { generateCode, roundMoney } from '../utils/financialMath.js';
import { computeBankAccountBalance } from '../services/ledgerService.js';
import { authenticate, authorizePermissions } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { groupScopeWhere } from '../utils/scopeFilters.js';
import {
  allocateInterestSchema,
  createBankAccountSchema,
  createBankChargeSchema,
  createBankTransactionSchema,
  createInterestCreditSchema,
} from '../validators/bank.validators.js';

const router = Router();
router.use(authenticate);

router.get('/accounts', authorizePermissions('banking:read'), async (req, res, next) => {
  try {
    const groupId = req.query.groupId ? Number(req.query.groupId) : null;
    const where = {
      group: groupScopeWhere(req.user),
      ...(groupId ? { groupId } : {}),
    };

    const accounts = await prisma.bankAccount.findMany({
      where,
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'desc' }],
      include: {
        group: { select: { id: true, groupCode: true, name: true } },
      },
    });

    const withBalances = await Promise.all(
      accounts.map(async (acc) => ({
        ...acc,
        computedBalance: await computeBankAccountBalance(acc.id),
      }))
    );

    return res.status(200).json(new ApiResponse(200, { items: withBalances }));
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/accounts',
  authorizePermissions('banking:write'),
  validate(createBankAccountSchema),
  async (req, res, next) => {
    try {
      const { groupId, bankName, branchName, accountNumber, ifscCode, accountType, isPrimary } =
        req.body;

      const group = await prisma.group.findFirst({
        where: { id: groupId, ...groupScopeWhere(req.user) },
      });
      if (!group) {
        return next(new ApiError(403, 'Group not found or outside your authorized scope'));
      }

      const existing = await prisma.bankAccount.findUnique({
        where: { groupId_accountNumber: { groupId, accountNumber } },
      });
      if (existing) {
        return next(new ApiError(409, 'This account number is already registered for the group'));
      }

      const account = await prisma.$transaction(async (tx) => {
        if (isPrimary) {
          await tx.bankAccount.updateMany({
            where: { groupId, isPrimary: true },
            data: { isPrimary: false },
          });
        }
        return tx.bankAccount.create({
          data: {
            groupId,
            bankName,
            branchName: branchName || null,
            accountNumber,
            ifscCode,
            accountType,
            isPrimary: Boolean(isPrimary),
          },
        });
      });

      await logAudit({
        userId: req.user.id,
        action: 'BANK_ACCOUNT_CREATED',
        entityType: 'BankAccount',
        entityId: account.id,
        newValues: { groupId, bankName, accountNumber, ifscCode },
        req,
      });

      return res.status(201).json(new ApiResponse(201, { account }, 'Bank account added'));
    } catch (err) {
      return next(err);
    }
  }
);

router.get('/transactions', authorizePermissions('banking:read'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const groupId = req.query.groupId ? Number(req.query.groupId) : null;
    const bankAccountId = req.query.bankAccountId ? Number(req.query.bankAccountId) : null;

    const where = {
      group: groupScopeWhere(req.user),
      ...(groupId ? { groupId } : {}),
      ...(bankAccountId ? { bankAccountId } : {}),
    };

    const [total, items] = await Promise.all([
      prisma.bankTransaction.count({ where }),
      prisma.bankTransaction.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ transactionDate: 'desc' }, { id: 'desc' }],
        include: {
          bankAccount: { select: { id: true, bankName: true, accountNumber: true } },
          group: { select: { id: true, groupCode: true, name: true } },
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
  '/transactions',
  authorizePermissions('banking:write'),
  validate(createBankTransactionSchema),
  async (req, res, next) => {
    try {
      const { bankAccountId, transactionType, amount, transactionDate, referenceNumber, description } =
        req.body;

      const account = await prisma.bankAccount.findFirst({
        where: { id: bankAccountId, group: groupScopeWhere(req.user) },
      });
      if (!account) {
        return next(new ApiError(404, 'Bank account not found or outside your authorized scope'));
      }

      const roundedAmount = roundMoney(amount);

      if (transactionType === 'WITHDRAWAL') {
        const currentBalance = await computeBankAccountBalance(bankAccountId);
        if (roundedAmount > currentBalance) {
          return next(
            new ApiError(
              400,
              `Withdrawal amount (${roundedAmount}) exceeds bank balance (${currentBalance})`
            )
          );
        }
      }

      const result = await prisma.$transaction(async (tx) => {
        const isDeposit = transactionType === 'DEPOSIT';

        const debitLedger = await tx.financialTransaction.create({
          data: {
            transactionCode: generateCode('TXN-BNK-D'),
            transactionDate: new Date(transactionDate),
            groupId: account.groupId,
            transactionType: isDeposit ? 'BANK_DEPOSIT' : 'BANK_WITHDRAWAL',
            accountCategory: isDeposit ? 'BANK_BALANCE' : 'CASH_BALANCE',
            entryType: 'DEBIT',
            amount: roundedAmount,
            paymentMethod: 'BANK_TRANSFER',
            referenceNumber: referenceNumber || null,
            description: description || `${transactionType} - ${account.bankName}`,
            bankAccountId: account.id,
            recordedById: req.user.id,
          },
        });

        await tx.financialTransaction.create({
          data: {
            transactionCode: generateCode('TXN-BNK-C'),
            transactionDate: new Date(transactionDate),
            groupId: account.groupId,
            transactionType: isDeposit ? 'BANK_DEPOSIT' : 'BANK_WITHDRAWAL',
            accountCategory: isDeposit ? 'CASH_BALANCE' : 'BANK_BALANCE',
            entryType: 'CREDIT',
            amount: roundedAmount,
            paymentMethod: 'BANK_TRANSFER',
            referenceNumber: referenceNumber || null,
            description: description || `${transactionType} - ${account.bankName}`,
            bankAccountId: account.id,
            recordedById: req.user.id,
          },
        });

        const bankTx = await tx.bankTransaction.create({
          data: {
            bankAccountId: account.id,
            groupId: account.groupId,
            transactionType,
            amount: roundedAmount,
            transactionDate: new Date(transactionDate),
            referenceNumber: referenceNumber || null,
            description: description || null,
            financialTransactionId: debitLedger.id,
            recordedById: req.user.id,
          },
        });

        return bankTx;
      });

      await logAudit({
        userId: req.user.id,
        action: `BANK_${transactionType}`,
        entityType: 'BankTransaction',
        entityId: result.id,
        newValues: { bankAccountId, transactionType, amount: roundedAmount, referenceNumber },
        req,
      });

      return res
        .status(201)
        .json(new ApiResponse(201, { transaction: result }, `Bank ${transactionType.toLowerCase()} recorded`));
    } catch (err) {
      return next(err);
    }
  }
);

router.patch(
  '/transactions/:id/reconcile',
  authorizePermissions('banking:write'),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(new ApiError(400, 'Invalid transaction ID'));
      }

      const existing = await prisma.bankTransaction.findFirst({
        where: { id, group: groupScopeWhere(req.user) },
      });
      if (!existing) {
        return next(new ApiError(404, 'Bank transaction not found or outside your authorized scope'));
      }

      const updated = await prisma.bankTransaction.update({
        where: { id },
        data: { isReconciled: true, reconciledAt: new Date() },
      });

      await logAudit({
        userId: req.user.id,
        action: 'BANK_TRANSACTION_RECONCILED',
        entityType: 'BankTransaction',
        entityId: id,
        req,
      });

      return res.status(200).json(new ApiResponse(200, { transaction: updated }, 'Transaction reconciled'));
    } catch (err) {
      return next(err);
    }
  }
);

// ==========================================
// BANK INTEREST CREDITS & ALLOCATIONS
// ==========================================

router.get('/interest', authorizePermissions('banking:read'), async (req, res, next) => {
  try {
    const groupId = req.query.groupId ? Number(req.query.groupId) : null;
    const where = {
      group: groupScopeWhere(req.user),
      ...(groupId ? { groupId } : {}),
    };

    const items = await prisma.bankInterestCredit.findMany({
      where,
      orderBy: [{ creditedDate: 'desc' }, { id: 'desc' }],
      include: {
        bankAccount: { select: { id: true, bankName: true, accountNumber: true } },
        group: { select: { id: true, groupCode: true, name: true } },
        _count: { select: { allocations: true } },
      },
    });

    return res.status(200).json(new ApiResponse(200, { items }));
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/interest',
  authorizePermissions('banking:write'),
  validate(createInterestCreditSchema),
  async (req, res, next) => {
    try {
      const {
        bankAccountId,
        periodStart,
        periodEnd,
        actualInterestCredited,
        isEstimated,
        creditedDate,
        referenceNumber,
        notes,
      } = req.body;

      const account = await prisma.bankAccount.findFirst({
        where: { id: bankAccountId, group: groupScopeWhere(req.user) },
      });
      if (!account) {
        return next(new ApiError(404, 'Bank account not found or outside your authorized scope'));
      }

      const amount = roundMoney(actualInterestCredited);

      const credit = await prisma.$transaction(async (tx) => {
        const record = await tx.bankInterestCredit.create({
          data: {
            bankAccountId: account.id,
            groupId: account.groupId,
            periodStart: new Date(periodStart),
            periodEnd: new Date(periodEnd),
            actualInterestCredited: amount,
            isEstimated: Boolean(isEstimated),
            creditedDate: new Date(creditedDate),
            referenceNumber: referenceNumber || null,
            notes: notes || null,
            recordedById: req.user.id,
          },
        });

        // Only actual bank-credited interest posts to bank balance & ledger
        if (!isEstimated) {
          const ledgerTx = await tx.financialTransaction.create({
            data: {
              transactionCode: generateCode('TXN-INT'),
              transactionDate: new Date(creditedDate),
              groupId: account.groupId,
              transactionType: 'BANK_INTEREST_CREDIT',
              accountCategory: 'BANK_BALANCE',
              entryType: 'DEBIT',
              amount,
              paymentMethod: 'BANK_TRANSFER',
              referenceNumber: referenceNumber || null,
              description: `Actual bank interest credited (${account.bankName})`,
              bankAccountId: account.id,
              recordedById: req.user.id,
            },
          });

          await tx.bankTransaction.create({
            data: {
              bankAccountId: account.id,
              groupId: account.groupId,
              transactionType: 'INTEREST_CREDIT',
              amount,
              transactionDate: new Date(creditedDate),
              referenceNumber: referenceNumber || null,
              description: 'Bank interest credited',
              financialTransactionId: ledgerTx.id,
              recordedById: req.user.id,
            },
          });
        }

        return record;
      });

      await logAudit({
        userId: req.user.id,
        action: isEstimated ? 'ESTIMATED_INTEREST_RECORDED' : 'ACTUAL_INTEREST_RECORDED',
        entityType: 'BankInterestCredit',
        entityId: credit.id,
        newValues: { bankAccountId, amount, isEstimated },
        req,
      });

      return res.status(201).json(
        new ApiResponse(
          201,
          { interestCredit: credit },
          isEstimated ? 'Estimated interest recorded (not posted to ledger)' : 'Actual bank interest recorded'
        )
      );
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/interest/:id/allocate',
  authorizePermissions('banking:write'),
  validate(allocateInterestSchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(new ApiError(400, 'Invalid interest credit ID'));
      }

      const credit = await prisma.bankInterestCredit.findFirst({
        where: { id, group: groupScopeWhere(req.user) },
        include: { allocations: { select: { id: true } } },
      });
      if (!credit) {
        return next(new ApiError(404, 'Interest credit not found or outside your authorized scope'));
      }
      if (credit.isEstimated) {
        return next(new ApiError(400, 'Cannot allocate estimated interest. Record actual bank credit first.'));
      }
      if (credit.allocations.length > 0) {
        return next(new ApiError(409, 'This interest credit has already been allocated'));
      }

      const memberships = await prisma.groupMembership.findMany({
        where: { groupId: credit.groupId, status: 'ACTIVE' },
        select: { memberId: true },
        orderBy: { memberId: 'asc' },
      });
      if (memberships.length === 0) {
        return next(new ApiError(400, 'No active members in group to allocate interest'));
      }

      const totalInterest = roundMoney(Number(credit.actualInterestCredited));
      const { allocationMethod } = req.body;
      let shares = [];

      if (allocationMethod === 'PROPORTIONAL_SAVINGS') {
        const savingsByMember = await prisma.savingsPayment.groupBy({
          by: ['memberId'],
          where: { groupId: credit.groupId },
          _sum: { amount: true },
        });
        const map = new Map(savingsByMember.map((s) => [s.memberId, Number(s._sum.amount || 0)]));
        const totalSavings = memberships.reduce((acc, m) => acc + (map.get(m.memberId) || 0), 0);

        if (totalSavings > 0) {
          let running = 0;
          shares = memberships.map((m, idx) => {
            if (idx === memberships.length - 1) {
              return { memberId: m.memberId, amount: roundMoney(totalInterest - running) };
            }
            const amt = roundMoney((totalInterest * (map.get(m.memberId) || 0)) / totalSavings);
            running = roundMoney(running + amt);
            return { memberId: m.memberId, amount: amt };
          });
        }
      }

      if (shares.length === 0) {
        const base = roundMoney(totalInterest / memberships.length);
        let running = 0;
        shares = memberships.map((m, idx) => {
          if (idx === memberships.length - 1) {
            return { memberId: m.memberId, amount: roundMoney(totalInterest - running) };
          }
          running = roundMoney(running + base);
          return { memberId: m.memberId, amount: base };
        });
      }

      await prisma.interestAllocation.createMany({
        data: shares.map((s) => ({
          bankInterestCreditId: credit.id,
          memberId: s.memberId,
          amountAllocated: s.amount,
          allocationMethod,
        })),
      });

      await logAudit({
        userId: req.user.id,
        action: 'INTEREST_ALLOCATED',
        entityType: 'BankInterestCredit',
        entityId: credit.id,
        newValues: { allocationMethod, memberCount: shares.length, totalInterest },
        req,
      });

      return res
        .status(201)
        .json(new ApiResponse(201, { allocatedCount: shares.length }, 'Interest allocated to members'));
    } catch (err) {
      return next(err);
    }
  }
);

// ==========================================
// BANK CHARGES & EXPENSES
// ==========================================

router.get('/charges', authorizePermissions('banking:read'), async (req, res, next) => {
  try {
    const groupId = req.query.groupId ? Number(req.query.groupId) : null;
    const category = req.query.category ? req.query.category.toString() : null;
    const where = {
      group: groupScopeWhere(req.user),
      ...(groupId ? { groupId } : {}),
      ...(category ? { category } : {}),
    };

    const items = await prisma.expense.findMany({
      where,
      orderBy: [{ expenseDate: 'desc' }, { id: 'desc' }],
      include: {
        bankAccount: { select: { id: true, bankName: true, accountNumber: true } },
        group: { select: { id: true, groupCode: true, name: true } },
      },
    });

    return res.status(200).json(new ApiResponse(200, { items }));
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/charges',
  authorizePermissions('banking:write'),
  validate(createBankChargeSchema),
  async (req, res, next) => {
    try {
      const { groupId, bankAccountId, category, amount, expenseDate, description, referenceNumber } =
        req.body;

      const group = await prisma.group.findFirst({
        where: { id: groupId, ...groupScopeWhere(req.user) },
      });
      if (!group) {
        return next(new ApiError(403, 'Group not found or outside your authorized scope'));
      }

      if (bankAccountId) {
        const account = await prisma.bankAccount.findFirst({
          where: { id: bankAccountId, groupId },
        });
        if (!account) {
          return next(new ApiError(404, 'Bank account not found for this group'));
        }
      }

      const roundedAmount = roundMoney(amount);

      const expense = await prisma.$transaction(async (tx) => {
        const assetCategory = bankAccountId ? 'BANK_BALANCE' : 'CASH_BALANCE';

        const debitLedger = await tx.financialTransaction.create({
          data: {
            transactionCode: generateCode('TXN-EXP-D'),
            transactionDate: new Date(expenseDate),
            groupId,
            transactionType: 'BANK_CHARGE',
            accountCategory: 'BANK_EXPENSES',
            entryType: 'DEBIT',
            amount: roundedAmount,
            paymentMethod: bankAccountId ? 'BANK_TRANSFER' : 'CASH',
            referenceNumber: referenceNumber || null,
            description: description || `${category}`,
            bankAccountId: bankAccountId || null,
            recordedById: req.user.id,
          },
        });

        await tx.financialTransaction.create({
          data: {
            transactionCode: generateCode('TXN-EXP-C'),
            transactionDate: new Date(expenseDate),
            groupId,
            transactionType: 'BANK_CHARGE',
            accountCategory: assetCategory,
            entryType: 'CREDIT',
            amount: roundedAmount,
            paymentMethod: bankAccountId ? 'BANK_TRANSFER' : 'CASH',
            referenceNumber: referenceNumber || null,
            description: description || `${category}`,
            bankAccountId: bankAccountId || null,
            recordedById: req.user.id,
          },
        });

        if (bankAccountId) {
          await tx.bankTransaction.create({
            data: {
              bankAccountId,
              groupId,
              transactionType: 'CHARGE',
              amount: roundedAmount,
              transactionDate: new Date(expenseDate),
              referenceNumber: referenceNumber || null,
              description: description || category,
              financialTransactionId: debitLedger.id,
              recordedById: req.user.id,
            },
          });
        }

        return tx.expense.create({
          data: {
            groupId,
            bankAccountId: bankAccountId || null,
            category,
            amount: roundedAmount,
            expenseDate: new Date(expenseDate),
            description: description || null,
            referenceNumber: referenceNumber || null,
            financialTransactionId: debitLedger.id,
            recordedById: req.user.id,
          },
        });
      });

      await logAudit({
        userId: req.user.id,
        action: 'BANK_CHARGE_RECORDED',
        entityType: 'Expense',
        entityId: expense.id,
        newValues: { groupId, bankAccountId, category, amount: roundedAmount },
        req,
      });

      return res.status(201).json(new ApiResponse(201, { expense }, 'Bank charge recorded'));
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
