import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';
import { calculatePenaltyAmount } from '../src/utils/financialMath.js';

const mockPrisma = {
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
  user: { findUnique: vi.fn() },
  group: { findFirst: vi.fn() },
  savingsDue: { count: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), createMany: vi.fn(), update: vi.fn() },
  savingsPayment: { findUnique: vi.fn(), create: vi.fn() },
  penalty: { count: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  receipt: { create: vi.fn() },
  financialTransaction: { create: vi.fn(), createMany: vi.fn() },
  auditLog: { create: vi.fn() },
};

vi.mock('../src/config/prisma.js', () => ({
  default: mockPrisma,
  prisma: mockPrisma,
}));

const { default: app } = await import('../src/app.js');

function mockUserSession(roleCode, perms = ['savings:read', 'savings:write', 'penalties:read', 'penalties:write']) {
  const token = jwt.sign({ sub: 30, roleCode }, env.jwtSecret, { expiresIn: '1h' });
  mockPrisma.user.findUnique.mockResolvedValue({
    id: 30,
    fullName: 'Leader',
    email: 'leader@gmbk.in',
    phone: null,
    isActive: true,
    districtId: 1,
    talukaId: 1,
    villageId: 1,
    groupId: 1,
    memberId: null,
    role: {
      id: 5,
      code: roleCode,
      name: roleCode,
      permissions: perms.map((code) => ({ permission: { code } })),
    },
  });
  return token;
}

describe('Phase 6: Monthly Savings & Penalty Management', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calculatePenaltyAmount handles grace period, DAILY, PERCENTAGE, and max cap', () => {
    const dueDate = new Date('2026-01-10');
    const asOfWithinGrace = new Date('2026-01-15');
    const asOfLate = new Date('2026-01-25'); // 15 days late -> 10 chargeable days after 5-day grace

    expect(
      calculatePenaltyAmount({
        policy: { penaltyType: 'FIXED', penaltyAmount: 50, gracePeriodDays: 5 },
        outstandingAmount: 1000,
        dueDate,
        asOfDate: asOfWithinGrace,
      })
    ).toBe(0);

    expect(
      calculatePenaltyAmount({
        policy: { penaltyType: 'DAILY', penaltyAmount: 20, gracePeriodDays: 5, maxPenaltyAmount: 150 },
        outstandingAmount: 1000,
        dueDate,
        asOfDate: asOfLate,
      })
    ).toBe(150);

    expect(
      calculatePenaltyAmount({
        policy: { penaltyType: 'PERCENTAGE', penaltyRate: 5, gracePeriodDays: 5 },
        outstandingAmount: 1000,
        dueDate,
        asOfDate: asOfLate,
      })
    ).toBe(50);
  });

  it('Prevents duplicate savings payment when idempotencyKey already exists (409)', async () => {
    const token = mockUserSession('GROUP_LEADER');
    mockPrisma.savingsPayment.findUnique.mockResolvedValue({ id: 99, idempotencyKey: 'DUP-KEY' });

    const res = await request(app)
      .post('/api/savings/payments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        savingsDueId: 1,
        amount: 500,
        paymentDate: '2026-02-10',
        paymentMethod: 'CASH',
        idempotencyKey: 'DUP-KEY',
      });

    expect(res.statusCode).toBe(409);
  });

  it('Records partial savings payment, generates receipt, and posts ledger entries', async () => {
    const token = mockUserSession('GROUP_LEADER');
    mockPrisma.savingsPayment.findUnique.mockResolvedValue(null);
    mockPrisma.savingsDue.findFirst.mockResolvedValue({
      id: 1,
      groupId: 1,
      memberId: 10,
      dueMonth: 2,
      dueYear: 2026,
      amountDue: '1000.00',
      amountPaid: '0.00',
    });

    mockPrisma.$transaction.mockImplementation(async (cb) => {
      const tx = {
        receipt: { create: vi.fn().mockResolvedValue({ id: 1, receiptNumber: 'RCP-SAV-TEST' }) },
        savingsPayment: { create: vi.fn().mockResolvedValue({ id: 10, amount: 500 }) },
        savingsDue: { update: vi.fn().mockResolvedValue({ id: 1, amountPaid: 500, status: 'PARTIAL' }) },
        financialTransaction: { createMany: vi.fn().mockResolvedValue({ count: 2 }) },
      };
      return cb(tx);
    });

    const res = await request(app)
      .post('/api/savings/payments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        savingsDueId: 1,
        amount: 500,
        paymentDate: '2026-02-10',
        paymentMethod: 'UPI',
        idempotencyKey: 'KEY-PARTIAL-1',
      });

    expect(res.statusCode).toBe(201);
    expect(res.body.data.receipt.receiptNumber).toBe('RCP-SAV-TEST');
    expect(res.body.data.updatedDue.status).toBe('PARTIAL');
  });

  it('Denies penalty waiver without penalties:waive permission (403)', async () => {
    const token = mockUserSession('GROUP_LEADER', ['penalties:read', 'penalties:write']);

    const res = await request(app)
      .post('/api/penalties/1/waive')
      .set('Authorization', `Bearer ${token}`)
      .send({ amountWaived: 50, waiverReason: 'Medical hardship' });

    expect(res.statusCode).toBe(403);
  });
});
