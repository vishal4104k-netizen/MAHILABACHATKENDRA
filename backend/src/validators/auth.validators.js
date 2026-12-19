import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters')
    .max(100, 'New password is too long'),
});

export const createUserSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(150),
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  phone: z.string().trim().min(10).max(20).optional().nullable(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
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
  memberId: z.number().int().positive().optional().nullable(),
  isActive: z.boolean().optional(),
});

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  phone: z.string().trim().min(10).max(20).optional().nullable(),
  roleCode: z
    .enum([
      'SUPER_ADMIN',
      'DISTRICT_MANAGER',
      'TALUKA_MANAGER',
      'VILLAGE_AGENT',
      'GROUP_LEADER',
      'MEMBER',
    ])
    .optional(),
  districtId: z.number().int().positive().optional().nullable(),
  talukaId: z.number().int().positive().optional().nullable(),
  villageId: z.number().int().positive().optional().nullable(),
  groupId: z.number().int().positive().optional().nullable(),
  memberId: z.number().int().positive().optional().nullable(),
  isActive: z.boolean().optional(),
});
