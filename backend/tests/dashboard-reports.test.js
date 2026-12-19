import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';

const mockPrisma = {
  $queryRaw: vi.fn(),
  user: { findUnique: vi.fn() },
  district: { count: vi.fn() },
  taluka: { count: vi.fn() },
  village: { count: vi.fn() },
  group: { count: vi.fn(), findMany: vi.fn() },
  member: { count: vi.fn() },
  financialTransaction: { groupBy: vi.fn() },
  bankInterestCredit: { aggregate: vi.fn() },
  savingsDue: { aggregate: vi.fn() },
  savingsPayment: { aggregate: vi.fn(), findMany: vi.fn() },
  penalty: { aggregate: vi.fn() },
  loan: { aggregate: vi.fn(), findMany: vi.fn() },
  loanRepaymentSchedule: { count: vi.fn() },
  auditLog: { count: vi.fn(), findMany: vi.fn() },
};

vi.mock('../src/config/prisma.js', () => ({
  default: mockPrisma,
  prisma: mockPrisma,
}));

const { default: app } = await import('../src/app.js');

function mockUserSession(roleCode, overrides = {}, perms = ['reports:read', 'audit:read']) {
  const token = jwt.sign({ sub: 70, roleCode }, env.jwtSecret, { expiresIn: '1h' });
  mockPrisma.user.findUnique.mockResolvedValue({
    id: 70,
    fullName: 'Admin',
    email: 'admin@gmbk.in',
    phone: null,
    isActive: true,
    districtId: null,
    talukaId: null,
    villageId: null,
    groupId: null,
    memberId: null,
    ...overrides,
    role: {
      id: 1,
      code: roleCode,
      name: roleCode,
      permissions: perms.map((code) => ({ permission: { code } })),
    },
  });
  return token;
}

describe('Phase 11: Dashboards, Reports & Exports', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET /api/dashboard returns real aggregated metrics for SUPER_ADMIN', async () => {
    const token = mockUserSession('SUPER_ADMIN');
    mockPrisma.district.count.mockResolvedValue(33);
    mockPrisma.taluka.count.mockResolvedValue(252);
    mockPrisma.village.count.mockResolvedValue(1200);
    mockPrisma.group.count.mockResolvedValue(500);
    mockPrisma.member.count.mockResolvedValue(5000);
    mockPrisma.financialTransaction.groupBy.mockResolvedValue([
      { accountCategory: 'MEMBER_SAVINGS_LIABILITY', entryType: 'CREDIT', _sum: { amount: '500000.00' } },
      { accountCategory: 'BANK_BALANCE', entryType: 'DEBIT', _sum: { amount: '450000.00' } },
    ]);
    mockPrisma.bankInterestCredit.aggregate.mockResolvedValue({ _sum: { actualInterestCredited: '12500.00' } });
    mockPrisma.savingsDue.aggregate.mockResolvedValue({ _sum: { amountDue: '100000.00', amountPaid: '80000.00' } });
    mockPrisma.loan.aggregate.mockResolvedValue({ _sum: { principalAmount: '200000.00' }, _count: { id: 20 } });
    mockPrisma.loanRepaymentSchedule.count.mockResolvedValue(4);
    mockPrisma.savingsPayment.findMany.mockResolvedValue([
      { paymentDate: new Date('2026-01-10'), amount: '10000.00' },
    ]);

    const res = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.counts.districts).toBe(33);
    expect(res.body.data.financials.totalSavings).toBe(500000);
    expect(res.body.data.financials.pendingCollections).toBe(20000);
    expect(res.body.data.monthlyTrend).toHaveLength(1);
  });

  it('GET /api/reports/financial/csv exports CSV attachment', async () => {
    const token = mockUserSession('SUPER_ADMIN');
    mockPrisma.group.findMany.mockResolvedValue([
      {
        id: 1,
        groupCode: 'GMBK-001',
        name: 'Shakti Group',
        village: { name: 'Sanand', taluka: { name: 'Sanand', district: { name: 'Ahmedabad' } } },
        _count: { memberships: 10 },
      },
    ]);
    mockPrisma.financialTransaction.groupBy.mockResolvedValue([
      { accountCategory: 'MEMBER_SAVINGS_LIABILITY', entryType: 'CREDIT', _sum: { amount: '30000.00' } },
    ]);

    const res = await request(app)
      .get('/api/reports/financial/csv')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.text).toContain('GMBK-001');
    expect(res.text).toContain('Shakti Group');
  });

  it('GET /api/reports/financial/pdf exports valid PDF document', async () => {
    const token = mockUserSession('SUPER_ADMIN');
    mockPrisma.group.findMany.mockResolvedValue([]);

    const res = await request(app)
      .get('/api/reports/financial/pdf')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
  });
});
