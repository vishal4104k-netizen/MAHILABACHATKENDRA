import { z } from 'zod';

const phoneRegex = /^[6-9]\d{9}$/;

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(150),
    phone: z
      .string()
      .trim()
      .regex(phoneRegex, 'Enter a valid 10-digit Indian mobile number'),
    email: z
      .string()
      .trim()
      .email('Valid email is required')
      .toLowerCase()
      .optional()
      .nullable()
      .or(z.literal('')),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(100),
    confirmPassword: z.string().min(8),
    address: z.string().trim().min(5, 'Address is required').max(500),
    districtId: z.number().int().positive('District is required'),
    talukaId: z.number().int().positive('Taluka is required'),
    villageId: z.number().int().positive('Village is required'),
    requestedGroupId: z.number().int().positive().optional().nullable(),
    invitationCode: z.string().trim().max(40).optional().nullable(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const flexibleLoginSchema = z
  .object({
    identifier: z.string().trim().min(3).optional(),
    email: z.string().trim().optional(),
    phone: z.string().trim().optional(),
    password: z.string().min(1, 'Password is required'),
  })
  .refine((data) => Boolean(data.identifier || data.email || data.phone), {
    message: 'Email or mobile number is required',
    path: ['identifier'],
  });

export const approveUserSchema = z.object({
  roleCode: z.enum([
    'DISTRICT_MANAGER',
    'TALUKA_MANAGER',
    'VILLAGE_AGENT',
    'GROUP_LEADER',
    'MEMBER',
  ]),
  districtId: z.number().int().positive().optional().nullable(),
  talukaId: z.number().int().positive().optional().nullable(),
  villageId: z.number().int().positive().optional().nullable(),
  groupId: z.number().int().positive().optional().nullable(),
  reason: z.string().trim().min(3, 'Approval reason is required').max(500),
});

export const rejectUserSchema = z.object({
  reason: z.string().trim().min(3, 'Rejection reason is required').max(500),
});

export const requestInfoSchema = z.object({
  notes: z.string().trim().min(5, 'Please specify what information is needed').max(500),
});

export const updateUserStatusSchema = z.object({
  approvalStatus: z.enum(['APPROVED', 'SUSPENDED', 'REJECTED', 'PENDING', 'NEEDS_INFORMATION']),
  isActive: z.boolean().optional(),
  reason: z.string().trim().min(3).max(500).optional(),
});

export const createRoleAssignmentSchema = z.object({
  userId: z.number().int().positive(),
  roleCode: z.enum([
    'SUPER_ADMIN',
    'DISTRICT_MANAGER',
    'TALUKA_MANAGER',
    'VILLAGE_AGENT',
    'GROUP_LEADER',
    'MEMBER',
  ]),
  districtId: z.number().int().positive().optional().nullable(),
  talukaId: z.number().int().positive().optional().nullable(),
  villageId: z.number().int().positive().optional().nullable(),
  groupId: z.number().int().positive().optional().nullable(),
  reason: z.string().trim().min(3, 'Assignment reason is required').max(500),
});

export const revokeRoleAssignmentSchema = z.object({
  revokeReason: z.string().trim().min(3, 'Revoke reason is required').max(500),
});

export const createMembershipRequestSchema = z.object({
  userId: z.number().int().positive().optional(),
  groupId: z.number().int().positive(),
  invitationCode: z.string().trim().max(40).optional().nullable(),
  requestType: z.enum(['SELF_REQUEST', 'LEADER_INVITE']).default('SELF_REQUEST'),
});

export const rejectMembershipSchema = z.object({
  rejectionReason: z.string().trim().min(3, 'Rejection reason is required').max(500),
});

export const createInvitationCodeSchema = z.object({
  groupId: z.number().int().positive(),
  maxUses: z.number().int().min(1).max(500).default(25),
  expiresAt: z.string().optional().nullable(),
});
