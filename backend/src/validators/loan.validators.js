import { z } from 'zod';

export const createLoanApplicationSchema = z.object({
  groupId: z.number().int().positive(),
  memberId: z.number().int().positive(),
  purpose: z.enum(['MEDICAL', 'EDUCATION', 'BUSINESS', 'AGRICULTURE', 'EMERGENCY', 'OTHER']),
  purposeDetails: z.string().trim().max(500).optional().nullable(),
  requestedAmount: z.number().positive('Requested amount must be greater than 0'),
  requestedTenureMonths: z.number().int().min(1).max(120),
  interestMethod: z.enum(['FLAT', 'REDUCING_BALANCE', 'EMI', 'CUSTOM']),
});

export const decideLoanApplicationSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  approvedAmount: z.number().positive().optional(),
  interestRate: z.number().min(0).max(100).optional(),
  tenureMonths: z.number().int().min(1).max(120).optional(),
  interestMethod: z.enum(['FLAT', 'REDUCING_BALANCE', 'EMI', 'CUSTOM']).optional(),
  remarks: z.string().trim().max(500).optional().nullable(),
});

export const disburseLoanSchema = z.object({
  disbursementDate: z.string().refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Valid disbursement date is required',
  }),
  disbursementMethod: z.enum(['CASH', 'BANK_TRANSFER', 'UPI', 'CHEQUE', 'OTHER']),
  customSchedule: z
    .array(
      z.object({
        installmentNumber: z.number().int().positive(),
        dueDate: z.string(),
        principalDue: z.number().min(0),
        interestDue: z.number().min(0),
      })
    )
    .optional(),
});

export const recordLoanRepaymentSchema = z.object({
  scheduleId: z.number().int().positive().optional().nullable(),
  totalAmountPaid: z.number().positive('Payment amount must be greater than 0'),
  principalComponent: z.number().min(0),
  interestComponent: z.number().min(0),
  penaltyComponent: z.number().min(0).default(0),
  paymentDate: z.string().refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Valid payment date is required',
  }),
  paymentMethod: z.enum(['CASH', 'BANK_TRANSFER', 'UPI', 'CHEQUE', 'OTHER']),
  referenceNumber: z.string().trim().max(100).optional().nullable(),
  idempotencyKey: z.string().trim().min(4).max(100).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});
