import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';

const mockPrisma = {
  $queryRaw: vi.fn(),
  user: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  role: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
  },
  userApproval: {
    findFirst: vi.fn().mockResolvedValue(null),
  },
  notification: {
    findMany: vi.fn().mockResolvedValue([]),
  },
  auditLog: {
    create: vi.fn(),
  },
};

vi.mock('../src/config/prisma.js', () => ({
  default: mockPrisma,
  prisma: mockPrisma,
}));

const { default: app } = await import('../src/app.js');

describe('Phase 3: Authentication & RBAC', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('POST /api/auth/login succeeds with valid credentials', async () => {
    const passwordHash = await bcrypt.hash('Secret@123', 10);
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 1,
      fullName: 'State Super Admin',
      email: 'admin@gmbk.gujarat.gov.in',
      phone: null,
      passwordHash,
      isActive: true,
      districtId: null,
      talukaId: null,
      villageId: null,
      groupId: null,
      memberId: null,
      role: {
        id: 1,
        code: 'SUPER_ADMIN',
        name: 'Super Admin',
        permissions: [{ permission: { code: 'users:manage' } }],
      },
    });
    mockPrisma.user.update.mockResolvedValue({});

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@gmbk.gujarat.gov.in', password: 'Secret@123' });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeTruthy();
    expect(res.body.data.user.roleCode).toBe('SUPER_ADMIN');
    expect(res.body.data.user.passwordHash).toBeUndefined();
  });

  it('POST /api/auth/login rejects invalid password with 401', async () => {
    const passwordHash = await bcrypt.hash('Secret@123', 10);
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 1,
      email: 'admin@gmbk.gujarat.gov.in',
      passwordHash,
      isActive: true,
      role: { id: 1, code: 'SUPER_ADMIN', name: 'Super Admin', permissions: [] },
    });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@gmbk.gujarat.gov.in', password: 'WrongPassword' });

    expect(res.statusCode).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('POST /api/auth/login rejects deactivated user with 403', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 2,
      email: 'inactive@gmbk.gujarat.gov.in',
      passwordHash: 'hash',
      isActive: false,
      role: { id: 6, code: 'MEMBER', name: 'Member', permissions: [] },
    });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'inactive@gmbk.gujarat.gov.in', password: 'Secret@123' });

    expect(res.statusCode).toBe(403);
  });

  it('GET /api/auth/me returns 401 without token', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.statusCode).toBe(401);
  });

  it('GET /api/auth/me returns user profile with valid token', async () => {
    const token = jwt.sign({ sub: 1, roleCode: 'SUPER_ADMIN' }, env.jwtSecret, { expiresIn: '1h' });
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 1,
      fullName: 'State Super Admin',
      email: 'admin@gmbk.gujarat.gov.in',
      phone: null,
      isActive: true,
      districtId: null,
      talukaId: null,
      villageId: null,
      groupId: null,
      memberId: null,
      role: {
        id: 1,
        code: 'SUPER_ADMIN',
        name: 'Super Admin',
        permissions: [{ permission: { code: 'users:manage' } }],
      },
    });

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.user.email).toBe('admin@gmbk.gujarat.gov.in');
  });

  it('GET /api/users denies MEMBER role without users:manage permission (403)', async () => {
    const token = jwt.sign({ sub: 5, roleCode: 'MEMBER' }, env.jwtSecret, { expiresIn: '1h' });
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 5,
      fullName: 'Member User',
      email: 'member@example.com',
      phone: null,
      isActive: true,
      districtId: 1,
      talukaId: 1,
      villageId: 1,
      groupId: 1,
      memberId: 10,
      role: {
        id: 6,
        code: 'MEMBER',
        name: 'Member',
        permissions: [{ permission: { code: 'savings:read' } }],
      },
    });

    const res = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(403);
    expect(res.body.message).toContain('Forbidden');
  });
});
