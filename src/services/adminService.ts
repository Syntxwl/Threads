import type {
  AdminAuditLogRow,
  AdminAuditLogWithActorRow,
  AdminDashboardStats,
  AdminReportListItem,
  AdminSystemHealth,
  AdminUserDetails,
  AdminUserListItem,
  MyRoleInfo,
  PostRow,
  ReportStatus,
  UserRoleType,
} from '../types/database';
import { formatSupabaseError, getSupabase, type SupabaseRequestErrorCode } from './supabaseClient';

async function extractFunctionErrorMessage(error: unknown, fallback: string): Promise<string> {
  if (error && typeof error === 'object') {
    const errObj = error as { message?: string; context?: Response };
    if (errObj.context && typeof errObj.context.json === 'function') {
      try {
        const body = (await errObj.context.clone().json()) as { error?: string; message?: string };
        if (typeof body?.error === 'string' && body.error.trim()) return body.error;
        if (typeof body?.message === 'string' && body.message.trim()) return body.message;
      } catch {
        // Fallback to message below
      }
    }
    if (typeof errObj.message === 'string' && errObj.message.trim()) {
      if (/failed to send a request to the edge function/i.test(errObj.message)) {
        return 'Серверная функция delete-account ещё не развёрнута в Supabase Edge Functions.';
      }
      return errObj.message;
    }
  }
  return fallback;
}

export interface AdminResult<T = undefined> {
  ok: boolean;
  data?: T;
  code?: SupabaseRequestErrorCode;
  message?: string;
}

/**
 * Server-verified SUPER_ADMIN API wrapper.
 * Zero client-side email bypass, zero localStorage trust, zero mock statistics.
 * Every privileged RPC validates public.is_super_admin(auth.uid()) inside PostgreSQL.
 */
