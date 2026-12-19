import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';

const mockPrisma = {
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
  user: { findUnique: vi.fn() },
  group: { findFirst: vi.fn(), update: vi.fn() },
  member: { count: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
  groupMembership: { create: vi.fn() },
  savingsPayment: { aggregate: vi.fn() },
  penalty: { aggregate: vi.fn() },
  auditLog: { create: vi.fn() },
};

vi.mock('../src/config/prisma.js', () => ({
  default: mockPrisma,
  prisma: mockPrisma,
}));

const { default: app } = await import('../src/app.js');

function mockUserSession(roleCode, overrides = {}) {
  const token = jwt.sign({ sub: 20, roleCode }, env.jwtSecret, { expiresIn: '1h' });
  mockPrisma.user.findUnique.mockResolvedValue({
    id: 20,
    fullName: 'Agent',
    email: 'agent@gmbk.in',
    phone: null,
    isActive: true,
    districtId: null,
    talukaId: null,
    villageId: null,
    groupId: null,
    memberId: null,
    ...overrides,
    role: {
      id: 4,
      code: roleCode,
      name: roleCode,
      permissions: [
        { permission: { code: 'members:read' } },
        { permission: { code: 'members:write' } },
      ],
    },
  });
  return token;
}

describe('Phase 5: Member Management', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Creates member connected to authorized group in a transaction', async () => {
    const token = mockUserSession('VILLAGE_AGENT', { villageId: 3 });
    mockPrisma.group.findFirst.mockResolvedValue({ id: 12, villageId: 3 });
    mockPrisma.member.findUnique.mockResolvedValue(null);
    mockPrisma.$transaction.mockImplementation(async (cb) => {
      const tx = {
        member: {
          create: vi.fn().mockResolvedValue({ id: 50, memberCode: 'MEM-001', fullName: 'Sita Patel' }),
        },
        groupMembership: { create: vi.fn().mockResolvedValue({ id: 1 }) },
        group: { update: vi.fn() },
      };
      return cb(tx);
    });

    const res = await request(app)
      .post('/api/members')
      .set('Authorization', `Bearer ${token}`)
      .send({
        memberCode: 'mem-001',
        fullName: 'Sita Patel',
        contactNumber: '9876543210',
        groupId: 12,
        joiningDate: '2026-02-01',
        isGroupLeader: true,
      });

    expect(res.statusCode).toBe(201);
    expect(res.body.data.member.memberCode).toBe('MEM-001');
  });

  it('Rejects member creation if group is outside authorized scope (403)', async () => {
    const token = mockUserSession('VILLAGE_AGENT', { villageId: 3 });
    mockPrisma.group.findFirst.mockResolvedValue(null);

    const res = await request(app)
      .post('/api/members')
      .set('Authorization', `Bearer ${token}`)
      .send({
        memberCode: 'MEM-002',
        fullName: 'GeetaBen',
        contactNumber: '9876543211',
        groupId: 999,
        joiningDate: '2026-02-01',
      });

    expect(res.statusCode).toBe(403);
  });

  it('Returns member financial profile with savings and penalty aggregations', async () => {
    const token = mockUserSession('SUPER_ADMIN');
    mockPrisma.member.findFirst.mockResolvedValue({
      id: 50,
      memberCode: 'MEM-001',
      fullName: 'Sita Patel',
      memberships: [],
      penalties: [],
      loans: [],
      loanRepayments: [],
    });
    mockPrisma.savingsPayment.aggregate.mockResolvedValue({ _sum: { amount: '12000.00' } });
    mockPrisma.penalty.aggregate.mockResolvedValue({
      _sum: { amountCharged: '100.00', amountCollected: '50.00', amountWaived: '0.00' },
    });

    const res = await request(app)
      .get('/api/members/50')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.summary.totalSavings).toBe('12000.00');
    expect(res.body.data.summary.totalPenaltyCollected).toBe('50.00');
  });
});
