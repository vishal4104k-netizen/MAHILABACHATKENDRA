import { PrismaClient, RoleCode } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const ROLES = [
  {
    code: RoleCode.SUPER_ADMIN,
    name: 'Super Admin',
    description: 'State-level administrator with full access across Gujarat.',
  },
  {
    code: RoleCode.DISTRICT_MANAGER,
    name: 'District Manager',
    description: 'Manages all talukas, villages, groups, and finances in an assigned district.',
  },
  {
    code: RoleCode.TALUKA_MANAGER,
    name: 'Taluka Manager',
    description: 'Manages all villages, groups, and finances in an assigned taluka.',
  },
  {
    code: RoleCode.VILLAGE_AGENT,
    name: 'Village Agent',
    description: 'Supports groups and member collections in an assigned village.',
  },
  {
    code: RoleCode.GROUP_LEADER,
    name: 'Group Leader',
    description: 'Manages her own savings group, collections, and loan recommendations.',
  },
  {
    code: RoleCode.MEMBER,
    name: 'Member',
    description: 'Views personal savings, penalties, loan schedules, and receipts.',
  },
  {
    code: RoleCode.PENDING_MEMBER,
    name: 'Pending Member',
    description: 'Newly registered user awaiting hierarchical approval and role assignment.',
  },
];

const PERMISSIONS = [
  { code: 'hierarchy:read', module: 'geography', description: 'View districts, talukas, villages' },
  { code: 'hierarchy:write', module: 'geography', description: 'Create/update districts, talukas, villages' },
  { code: 'groups:read', module: 'groups', description: 'View savings groups and policies' },
  { code: 'groups:write', module: 'groups', description: 'Create/update savings groups and policies' },
  { code: 'members:read', module: 'members', description: 'View member profiles and history' },
  { code: 'members:write', module: 'members', description: 'Create/update member profiles' },
  { code: 'savings:read', module: 'savings', description: 'View monthly savings dues and payments' },
  { code: 'savings:write', module: 'savings', description: 'Generate dues and record savings payments' },
  { code: 'penalties:read', module: 'penalties', description: 'View penalties' },
  { code: 'penalties:write', module: 'penalties', description: 'Charge or collect penalties' },
  { code: 'penalties:waive', module: 'penalties', description: 'Approve penalty waivers' },
  { code: 'banking:read', module: 'banking', description: 'View bank accounts, transactions, and interest' },
  { code: 'banking:write', module: 'banking', description: 'Record bank deposits, withdrawals, charges, and interest' },
  { code: 'loans:apply', module: 'loans', description: 'Submit loan applications' },
  { code: 'loans:approve', module: 'loans', description: 'Approve or reject loan applications' },
  { code: 'loans:disburse', module: 'loans', description: 'Disburse approved loans' },
  { code: 'loans:repay', module: 'loans', description: 'Record loan repayments' },
  { code: 'ledger:read', module: 'ledger', description: 'View financial ledger and balances' },
  { code: 'ledger:reverse', module: 'ledger', description: 'Reverse posted financial transactions' },
  { code: 'reports:read', module: 'reports', description: 'View and export financial reports' },
  { code: 'users:manage', module: 'users', description: 'Manage users and role assignments' },
  { code: 'approvals:manage', module: 'approvals', description: 'Approve or reject pending users' },
  { code: 'roles:assign', module: 'roles', description: 'Assign or revoke subordinate roles' },
  { code: 'memberships:manage', module: 'memberships', description: 'Approve group membership requests and invitations' },
  { code: 'audit:read', module: 'audit', description: 'View system audit logs' },
];

