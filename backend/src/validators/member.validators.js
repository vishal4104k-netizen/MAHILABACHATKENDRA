import { z } from 'zod';

export const createMemberSchema = z.object({
  memberCode: z.string().trim().min(2).max(30).toUpperCase(),
  fullName: z.string().trim().min(2).max(150),
  contactNumber: z.string().trim().min(10).max(20),
  address: z.string().trim().max(500).optional().nullable(),
  aadhaarLast4: z
    .string()
    .trim()
    .regex(/^\d{4}$/, 'Must be exactly 4 digits')
    .optional()
    .nullable(),
  groupId: z.number().int().positive(),
  joiningDate: z.string().refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Valid joining date is required',
  }),
  status: z.enum(['ACTIVE', 'INACTIVE', 'EXITED', 'SUSPENDED']).optional(),
  isGroupLeader: z.boolean().optional(),
});

export const updateMemberSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  contactNumber: z.string().trim().min(10).max(20).optional(),
  address: z.string().trim().max(500).optional().nullable(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'EXITED', 'SUSPENDED']).optional(),
  isGroupLeader: z.boolean().optional(),
});
