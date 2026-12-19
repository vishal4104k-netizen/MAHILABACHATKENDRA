import { Router } from 'express';
import prisma from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { logAudit } from '../utils/auditLogger.js';
import { generateCode } from '../utils/financialMath.js';
import { computeLedgerBalances } from '../services/ledgerService.js';
import { authenticate, authorizePermissions } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { groupScopeWhere } from '../utils/scopeFilters.js';
import { reverseTransactionSchema } from '../validators/bank.validators.js';

const router = Router();
router.use(authenticate);

function ledgerScopeWhere(user) {
  if (user.roleCode === 'MEMBER') {
    return user.memberId ? { memberId: user.memberId } : { id: -1 };
  }
  return { group: groupScopeWhere(user) };
}

router.get('/balances', authorizePermissions('ledger:read'), async (req, res, next) => {
  try {
    const groupId = req.query.groupId ? Number(req.query.groupId) : null;
    const where = {
      ...ledgerScopeWhere(req.user),
      ...(groupId ? { groupId } : {}),
    };

    const balances = await computeLedgerBalances(where);
    return res.status(200).json(new ApiResponse(200, { balances }));
  } catch (err) {
    return next(err);
  }
});

router.get('/transactions', authorizePermissions('ledger:read'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const groupId = req.query.groupId ? Number(req.query.groupId) : null;
    const accountCategory = req.query.accountCategory ? req.query.accountCategory.toString() : null;

    const where = {
      ...ledgerScopeWhere(req.user),
      ...(groupId ? { groupId } : {}),
      ...(accountCategory ? { accountCategory } : {}),
    };

    const [total, items] = await Promise.all([
      prisma.financialTransaction.count({ where }),
      prisma.financialTransaction.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ transactionDate: 'desc' }, { id: 'desc' }],
        include: {
          group: { select: { id: true, groupCode: true, name: true } },
          member: { select: { id: true, memberCode: true, fullName: true } },
          recordedBy: { select: { id: true, fullName: true } },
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
  '/transactions/:id/reverse',
  authorizePermissions('ledger:reverse'),
  validate(reverseTransactionSchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(new ApiError(400, 'Invalid transaction ID'));
      }

      const original = await prisma.financialTransaction.findFirst({
        where: { id, ...ledgerScopeWhere(req.user) },
        include: { reversals: { select: { id: true } } },
      });

      if (!original) {
        return next(new ApiError(404, 'Transaction not found or outside your authorized scope'));
      }
      if (original.isReversal) {
        return next(new ApiError(400, 'Cannot reverse a reversal transaction'));
      }
      if (original.reversals.length > 0) {
        return next(new ApiError(409, 'This transaction has already been reversed'));
      }

      const reversal = await prisma.financialTransaction.create({
        data: {
          transactionCode: generateCode('TXN-REV'),
          transactionDate: new Date(),
          groupId: original.groupId,
          memberId: original.memberId,
          transactionType: `${original.transactionType}_REVERSAL`,
          accountCategory: original.accountCategory,
          entryType: original.entryType === 'DEBIT' ? 'CREDIT' : 'DEBIT',
          amount: original.amount,
          paymentMethod: original.paymentMethod,
          referenceNumber: original.transactionCode,
          description: `Reversal of ${original.transactionCode}: ${req.body.reason}`,
          bankAccountId: original.bankAccountId,
          loanId: original.loanId,
          isReversal: true,
          reversedTransactionId: original.id,
          recordedById: req.user.id,
        },
      });

      await logAudit({
        userId: req.user.id,
        action: 'LEDGER_TRANSACTION_REVERSED',
        entityType: 'FinancialTransaction',
        entityId: reversal.id,
        newValues: { reversedTransactionId: original.id, reason: req.body.reason },
        req,
      });

      return res.status(201).json(new ApiResponse(201, { reversal }, 'Transaction reversed'));
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
