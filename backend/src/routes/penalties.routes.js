import { Router } from 'express';
import prisma from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { logAudit } from '../utils/auditLogger.js';
import { calculatePenaltyAmount, generateCode, roundMoney } from '../utils/financialMath.js';
import { authenticate, authorizePermissions } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { groupScopeWhere } from '../utils/scopeFilters.js';
import {
  assessPenaltiesSchema,
  collectPenaltySchema,
  waivePenaltySchema,
} from '../validators/savings.validators.js';

const router = Router();
router.use(authenticate);

function penaltyScopeWhere(user) {
  if (user.roleCode === 'MEMBER') {
    return user.memberId ? { memberId: user.memberId } : { id: -1 };
  }
  return { group: groupScopeWhere(user) };
}

router.get('/', authorizePermissions('penalties:read'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const groupId = req.query.groupId ? Number(req.query.groupId) : null;
    const status = req.query.status ? req.query.status.toString() : null;

    const where = {
      ...penaltyScopeWhere(req.user),
      ...(groupId ? { groupId } : {}),
      ...(status ? { status } : {}),
    };

    const [total, items] = await Promise.all([
      prisma.penalty.count({ where }),
      prisma.penalty.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { chargedDate: 'desc' },
        include: {
          member: { select: { id: true, memberCode: true, fullName: true } },
          group: { select: { id: true, groupCode: true, name: true } },
          savingsDue: { select: { dueMonth: true, dueYear: true, dueDate: true } },
          waivedBy: { select: { id: true, fullName: true } },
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
  '/assess',
  authorizePermissions('penalties:write'),
  validate(assessPenaltiesSchema),
  async (req, res, next) => {
    try {
      const { groupId, asOfDate } = req.body;
      const evalDate = asOfDate ? new Date(asOfDate) : new Date();

      const group = await prisma.group.findFirst({
        where: { id: groupId, ...groupScopeWhere(req.user) },
        include: { policies: { where: { isActive: true }, take: 1 } },
      });

      if (!group) {
        return next(new ApiError(404, 'Group not found or outside your authorized scope'));
      }

      const policy = group.policies[0];
      if (!policy) {
        return next(new ApiError(400, 'Group does not have an active policy'));
      }

      const unpaidDues = await prisma.savingsDue.findMany({
        where: {
          groupId,
          status: { in: ['PENDING', 'PARTIAL', 'OVERDUE'] },
          dueDate: { lt: evalDate },
        },
        include: {
          penalties: { select: { id: true } },
        },
      });

      let assessedCount = 0;

      await prisma.$transaction(async (tx) => {
        for (const due of unpaidDues) {
          if (due.penalties.length > 0) continue;

          const outstanding = roundMoney(Number(due.amountDue) - Number(due.amountPaid));
          const penaltyAmount = calculatePenaltyAmount({
            policy,
            outstandingAmount: outstanding,
            dueDate: due.dueDate,
            asOfDate: evalDate,
          });

          if (penaltyAmount <= 0) continue;

          await tx.penalty.create({
            data: {
              groupId,
              memberId: due.memberId,
              savingsDueId: due.id,
              amountCharged: penaltyAmount,
              amountCollected: 0,
              amountWaived: 0,
              chargedDate: evalDate,
              status: 'CHARGED',
              reason: `Late savings payment (${due.dueMonth}/${due.dueYear})`,
            },
          });

          await tx.savingsDue.update({
            where: { id: due.id },
            data: { status: 'OVERDUE' },
          });

          await tx.financialTransaction.create({
            data: {
              transactionCode: generateCode('TXN-PEN-CHG'),
              transactionDate: evalDate,
              groupId,
              memberId: due.memberId,
              transactionType: 'PENALTY_CHARGED',
              accountCategory: 'PENALTY_RECEIVABLE',
              entryType: 'DEBIT',
              amount: penaltyAmount,
              description: `Late penalty assessed (${due.dueMonth}/${due.dueYear})`,
              recordedById: req.user.id,
            },
          });

          assessedCount += 1;
        }
      });

      await logAudit({
        userId: req.user.id,
        action: 'PENALTIES_ASSESSED',
        entityType: 'Penalty',
        entityId: String(groupId),
        newValues: { groupId, assessedCount },
        req,
      });

      return res.status(201).json(
        new ApiResponse(201, { assessedCount }, `Assessed ${assessedCount} late penalties`)
      );
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/:id/collect',
  authorizePermissions('penalties:write'),
  validate(collectPenaltySchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(new ApiError(400, 'Invalid penalty ID'));
      }

      const penalty = await prisma.penalty.findFirst({
        where: { id, ...penaltyScopeWhere(req.user) },
      });
      if (!penalty) {
        return next(new ApiError(404, 'Penalty not found or outside your authorized scope'));
      }

      const remaining = roundMoney(
        Number(penalty.amountCharged) -
          Number(penalty.amountCollected) -
          Number(penalty.amountWaived)
      );
      if (remaining <= 0) {
        return next(new ApiError(400, 'Penalty has no remaining balance to collect'));
      }

      const { amount, paymentDate, paymentMethod, referenceNumber } = req.body;
      if (roundMoney(amount) > remaining) {
        return next(new ApiError(400, `Amount (${amount}) exceeds remaining penalty (${remaining})`));
      }

      const result = await prisma.$transaction(async (tx) => {
        const receipt = await tx.receipt.create({
          data: {
            receiptNumber: generateCode('RCP-PEN'),
            groupId: penalty.groupId,
            memberId: penalty.memberId,
            receiptType: 'PENALTY',
            amount: roundMoney(amount),
            issuedById: req.user.id,
          },
        });

        const newCollected = roundMoney(Number(penalty.amountCollected) + roundMoney(amount));
        const newRemaining = roundMoney(
          Number(penalty.amountCharged) - newCollected - Number(penalty.amountWaived)
        );
        const newStatus = newRemaining <= 0 ? 'COLLECTED' : 'PARTIALLY_COLLECTED';

        const updatedPenalty = await tx.penalty.update({
          where: { id: penalty.id },
          data: {
            amountCollected: newCollected,
            status: newStatus,
          },
        });

        const assetCategory = paymentMethod === 'CASH' ? 'CASH_BALANCE' : 'BANK_BALANCE';
        await tx.financialTransaction.createMany({
          data: [
            {
              transactionCode: generateCode('TXN-PEN-D'),
              transactionDate: new Date(paymentDate),
              groupId: penalty.groupId,
              memberId: penalty.memberId,
              transactionType: 'PENALTY_COLLECTION',
              accountCategory: assetCategory,
              entryType: 'DEBIT',
              amount: roundMoney(amount),
              paymentMethod,
              referenceNumber: referenceNumber || receipt.receiptNumber,
              description: `Penalty collection #${penalty.id}`,
              recordedById: req.user.id,
            },
            {
              transactionCode: generateCode('TXN-PEN-C'),
              transactionDate: new Date(paymentDate),
              groupId: penalty.groupId,
              memberId: penalty.memberId,
              transactionType: 'PENALTY_COLLECTION',
              accountCategory: 'PENALTY_RECEIVABLE',
              entryType: 'CREDIT',
              amount: roundMoney(amount),
              paymentMethod,
              referenceNumber: referenceNumber || receipt.receiptNumber,
              description: `Penalty collection #${penalty.id}`,
              recordedById: req.user.id,
            },
          ],
        });

        return { penalty: updatedPenalty, receipt };
      });

      await logAudit({
        userId: req.user.id,
        action: 'PENALTY_COLLECTED',
        entityType: 'Penalty',
        entityId: id,
        newValues: { amount, paymentMethod, receiptNumber: result.receipt.receiptNumber },
        req,
      });

      return res.status(200).json(new ApiResponse(200, result, 'Penalty collected'));
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/:id/waive',
  authorizePermissions('penalties:waive'),
  validate(waivePenaltySchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(new ApiError(400, 'Invalid penalty ID'));
      }

      const penalty = await prisma.penalty.findFirst({
        where: { id, ...penaltyScopeWhere(req.user) },
      });
      if (!penalty) {
        return next(new ApiError(404, 'Penalty not found or outside your authorized scope'));
      }

      const remaining = roundMoney(
        Number(penalty.amountCharged) -
          Number(penalty.amountCollected) -
          Number(penalty.amountWaived)
      );
      const { amountWaived, waiverReason } = req.body;

      if (roundMoney(amountWaived) > remaining) {
        return next(
          new ApiError(400, `Waiver amount (${amountWaived}) exceeds remaining penalty (${remaining})`)
        );
      }

      const updated = await prisma.$transaction(async (tx) => {
        const newWaived = roundMoney(Number(penalty.amountWaived) + roundMoney(amountWaived));
        const newRemaining = roundMoney(
          Number(penalty.amountCharged) - Number(penalty.amountCollected) - newWaived
        );

        const p = await tx.penalty.update({
          where: { id: penalty.id },
          data: {
            amountWaived: newWaived,
            waivedById: req.user.id,
            waiverReason,
            waivedAt: new Date(),
            status: newRemaining <= 0 ? 'WAIVED' : penalty.status,
          },
        });

        await tx.financialTransaction.create({
          data: {
            transactionCode: generateCode('TXN-PEN-W'),
            transactionDate: new Date(),
            groupId: penalty.groupId,
            memberId: penalty.memberId,
            transactionType: 'PENALTY_WAIVED',
            accountCategory: 'PENALTY_RECEIVABLE',
            entryType: 'CREDIT',
            amount: roundMoney(amountWaived),
            description: `Penalty waived: ${waiverReason}`,
            recordedById: req.user.id,
          },
        });

        return p;
      });

      await logAudit({
        userId: req.user.id,
        action: 'PENALTY_WAIVED',
        entityType: 'Penalty',
        entityId: id,
        newValues: { amountWaived, waiverReason },
        req,
      });

      return res.status(200).json(new ApiResponse(200, { penalty: updated }, 'Penalty waived'));
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
