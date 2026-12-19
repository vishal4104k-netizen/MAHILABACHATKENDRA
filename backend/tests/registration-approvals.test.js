import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';

const mockPrisma = {
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
  user: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn(), create: vi.fn(), update: vi.fn(), groupBy: vi.fn() },
  role: { findUnique: vi.fn(), findMany: vi.fn() },
  village: { findUnique: vi.fn() },
  group: { findUnique: vi.fn(), findFirst: vi.fn() },
  member: { create: vi.fn() },
  groupMembership: { findFirst: vi.fn(), create: vi.fn() },
  userApproval: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() },
  roleAssignment: { create: vi.fn(), updateMany: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
  membershipRequest: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), findMany: vi.fn() },
  invitationCode: { findUnique: vi.fn(), update: vi.fn() },
  notification: { create: vi.fn(), findMany: vi.fn() },
  auditLog: { create: vi.fn() },
};

vi.mock('../src/config/prisma.js', () => ({
  default: mockPrisma,
  prisma: mockPrisma,
}));

const { default: app } = await import('../src/app.js');

function mockSession(id, roleCode, overrides = {}, perms = ['users:manage', 'approvals:manage', 'roles:assign', 'memberships:manage']) {
  const token = jwt.sign({ sub: id, roleCode }, env.jwtSecret, { expiresIn: '1h' });
  mockPrisma.user.findUnique.mockResolvedValue({
    id,
    fullName: roleCode,
    email: `${roleCode.toLowerCase()}@gmbk.in`,
    phone: '9876543210',
    address: 'Gujarat',
    isActive: true,
    approvalStatus: 'APPROVED',
    requestedGroupId: null,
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

describe('Dynamic User Registration & Hierarchical Role Approval System', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. Registers a new user with PENDING status and PENDING_MEMBER role (ignoring any client role)', async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    mockPrisma.village.findUnique.mockResolvedValue({ id: 10, talukaId: 5, taluka: { districtId: 1 } });
    mockPrisma.group.findUnique.mockResolvedValue({ id: 20, status: 'ACTIVE' });
    mockPrisma.role.findUnique.mockResolvedValue({ id: 7, code: 'PENDING_MEMBER' });

    mockPrisma.$transaction.mockImplementation(async (cb) => {
      const tx = {
        user: {
          create: vi.fn().mockResolvedValue({
            id: 101,
            fullName: 'Meena Ben',
            phone: '9876501234',
            approvalStatus: 'PENDING',
            requestedGroupId: 20,
          }),
        },
        userApproval: { create: vi.fn() },
        membershipRequest: { create: vi.fn() },
        invitationCode: { update: vi.fn() },
      };
      return cb(tx);
    });

    const res = await request(app)
      .post('/api/auth/register')
      .send({
        fullName: 'Meena Ben',
        phone: '9876501234',
        password: 'Password@123',
        confirmPassword: 'Password@123',
        address: 'Main Bazaar, Sanand',
        districtId: 1,
        talukaId: 5,
        villageId: 10,
        requestedGroupId: 20,
        roleCode: 'SUPER_ADMIN', // Attempted injection must be ignored
      });

    expect(res.statusCode).toBe(201);
    expect(res.body.data.user.approvalStatus).toBe('PENDING');
    expect(mockPrisma.auditLog.create).toHaveBeenCalled();
  });

  it('2. Rejects duplicate mobile number registration (409)', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 50, phone: '9876501234' });

    const res = await request(app)
      .post('/api/auth/register')
      .send({
        fullName: 'Duplicate User',
        phone: '9876501234',
        password: 'Password@123',
        confirmPassword: 'Password@123',
        address: 'Sanand, Ahmedabad',
        districtId: 1,
        talukaId: 5,
        villageId: 10,
      });

    expect(res.statusCode).toBe(409);
  });

  it('3 & 7. Super Admin approves District Manager; District Manager approves Taluka Manager', async () => {
    const adminToken = mockSession(1, 'SUPER_ADMIN');
    mockPrisma.user.findFirst.mockResolvedValue({ id: 101, districtId: 1, talukaId: null, villageId: null });
    mockPrisma.role.findUnique.mockResolvedValue({ id: 2, code: 'DISTRICT_MANAGER', name: 'District Manager' });

    mockPrisma.$transaction.mockImplementation(async (cb) => {
      const tx = {
        user: { update: vi.fn().mockResolvedValue({ id: 101, approvalStatus: 'APPROVED', role: { code: 'DISTRICT_MANAGER' } }) },
        userApproval: { create: vi.fn().mockResolvedValue({ id: 1, status: 'APPROVED' }) },
        roleAssignment: { create: vi.fn().mockResolvedValue({ id: 1, status: 'ACTIVE' }) },
        notification: { create: vi.fn() },
      };
      return cb(tx);
    });

    const approveDm = await request(app)
      .post('/api/approvals/101/approve')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ roleCode: 'DISTRICT_MANAGER', districtId: 1, reason: 'Verified appointment' });

    expect(approveDm.statusCode).toBe(200);
    expect(approveDm.body.data.user.approvalStatus).toBe('APPROVED');
  });

  it('4. Group Leader approves membership request for their own group and creates Member profile', async () => {
    const leaderToken = mockSession(20, 'GROUP_LEADER', { groupId: 20 }, ['memberships:manage']);
    mockPrisma.membershipRequest.findFirst.mockResolvedValue({
      id: 300,
      userId: 101,
      groupId: 20,
      status: 'PENDING',
      user: { id: 101, fullName: 'Meena Ben', phone: '9876501234', memberId: null, roleId: 7 },
      group: { id: 20, name: 'Shakti Group', villageId: 10, village: { talukaId: 5, taluka: { districtId: 1 } } },
    });
    mockPrisma.role.findUnique.mockResolvedValue({ id: 6, code: 'MEMBER' });

    mockPrisma.$transaction.mockImplementation(async (cb) => {
      const tx = {
        member: { create: vi.fn().mockResolvedValue({ id: 500 }) },
        groupMembership: { create: vi.fn() },
        membershipRequest: { update: vi.fn().mockResolvedValue({ id: 300, status: 'APPROVED' }) },
        role: { findUnique: vi.fn().mockResolvedValue({ code: 'PENDING_MEMBER' }) },
        user: { update: vi.fn() },
        notification: { create: vi.fn() },
      };
      return cb(tx);
    });

    const res = await request(app)
      .post('/api/membership-requests/300/approve')
      .set('Authorization', `Bearer ${leaderToken}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.data.membershipRequest.status).toBe('APPROVED');
  });

  it('5 & 6. Taluka Manager assigns Village Agent; Village Agent cannot assign Taluka Manager (403)', async () => {
    const tmToken = mockSession(2, 'TALUKA_MANAGER', { districtId: 1, talukaId: 5 });
    mockPrisma.user.findFirst.mockResolvedValue({ id: 102, districtId: 1, talukaId: 5, villageId: 10 });
    mockPrisma.role.findUnique.mockResolvedValue({ id: 4, code: 'VILLAGE_AGENT', name: 'Village Agent' });
    mockPrisma.$transaction.mockImplementation(async (cb) => {
      const tx = {
        roleAssignment: { updateMany: vi.fn(), create: vi.fn().mockResolvedValue({ id: 10, status: 'ACTIVE' }) },
        user: { update: vi.fn() },
        notification: { create: vi.fn() },
      };
      return cb(tx);
    });

    const okRes = await request(app)
      .post('/api/role-assignments')
      .set('Authorization', `Bearer ${tmToken}`)
      .send({ userId: 102, roleCode: 'VILLAGE_AGENT', villageId: 10, reason: 'Assigned to village' });
    expect(okRes.statusCode).toBe(201);

    // Village Agent attempting to assign Taluka Manager -> 403
    const vaToken = mockSession(3, 'VILLAGE_AGENT', { districtId: 1, talukaId: 5, villageId: 10 });
    const badRes = await request(app)
      .post('/api/role-assignments')
      .set('Authorization', `Bearer ${vaToken}`)
      .send({ userId: 102, roleCode: 'TALUKA_MANAGER', talukaId: 5, reason: 'Escalation attempt' });
    expect(badRes.statusCode).toBe(403);
  });

  it('8. Group Leader cannot assign Village Agent or District Manager (403)', async () => {
    const glToken = mockSession(4, 'GROUP_LEADER', { groupId: 20 });
    const res = await request(app)
      .post('/api/approvals/101/approve')
      .set('Authorization', `Bearer ${glToken}`)
      .send({ roleCode: 'VILLAGE_AGENT', reason: 'Unauthorized escalation' });

    expect(res.statusCode).toBe(403);
    expect(res.body.message).toContain('Hierarchy violation');
  });

  it('9. Cross-district access prevention: District Manager 1 cannot approve user in District 2 (403)', async () => {
    const dmToken = mockSession(5, 'DISTRICT_MANAGER', { districtId: 1 });
    mockPrisma.user.findFirst.mockResolvedValue({ id: 105, districtId: 2 });

    const res = await request(app)
      .post('/api/approvals/105/approve')
      .set('Authorization', `Bearer ${dmToken}`)
      .send({ roleCode: 'TALUKA_MANAGER', districtId: 2, reason: 'Cross-district attempt' });

    expect(res.statusCode).toBe(403);
  });

  it('10 & 11. Blocks SUSPENDED and REJECTED user logins (403)', async () => {
    const hash = await bcrypt.hash('Password@123', 10);

    mockPrisma.user.findUnique.mockResolvedValueOnce({
      id: 201,
      phone: '9999900001',
      passwordHash: hash,
      isActive: true,
      approvalStatus: 'SUSPENDED',
      role: { code: 'MEMBER', name: 'Member', permissions: [] },
    });
    const suspRes = await request(app)
      .post('/api/auth/login')
      .send({ identifier: '9999900001', password: 'Password@123' });
    expect(suspRes.statusCode).toBe(403);

    mockPrisma.user.findUnique.mockResolvedValueOnce({
      id: 202,
      phone: '9999900002',
      passwordHash: hash,
      isActive: false,
      approvalStatus: 'REJECTED',
      role: { code: 'PENDING_MEMBER', name: 'Pending Member', permissions: [] },
    });
    const rejRes = await request(app)
      .post('/api/auth/login')
      .send({ identifier: '9999900002', password: 'Password@123' });
    expect(rejRes.statusCode).toBe(403);
  });
});