export const adminService = {
  async fetchMyRoleInfo(): Promise<AdminResult<MyRoleInfo>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase.rpc('get_my_role_info');
    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to check role') };
    }
    return {
      ok: true,
      data: (data ?? { role: 'user', is_super_admin: false, is_banned: false }) as MyRoleInfo,
    };
  },

  async fetchDashboardStats(): Promise<AdminResult<AdminDashboardStats>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase.rpc('admin_get_dashboard_stats');
    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Access denied or failed to load stats') };
    }
    return { ok: true, data: data as AdminDashboardStats };
  },

  async listUsers(searchQ = '', limit = 50, offset = 0): Promise<AdminResult<AdminUserListItem[]>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase.rpc('admin_list_users', {
      search_q: searchQ.trim(),
      lim: limit,
      off_n: offset,
    });
    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to load users') };
    }
    return { ok: true, data: (data ?? []) as AdminUserListItem[] };
  },

  async setUserBan(
    targetUserId: string,
    banned: boolean,
    reason?: string
  ): Promise<AdminResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { error } = await supabase.rpc('admin_set_user_ban', {
      target_user_id: targetUserId,
      banned,
      reason: reason?.trim() || null,
    });
    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to update user status') };
    }
    return { ok: true };
  },

  async setUserVerified(targetUserId: string, verified: boolean): Promise<AdminResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { error } = await supabase.rpc('admin_set_user_verified', {
      target_user_id: targetUserId,
      verified,
    });
    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to update verification') };
    }
    return { ok: true };
  },

  async listRecentPosts(limit = 40, authorId?: string): Promise<AdminResult<PostRow[]>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    let query = supabase
      .from('posts')
      .select('*')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (authorId) {
      query = query.eq('author_id', authorId);
    }

    const { data, error } = await query;
    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to load posts') };
    }
    return { ok: true, data: (data ?? []) as PostRow[] };
  },

  async deletePost(targetPostId: string, reason?: string): Promise<AdminResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { error } = await supabase.rpc('admin_delete_post', {
      target_post_id: targetPostId,
      reason: reason?.trim() || null,
    });
    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to delete post') };
    }
    return { ok: true };
  },

  async listReports(statusFilter?: ReportStatus | ''): Promise<AdminResult<AdminReportListItem[]>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase.rpc('admin_list_reports', {
      status_filter: statusFilter || null,
      lim: 50,
    });
    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to load reports') };
    }
    return { ok: true, data: (data ?? []) as AdminReportListItem[] };
  },

  async updateReportStatus(
    reportId: string,
    newStatus: ReportStatus,
    note?: string
  ): Promise<AdminResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { error } = await supabase.rpc('admin_update_report_status', {
      target_report_id: reportId,
      new_status: newStatus,
      note: note?.trim() || null,
    });
    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to update report') };
    }
    return { ok: true };
  },

  async setUserRole(
    targetUserId: string,
    newRole: UserRoleType,
    reason?: string
  ): Promise<AdminResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { error } = await supabase.rpc('admin_set_user_role', {
      target_user_id: targetUserId,
      new_role: newRole,
      reason: reason?.trim() || null,
    });
    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Не удалось изменить роль пользователя') };
    }
    return { ok: true };
  },

  async getUserDetails(targetUserId: string): Promise<AdminResult<AdminUserDetails>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase.rpc('admin_get_user_details', {
      target_user_id: targetUserId,
    });
    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Не удалось загрузить профиль пользователя') };
    }
    return { ok: true, data: data as AdminUserDetails };
  },

  async deleteUserAccount(
    targetUserId: string,
    reason?: string
  ): Promise<AdminResult<{ storageFilesRemoved: number; storageWarnings: string[] }>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    try {
      const { data, error } = await supabase.functions.invoke('delete-account', {
        body: {
          mode: 'admin',
          targetUserId,
          reason: reason?.trim() || undefined,
        },
      });
      if (error) {
        const message = await extractFunctionErrorMessage(
          error,
          'Не удалось удалить аккаунт пользователя.'
        );
        return { ok: false, code: 'request_failed', message };
      }
      const resBody = (data ?? {}) as {
        ok?: boolean;
        error?: string;
        storageFilesRemoved?: number;
        storageWarnings?: string[];
      };
      if (!resBody.ok) {
        return {
          ok: false,
          code: 'request_failed',
          message: resBody.error || 'Не удалось удалить аккаунт пользователя.',
        };
      }
      return {
        ok: true,
        data: {
          storageFilesRemoved: Number(resBody.storageFilesRemoved ?? 0),
          storageWarnings: Array.isArray(resBody.storageWarnings) ? resBody.storageWarnings : [],
        },
      };
    } catch (err) {
      return {
        ok: false,
        code: 'network_error',
        message: await extractFunctionErrorMessage(err, 'Ошибка сети при удалении аккаунта.'),
      };
    }
  },

  async fetchAuditLogs(limit = 50): Promise<AdminResult<AdminAuditLogRow[]>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase.rpc('admin_get_audit_logs', { lim: limit });
    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to load audit logs') };
    }
    return { ok: true, data: (data ?? []) as AdminAuditLogRow[] };
  },

  async fetchAuditLogsFiltered(
    actionFilter?: string | null,
    limit = 50,
    offset = 0
  ): Promise<AdminResult<AdminAuditLogWithActorRow[]>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase.rpc('admin_get_audit_logs_filtered', {
      action_filter: actionFilter || null,
      lim: limit,
      off_n: offset,
    });
    if (error) {
      // Graceful fallback to legacy RPC if new migration has not yet been applied
      const fallback = await this.fetchAuditLogs(limit);
      if (!fallback.ok) {
        return { ok: false, ...formatSupabaseError(error, 'Не удалось загрузить журнал аудита') };
      }
      const rows = (fallback.data ?? [])
        .filter((r) => !actionFilter || r.action === actionFilter)
        .map((r) => ({ ...r, admin_username: '' }));
      return { ok: true, data: rows };
    }
    return { ok: true, data: (data ?? []) as AdminAuditLogWithActorRow[] };
  },

  async fetchSystemHealth(): Promise<AdminResult<AdminSystemHealth>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase.rpc('admin_get_system_health');
    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to load system status') };
    }
    return { ok: true, data: data as AdminSystemHealth };
  },
};
