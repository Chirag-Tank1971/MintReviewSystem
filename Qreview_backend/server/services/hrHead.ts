import { getDbCollection } from '../db.js';
import { isHrHead, AuthenticatedRequest } from '../auth.js';

/**
 * The HR Head is whoever holds the "Head of Department" designation in the Human Resources
 * department. The account keeps the HR role plus an `hrHead` flag, which is what every
 * permission check reads. There is at most one.
 */
export function isHrDepartment(dept?: { name?: string; code?: string } | null): boolean {
  if (!dept) return false;
  return /human\s*resources/i.test(dept.name || '') || String(dept.code || '').trim().toUpperCase() === 'HR';
}

export function isHodDesignation(des?: { name?: string } | null): boolean {
  return /head\s+of\s+department/i.test(des?.name || '');
}

export function isHrHeadPost(dept?: { name?: string; code?: string } | null, des?: { name?: string } | null): boolean {
  return isHrDepartment(dept) && isHodDesignation(des);
}

/**
 * Who may appoint the HR Head, and is the seat free? Only the Super Admin or the sitting HR Head
 * can appoint, and only one person can hold it. `targetUserId` is the person being appointed
 * (so they do not count as "the current head").
 */
export async function checkHrHeadAppointment(
  req: AuthenticatedRequest,
  targetUserId?: string
): Promise<{ status: number; message: string } | null> {
  if (!(req.userRole === 'SUPER_ADMIN' || isHrHead(req.user))) {
    return { status: 403, message: 'Only the Super Admin or the HR Head can appoint the HR Head.' };
  }
  const query: Record<string, unknown> = { role: 'HR', hrHead: true, active: { $ne: false } };
  if (targetUserId) query.id = { $ne: targetUserId };
  const current = await getDbCollection('users').findOne(query);
  if (current) {
    return {
      status: 409,
      message: `${current.name} is already the HR Head. Change their designation first, then appoint the new HR Head.`,
    };
  }
  return null;
}
