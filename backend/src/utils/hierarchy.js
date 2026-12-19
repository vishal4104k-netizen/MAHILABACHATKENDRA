export const ROLE_RANK = {
  SUPER_ADMIN: 6,
  DISTRICT_MANAGER: 5,
  TALUKA_MANAGER: 4,
  VILLAGE_AGENT: 3,
  GROUP_LEADER: 2,
  MEMBER: 1,
  PENDING_MEMBER: 0,
};

/**
 * Checks if `actorRoleCode` is authorized to assign or approve `targetRoleCode`.
 * Strictly enforces hierarchical delegation: a user can only assign roles below their own level.
 */
export function canAssignRole(actorRoleCode, targetRoleCode) {
  const actorRank = ROLE_RANK[actorRoleCode];
  const targetRank = ROLE_RANK[targetRoleCode];
  if (actorRank === undefined || targetRank === undefined) return false;
  if (targetRoleCode === 'PENDING_MEMBER') return false;
  if (actorRoleCode === 'SUPER_ADMIN') return true;
  if (actorRoleCode === 'MEMBER' || actorRoleCode === 'PENDING_MEMBER') return false;
  return actorRank > targetRank;
}

/**
 * Validates that the target geographic/group scope falls within the actor's authorized scope.
 */
export function validateActorScope(actor, { districtId, talukaId, villageId, groupId }) {
  switch (actor.roleCode) {
    case 'SUPER_ADMIN':
      return { valid: true };
    case 'DISTRICT_MANAGER':
      if (!actor.districtId) return { valid: false, reason: 'District Manager has no assigned district' };
      if (districtId && districtId !== actor.districtId) {
        return { valid: false, reason: 'Cannot assign or approve users outside your assigned district' };
      }
      return { valid: true };
    case 'TALUKA_MANAGER':
      if (!actor.talukaId) return { valid: false, reason: 'Taluka Manager has no assigned taluka' };
      if (talukaId && talukaId !== actor.talukaId) {
        return { valid: false, reason: 'Cannot assign or approve users outside your assigned taluka' };
      }
      return { valid: true };
    case 'VILLAGE_AGENT':
      if (!actor.villageId) return { valid: false, reason: 'Village Agent has no assigned village' };
      if (villageId && villageId !== actor.villageId) {
        return { valid: false, reason: 'Cannot assign or approve users outside your assigned village' };
      }
      return { valid: true };
    case 'GROUP_LEADER':
      if (!actor.groupId) return { valid: false, reason: 'Group Leader has no assigned group' };
      if (groupId && groupId !== actor.groupId) {
        return { valid: false, reason: 'Cannot manage users outside your assigned group' };
      }
      return { valid: true };
    default:
      return { valid: false, reason: 'Insufficient role privileges' };
  }
}

/**
 * Builds a Prisma `where` clause for User queries scoped to the actor's hierarchy.
 */
export function subordinateUserScopeWhere(actor) {
  switch (actor.roleCode) {
    case 'SUPER_ADMIN':
      return {};
    case 'DISTRICT_MANAGER':
      return actor.districtId ? { districtId: actor.districtId } : { id: -1 };
    case 'TALUKA_MANAGER':
      return actor.talukaId ? { talukaId: actor.talukaId } : { id: -1 };
    case 'VILLAGE_AGENT':
      return actor.villageId ? { villageId: actor.villageId } : { id: -1 };
    case 'GROUP_LEADER':
      return actor.groupId
        ? { OR: [{ groupId: actor.groupId }, { requestedGroupId: actor.groupId }] }
        : { id: -1 };
    default:
      return { id: actor.id };
  }
}
