import { z } from 'zod';

export const generateDuesSchema = z.object({
  groupId: z.number().int().positive(),
  dueMonth: z.number().int().min(1).max(12),
  dueYear: z.number().int().min(2000).max(2100),
});

export const recordSavingsPaymentSchema = z.object({
  savingsDueId: z.number().int().positive(),
  amount: z.number().positive('Payment amount must be greater than 0'),
  paymentDate: z.string().refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Valid payment date is required',
  }),
  paymentMethod: z.enum(['CASH', 'BANK_TRANSFER', 'UPI', 'CHEQUE', 'OTHER']),
  referenceNumber: z.string().trim().max(100).optional().nullable(),
  idempotencyKey: z.string().trim().min(4).max(100).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const assessPenaltiesSchema = z.object({
  groupId: z.number().int().positive(),
  asOfDate: z
    .string()
    .refine((val) => !Number.isNaN(Date.parse(val)), { message: 'Valid date required' })
    .optional(),
});

export const collectPenaltySchema = z.object({
  amount: z.number().positive('Collection amount must be greater than 0'),
  paymentDate: z.string().refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Valid payment date is required',
  }),
  paymentMethod: z.enum(['CASH', 'BANK_TRANSFER', 'UPI', 'CHEQUE', 'OTHER']),
  referenceNumber: z.string().trim().max(100).optional().nullable(),
});

export const waivePenaltySchema = z.object({
  amountWaived: z.number().positive('Waiver amount must be greater than 0'),
  waiverReason: z.string().trim().min(3, 'Waiver reason is required').max(500),
});
