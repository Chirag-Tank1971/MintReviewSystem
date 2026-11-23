/**
 * The HR Head is whoever holds the "Head of Department" designation in the Human Resources
 * department. Mirrors the rule in the backend (server/services/hrHead.ts).
 */
export function isHrHeadPost(
  dept?: { name?: string; code?: string } | null,
  des?: { name?: string } | null
): boolean {
  if (!dept || !des) return false;
  const inHr = /human\s*resources/i.test(dept.name || '') || String(dept.code || '').trim().toUpperCase() === 'HR';
  return inHr && /head\s+of\s+department/i.test(des.name || '');
}
