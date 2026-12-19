import { Router } from 'express';
import prisma from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { logAudit } from '../utils/auditLogger.js';
import { generateCode, roundMoney } from '../utils/financialMath.js';
import { authenticate, authorizePermissions } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { groupScopeWhere } from '../utils/scopeFilters.js';
import {
  generateDuesSchema,
  recordSavingsPaymentSchema,
} from '../validators/savings.validators.js';

const router = Router();
router.use(authenticate);

function savingsScopeWhere(user) {
  if (user.roleCode === 'MEMBER') {
    return user.memberId ? { memberId: user.memberId } : { id: -1 };
  }
  return { group: groupScopeWhere(user) };
}

router.get('/dues', authorizePermissions('savings:read'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const groupId = req.query.groupId ? Number(req.query.groupId) : null;
    const dueMonth = req.query.dueMonth ? Number(req.query.dueMonth) : null;
    const dueYear = req.query.dueYear ? Number(req.query.dueYear) : null;
    const status = req.query.status ? req.query.status.toString() : null;

    const where = {
      ...savingsScopeWhere(req.user),
      ...(groupId ? { groupId } : {}),
      ...(dueMonth ? { dueMonth } : {}),
      ...(dueYear ? { dueYear } : {}),
      ...(status ? { status } : {}),
    };

    const [total, items] = await Promise.all([
      prisma.savingsDue.count({ where }),
      prisma.savingsDue.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ dueYear: 'desc' }, { dueMonth: 'desc' }, { id: 'asc' }],
        include: {
          member: { select: { id: true, memberCode: true, fullName: true, contactNumber: true } },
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
  '/dues/generate',
  authorizePermissions('savings:write'),
  validate(generateDuesSchema),
  async (req, res, next) => {
    try {
      const { groupId, dueMonth, dueYear } = req.body;

      const group = await prisma.group.findFirst({
        where: { id: groupId, ...groupScopeWhere(req.user) },
        include: {
          policies: { where: { isActive: true }, take: 1 },
          memberships: { where: { status: 'ACTIVE' }, select: { memberId: true } },
        },
      });

      if (!group) {
        return next(new ApiError(404, 'Group not found or outside your authorized scope'));
      }

      const policy = group.policies[0];
      if (!policy) {
        return next(new ApiError(400, 'Group does not have an active savings policy'));
      }

      if (group.memberships.length === 0) {
        return next(new ApiError(400, 'Group has no active members'));
      }

      const dueDate = new Date(Date.UTC(dueYear, dueMonth - 1, policy.monthlyDueDay));
      const existingDues = await prisma.savingsDue.findMany({
        where: { groupId, dueMonth, dueYear },
        select: { memberId: true },
      });
      const existingMemberIds = new Set(existingDues.map((d) => d.memberId));

      const toCreate = group.memberships
        .filter((m) => !existingMemberIds.has(m.memberId))
        .map((m) => ({
          groupId,
          memberId: m.memberId,
          dueMonth,
          dueYear,
          amountDue: policy.monthlySavingsAmount,
          amountPaid: 0,
          dueDate,
          status: 'PENDING',
        }));

      if (toCreate.length > 0) {
        await prisma.savingsDue.createMany({ data: toCreate });
      }

      await logAudit({
        userId: req.user.id,
        action: 'SAVINGS_DUES_GENERATED',
        entityType: 'SavingsDue',
        entityId: `${groupId}-${dueYear}-${dueMonth}`,
        newValues: { groupId, dueMonth, dueYear, createdCount: toCreate.length },
        req,
      });

      return res.status(201).json(
        new ApiResponse(
          201,
          { createdCount: toCreate.length, skippedCount: existingMemberIds.size },
          `Generated ${toCreate.length} monthly dues`
        )
      );
    } catch (err) {
      return next(err);
    }
  }
);

router.get('/payments', authorizePermissions('savings:read'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const groupId = req.query.groupId ? Number(req.query.groupId) : null;

    const where = {
      ...savingsScopeWhere(req.user),
      ...(groupId ? { groupId } : {}),
    };

    const [total, items] = await Promise.all([
      prisma.savingsPayment.count({ where }),
      prisma.savingsPayment.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { paymentDate: 'desc' },
        include: {
          member: { select: { id: true, memberCode: true, fullName: true } },
          group: { select: { id: true, groupCode: true, name: true } },
          receipt: { select: { id: true, receiptNumber: true, issuedAt: true } },
          savingsDue: { select: { dueMonth: true, dueYear: true, amountDue: true } },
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
  '/payments',
  authorizePermissions('savings:write'),
  validate(recordSavingsPaymentSchema),
  async (req, res, next) => {
    try {
      const {
        savingsDueId,
        amount,
        paymentDate,
        paymentMethod,
        referenceNumber,
        idempotencyKey,
        notes,
      } = req.body;

      if (idempotencyKey) {
        const duplicate = await prisma.savingsPayment.findUnique({
          where: { idempotencyKey },
        });
        if (duplicate) {
          return next(new ApiError(409, 'Duplicate payment detected (idempotencyKey already used)'));
        }
      }

      const due = await prisma.savingsDue.findFirst({
        where: {
          id: savingsDueId,
          ...savingsScopeWhere(req.user),
        },
      });

      if (!due) {
        return next(new ApiError(404, 'Savings due not found or outside your authorized scope'));
      }

      const remaining = roundMoney(Number(due.amountDue) - Number(due.amountPaid));
      if (remaining <= 0) {
        return next(new ApiError(400, 'This monthly due is already fully paid'));
      }
      if (roundMoney(amount) > remaining) {
        return next(
          new ApiError(400, `Payment amount (${amount}) exceeds remaining due (${remaining})`)
        );
      }

      const result = await prisma.$transaction(async (tx) => {
        const receipt = await tx.receipt.create({
          data: {
            receiptNumber: generateCode('RCP-SAV'),
            groupId: due.groupId,
            memberId: due.memberId,
            receiptType: 'SAVINGS',
            amount: roundMoney(amount),
            issuedById: req.user.id,
          },
        });

        const payment = await tx.savingsPayment.create({
          data: {
            savingsDueId: due.id,
            groupId: due.groupId,
            memberId: due.memberId,
            amount: roundMoney(amount),
            paymentDate: new Date(paymentDate),
            paymentMethod,
            referenceNumber: referenceNumber || null,
            idempotencyKey: idempotencyKey || null,
            receiptId: receipt.id,
            recordedById: req.user.id,
            notes: notes || null,
          },
        });

        const newPaid = roundMoney(Number(due.amountPaid) + roundMoney(amount));
        const newStatus = newPaid >= roundMoney(Number(due.amountDue)) ? 'PAID' : 'PARTIAL';

        const updatedDue = await tx.savingsDue.update({
          where: { id: due.id },
          data: {
            amountPaid: newPaid,
            status: newStatus,
          },
        });

        const assetCategory = paymentMethod === 'CASH' ? 'CASH_BALANCE' : 'BANK_BALANCE';
        await tx.financialTransaction.createMany({
          data: [
            {
              transactionCode: generateCode('TXN-SAV-D'),
              transactionDate: new Date(paymentDate),
              groupId: due.groupId,
              memberId: due.memberId,
              transactionType: 'SAVINGS_COLLECTION',
              accountCategory: assetCategory,
              entryType: 'DEBIT',
              amount: roundMoney(amount),
              paymentMethod,
              referenceNumber: referenceNumber || receipt.receiptNumber,
              description: `Monthly savings (${due.dueMonth}/${due.dueYear})`,
              recordedById: req.user.id,
            },
            {
              transactionCode: generateCode('TXN-SAV-C'),
              transactionDate: new Date(paymentDate),
              groupId: due.groupId,
              memberId: due.memberId,
              transactionType: 'SAVINGS_COLLECTION',
              accountCategory: 'MEMBER_SAVINGS_LIABILITY',
              entryType: 'CREDIT',
              amount: roundMoney(amount),
              paymentMethod,
              referenceNumber: referenceNumber || receipt.receiptNumber,
              description: `Monthly savings (${due.dueMonth}/${due.dueYear})`,
              recordedById: req.user.id,
            },
          ],
        });

        return { payment, receipt, updatedDue };
      });

      await logAudit({
        userId: req.user.id,
        action: 'SAVINGS_PAYMENT_RECORDED',
        entityType: 'SavingsPayment',
        entityId: result.payment.id,
        newValues: {
          savingsDueId,
          amount,
          paymentMethod,
          receiptNumber: result.receipt.receiptNumber,
        },
        req,
      });

      return res.status(201).json(new ApiResponse(201, result, 'Savings payment recorded'));
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
