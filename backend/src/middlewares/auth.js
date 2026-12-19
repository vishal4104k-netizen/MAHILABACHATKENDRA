import jwt from 'jsonwebtoken';
import prisma from '../config/prisma.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Verifies Bearer JWT and attaches authenticated user + role + permissions to req.user.
 */
export async function authenticate(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next(new ApiError(401, 'Authentication required'));
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return next(new ApiError(401, 'Authentication token missing'));
    }

    let decoded;
    try {
      decoded = jwt.verify(token, env.jwtSecret);
    } catch {
      return next(new ApiError(401, 'Invalid or expired authentication token'));
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        address: true,
        isActive: true,
        approvalStatus: true,
        requestedGroupId: true,
        districtId: true,
        talukaId: true,
        villageId: true,
        groupId: true,
        memberId: true,
        role: {
          select: {
            id: true,
            code: true,
            name: true,
            permissions: {
              select: {
                permission: {
                  select: { code: true },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      return next(new ApiError(401, 'User account not found'));
    }

    if (!user.isActive || user.approvalStatus === 'SUSPENDED') {
      return next(new ApiError(403, 'User account is suspended or deactivated'));
    }

    if (user.approvalStatus === 'REJECTED') {
      return next(new ApiError(403, 'User registration was rejected'));
    }

    req.user = {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      address: user.address,
      approvalStatus: user.approvalStatus,
      requestedGroupId: user.requestedGroupId,
      roleId: user.role.id,
      roleCode: user.role.code,
      roleName: user.role.name,
      permissions: user.role.permissions.map((rp) => rp.permission.code),
      districtId: user.districtId,
      talukaId: user.talukaId,
      villageId: user.villageId,
      groupId: user.groupId,
      memberId: user.memberId,
    };

    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Restricts access to users whose roleCode is in allowedRoles.
 */
export function authorizeRoles(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'Authentication required'));
    }
    if (!allowedRoles.includes(req.user.roleCode)) {
      return next(new ApiError(403, 'Forbidden: insufficient role privileges'));
    }
    return next();
  };
}

/**
 * Restricts access to users holding at least one of the required permissions (or SUPER_ADMIN).
 */
export function authorizePermissions(...requiredPermissions) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'Authentication required'));
    }
    if (req.user.roleCode === 'SUPER_ADMIN') {
      return next();
    }
    const hasAll = requiredPermissions.every((perm) => req.user.permissions.includes(perm));
    if (!hasAll) {
      return next(new ApiError(403, 'Forbidden: missing required permissions'));
    }
    return next();
  };
}

/**
 * Builds a Prisma-compatible geographic scope filter for the current user.
 */
export function getGeographicScopeFilter(user) {
  switch (user.roleCode) {
    case 'SUPER_ADMIN':
      return {};
    case 'DISTRICT_MANAGER':
      return user.districtId ? { districtId: user.districtId } : { id: -1 };
    case 'TALUKA_MANAGER':
      return user.talukaId ? { talukaId: user.talukaId } : { id: -1 };
    case 'VILLAGE_AGENT':
      return user.villageId ? { villageId: user.villageId } : { id: -1 };
    case 'GROUP_LEADER':
      return user.groupId ? { groupId: user.groupId } : { id: -1 };
    case 'MEMBER':
      return user.memberId ? { memberId: user.memberId } : { id: -1 };
    default:
      return { id: -1 };
  }
}
