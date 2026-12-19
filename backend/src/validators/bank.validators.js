import { z } from 'zod';

export const createBankAccountSchema = z.object({
  groupId: z.number().int().positive(),
  bankName: z.string().trim().min(2).max(150),
  branchName: z.string().trim().max(150).optional().nullable(),
  accountNumber: z.string().trim().min(5).max(50),
  ifscCode: z.string().trim().min(4).max(20).toUpperCase(),
  accountType: z.enum(['SAVINGS', 'CURRENT', 'FD']).default('SAVINGS'),
  isPrimary: z.boolean().optional(),
});

export const createBankTransactionSchema = z.object({
  bankAccountId: z.number().int().positive(),
  transactionType: z.enum(['DEPOSIT', 'WITHDRAWAL']),
  amount: z.number().positive('Transaction amount must be greater than 0'),
  transactionDate: z.string().refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Valid transaction date is required',
  }),
  referenceNumber: z.string().trim().max(100).optional().nullable(),
  description: z.string().trim().max(500).optional().nullable(),
});

export const reverseTransactionSchema = z.object({
  reason: z.string().trim().min(3, 'Reversal reason is required').max(500),
});

export const createInterestCreditSchema = z.object({
  bankAccountId: z.number().int().positive(),
  periodStart: z.string().refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Valid periodStart date is required',
  }),
  periodEnd: z.string().refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Valid periodEnd date is required',
  }),
  actualInterestCredited: z.number().positive('Interest amount must be greater than 0'),
  isEstimated: z.boolean().default(false),
  creditedDate: z.string().refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Valid creditedDate is required',
  }),
  referenceNumber: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const allocateInterestSchema = z.object({
  allocationMethod: z.enum(['EQUAL', 'PROPORTIONAL_SAVINGS']).default('EQUAL'),
});

export const createBankChargeSchema = z.object({
  groupId: z.number().int().positive(),
  bankAccountId: z.number().int().positive().optional().nullable(),
  category: z.enum([
    'SMS_CHARGE',
    'MAINTENANCE_CHARGE',
    'TRANSFER_CHARGE',
    'TAX',
    'OTHER_BANK_FEE',
    'OPERATIONAL',
  ]),
  amount: z.number().positive('Charge amount must be greater than 0'),
  expenseDate: z.string().refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Valid expense date is required',
  }),
  description: z.string().trim().max(500).optional().nullable(),
  referenceNumber: z.string().trim().max(100).optional().nullable(),
});
