import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';

const mockPrisma = {
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
  user: { findUnique: vi.fn() },
  group: { findFirst: vi.fn() },
  groupPolicy: { findFirst: vi.fn() },
  groupMembership: { findFirst: vi.fn() },
  savingsDue: { count: vi.fn() },
  savingsPayment: { aggregate: vi.fn() },
  loan: { count: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  loanApplication: { count: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  loanApproval: { create: vi.fn() },
  loanRepaymentSchedule: { createMany: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
  loanRepayment: { findUnique: vi.fn(), create: vi.fn() },
  receipt: { create: vi.fn() },
  financialTransaction: { createMany: vi.fn() },
  auditLog: { create: vi.fn() },
};

vi.mock('../src/config/prisma.js', () => ({
  default: mockPrisma,
  prisma: mockPrisma,
}));

const { generateRepaymentSchedule } = await import('../src/services/loanScheduleService.js');
const { default: app } = await import('../src/app.js');

function mockUserSession(roleCode, perms = ['loans:apply', 'loans:approve', 'loans:disburse', 'loans:repay']) {
  const token = jwt.sign({ sub: 60, roleCode }, env.jwtSecret, { expiresIn: '1h' });
  mockPrisma.user.findUnique.mockResolvedValue({
    id: 60,
    fullName: 'Manager',
    email: 'manager@gmbk.in',
    phone: null,
    isActive: true,
    districtId: 1,
    talukaId: null,
    villageId: null,
    groupId: null,
    memberId: null,
    role: {
      id: 2,
      code: roleCode,
      name: roleCode,
      permissions: perms.map((code) => ({ permission: { code } })),
    },
  });
  return token;
}

describe('Phase 9: Loan Applications, Eligibility, Approvals & Disbursement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Generates exact principal sum across FLAT, REDUCING_BALANCE, and EMI schedules', () => {
    for (const method of ['FLAT', 'REDUCING_BALANCE', 'EMI']) {
      const rows = generateRepaymentSchedule({
        principalAmount: 10000,
        annualInterestRate: 12,
        tenureMonths: 10,
        interestMethod: method,
        disbursementDate: '2026-01-01',
      });
      expect(rows).toHaveLength(10);
      const totalPrincipal = Math.round(rows.reduce((sum, r) => sum + r.principalDue, 0) * 100) / 100;
      expect(totalPrincipal).toBe(10000);
    }
  });

  it('Checks configurable loan eligibility (12 months savings rule)', async () => {
    const token = mockUserSession('DISTRICT_MANAGER');
    mockPrisma.group.findFirst.mockResolvedValue({ id: 1 });
    mockPrisma.groupPolicy.findFirst.mockResolvedValue({
      minSavingsMonthsForLoan: 12,
      maxLoanMultiplier: 3,
      allowedInterestMethods: 'FLAT,REDUCING_BALANCE,EMI',
    });
    mockPrisma.groupMembership.findFirst.mockResolvedValue({ id: 1, status: 'ACTIVE' });
    mockPrisma.savingsDue.count.mockResolvedValue(8);
    mockPrisma.savingsPayment.aggregate.mockResolvedValue({ _sum: { amount: '8000.00' } });
    mockPrisma.loan.count.mockResolvedValue(0);

    const res = await request(app)
      .get('/api/loans/eligibility?groupId=1&memberId=10&requestedAmount=15000&interestMethod=EMI')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.eligible).toBe(false);
    expect(res.body.data.metrics.paidMonthsCount).toBe(8);
  });

  it('Approves and disburses a loan with schedule generation and ledger posting', async () => {
    const token = mockUserSession('DISTRICT_MANAGER');
    mockPrisma.loanApplication.findFirst.mockResolvedValue({
      id: 1,
      groupId: 1,
      memberId: 10,
      status: 'APPROVED',
      loan: null,
      approvals: [
        {
          decision: 'APPROVED',
          approvedAmount: '12000.00',
          interestRate: '12.00',
          tenureMonths: 12,
          interestMethod: 'REDUCING_BALANCE',
        },
      ],
    });

    mockPrisma.$transaction.mockImplementation(async (cb) => {
      const tx = {
        loan: { create: vi.fn().mockResolvedValue({ id: 500, loanNumber: 'LN-TEST-1' }) },
        loanRepaymentSchedule: { createMany: vi.fn().mockResolvedValue({ count: 12 }) },
        loanApplication: { update: vi.fn().mockResolvedValue({ status: 'DISBURSED' }) },
        financialTransaction: { createMany: vi.fn().mockResolvedValue({ count: 2 }) },
      };
      return cb(tx);
    });

    const res = await request(app)
      .post('/api/loans/applications/1/disburse')
      .set('Authorization', `Bearer ${token}`)
      .send({
        disbursementDate: '2026-04-01',
        disbursementMethod: 'BANK_TRANSFER',
      });

    expect(res.statusCode).toBe(201);
    expect(res.body.data.loan.loanNumber).toBe('LN-TEST-1');
    expect(res.body.data.installments).toBe(12);
  });

  it('Rejects loan repayment when component sum does not equal totalAmountPaid (400)', async () => {
    const token = mockUserSession('DISTRICT_MANAGER');
    const res = await request(app)
      .post('/api/loans/500/repayments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        totalAmountPaid: 11000,
        principalComponent: 9000,
        interestComponent: 1000,
        penaltyComponent: 0,
        paymentDate: '2026-05-01',
        paymentMethod: 'CASH',
      });

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toContain('must equal totalAmountPaid');
  });

  it('Records loan repayment with explicit principal/interest split and closes loan when settled', async () => {
    const token = mockUserSession('DISTRICT_MANAGER');
    mockPrisma.loanRepayment.findUnique.mockResolvedValue(null);
    mockPrisma.loan.findFirst.mockResolvedValue({
      id: 500,
      loanNumber: 'LN-TEST-1',
      groupId: 1,
      memberId: 10,
      status: 'ACTIVE',
      schedules: [
        {
          id: 1,
          installmentNumber: 1,
          principalDue: '10000.00',
          interestDue: '1000.00',
          principalPaid: '0.00',
          interestPaid: '0.00',
          penaltyPaid: '0.00',
          status: 'PENDING',
        },
      ],
    });

    const loanUpdateMock = vi.fn().mockResolvedValue({ status: 'CLOSED' });
    mockPrisma.$transaction.mockImplementation(async (cb) => {
      const tx = {
        receipt: { create: vi.fn().mockResolvedValue({ id: 1, receiptNumber: 'RCP-LN-1' }) },
        loanRepayment: { create: vi.fn().mockResolvedValue({ id: 88, totalAmountPaid: 11000 }) },
        loanRepaymentSchedule: { update: vi.fn().mockResolvedValue({ status: 'PAID' }) },
        loan: { update: loanUpdateMock },
        financialTransaction: { createMany: vi.fn().mockResolvedValue({ count: 3 }) },
      };
      return cb(tx);
    });

    const res = await request(app)
      .post('/api/loans/500/repayments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        scheduleId: 1,
        totalAmountPaid: 11000,
        principalComponent: 10000,
        interestComponent: 1000,
        penaltyComponent: 0,
        paymentDate: '2026-05-01',
        paymentMethod: 'BANK_TRANSFER',
        idempotencyKey: 'REP-KEY-1',
      });

    expect(res.statusCode).toBe(201);
    expect(res.body.data.receipt.receiptNumber).toBe('RCP-LN-1');
    expect(loanUpdateMock).toHaveBeenCalledTimes(1);
  });
});
