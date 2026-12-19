import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../config/prisma.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { logAudit } from '../utils/auditLogger.js';
import { authenticate } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { authRateLimiter } from '../middlewares/rateLimiter.js';
import { changePasswordSchema } from '../validators/auth.validators.js';
import { flexibleLoginSchema, registerSchema } from '../validators/registration.validators.js';

const router = Router();

router.post('/register', authRateLimiter, validate(registerSchema), async (req, res, next) => {
  try {
    const {
      fullName,
      phone,
      email,
      password,
      address,
      districtId,
      talukaId,
      villageId,
      requestedGroupId,
      invitationCode,
    } = req.body;

    const normalizedEmail = email && email.trim() ? email.trim().toLowerCase() : null;

    const existingPhone = await prisma.user.findUnique({ where: { phone } });
    if (existingPhone) {
      return next(new ApiError(409, 'An account with this mobile number already exists'));
    }

    if (normalizedEmail) {
      const existingEmail = await prisma.user.findUnique({ where: { email: normalizedEmail } });
      if (existingEmail) {
        return next(new ApiError(409, 'An account with this email already exists'));
      }
    }

    // Verify geographic hierarchy consistency
    const village = await prisma.village.findUnique({
      where: { id: villageId },
      include: { taluka: true },
    });
    if (!village || village.talukaId !== talukaId || village.taluka.districtId !== districtId) {
      return next(new ApiError(400, 'Selected Village, Taluka, and District do not match'));
    }

    let targetGroupId = requestedGroupId || null;
    let inviteRecord = null;

    if (invitationCode) {
      inviteRecord = await prisma.invitationCode.findUnique({
        where: { code: invitationCode.trim().toUpperCase() },
      });
      if (
        !inviteRecord ||
        !inviteRecord.isActive ||
        (inviteRecord.expiresAt && inviteRecord.expiresAt < new Date()) ||
        inviteRecord.usedCount >= inviteRecord.maxUses
      ) {
        return next(new ApiError(400, 'Invalid or expired group invitation code'));
      }
      targetGroupId = inviteRecord.groupId;
    }

    if (targetGroupId) {
      const grp = await prisma.group.findUnique({ where: { id: targetGroupId } });
      if (!grp || grp.status !== 'ACTIVE') {
        return next(new ApiError(400, 'Requested savings group not found or inactive'));
      }
    }

    const pendingRole = await prisma.role.findUnique({ where: { code: 'PENDING_MEMBER' } });
    if (!pendingRole) {
      return next(new ApiError(500, 'PENDING_MEMBER role is not configured. Run database seed.'));
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName,
          phone,
          email: normalizedEmail,
          address,
          passwordHash,
          roleId: pendingRole.id,
          isActive: true,
          approvalStatus: 'PENDING',
          districtId,
          talukaId,
          villageId,
          requestedGroupId: targetGroupId,
        },
        select: {
          id: true,
          fullName: true,
          phone: true,
          email: true,
          approvalStatus: true,
          districtId: true,
          talukaId: true,
          villageId: true,
          requestedGroupId: true,
        },
      });

      await tx.userApproval.create({
        data: {
          userId: user.id,
          status: 'PENDING',
          reason: 'Self-registration submitted',
        },
      });

      if (targetGroupId) {
        await tx.membershipRequest.create({
          data: {
            userId: user.id,
            groupId: targetGroupId,
            invitationCodeId: inviteRecord ? inviteRecord.id : null,
            requestType: inviteRecord ? 'LEADER_INVITE' : 'SELF_REQUEST',
            status: 'PENDING',
            requestedById: user.id,
          },
        });

        if (inviteRecord) {
          await tx.invitationCode.update({
            where: { id: inviteRecord.id },
            data: { usedCount: { increment: 1 } },
          });
        }
      }

      return user;
    });

    await logAudit({
      userId: created.id,
      action: 'USER_REGISTERED_PENDING',
      entityType: 'User',
      entityId: created.id,
      newValues: {
        phone,
        districtId,
        talukaId,
        villageId,
        requestedGroupId: targetGroupId,
      },
      req,
    });

    return res.status(201).json(
      new ApiResponse(
        201,
        { user: created },
        'Registration submitted. Your account is pending approval by an authorized superior.'
      )
    );
  } catch (err) {
    return next(err);
  }
});

