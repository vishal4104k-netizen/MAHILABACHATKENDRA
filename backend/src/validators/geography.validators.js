import { z } from 'zod';

export const createDistrictSchema = z.object({
  code: z.string().trim().min(2).max(20).toUpperCase(),
  name: z.string().trim().min(2).max(120),
  nameGu: z.string().trim().max(120).optional().nullable(),
  nameHi: z.string().trim().max(120).optional().nullable(),
  isActive: z.boolean().optional(),
});

export const updateDistrictSchema = createDistrictSchema.partial();

export const createTalukaSchema = z.object({
  districtId: z.number().int().positive(),
  code: z.string().trim().min(2).max(20).toUpperCase(),
  name: z.string().trim().min(2).max(120),
  nameGu: z.string().trim().max(120).optional().nullable(),
  nameHi: z.string().trim().max(120).optional().nullable(),
  isActive: z.boolean().optional(),
});

export const updateTalukaSchema = createTalukaSchema.partial();

export const createVillageSchema = z.object({
  talukaId: z.number().int().positive(),
  code: z.string().trim().min(2).max(20).toUpperCase(),
  name: z.string().trim().min(2).max(120),
  nameGu: z.string().trim().max(120).optional().nullable(),
  nameHi: z.string().trim().max(120).optional().nullable(),
  pinCode: z.string().trim().max(10).optional().nullable(),
  isActive: z.boolean().optional(),
});

export const updateVillageSchema = createVillageSchema.partial();

export const groupPolicySchema = z.object({
  monthlySavingsAmount: z.number().positive('Monthly savings amount must be greater than 0'),
  monthlyDueDay: z.number().int().min(1).max(28),
  penaltyType: z.enum(['FIXED', 'DAILY', 'PERCENTAGE']),
  penaltyAmount: z.number().min(0).default(0),
  penaltyRate: z.number().min(0).max(100).default(0),
  gracePeriodDays: z.number().int().min(0).max(31).default(0),
  maxPenaltyAmount: z.number().min(0).optional().nullable(),
  minSavingsMonthsForLoan: z.number().int().min(0).max(120).default(12),
  maxLoanMultiplier: z.number().positive().default(3),
  defaultInterestRate: z.number().min(0).max(100).optional().nullable(),
  allowedInterestMethods: z.string().trim().min(1).max(100).default('FLAT,REDUCING_BALANCE,EMI'),
});

export const createGroupSchema = z.object({
  groupCode: z.string().trim().min(2).max(30).toUpperCase(),
  name: z.string().trim().min(2).max(150),
  villageId: z.number().int().positive(),
  registrationDate: z.string().refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Valid registration date is required',
  }),
  status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED', 'CLOSED']).optional(),
  policy: groupPolicySchema,
});

export const updateGroupSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  villageId: z.number().int().positive().optional(),
  leaderMemberId: z.number().int().positive().optional().nullable(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED', 'CLOSED']).optional(),
});
