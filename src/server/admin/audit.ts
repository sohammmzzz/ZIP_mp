import 'server-only';
import type { Db } from '@/server/levels/store';

/** Append to admin_audit_log (PLAN §7.1). Never throws: an audit failure must not undo a change. */
export async function writeAudit(db: Db, adminId: string, action: string, details?: Record<string, unknown>): Promise<void> {
  const { error } = await db.from('admin_audit_log').insert({ admin_id: adminId, action, details: details ?? null });
  if (error) console.error('[admin] audit log write failed', action, error.message);
}
