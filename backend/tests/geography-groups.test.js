import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';

const mockPrisma = {
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
  user: { findUnique: vi.fn() },
  district: { count: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
  taluka: { count: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
  village: { count: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
  group: { count: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
  groupPolicy: { updateMany: vi.fn(), create: vi.fn() },
  auditLog: { create: vi.fn() },
};

vi.mock('../src/config/prisma.js', () => ({
  default: mockPrisma,
  prisma: mockPrisma,
}));

const { default: app } = await import('../src/app.js');

function mockUserSession(roleCode, overrides = {}) {
  const token = jwt.sign({ sub: 10, roleCode }, env.jwtSecret, { expiresIn: '1h' });
  mockPrisma.user.findUnique.mockResolvedValue({
    id: 10,
    fullName: 'Test User',
    email: 'test@gmbk.in',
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
      permissions: [
        { permission: { code: 'hierarchy:read' } },
        { permission: { code: 'hierarchy:write' } },
        { permission: { code: 'groups:read' } },
        { permission: { code: 'groups:write' } },
      ],
    },
  });
  return token;
}

describe('Phase 4: District, Taluka, Village & Group Management', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('SUPER_ADMIN can create a District', async () => {
    const token = mockUserSession('SUPER_ADMIN');
    mockPrisma.district.findFirst.mockResolvedValue(null);
    mockPrisma.district.create.mockResolvedValue({ id: 1, code: 'AHD', name: 'Ahmedabad' });

    const res = await request(app)
      .post('/api/districts')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'ahd', name: 'Ahmedabad' });

    expect(res.statusCode).toBe(201);
    expect(res.body.data.district.code).toBe('AHD');
  });

  it('DISTRICT_MANAGER cannot create a District (403)', async () => {
    const token = mockUserSession('DISTRICT_MANAGER', { districtId: 1 });
    const res = await request(app)
      .post('/api/districts')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'SRT', name: 'Surat' });

    expect(res.statusCode).toBe(403);
  });

  it('DISTRICT_MANAGER cannot create a Group in another district (403)', async () => {
    const token = mockUserSession('DISTRICT_MANAGER', { districtId: 1 });
    mockPrisma.village.findUnique.mockResolvedValue({
      id: 5,
      talukaId: 2,
      taluka: { id: 2, districtId: 2 },
    });

    const res = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${token}`)
      .send({
        groupCode: 'GMBK-001',
        name: 'Shakti Mahila Mandal',
        villageId: 5,
        registrationDate: '2026-01-15',
        policy: {
          monthlySavingsAmount: 1000,
          monthlyDueDay: 10,
          penaltyType: 'FIXED',
          penaltyAmount: 50,
          gracePeriodDays: 5,
          minSavingsMonthsForLoan: 12,
        },
      });

    expect(res.statusCode).toBe(403);
  });

  it('Creates Group and GroupPolicy in a transaction when within authorized scope', async () => {
    const token = mockUserSession('DISTRICT_MANAGER', { districtId: 1 });
    mockPrisma.village.findUnique.mockResolvedValue({
      id: 5,
      talukaId: 2,
      taluka: { id: 2, districtId: 1 },
    });
    mockPrisma.group.findUnique.mockResolvedValue(null);
    mockPrisma.$transaction.mockImplementation(async (cb) => {
      const tx = {
        group: {
          create: vi.fn().mockResolvedValue({ id: 100, groupCode: 'GMBK-001', name: 'Shakti Mahila Mandal' }),
        },
        groupPolicy: {
          create: vi.fn().mockResolvedValue({ id: 200, monthlySavingsAmount: '1000.00' }),
        },
      };
      return cb(tx);
    });

    const res = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${token}`)
      .send({
        groupCode: 'gmbk-001',
        name: 'Shakti Mahila Mandal',
        villageId: 5,
        registrationDate: '2026-01-15',
        policy: {
          monthlySavingsAmount: 1000,
          monthlyDueDay: 10,
          penaltyType: 'FIXED',
          penaltyAmount: 50,
          gracePeriodDays: 5,
          minSavingsMonthsForLoan: 12,
        },
      });

    expect(res.statusCode).toBe(201);
    expect(res.body.data.group.groupCode).toBe('GMBK-001');
    expect(res.body.data.group.policies).toHaveLength(1);
  });
});
