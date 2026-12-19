/**
 * Geographic & organizational Prisma `where` filters based on the authenticated user's role.
 */
export function districtScopeWhere(user) {
  if (user.roleCode === 'SUPER_ADMIN') return {};
  if (user.districtId) return { id: user.districtId };
  return { id: -1 };
}

export function talukaScopeWhere(user) {
  if (user.roleCode === 'SUPER_ADMIN') return {};
  if (user.roleCode === 'DISTRICT_MANAGER') {
    return user.districtId ? { districtId: user.districtId } : { id: -1 };
  }
  if (user.talukaId) return { id: user.talukaId };
  return { id: -1 };
}

export function villageScopeWhere(user) {
  if (user.roleCode === 'SUPER_ADMIN') return {};
  if (user.roleCode === 'DISTRICT_MANAGER') {
    return user.districtId ? { taluka: { districtId: user.districtId } } : { id: -1 };
  }
  if (user.roleCode === 'TALUKA_MANAGER') {
    return user.talukaId ? { talukaId: user.talukaId } : { id: -1 };
  }
  if (user.villageId) return { id: user.villageId };
  return { id: -1 };
}

export function groupScopeWhere(user) {
  switch (user.roleCode) {
    case 'SUPER_ADMIN':
      return {};
    case 'DISTRICT_MANAGER':
      return user.districtId
        ? { village: { taluka: { districtId: user.districtId } } }
        : { id: -1 };
    case 'TALUKA_MANAGER':
      return user.talukaId ? { village: { talukaId: user.talukaId } } : { id: -1 };
    case 'VILLAGE_AGENT':
      return user.villageId ? { villageId: user.villageId } : { id: -1 };
    case 'GROUP_LEADER':
    case 'MEMBER':
      return user.groupId ? { id: user.groupId } : { id: -1 };
    default:
      return { id: -1 };
  }
}

export function memberScopeWhere(user) {
  switch (user.roleCode) {
    case 'SUPER_ADMIN':
      return {};
    case 'DISTRICT_MANAGER':
      return user.districtId
        ? { memberships: { some: { group: { village: { taluka: { districtId: user.districtId } } } } } }
        : { id: -1 };
    case 'TALUKA_MANAGER':
      return user.talukaId
        ? { memberships: { some: { group: { village: { talukaId: user.talukaId } } } } }
        : { id: -1 };
    case 'VILLAGE_AGENT':
      return user.villageId
        ? { memberships: { some: { group: { villageId: user.villageId } } } }
        : { id: -1 };
    case 'GROUP_LEADER':
      return user.groupId ? { memberships: { some: { groupId: user.groupId } } } : { id: -1 };
    case 'MEMBER':
      return user.memberId ? { id: user.memberId } : { id: -1 };
    default:
      return { id: -1 };
  }
}