const ROLE_DEFAULT_PERMISSIONS = {
  DISTRICT_MANAGER: [
    'hierarchy:read',
    'hierarchy:write',
    'groups:read',
    'groups:write',
    'members:read',
    'members:write',
    'savings:read',
    'savings:write',
    'penalties:read',
    'penalties:write',
    'penalties:waive',
    'banking:read',
    'banking:write',
    'loans:apply',
    'loans:approve',
    'loans:disburse',
    'loans:repay',
    'ledger:read',
    'reports:read',
    'users:manage',
    'approvals:manage',
    'roles:assign',
    'memberships:manage',
    'audit:read',
  ],
  TALUKA_MANAGER: [
    'hierarchy:read',
    'hierarchy:write',
    'groups:read',
    'groups:write',
    'members:read',
    'members:write',
    'savings:read',
    'savings:write',
    'penalties:read',
    'penalties:write',
    'penalties:waive',
    'banking:read',
    'banking:write',
    'loans:apply',
    'loans:approve',
    'loans:disburse',
    'loans:repay',
    'ledger:read',
    'reports:read',
    'approvals:manage',
    'roles:assign',
    'memberships:manage',
  ],
  VILLAGE_AGENT: [
    'hierarchy:read',
    'groups:read',
    'groups:write',
    'members:read',
    'members:write',
    'savings:read',
    'savings:write',
    'penalties:read',
    'penalties:write',
    'banking:read',
    'loans:apply',
    'loans:repay',
    'ledger:read',
    'reports:read',
    'approvals:manage',
    'roles:assign',
    'memberships:manage',
  ],
  GROUP_LEADER: [
    'hierarchy:read',
    'groups:read',
    'members:read',
    'members:write',
    'savings:read',
    'savings:write',
    'penalties:read',
    'penalties:write',
    'banking:read',
    'banking:write',
    'loans:apply',
    'loans:repay',
    'ledger:read',
    'reports:read',
    'memberships:manage',
  ],
  MEMBER: ['hierarchy:read', 'groups:read', 'members:read', 'savings:read', 'penalties:read', 'loans:apply'],
  PENDING_MEMBER: [],
};

async function main() {
  console.log('Seeding roles and permissions...');

  for (const role of ROLES) {
    await prisma.role.upsert({
      where: { code: role.code },
      update: { name: role.name, description: role.description },
      create: role,
    });
  }

  for (const perm of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: perm.code },
      update: { module: perm.module, description: perm.description },
      create: perm,
    });
  }

  // Grant all permissions to SUPER_ADMIN by default
  const superAdminRole = await prisma.role.findUnique({ where: { code: RoleCode.SUPER_ADMIN } });
  const allPerms = await prisma.permission.findMany();

  if (superAdminRole) {
    for (const perm of allPerms) {
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: superAdminRole.id,
            permissionId: perm.id,
          },
        },
        update: {},
        create: {
          roleId: superAdminRole.id,
          permissionId: perm.id,
        },
      });
    }
  }

  const permByCode = new Map(allPerms.map((p) => [p.code, p]));
  for (const [roleCode, permCodes] of Object.entries(ROLE_DEFAULT_PERMISSIONS)) {
    const role = await prisma.role.findUnique({ where: { code: roleCode } });
    if (!role) continue;
    for (const code of permCodes) {
      const perm = permByCode.get(code);
      if (!perm) continue;
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: perm.id },
        },
        update: {},
        create: { roleId: role.id, permissionId: perm.id },
      });
    }
  }

  console.log(`Seeded ${ROLES.length} roles and ${PERMISSIONS.length} permissions.`);

  // Seed default Super Admin if no Super Admin exists yet
  if (superAdminRole) {
    const existingAdmin = await prisma.user.findFirst({
      where: { roleId: superAdminRole.id },
    });

    if (!existingAdmin) {
      const defaultEmail = process.env.SEED_ADMIN_EMAIL || 'admin@gmbk.gujarat.gov.in';
      const defaultPassword = process.env.SEED_ADMIN_PASSWORD || 'Admin@123456';
      const passwordHash = await bcrypt.hash(defaultPassword, 12);

      await prisma.user.create({
        data: {
          fullName: 'State Super Admin',
          email: defaultEmail,
          passwordHash,
          roleId: superAdminRole.id,
          isActive: true,
        },
      });
      console.log(`Seeded default Super Admin: ${defaultEmail}`);
    }
  }
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