router.post('/login', authRateLimiter, validate(flexibleLoginSchema), async (req, res, next) => {
  try {
    const rawIdentifier = (req.body.identifier || req.body.email || req.body.phone || '').trim();
    const { password } = req.body;
    const isEmail = rawIdentifier.includes('@');

    const user = await prisma.user.findUnique({
      where: isEmail ? { email: rawIdentifier.toLowerCase() } : { phone: rawIdentifier },
      include: {
        role: {
          include: {
            permissions: {
              include: { permission: true },
            },
          },
        },
      },
    });

    if (!user) {
      await logAudit({
        action: 'LOGIN_FAILED',
        entityType: 'User',
        newValues: { identifier: rawIdentifier, reason: 'User not found' },
        req,
      });
      return next(new ApiError(401, 'Invalid credentials'));
    }

    if (!user.isActive || user.approvalStatus === 'SUSPENDED') {
      await logAudit({
        userId: user.id,
        action: 'LOGIN_BLOCKED_SUSPENDED',
        entityType: 'User',
        entityId: user.id,
        req,
      });
      return next(new ApiError(403, 'Your account is suspended or deactivated. Contact an administrator.'));
    }

    if (user.approvalStatus === 'REJECTED') {
      await logAudit({
        userId: user.id,
        action: 'LOGIN_BLOCKED_REJECTED',
        entityType: 'User',
        entityId: user.id,
        req,
      });
      return next(new ApiError(403, 'Your registration was rejected. Contact your local coordinator.'));
    }

    const passwordValid = await bcrypt.compare(password, user.passwordHash);
    if (!passwordValid) {
      await logAudit({
        userId: user.id,
        action: 'LOGIN_FAILED',
        entityType: 'User',
        entityId: user.id,
        newValues: { reason: 'Invalid password' },
        req,
      });
      return next(new ApiError(401, 'Invalid credentials'));
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const token = jwt.sign(
      {
        sub: user.id,
        roleCode: user.role.code,
      },
      env.jwtSecret,
      { expiresIn: env.jwtExpiresIn }
    );

    await logAudit({
      userId: user.id,
      action: 'LOGIN_SUCCESS',
      entityType: 'User',
      entityId: user.id,
      req,
    });

    const safeUser = {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      address: user.address,
      approvalStatus: user.approvalStatus,
      requestedGroupId: user.requestedGroupId,
      roleCode: user.role.code,
      roleName: user.role.name,
      permissions: user.role.permissions.map((rp) => rp.permission.code),
      districtId: user.districtId,
      talukaId: user.talukaId,
      villageId: user.villageId,
      groupId: user.groupId,
      memberId: user.memberId,
    };

    return res.status(200).json(new ApiResponse(200, { token, user: safeUser }, 'Login successful'));
  } catch (err) {
    return next(err);
  }
});

router.post('/logout', authenticate, async (req, res) => {
  await logAudit({
    userId: req.user.id,
    action: 'LOGOUT',
    entityType: 'User',
    entityId: req.user.id,
    req,
  });
  return res.status(200).json(new ApiResponse(200, null, 'Logged out'));
});

router.get('/me', authenticate, async (req, res, next) => {
  try {
    const [latestApproval, notifications] = await Promise.all([
      prisma.userApproval.findFirst({
        where: { userId: req.user.id },
        orderBy: { createdAt: 'desc' },
        include: { reviewedBy: { select: { fullName: true } } },
      }),
      prisma.notification.findMany({
        where: { userId: req.user.id },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    return res.status(200).json(
      new ApiResponse(200, {
        user: req.user,
        latestApproval,
        notifications,
      })
    );
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/change-password',
  authenticate,
  validate(changePasswordSchema),
  async (req, res, next) => {
    try {
      const { currentPassword, newPassword } = req.body;
      const user = await prisma.user.findUnique({ where: { id: req.user.id } });

      if (!user) {
        return next(new ApiError(404, 'User not found'));
      }

      const valid = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!valid) {
        return next(new ApiError(400, 'Current password is incorrect'));
      }

      const passwordHash = await bcrypt.hash(newPassword, 12);
      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash },
      });

      await logAudit({
        userId: user.id,
        action: 'PASSWORD_CHANGED',
        entityType: 'User',
        entityId: user.id,
        req,
      });

      return res.status(200).json(new ApiResponse(200, null, 'Password updated successfully'));
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
