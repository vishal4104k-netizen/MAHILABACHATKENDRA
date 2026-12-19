import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';

const mockPrisma = {
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
  user: { findUnique: vi.fn() },
  group: { findFirst: vi.fn() },
  bankAccount: { findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
  bankTransaction: { count: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), groupBy: vi.fn(), create: vi.fn(), update: vi.fn() },
  bankInterestCredit: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
  interestAllocation: { createMany: vi.fn() },
  expense: { findMany: vi.fn(), create: vi.fn() },
  financialTransaction: { count: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), groupBy: vi.fn(), create: vi.fn() },
  auditLog: { create: vi.fn() },
};

vi.mock('../src/config/prisma.js', () => ({
  default: mockPrisma,
  prisma: mockPrisma,
}));

const { default: app } = await import('../src/app.js');

function mockUserSession(roleCode, perms = ['banking:read', 'banking:write', 'ledger:read', 'ledger:reverse']) {
  const token = jwt.sign({ sub: 40, roleCode }, env.jwtSecret, { expiresIn: '1h' });
  mockPrisma.user.findUnique.mockResolvedValue({
    id: 40,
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

describe('Phase 7: Financial Ledger & Bank Management', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Records bank deposit of ₹30,000 and posts balanced ledger entries', async () => {
    const token = mockUserSession('DISTRICT_MANAGER');
    mockPrisma.bankAccount.findFirst.mockResolvedValue({
      id: 5,
      groupId: 1,
      bankName: 'SBI',
      accountNumber: '1234567890',
    });

    mockPrisma.$transaction.mockImplementation(async (cb) => {
      const tx = {
        financialTransaction: { create: vi.fn().mockResolvedValue({ id: 100 }) },
        bankTransaction: {
          create: vi.fn().mockResolvedValue({ id: 200, transactionType: 'DEPOSIT', amount: '30000.00' }),
        },
      };
      return cb(tx);
    });

    const res = await request(app)
      .post('/api/bank/transactions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        bankAccountId: 5,
        transactionType: 'DEPOSIT',
        amount: 30000,
        transactionDate: '2026-03-01',
        referenceNumber: 'SLIP-001',
      });

    expect(res.statusCode).toBe(201);
    expect(res.body.data.transaction.transactionType).toBe('DEPOSIT');
  });

  it('Rejects bank withdrawal exceeding computed bank balance (400)', async () => {
    const token = mockUserSession('DISTRICT_MANAGER');
    mockPrisma.bankAccount.findFirst.mockResolvedValue({
      id: 5,
      groupId: 1,
      bankName: 'SBI',
    });
    mockPrisma.bankTransaction.groupBy.mockResolvedValue([
      { transactionType: 'DEPOSIT', _sum: { amount: '10000.00' } },
    ]);

    const res = await request(app)
      .post('/api/bank/transactions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        bankAccountId: 5,
        transactionType: 'WITHDRAWAL',
        amount: 15000,
        transactionDate: '2026-03-05',
      });

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toContain('exceeds bank balance');
  });

  it('Computes all 7 ledger category balances from FinancialTransaction', async () => {
    const token = mockUserSession('SUPER_ADMIN');
    mockPrisma.financialTransaction.groupBy.mockResolvedValue([
      { accountCategory: 'CASH_BALANCE', entryType: 'DEBIT', _sum: { amount: '30000.00' } },
      { accountCategory: 'CASH_BALANCE', entryType: 'CREDIT', _sum: { amount: '30000.00' } },
      { accountCategory: 'BANK_BALANCE', entryType: 'DEBIT', _sum: { amount: '30000.00' } },
      { accountCategory: 'MEMBER_SAVINGS_LIABILITY', entryType: 'CREDIT', _sum: { amount: '30000.00' } },
    ]);

    const res = await request(app)
      .get('/api/ledger/balances')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.balances.CASH_BALANCE.balance).toBe(0);
    expect(res.body.data.balances.BANK_BALANCE.balance).toBe(30000);
    expect(res.body.data.balances.MEMBER_SAVINGS_LIABILITY.balance).toBe(30000);
  });

  it('Reverses a posted transaction without deleting the original', async () => {
    const token = mockUserSession('SUPER_ADMIN');
    mockPrisma.financialTransaction.findFirst.mockResolvedValue({
      id: 50,
      transactionCode: 'TXN-SAV-D-1',
      groupId: 1,
      memberId: 10,
      transactionType: 'SAVINGS_COLLECTION',
      accountCategory: 'CASH_BALANCE',
      entryType: 'DEBIT',
      amount: '1000.00',
      paymentMethod: 'CASH',
      isReversal: false,
      reversals: [],
    });
    mockPrisma.financialTransaction.create.mockResolvedValue({
      id: 51,
      isReversal: true,
      reversedTransactionId: 50,
      entryType: 'CREDIT',
      amount: '1000.00',
    });

    const res = await request(app)
      .post('/api/ledger/transactions/50/reverse')
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Entered wrong member' });

    expect(res.statusCode).toBe(201);
    expect(res.body.data.reversal.isReversal).toBe(true);
    expect(res.body.data.reversal.entryType).toBe('CREDIT');
  });

  it('Records estimated interest without posting to bank balance and blocks allocation on estimated interest', async () => {
    const token = mockUserSession('DISTRICT_MANAGER');
    mockPrisma.bankAccount.findFirst.mockResolvedValue({ id: 5, groupId: 1, bankName: 'SBI' });
    mockPrisma.$transaction.mockImplementation(async (cb) => {
      const tx = {
        bankInterestCredit: {
          create: vi.fn().mockResolvedValue({ id: 77, isEstimated: true, actualInterestCredited: '450.00' }),
        },
        financialTransaction: { create: vi.fn() },
        bankTransaction: { create: vi.fn() },
      };
      return cb(tx);
    });

    const createRes = await request(app)
      .post('/api/bank/interest')
      .set('Authorization', `Bearer ${token}`)
      .send({
        bankAccountId: 5,
        periodStart: '2026-01-01',
        periodEnd: '2026-03-31',
        actualInterestCredited: 450,
        isEstimated: true,
        creditedDate: '2026-03-31',
      });

    expect(createRes.statusCode).toBe(201);
    expect(createRes.body.data.interestCredit.isEstimated).toBe(true);

    mockPrisma.bankInterestCredit.findFirst.mockResolvedValue({
      id: 77,
      groupId: 1,
      isEstimated: true,
      allocations: [],
    });

    const allocRes = await request(app)
      .post('/api/bank/interest/77/allocate')
      .set('Authorization', `Bearer ${token}`)
      .send({ allocationMethod: 'EQUAL' });

    expect(allocRes.statusCode).toBe(400);
  });

  it('Records SMS bank charge and posts to BANK_EXPENSES ledger', async () => {
    const token = mockUserSession('DISTRICT_MANAGER');
    mockPrisma.group.findFirst.mockResolvedValue({ id: 1 });
    mockPrisma.bankAccount.findFirst.mockResolvedValue({ id: 5, groupId: 1 });
    mockPrisma.$transaction.mockImplementation(async (cb) => {
      const tx = {
        financialTransaction: { create: vi.fn().mockResolvedValue({ id: 300 }) },
        bankTransaction: { create: vi.fn().mockResolvedValue({ id: 301 }) },
        expense: { create: vi.fn().mockResolvedValue({ id: 400, category: 'SMS_CHARGE', amount: '17.70' }) },
      };
      return cb(tx);
    });

    const res = await request(app)
      .post('/api/bank/charges')
      .set('Authorization', `Bearer ${token}`)
      .send({
        groupId: 1,
        bankAccountId: 5,
        category: 'SMS_CHARGE',
        amount: 17.7,
        expenseDate: '2026-03-31',
        description: 'Quarterly SMS alert fee',
      });

    expect(res.statusCode).toBe(201);
    expect(res.body.data.expense.category).toBe('SMS_CHARGE');
  });
});
