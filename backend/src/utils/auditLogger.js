import prisma from '../config/prisma.js';

/**
 * Records an immutable audit trail entry.
 * Failures are logged to stderr so primary business transactions are not silently masked.
 */
export async function logAudit({
  userId = null,
  action,
  entityType,
  entityId = null,
  oldValues = null,
  newValues = null,
  req = null,
}) {
  try {
    await prisma.auditLog.create({
      data: {
        userId,
        action,
        entityType,
        entityId: entityId !== null && entityId !== undefined ? String(entityId) : null,
        oldValues,
        newValues,
        ipAddress: req ? req.ip || req.socket?.remoteAddress || null : null,
        userAgent: req ? req.get('user-agent') || null : null,
      },
    });
  } catch (err) {
    console.error('Audit log error:', err.message);
  }
}
