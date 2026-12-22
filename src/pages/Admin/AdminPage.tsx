import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Ban,
  ChevronLeft,
  Database,
  FileText,
  HardDrive,
  History,
  LayoutDashboard,
  Loader2,
  Lock,
  Menu,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { adminService } from '../../services/adminService';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { useAppStore } from '../../store/useAppStore';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/buttons/Button';
import { Modal } from '../../components/ui/Modal';
import type {
  AdminAuditLogRow,
  AdminAuditLogWithActorRow,
  AdminDashboardStats,
  AdminReportListItem,
  AdminSystemHealth,
  AdminUserDetails,
  AdminUserListItem,
  PostRow,
  ReportStatus,
  UserRoleType,
} from '../../types/database';

type AdminTab = 'dashboard' | 'users' | 'moderation' | 'logs' | 'system';
type ModerationSubTab = 'reports' | 'posts';

const PROTECTED_SUPER_ADMIN_EMAIL = 'santiz.wel@gmail.com';

const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  open: 'Открыта',
  reviewing: 'На проверке',
  resolved: 'Решена',
  dismissed: 'Отклонена',
};

const AUDIT_ACTION_LABELS: Record<string, string> = {
  user_verified: 'Выдана верификация',
  user_unverified: 'Снята верификация',
  user_banned: 'Пользователь заблокирован',
  user_unbanned: 'Пользователь разблокирован',
  user_role_updated: 'Изменена роль пользователя',
  account_deleted_by_admin: 'Аккаунт удалён администратором',
  account_deleted_self: 'Пользователь удалил аккаунт',
  post_deleted: 'Публикация удалена',
  report_status_updated: 'Обновлён статус жалобы',
};

const AUDIT_FILTER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Все действия' },
  { value: 'user_verified', label: 'Верификация (+)' },
  { value: 'user_unverified', label: 'Верификация (−)' },
  { value: 'user_banned', label: 'Блокировка' },
  { value: 'user_unbanned', label: 'Разблокировка' },
  { value: 'user_role_updated', label: 'Изменение роли' },
  { value: 'account_deleted_by_admin', label: 'Удаление (админ)' },
  { value: 'account_deleted_self', label: 'Удаление (сам пользователь)' },
  { value: 'post_deleted', label: 'Удаление публикации' },
  { value: 'report_status_updated', label: 'Статус жалобы' },
];

const ROLE_LABELS: Record<UserRoleType, string> = {
  user: 'Пользователь',
  moderator: 'Модератор',
  super_admin: 'SUPER_ADMIN',
};

function isProtectedUser(user: Pick<AdminUserListItem, 'email' | 'role'>): boolean {
  return (
    user.role === 'super_admin' ||
    (user.email || '').trim().toLowerCase() === PROTECTED_SUPER_ADMIN_EMAIL
  );
}

function formatDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatBytes(bytes: number | null): string {
  if (!bytes || bytes <= 0) return 'Без лимита';
  const mb = bytes / (1024 * 1024);
  return `${Math.round(mb)} МБ`;
}

function formatAuditDetails(details: unknown): string {
  if (!details || typeof details !== 'object') return '';
  const entries = Object.entries(details as Record<string, unknown>).filter(
    ([, v]) => v !== null && v !== undefined && v !== ''
  );
  if (entries.length === 0) return '';
  return entries
    .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
    .join(' · ');
}

export const AdminPage: React.FC = () => {
  const navigate = useNavigate();
  const pushToast = useAppStore((s) => s.pushToast);

  const [verifying, setVerifying] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [moderationSubTab, setModerationSubTab] = useState<ModerationSubTab>('reports');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Dashboard
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [recentLogs, setRecentLogs] = useState<AdminAuditLogRow[]>([]);

  // Users
  const [usersList, setUsersList] = useState<AdminUserListItem[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState<AdminUserListItem | null>(null);
  const [selectedUserDetails, setSelectedUserDetails] = useState<AdminUserDetails | null>(null);
  const [selectedUserPosts, setSelectedUserPosts] = useState<PostRow[]>([]);
  const [loadingUserProfile, setLoadingUserProfile] = useState(false);

  const [banDialog, setBanDialog] = useState<{
    user: AdminUserListItem;
    reason: string;
  } | null>(null);
  const [roleDialog, setRoleDialog] = useState<{
    user: AdminUserListItem;
    nextRole: UserRoleType;
    reason: string;
  } | null>(null);
  const [deleteDialog, setDeleteDialog] = useState<{
    user: AdminUserListItem;
    confirmUsername: string;
    reason: string;
    error: string | null;
  } | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  // Moderation
  const [recentPosts, setRecentPosts] = useState<PostRow[]>([]);
  const [reports, setReports] = useState<AdminReportListItem[]>([]);
  const [reportFilter, setReportFilter] = useState<ReportStatus | ''>('');

  // Dedicated Audit Logs
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogWithActorRow[]>([]);
  const [auditFilter, setAuditFilter] = useState('');

  // System
  const [health, setHealth] = useState<AdminSystemHealth | null>(null);

  // Strictly verify SUPER_ADMIN on the server every time /admin mounts
  useEffect(() => {
    let cancelled = false;
    const verify = async () => {
      if (!isSupabaseConfigured()) {
        if (!cancelled) {
          setAuthorized(false);
          setAuthError('Подключение к Supabase не настроено в этом окружении.');
          setVerifying(false);
        }
        return;
      }

      const res = await adminService.fetchMyRoleInfo();
      if (cancelled) return;
      if (!res.ok || !res.data?.is_super_admin) {
        setAuthorized(false);
        setAuthError(
          res.ok
            ? 'У этого аккаунта нет прав администратора.'
            : res.message || 'Не удалось подтвердить права доступа.'
        );
        setVerifying(false);
        return;
      }
      setAuthorized(true);
      setAuthError(null);
      setVerifying(false);
    };
    void verify();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [statsRes, logsRes] = await Promise.all([
      adminService.fetchDashboardStats(),
      adminService.fetchAuditLogs(10),
    ]);
    setLoading(false);
    if (!statsRes.ok) {
      setError(statsRes.message || 'Не удалось загрузить статистику.');
      return;
    }
    setStats(statsRes.data ?? null);
    if (logsRes.ok && logsRes.data) setRecentLogs(logsRes.data);
  }, []);

  const loadUsers = useCallback(async (q = '') => {
    setLoading(true);
    setError(null);
    const res = await adminService.listUsers(q, 50, 0);
    setLoading(false);
    if (!res.ok) {
      setError(res.message || 'Не удалось загрузить список пользователей.');
      return;
    }
    setUsersList(res.data ?? []);
  }, []);

  const loadModeration = useCallback(async (status: ReportStatus | '' = '') => {
    setLoading(true);
    setError(null);
    const [postsRes, reportsRes] = await Promise.all([
      adminService.listRecentPosts(40),
      adminService.listReports(status),
    ]);
    setLoading(false);
    if (!postsRes.ok && !reportsRes.ok) {
      setError(
        postsRes.message || reportsRes.message || 'Не удалось загрузить данные модерации.'
      );
      return;
    }
    if (postsRes.ok && postsRes.data) setRecentPosts(postsRes.data);
    if (reportsRes.ok && reportsRes.data) setReports(reportsRes.data);
  }, []);

  const loadLogs = useCallback(async (actionFilter = '') => {
    setLoading(true);
    setError(null);
    const res = await adminService.fetchAuditLogsFiltered(actionFilter || null, 80, 0);
    setLoading(false);
    if (!res.ok) {
      setError(res.message || 'Не удалось загрузить журнал аудита.');
      return;
    }
    setAuditLogs(res.data ?? []);
  }, []);

  const loadSystem = useCallback(async () => {
    setLoading(true);
    setError(null);
    const healthRes = await adminService.fetchSystemHealth();
    setLoading(false);
    if (!healthRes.ok) {
      setError(healthRes.message || 'Не удалось загрузить статус системы.');
      return;
    }
    setHealth(healthRes.data ?? null);
  }, []);

  useEffect(() => {
    if (!authorized) return;
    if (activeTab === 'dashboard') void loadDashboard();
    else if (activeTab === 'users') void loadUsers(userSearch);
    else if (activeTab === 'moderation') void loadModeration(reportFilter);
    else if (activeTab === 'logs') void loadLogs(auditFilter);
    else if (activeTab === 'system') void loadSystem();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorized, activeTab]);

  useEffect(() => {
    if (!authorized || activeTab !== 'users') return;
    const timer = window.setTimeout(() => {
      void loadUsers(userSearch);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [authorized, activeTab, userSearch, loadUsers]);

  useEffect(() => {
    if (!authorized || activeTab !== 'moderation') return;
    void loadModeration(reportFilter);
  }, [authorized, activeTab, reportFilter, loadModeration]);

  useEffect(() => {
    if (!authorized || activeTab !== 'logs') return;
    void loadLogs(auditFilter);
  }, [authorized, activeTab, auditFilter, loadLogs]);

  const handleSelectTab = (tab: AdminTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    setError(null);
  };

  const handleOpenUserProfile = async (u: AdminUserListItem) => {
    setSelectedUser(u);
    setSelectedUserDetails(null);
    setSelectedUserPosts([]);
    setLoadingUserProfile(true);
    const [detailsRes, postsRes] = await Promise.all([
      adminService.getUserDetails(u.id),
      adminService.listRecentPosts(30, u.id),
    ]);
    setLoadingUserProfile(false);
    if (detailsRes.ok && detailsRes.data) {
      setSelectedUserDetails(detailsRes.data);
    }
    if (postsRes.ok && postsRes.data) {
      setSelectedUserPosts(postsRes.data);
    } else if (!postsRes.ok) {
      pushToast(postsRes.message || 'Не удалось загрузить публикации пользователя');
    }
  };

  const handleToggleVerify = async (u: AdminUserListItem) => {
    if (actionBusyId === u.id) return;
    const nextVerified = !u.is_verified;
    setActionBusyId(u.id);
    const res = await adminService.setUserVerified(u.id, nextVerified);
    setActionBusyId(null);
    if (!res.ok) {
      pushToast(res.message || 'Не удалось изменить статус верификации');
      return;
    }
    setUsersList((prev) =>
      prev.map((item) => (item.id === u.id ? { ...item, is_verified: nextVerified } : item))
    );
    if (selectedUser?.id === u.id) {
      setSelectedUser((prev) => (prev ? { ...prev, is_verified: nextVerified } : null));
    }
    if (selectedUserDetails?.id === u.id) {
      setSelectedUserDetails((prev) => (prev ? { ...prev, is_verified: nextVerified } : null));
    }
    const existingStoreUser = useAppStore.getState().users.find((item) => item.id === u.id);
    if (existingStoreUser) {
      useAppStore.getState().upsertUsers([{ ...existingStoreUser, verified: nextVerified }]);
    }
    pushToast(nextVerified ? 'Пользователь верифицирован' : 'Верификация снята');
  };

  const handleConfirmBan = async () => {
    if (!banDialog) return;
    const target = banDialog.user;
    if (isProtectedUser(target)) {
      pushToast('Защищённый аккаунт SUPER_ADMIN нельзя заблокировать.');
      setBanDialog(null);
      return;
    }
    const nextBanned = !target.is_banned;
    setActionBusyId(target.id);
    const res = await adminService.setUserBan(target.id, nextBanned, banDialog.reason);
    setActionBusyId(null);
    if (!res.ok) {
      pushToast(res.message || 'Не удалось обновить статус блокировки');
      return;
    }
    setUsersList((prev) =>
      prev.map((item) => (item.id === target.id ? { ...item, is_banned: nextBanned } : item))
    );
    if (selectedUser?.id === target.id) {
      setSelectedUser((prev) => (prev ? { ...prev, is_banned: nextBanned } : null));
    }
    if (selectedUserDetails?.id === target.id) {
      setSelectedUserDetails((prev) =>
        prev
          ? {
              ...prev,
              is_banned: nextBanned,
              banned_reason: nextBanned ? banDialog.reason.trim() || null : null,
            }
          : null
      );
    }
    setBanDialog(null);
    pushToast(nextBanned ? 'Пользователь заблокирован' : 'Блокировка снята');
  };

  const handleConfirmRoleChange = async () => {
    if (!roleDialog) return;
    const target = roleDialog.user;
    if (isProtectedUser(target)) {
      pushToast('Роль защищённого SUPER_ADMIN нельзя изменить.');
      setRoleDialog(null);
      return;
    }
    setActionBusyId(target.id);
    const res = await adminService.setUserRole(
      target.id,
      roleDialog.nextRole,
      roleDialog.reason
    );
    setActionBusyId(null);
    if (!res.ok) {
      pushToast(res.message || 'Не удалось изменить роль');
      return;
    }
    setUsersList((prev) =>
      prev.map((item) => (item.id === target.id ? { ...item, role: roleDialog.nextRole } : item))
    );
    if (selectedUser?.id === target.id) {
      setSelectedUser((prev) => (prev ? { ...prev, role: roleDialog.nextRole } : null));
    }
    if (selectedUserDetails?.id === target.id) {
      setSelectedUserDetails((prev) => (prev ? { ...prev, role: roleDialog.nextRole } : null));
    }
    setRoleDialog(null);
    pushToast(`Роль обновлена: ${ROLE_LABELS[roleDialog.nextRole]}`);
  };

  const handleConfirmDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteDialog) return;
    const target = deleteDialog.user;
    if (isProtectedUser(target)) {
      setDeleteDialog({
        ...deleteDialog,
        error: 'Защищённый аккаунт владельца (SUPER_ADMIN) нельзя удалить.',
      });
      return;
    }
    const expected = (target.username || target.email).trim().toLowerCase();
    const typed = deleteDialog.confirmUsername.trim().toLowerCase().replace(/^@+/, '');
    if (typed !== expected) {
      setDeleteDialog({
        ...deleteDialog,
        error: `Введите точное подтверждение: ${target.username || target.email}`,
      });
      return;
    }

    setActionBusyId(target.id);
    setDeleteDialog((prev) => (prev ? { ...prev, error: null } : null));
    const res = await adminService.deleteUserAccount(target.id, deleteDialog.reason);
    setActionBusyId(null);

    if (!res.ok) {
      setDeleteDialog((prev) =>
        prev
          ? {
              ...prev,
              error: res.message || 'Не удалось удалить аккаунт пользователя.',
            }
          : null
      );
      return;
    }

    setUsersList((prev) => prev.filter((item) => item.id !== target.id));
    if (selectedUser?.id === target.id) {
      setSelectedUser(null);
      setSelectedUserDetails(null);
      setSelectedUserPosts([]);
    }
    setDeleteDialog(null);
    const removedFiles = res.data?.storageFilesRemoved ?? 0;
    pushToast(
      removedFiles > 0
        ? `Аккаунт @${target.username} удалён (файлов удалено: ${removedFiles})`
        : `Аккаунт @${target.username} удалён`
    );
  };

  const handleDeletePost = async (postId: string, fromUserModal = false) => {
    setActionBusyId(postId);
    const res = await adminService.deletePost(postId, 'Удалено администратором');
    setActionBusyId(null);
    if (!res.ok) {
      pushToast(res.message || 'Не удалось удалить публикацию');
      return;
    }
    setRecentPosts((prev) => prev.filter((p) => p.id !== postId));
    if (fromUserModal) {
      setSelectedUserPosts((prev) => prev.filter((p) => p.id !== postId));
    }
    pushToast('Публикация удалена');
  };

  const handleUpdateReportStatus = async (reportId: string, nextStatus: ReportStatus) => {
    setActionBusyId(reportId);
    const res = await adminService.updateReportStatus(reportId, nextStatus);
    setActionBusyId(null);
    if (!res.ok) {
      pushToast(res.message || 'Не удалось обновить статус жалобы');
      return;
    }
    setReports((prev) =>
      prev.map((r) => (r.id === reportId ? { ...r, status: nextStatus } : r))
    );
    pushToast('Статус жалобы обновлён');
  };

  const handleRefreshCurrent = () => {
    if (activeTab === 'dashboard') void loadDashboard();
    else if (activeTab === 'users') void loadUsers(userSearch);
    else if (activeTab === 'moderation') void loadModeration(reportFilter);
    else if (activeTab === 'logs') void loadLogs(auditFilter);
    else void loadSystem();
  };

  // Loading verification state
  if (verifying) {
    return (
      <div className="min-h-[65dvh] flex flex-col items-center justify-center gap-3 px-4">
        <Loader2 className="w-6 h-6 animate-spin text-[var(--muted)]" />
        <p className="text-[14px] text-[var(--muted)]">Проверка прав доступа…</p>
      </div>
    );
  }

  // Server-verified access denied gate
  if (!authorized) {
    return (
      <div className="min-h-[70dvh] flex flex-col items-center justify-center text-center px-6">
        <span className="w-14 h-14 rounded-full bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center mb-4">
          <ShieldAlert className="w-7 h-7 text-[var(--danger)]" strokeWidth={1.75} />
        </span>
        <h1 className="text-[22px] font-bold text-[var(--foreground)]">Доступ запрещён</h1>
        <p className="mt-2 text-[14px] text-[var(--muted)] max-w-[380px] leading-relaxed">
          {authError ||
            'Административная панель доступна только подтверждённому аккаунту владельца (SUPER_ADMIN).'}
        </p>
        <Button variant="secondary" className="mt-5" onClick={() => navigate('/')}>
          <ArrowLeft className="w-4 h-4" />
          <span>На главную</span>
        </Button>
      </div>
    );
  }

  const tabs: Array<{
    id: AdminTab;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'dashboard', label: 'Обзор', shortLabel: 'Обзор', icon: LayoutDashboard },
    { id: 'users', label: 'Пользователи', shortLabel: 'Люди', icon: Users },
    { id: 'moderation', label: 'Модерация', shortLabel: 'Модер.', icon: FileText },
    { id: 'logs', label: 'Журнал', shortLabel: 'Журнал', icon: History },
    { id: 'system', label: 'Система', shortLabel: 'Система', icon: Activity },
  ];

  const activeTabMeta = tabs.find((item) => item.id === activeTab) ?? tabs[0];
  const maxSignup = Math.max(1, ...(stats?.signupsByDay ?? []).map((d) => d.count));

  return (
    <div className="min-h-[100dvh] w-full max-w-[1140px] mx-auto overflow-x-clip flex flex-col">
      {/* ================= DEDICATED MOBILE TOP BAR (< md) ================= */}
      <header className="md:hidden sticky top-0 z-30 pt-safe bg-[var(--background)]/95 backdrop-blur-xl border-b border-[var(--border)]">
        <div className="h-[54px] px-2 grid grid-cols-[44px_1fr_88px] items-center gap-1">
          <button
            type="button"
            onClick={() => navigate('/')}
            aria-label="Вернуться в приложение"
            className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--foreground)] active:scale-90 transition-transform cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" strokeWidth={2} />
          </button>

          <div className="min-w-0 text-center">
            <h1 className="text-[15.5px] font-bold text-[var(--foreground)] truncate leading-tight">
              {activeTabMeta.label}
            </h1>
            <p className="text-[11px] text-[var(--muted)] truncate leading-tight">
              Админ-панель
            </p>
          </div>

          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={handleRefreshCurrent}
              disabled={loading}
              aria-label="Обновить"
              className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--foreground)] active:scale-90 disabled:opacity-50 transition-transform cursor-pointer"
            >
              <RefreshCw className={`w-[18px] h-[18px] ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Меню разделов"
              className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--foreground)] active:scale-90 transition-transform cursor-pointer"
            >
              <Menu className="w-[21px] h-[21px]" />
            </button>
          </div>
        </div>

        {/* Compact mobile 5-section quick switcher — zero horizontal overflow on 360px */}
        <nav
          aria-label="Разделы админ-панели"
          className="grid grid-cols-5 border-t border-[var(--border)]/60 bg-[var(--background)]"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                className={`h-[48px] px-1 flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold transition-colors cursor-pointer relative ${
                  active ? 'text-[var(--foreground)]' : 'text-[var(--muted)]'
                }`}
              >
                <Icon className="w-[17px] h-[17px] shrink-0" />
                <span className="truncate max-w-full leading-none">{tab.shortLabel}</span>
                {active && (
                  <span className="absolute bottom-0 inset-x-2 h-[2px] rounded-full bg-[var(--foreground)]" />
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* ================= MOBILE SLIDE-OVER MENU DRAWER ================= */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="md:hidden fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
              onClick={() => setMobileMenuOpen(false)}
            />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
              className="ml-auto relative z-10 w-[min(84vw,300px)] h-full bg-[var(--surface)] border-l border-[var(--border)] flex flex-col pt-safe pb-safe"
            >
              <div className="px-4 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[15.5px] font-bold text-[var(--foreground)] truncate">
                    Админ-панель
                  </p>
                  <p className="text-[11.5px] text-[var(--muted)] truncate">
                    SUPER_ADMIN · подтверждён
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Закрыть меню"
                  className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-hover)] cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="p-3 space-y-1 flex-1 overflow-y-auto">
                {tabs.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleSelectTab(tab.id)}
                      className={`w-full min-h-[48px] px-3.5 rounded-[12px] flex items-center gap-3 text-[15px] font-semibold text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)]'
                          : 'text-[var(--foreground)] hover:bg-[var(--surface-hover)]'
                      }`}
                    >
                      <Icon className="w-[19px] h-[19px] shrink-0" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </nav>

              <div className="p-3 border-t border-[var(--border)]">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    navigate('/');
                  }}
                  className="w-full min-h-[46px] px-3.5 rounded-[12px] flex items-center gap-3 text-[14.5px] font-semibold text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                  <span>Вернуться в Threads</span>
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* ================= DESKTOP HEADER & TABS (md+) ================= */}
      <div className="hidden md:block px-6 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-[12px] bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-[var(--foreground)]" />
            </span>
            <div className="min-w-0">
              <h1 className="text-[22px] font-bold text-[var(--foreground)] truncate">
                Админ-панель
              </h1>
              <p className="text-[12.5px] text-[var(--muted)] truncate">
                SUPER_ADMIN · доступ подтверждён сервером
              </p>
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleRefreshCurrent}
            disabled={loading}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Обновить</span>
          </Button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-2 mb-5 border-b border-[var(--border)]">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-[10px] text-[13.5px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)]'
                    : 'text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ================= MAIN CONTENT ================= */}
      <div className="flex-1 px-3.5 sm:px-4 md:px-6 py-4 md:py-0 pb-10 min-w-0">
        {error && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 p-3.5 rounded-[14px] bg-red-500/10 border border-red-500/25 text-[13.5px] text-[var(--danger)] break-words"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="min-w-0">{error}</span>
          </div>
        )}

        {/* DASHBOARD TAB */}
        {activeTab === 'dashboard' && (
          <div className="space-y-4">
            {loading && !stats ? (
              <div className="py-12 flex justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-[var(--muted)]" />
              </div>
            ) : stats ? (
              <>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
                  {[
                    { label: 'Пользователей', value: stats.totalUsers },
                    { label: 'Публикаций', value: stats.totalPosts },
                    { label: 'Ответов', value: stats.totalReplies },
                    { label: 'Активны (7д)', value: stats.activeUsers7d },
                    { label: 'Открытых жалоб', value: stats.openReports },
                  ].map((metric) => (
                    <div
                      key={metric.label}
                      className="p-3.5 sm:p-4 rounded-[16px] bg-[var(--surface)] border border-[var(--border)] min-w-0"
                    >
                      <p className="text-[11.5px] sm:text-[12px] text-[var(--muted)] truncate">
                        {metric.label}
                      </p>
                      <p className="mt-1 text-[22px] sm:text-[24px] font-bold text-[var(--foreground)] tabular-nums">
                        {metric.value.toLocaleString('ru-RU')}
                      </p>
                    </div>
                  ))}
                </div>

                {/* 14-day signups chart */}
                <div className="p-4 sm:p-5 rounded-[16px] bg-[var(--surface)] border border-[var(--border)] min-w-0">
                  <h2 className="text-[15px] font-bold text-[var(--foreground)] mb-4">
                    Регистрации за 14 дней
                  </h2>
                  {stats.signupsByDay.length === 0 ? (
                    <p className="text-[13.5px] text-[var(--muted)]">Данных пока нет.</p>
                  ) : (
                    <div className="overflow-x-auto no-scrollbar pb-1">
                      <div className="flex items-end gap-1.5 h-[140px] min-w-[260px]">
                        {stats.signupsByDay.map((d) => {
                          const heightPct = Math.max(6, Math.round((d.count / maxSignup) * 100));
                          return (
                            <div
                              key={d.day}
                              className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full min-w-[18px]"
                              title={`${d.day}: ${d.count}`}
                            >
                              <span className="text-[10.5px] text-[var(--muted)] tabular-nums">
                                {d.count > 0 ? d.count : ''}
                              </span>
                              <div
                                className="w-full max-w-[32px] rounded-t-[6px] bg-[var(--foreground)]/85 transition-all"
                                style={{ height: `${heightPct}%` }}
                              />
                              <span className="text-[10px] text-[var(--muted)] truncate max-w-full">
                                {d.day.slice(5)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Recent audit logs */}
                <div className="p-4 sm:p-5 rounded-[16px] bg-[var(--surface)] border border-[var(--border)] min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h2 className="text-[15px] font-bold text-[var(--foreground)]">
                      Последние действия
                    </h2>
                    <button
                      type="button"
                      onClick={() => handleSelectTab('logs')}
                      className="text-[12.5px] font-semibold text-[var(--accent)] cursor-pointer shrink-0"
                    >
                      Весь журнал
                    </button>
                  </div>
                  {recentLogs.length === 0 ? (
                    <p className="text-[13.5px] text-[var(--muted)]">Журнал пока пуст.</p>
                  ) : (
                    <div className="divide-y divide-[var(--border)]">
                      {recentLogs.map((log) => (
                        <div
                          key={log.id}
                          className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[13px]"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-[var(--foreground)]">
                              {AUDIT_ACTION_LABELS[log.action] || log.action}
                            </span>{' '}
                            <span className="text-[var(--muted)] text-[12px]">
                              {log.target_type}
                              {log.target_id ? ` · ${log.target_id.slice(0, 8)}` : ''}
                            </span>
                          </div>
                          <span className="text-[11.5px] text-[var(--muted)] tabular-nums shrink-0">
                            {formatDate(log.created_at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        )}

        {/* USERS TAB */}
        {activeTab === 'users' && (
          <div className="space-y-3.5 min-w-0">
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Поиск по username или email…"
                aria-label="Поиск пользователей"
                className="w-full h-[46px] md:h-[44px] pl-10 pr-10 rounded-[12px] bg-[var(--surface)] border border-[var(--border)] text-[16px] md:text-[14.5px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--foreground)]"
              />
              {userSearch && (
                <button
                  type="button"
                  onClick={() => setUserSearch('')}
                  aria-label="Очистить поиск"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--muted)] hover:text-[var(--foreground)] absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {loading && usersList.length === 0 ? (
              <div className="py-12 flex justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-[var(--muted)]" />
              </div>
            ) : usersList.length === 0 ? (
              <p className="py-10 text-center text-[14px] text-[var(--muted)]">
                Пользователи не найдены.
              </p>
            ) : (
              <div className="space-y-3">
                {usersList.map((u) => {
                  const isBusy = actionBusyId === u.id;
                  const protectedOwner = isProtectedUser(u);
                  return (
                    <article
                      key={u.id}
                      className="p-3.5 sm:p-4 rounded-[16px] bg-[var(--surface)] border border-[var(--border)] flex flex-col gap-3 min-w-0"
                    >
                      <button
                        type="button"
                        onClick={() => void handleOpenUserProfile(u)}
                        className="flex items-start gap-3 min-w-0 text-left cursor-pointer"
                      >
                        <Avatar
                          user={{
                            displayName: u.display_name || u.username,
                            username: u.username,
                            avatarImage: u.avatar_url || undefined,
                          }}
                          size="lg"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-[15px] text-[var(--foreground)] truncate max-w-full">
                              @{u.username || 'без_ника'}
                            </span>
                            {u.is_verified && (
                              <BadgeCheck className="w-4 h-4 text-[var(--accent)] shrink-0" />
                            )}
                            {protectedOwner ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-[var(--foreground)] text-[var(--background)] text-[10.5px] font-bold">
                                <Lock className="w-2.5 h-2.5" />
                                SUPER_ADMIN
                              </span>
                            ) : u.role === 'moderator' ? (
                              <span className="px-2 py-0.5 rounded-[6px] bg-blue-500/15 text-[var(--accent)] text-[10.5px] font-semibold">
                                Модератор
                              </span>
                            ) : null}
                            {u.is_banned && (
                              <span className="px-2 py-0.5 rounded-[6px] bg-red-500/15 text-[var(--danger)] text-[10.5px] font-semibold">
                                Заблокирован
                              </span>
                            )}
                          </div>
                          <p className="text-[12.5px] text-[var(--muted)] break-all mt-0.5">
                            {u.email}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-[11.5px] text-[var(--muted)]">
                            <span>Постов: {u.posts_count}</span>
                            <span>Подписчиков: {u.followers_count}</span>
                            <span>
                              Email: {u.email_confirmed_at ? 'подтверждён' : 'ожидает'}
                            </span>
                            <span>Рег.: {formatDate(u.created_at)}</span>
                          </div>
                        </div>
                      </button>

                      {/* Touch-friendly responsive action grid */}
                      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 pt-2 border-t border-[var(--border)]/70">
                        <Button
                          variant="secondary"
                          size="sm"
                          className="min-h-[40px] sm:min-h-0 justify-center"
                          onClick={() => void handleOpenUserProfile(u)}
                        >
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">Профиль</span>
                        </Button>

                        <Button
                          variant="secondary"
                          size="sm"
                          className="min-h-[40px] sm:min-h-0 justify-center"
                          disabled={isBusy}
                          onClick={() => void handleToggleVerify(u)}
                        >
                          <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {u.is_verified ? 'Снять галку' : 'Вериф.'}
                          </span>
                        </Button>

                        {!protectedOwner && (
                          <>
                            <Button
                              variant="secondary"
                              size="sm"
                              className="min-h-[40px] sm:min-h-0 justify-center"
                              disabled={isBusy}
                              onClick={() =>
                                setRoleDialog({
                                  user: u,
                                  nextRole: u.role === 'moderator' ? 'user' : 'moderator',
                                  reason: '',
                                })
                              }
                            >
                              <UserCog className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">Роль</span>
                            </Button>

                            <Button
                              variant={u.is_banned ? 'secondary' : 'danger'}
                              size="sm"
                              className="min-h-[40px] sm:min-h-0 justify-center"
                              disabled={isBusy}
                              onClick={() => setBanDialog({ user: u, reason: '' })}
                            >
                              <Ban className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">
                                {u.is_banned ? 'Разблок.' : 'Блок.'}
                              </span>
                            </Button>

                            <Button
                              variant="outline"
                              size="sm"
                              className="col-span-2 sm:col-span-1 min-h-[40px] sm:min-h-0 justify-center text-[var(--danger)] border-red-500/35 hover:bg-red-500/10"
                              disabled={isBusy}
                              onClick={() =>
                                setDeleteDialog({
                                  user: u,
                                  confirmUsername: '',
                                  reason: '',
                                  error: null,
                                })
                              }
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">Удалить аккаунт</span>
                            </Button>
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* MODERATION TAB */}
        {activeTab === 'moderation' && (
          <div className="space-y-4 min-w-0">
            {/* Mobile segmented toggle so mobile doesn't stack huge lists */}
            <div className="lg:hidden grid grid-cols-2 p-1 rounded-[12px] bg-[var(--surface)] border border-[var(--border)]">
              <button
                type="button"
                onClick={() => setModerationSubTab('reports')}
                className={`h-[40px] rounded-[9px] text-[13.5px] font-semibold transition-colors cursor-pointer ${
                  moderationSubTab === 'reports'
                    ? 'bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)]'
                    : 'text-[var(--muted)]'
                }`}
              >
                Жалобы ({reports.length})
              </button>
              <button
                type="button"
                onClick={() => setModerationSubTab('posts')}
                className={`h-[40px] rounded-[9px] text-[13.5px] font-semibold transition-colors cursor-pointer ${
                  moderationSubTab === 'posts'
                    ? 'bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)]'
                    : 'text-[var(--muted)]'
                }`}
              >
                Публикации ({recentPosts.length})
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-5">
              {/* Reports */}
              <div
                className={`p-4 sm:p-5 rounded-[16px] bg-[var(--surface)] border border-[var(--border)] space-y-4 min-w-0 ${
                  moderationSubTab !== 'reports' ? 'hidden lg:block' : ''
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[15.5px] font-bold text-[var(--foreground)]">Жалобы</h2>
                  <select
                    value={reportFilter}
                    onChange={(e) => setReportFilter(e.target.value as ReportStatus | '')}
                    aria-label="Фильтр жалоб"
                    className="h-[40px] md:h-[34px] px-3 rounded-[10px] bg-[var(--background)] border border-[var(--border)] text-[16px] md:text-[12.5px] text-[var(--foreground)]"
                  >
                    <option value="">Все статусы</option>
                    <option value="open">Открытые</option>
                    <option value="reviewing">На проверке</option>
                    <option value="resolved">Решённые</option>
                    <option value="dismissed">Отклонённые</option>
                  </select>
                </div>

                {reports.length === 0 ? (
                  <p className="text-[13.5px] text-[var(--muted)] py-6 text-center">
                    Жалоб нет.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {reports.map((r) => (
                      <div
                        key={r.id}
                        className="p-3.5 rounded-[12px] bg-[var(--background)] border border-[var(--border)] space-y-2.5 min-w-0"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[12px]">
                          <span className="font-semibold text-[var(--foreground)] break-words">
                            {r.reason} · {r.target_type}
                          </span>
                          <span className="text-[var(--muted)] tabular-nums shrink-0">
                            {formatDate(r.created_at)}
                          </span>
                        </div>
                        {r.details && (
                          <p className="text-[13.5px] text-[var(--foreground)]/85 leading-snug break-words">
                            {r.details}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-[12px] text-[var(--muted)] truncate">
                            От: @{r.reporter_username || 'system'}
                          </span>
                          <select
                            value={r.status}
                            disabled={actionBusyId === r.id}
                            onChange={(e) =>
                              void handleUpdateReportStatus(r.id, e.target.value as ReportStatus)
                            }
                            aria-label={`Статус жалобы ${r.id}`}
                            className="h-[40px] md:h-[32px] px-2.5 rounded-[9px] bg-[var(--surface)] border border-[var(--border)] text-[16px] md:text-[12px] text-[var(--foreground)]"
                          >
                            {(Object.keys(REPORT_STATUS_LABELS) as ReportStatus[]).map((st) => (
                              <option key={st} value={st}>
                                {REPORT_STATUS_LABELS[st]}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent posts */}
              <div
                className={`p-4 sm:p-5 rounded-[16px] bg-[var(--surface)] border border-[var(--border)] space-y-4 min-w-0 ${
                  moderationSubTab !== 'posts' ? 'hidden lg:block' : ''
                }`}
              >
                <h2 className="text-[15.5px] font-bold text-[var(--foreground)]">
                  Последние публикации
                </h2>
                {recentPosts.length === 0 ? (
                  <p className="text-[13.5px] text-[var(--muted)] py-6 text-center">
                    Публикаций нет.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {recentPosts.map((p) => (
                      <div
                        key={p.id}
                        className="p-3.5 rounded-[12px] bg-[var(--background)] border border-[var(--border)] flex items-start justify-between gap-3 min-w-0"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-[13.5px] text-[var(--foreground)] leading-snug line-clamp-3 break-words">
                            {p.content || '(медиа без текста)'}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1.5 text-[11.5px] text-[var(--muted)]">
                            <span>ID: {p.id.slice(0, 8)}</span>
                            <span>Автор: {p.author_id.slice(0, 8)}</span>
                            <span>{formatDate(p.created_at)}</span>
                          </div>
                        </div>
                        <Button
                          variant="danger"
                          size="sm"
                          className="min-w-[40px] min-h-[40px] md:min-w-0 md:min-h-0 px-2.5 shrink-0"
                          disabled={actionBusyId === p.id}
                          onClick={() => void handleDeletePost(p.id)}
                          aria-label="Удалить публикацию"
                        >
                          <Trash2 className="w-4 h-4 md:w-3.5 md:h-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* DEDICATED AUDIT LOGS TAB */}
        {activeTab === 'logs' && (
          <div className="space-y-4 min-w-0">
            <div className="p-4 sm:p-5 rounded-[16px] bg-[var(--surface)] border border-[var(--border)] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[15.5px] font-bold text-[var(--foreground)]">
                    Журнал аудита
                  </h2>
                  <p className="text-[12px] text-[var(--muted)] mt-0.5">
                    Только чтение · записи защищены триггером БД от изменения и удаления
                  </p>
                </div>
                <select
                  value={auditFilter}
                  onChange={(e) => setAuditFilter(e.target.value)}
                  aria-label="Фильтр действий в журнале"
                  className="w-full sm:w-auto h-[42px] md:h-[36px] px-3 rounded-[10px] bg-[var(--background)] border border-[var(--border)] text-[16px] md:text-[13px] text-[var(--foreground)]"
                >
                  {AUDIT_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {loading && auditLogs.length === 0 ? (
                <div className="py-10 flex justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-[var(--muted)]" />
                </div>
              ) : auditLogs.length === 0 ? (
                <p className="text-[13.5px] text-[var(--muted)] py-8 text-center">
                  Записей по выбранному фильтру нет.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {auditLogs.map((log) => {
                    const detailsText = formatAuditDetails(log.details);
                    return (
                      <div
                        key={log.id}
                        className="p-3.5 rounded-[12px] bg-[var(--background)] border border-[var(--border)] space-y-1 min-w-0"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-[13.5px] font-semibold text-[var(--foreground)]">
                            {AUDIT_ACTION_LABELS[log.action] || log.action}
                          </span>
                          <span className="text-[11.5px] text-[var(--muted)] tabular-nums shrink-0">
                            {formatDate(log.created_at)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-[var(--muted)] break-all">
                          <span>
                            Админ:{' '}
                            {log.admin_username
                              ? `@${log.admin_username}`
                              : log.admin_id
                              ? log.admin_id.slice(0, 8)
                              : 'система'}
                          </span>
                          <span>
                            Объект: {log.target_type}
                            {log.target_id ? ` · ${log.target_id.slice(0, 8)}` : ''}
                          </span>
                        </div>
                        {detailsText && (
                          <p className="text-[12px] text-[var(--foreground-secondary)] break-words pt-0.5">
                            {detailsText}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* SYSTEM TAB */}
        {activeTab === 'system' && (
          <div className="space-y-4 min-w-0">
            {loading && !health ? (
              <div className="py-12 flex justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-[var(--muted)]" />
              </div>
            ) : health ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-4 rounded-[16px] bg-[var(--surface)] border border-[var(--border)] min-w-0">
                  <div className="flex items-center gap-2 text-[13px] text-[var(--muted)]">
                    <Database className="w-4 h-4 shrink-0" />
                    <span>База данных и RLS</span>
                  </div>
                  <p className="mt-2 text-[20px] font-bold text-[var(--foreground)]">
                    {health.databaseOk ? 'Подключено' : 'Ошибка'}
                  </p>
                  <p className="mt-1 text-[12.5px] text-[var(--muted)]">
                    RLS включён на {health.rlsEnabledTables} из {health.totalTables} таблиц
                  </p>
                </div>

                <div className="p-4 rounded-[16px] bg-[var(--surface)] border border-[var(--border)] min-w-0">
                  <div className="flex items-center gap-2 text-[13px] text-[var(--muted)]">
                    <HardDrive className="w-4 h-4 shrink-0" />
                    <span>Storage бакеты</span>
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {health.storageBuckets.map((b) => (
                      <div
                        key={b.id}
                        className="flex items-center justify-between gap-2 text-[12.5px]"
                      >
                        <span className="font-medium text-[var(--foreground)] truncate">
                          {b.id}
                        </span>
                        <span className="text-[var(--muted)] shrink-0">
                          {b.public ? 'public' : 'private'} · {formatBytes(b.sizeLimit)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-4 rounded-[16px] bg-[var(--surface)] border border-[var(--border)] min-w-0">
                  <div className="flex items-center gap-2 text-[13px] text-[var(--muted)]">
                    <Activity className="w-4 h-4 shrink-0" />
                    <span>Realtime таблицы</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {health.realtimeTables.length === 0 ? (
                      <span className="text-[12.5px] text-[var(--muted)]">Нет таблиц</span>
                    ) : (
                      health.realtimeTables.map((tbl) => (
                        <span
                          key={tbl}
                          className="px-2 py-0.5 rounded-[6px] bg-[var(--background)] border border-[var(--border)] text-[12px] text-[var(--foreground)]"
                        >
                          {tbl}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>
            ) : null}

            <div className="p-4 sm:p-5 rounded-[16px] bg-[var(--surface)] border border-[var(--border)] space-y-2">
              <div className="flex items-center gap-2 text-[14px] font-bold text-[var(--foreground)]">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Защита владельца и удаление аккаунтов</span>
              </div>
              <p className="text-[13px] text-[var(--muted)] leading-relaxed">
                Аккаунт <span className="text-[var(--foreground)] font-medium">{PROTECTED_SUPER_ADMIN_EMAIL}</span> защищён на уровне PostgreSQL (триггер + RPC) и серверной функции <code className="font-mono text-[12px]">delete-account</code>. Привилегированные ключи доступа в браузере отсутствуют.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* ================= USER PROFILE & POSTS INSPECTION MODAL ================= */}
      <Modal
        open={Boolean(selectedUser)}
        onClose={() => {
          setSelectedUser(null);
          setSelectedUserDetails(null);
          setSelectedUserPosts([]);
        }}
        ariaLabel={selectedUser ? `Профиль @${selectedUser.username}` : 'Профиль пользователя'}
        maxWidthClass="max-w-[580px]"
      >
        {selectedUser && (
          <div className="p-4 sm:p-5 max-h-[82dvh] overflow-y-auto space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <Avatar
                  user={{
                    displayName: selectedUser.display_name || selectedUser.username,
                    username: selectedUser.username,
                    avatarImage: selectedUser.avatar_url || undefined,
                  }}
                  size="lg"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h2 className="text-[17px] font-bold text-[var(--foreground)] truncate">
                      @{selectedUser.username || 'без_ника'}
                    </h2>
                    {selectedUser.is_verified && (
                      <BadgeCheck className="w-4 h-4 text-[var(--accent)] shrink-0" />
                    )}
                  </div>
                  <p className="text-[13px] text-[var(--muted)] break-all">
                    {selectedUser.email}
                  </p>
                  <p className="text-[12px] text-[var(--muted)] mt-0.5">
                    Роль: <span className="text-[var(--foreground)] font-medium">{ROLE_LABELS[selectedUser.role]}</span>
                    {selectedUser.is_banned ? ' · Заблокирован' : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedUser(null);
                  setSelectedUserDetails(null);
                  setSelectedUserPosts([]);
                }}
                aria-label="Закрыть"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--muted)] hover:bg-[var(--surface-hover)] cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingUserProfile ? (
              <div className="py-8 flex justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-[var(--muted)]" />
              </div>
            ) : (
              <>
                {selectedUserDetails && (
                  <div className="space-y-3">
                    {selectedUserDetails.bio && (
                      <p className="text-[13.5px] text-[var(--foreground-secondary)] leading-relaxed break-words">
                        {selectedUserDetails.bio}
                      </p>
                    )}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { label: 'Постов', value: selectedUserDetails.posts_count },
                        { label: 'Ответов', value: selectedUserDetails.replies_count },
                        { label: 'Подписчиков', value: selectedUserDetails.followers_count },
                        { label: 'Жалоб (откр.)', value: selectedUserDetails.open_reports_count },
                      ].map((item) => (
                        <div
                          key={item.label}
                          className="p-2.5 rounded-[10px] bg-[var(--background)] border border-[var(--border)]"
                        >
                          <p className="text-[11px] text-[var(--muted)]">{item.label}</p>
                          <p className="text-[16px] font-bold text-[var(--foreground)] tabular-nums">
                            {item.value}
                          </p>
                        </div>
                      ))}
                    </div>
                    <div className="text-[12px] text-[var(--muted)] space-y-0.5">
                      <p>Регистрация: {formatDate(selectedUserDetails.created_at)}</p>
                      <p>Последний вход: {formatDate(selectedUserDetails.last_sign_in_at)}</p>
                      {selectedUserDetails.banned_reason && (
                        <p className="text-[var(--danger)]">
                          Причина бана: {selectedUserDetails.banned_reason}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {!isProtectedUser(selectedUser) && (
                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 pt-2 border-t border-[var(--border)]">
                    <Button
                      variant="secondary"
                      size="sm"
                      className="min-h-[40px] sm:min-h-0 justify-center"
                      disabled={actionBusyId === selectedUser.id}
                      onClick={() => void handleToggleVerify(selectedUser)}
                    >
                      <BadgeCheck className="w-3.5 h-3.5" />
                      <span>{selectedUser.is_verified ? 'Снять галку' : 'Верифицировать'}</span>
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="min-h-[40px] sm:min-h-0 justify-center"
                      disabled={actionBusyId === selectedUser.id}
                      onClick={() =>
                        setRoleDialog({
                          user: selectedUser,
                          nextRole: selectedUser.role === 'moderator' ? 'user' : 'moderator',
                          reason: '',
                        })
                      }
                    >
                      <UserCog className="w-3.5 h-3.5" />
                      <span>Роль</span>
                    </Button>
                    <Button
                      variant={selectedUser.is_banned ? 'secondary' : 'danger'}
                      size="sm"
                      className="min-h-[40px] sm:min-h-0 justify-center"
                      disabled={actionBusyId === selectedUser.id}
                      onClick={() => setBanDialog({ user: selectedUser, reason: '' })}
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>{selectedUser.is_banned ? 'Разблокировать' : 'Заблокировать'}</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="min-h-[40px] sm:min-h-0 justify-center text-[var(--danger)] border-red-500/35 hover:bg-red-500/10"
                      disabled={actionBusyId === selectedUser.id}
                      onClick={() =>
                        setDeleteDialog({
                          user: selectedUser,
                          confirmUsername: '',
                          reason: '',
                          error: null,
                        })
                      }
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Удалить</span>
                    </Button>
                  </div>
                )}

                <div className="pt-2 border-t border-[var(--border)] space-y-2.5">
                  <h3 className="text-[14px] font-bold text-[var(--foreground)]">
                    Публикации пользователя ({selectedUserPosts.length})
                  </h3>
                  {selectedUserPosts.length === 0 ? (
                    <p className="text-[13px] text-[var(--muted)] py-4 text-center">
                      Активных публикаций нет.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {selectedUserPosts.map((p) => (
                        <div
                          key={p.id}
                          className="p-3 rounded-[12px] bg-[var(--background)] border border-[var(--border)] flex items-start justify-between gap-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-[13.5px] text-[var(--foreground)] leading-snug break-words">
                              {p.content || '(медиа без текста)'}
                            </p>
                            <p className="mt-1 text-[11.5px] text-[var(--muted)]">
                              {formatDate(p.created_at)}
                            </p>
                          </div>
                          <Button
                            variant="danger"
                            size="sm"
                            className="min-w-[38px] min-h-[38px] md:min-w-0 md:min-h-0 px-2 shrink-0"
                            disabled={actionBusyId === p.id}
                            onClick={() => void handleDeletePost(p.id, true)}
                            aria-label="Удалить публикацию"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </Modal>

      {/* ================= ROLE MANAGEMENT MODAL ================= */}
      <Modal
        open={Boolean(roleDialog)}
        onClose={() => setRoleDialog(null)}
        ariaLabel="Управление ролью пользователя"
        maxWidthClass="max-w-[420px]"
      >
        {roleDialog && (
          <div className="p-5 space-y-4">
            <h2 className="text-[17px] font-bold text-[var(--foreground)]">
              Роль @{roleDialog.user.username}
            </h2>
            <p className="text-[13px] text-[var(--muted)] leading-relaxed">
              Роль <span className="font-semibold text-[var(--foreground)]">SUPER_ADMIN</span> закреплена исключительно за подтверждённым аккаунтом владельца и не может быть передана другим пользователям.
            </p>
            <div className="space-y-2">
              {(['user', 'moderator'] as const).map((r) => {
                const selected = roleDialog.nextRole === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoleDialog({ ...roleDialog, nextRole: r })}
                    className={`w-full min-h-[48px] px-3.5 rounded-[12px] border flex items-center justify-between text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-[var(--foreground)] bg-[var(--surface-hover)] text-[var(--foreground)]'
                        : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground-secondary)]'
                    }`}
                  >
                    <span className="text-[14.5px] font-semibold">{ROLE_LABELS[r]}</span>
                    <span
                      className={`w-4.5 h-4.5 rounded-full border-2 flex items-center justify-center ${
                        selected ? 'border-[var(--foreground)]' : 'border-[var(--border-strong)]'
                      }`}
                    >
                      {selected && (
                        <span className="w-2 h-2 rounded-full bg-[var(--foreground)]" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
            <div>
              <label
                htmlFor="role-reason-input"
                className="block text-[12.5px] font-semibold text-[var(--foreground)] mb-1.5"
              >
                Комментарий (необязательно)
              </label>
              <input
                id="role-reason-input"
                type="text"
                value={roleDialog.reason}
                onChange={(e) => setRoleDialog({ ...roleDialog, reason: e.target.value })}
                placeholder="Причина изменения роли"
                maxLength={240}
                className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--background)] border border-[var(--border)] text-[16px] md:text-[14px] text-[var(--foreground)] focus:outline-none focus:border-[var(--foreground)]"
              />
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <Button variant="secondary" onClick={() => setRoleDialog(null)}>
                Отмена
              </Button>
              <Button
                variant="primary"
                disabled={
                  actionBusyId === roleDialog.user.id ||
                  roleDialog.nextRole === roleDialog.user.role
                }
                onClick={() => void handleConfirmRoleChange()}
              >
                Сохранить роль
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ================= BAN / UNBAN MODAL ================= */}
      <Modal
        open={Boolean(banDialog)}
        onClose={() => setBanDialog(null)}
        ariaLabel={
          banDialog?.user.is_banned
            ? `Разблокировать @${banDialog.user.username}?`
            : `Заблокировать @${banDialog?.user.username}?`
        }
        maxWidthClass="max-w-[420px]"
      >
        {banDialog && (
          <div className="p-5 space-y-4">
            <h2 className="text-[17px] font-bold text-[var(--foreground)]">
              {banDialog.user.is_banned
                ? `Разблокировать @${banDialog.user.username}?`
                : `Заблокировать @${banDialog.user.username}?`}
            </h2>
            <p className="text-[13.5px] text-[var(--muted)]">
              {banDialog.user.is_banned
                ? 'Пользователь снова получит доступ к публикации и взаимодействиям.'
                : 'Действие будет записано в журнал аудита.'}
            </p>
            <div>
              <label
                htmlFor="ban-reason-input"
                className="block text-[12.5px] font-semibold text-[var(--foreground)] mb-1.5"
              >
                Причина (необязательно)
              </label>
              <input
                id="ban-reason-input"
                type="text"
                value={banDialog.reason}
                onChange={(e) => setBanDialog({ ...banDialog, reason: e.target.value })}
                placeholder="Нарушение правил сообщества"
                maxLength={240}
                className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--background)] border border-[var(--border)] text-[16px] md:text-[14px] text-[var(--foreground)] focus:outline-none focus:border-[var(--foreground)]"
              />
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <Button variant="secondary" onClick={() => setBanDialog(null)}>
                Отмена
              </Button>
              <Button
                variant={banDialog.user.is_banned ? 'primary' : 'danger'}
                disabled={actionBusyId === banDialog.user.id}
                onClick={() => void handleConfirmBan()}
              >
                {banDialog.user.is_banned ? 'Разблокировать' : 'Заблокировать'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ================= ADMIN DELETE ACCOUNT CONFIRMATION MODAL ================= */}
      <Modal
        open={Boolean(deleteDialog)}
        onClose={() => {
          if (deleteDialog && actionBusyId !== deleteDialog.user.id) {
            setDeleteDialog(null);
          }
        }}
        ariaLabel="Удаление аккаунта пользователя"
        maxWidthClass="max-w-[440px]"
      >
        {deleteDialog && (
          <form onSubmit={(e) => void handleConfirmDeleteAccount(e)} className="p-5 space-y-4">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-full bg-red-500/10 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5 text-[var(--danger)]" />
              </span>
              <div className="min-w-0">
                <h2 className="text-[17px] font-bold text-[var(--foreground)]">
                  Удалить аккаунт @{deleteDialog.user.username}?
                </h2>
                <p className="text-[12.5px] text-[var(--muted)] break-all mt-0.5">
                  {deleteDialog.user.email}
                </p>
              </div>
            </div>

            <div className="p-3 rounded-[12px] bg-red-500/10 border border-red-500/20 text-[12.5px] text-[var(--foreground-secondary)] leading-relaxed">
              Будут безвозвратно удалены: профиль, публикации, ответы, реакции, подписки, сообщения и все медиафайлы в Storage. В журнале аудита останется обезличенная запись о факте удаления.
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="admin-delete-confirm-username"
                  className="block text-[12.5px] font-semibold text-[var(--foreground)] mb-1.5"
                >
                  Введите «{deleteDialog.user.username || deleteDialog.user.email}» для подтверждения
                </label>
                <input
                  id="admin-delete-confirm-username"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={deleteDialog.confirmUsername}
                  onChange={(e) =>
                    setDeleteDialog({
                      ...deleteDialog,
                      confirmUsername: e.target.value,
                      error: null,
                    })
                  }
                  disabled={actionBusyId === deleteDialog.user.id}
                  placeholder={deleteDialog.user.username || deleteDialog.user.email}
                  className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--background)] border border-[var(--border-strong)] text-[16px] md:text-[14px] text-[var(--foreground)] focus:outline-none focus:border-[var(--danger)]"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-delete-reason"
                  className="block text-[12.5px] font-semibold text-[var(--foreground)] mb-1.5"
                >
                  Причина (необязательно)
                </label>
                <input
                  id="admin-delete-reason"
                  type="text"
                  value={deleteDialog.reason}
                  onChange={(e) =>
                    setDeleteDialog({ ...deleteDialog, reason: e.target.value })
                  }
                  disabled={actionBusyId === deleteDialog.user.id}
                  placeholder="Запрос пользователя / нарушение правил"
                  maxLength={240}
                  className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--background)] border border-[var(--border)] text-[16px] md:text-[14px] text-[var(--foreground)] focus:outline-none focus:border-[var(--foreground)]"
                />
              </div>
            </div>

            {deleteDialog.error && (
              <div
                role="alert"
                className="p-3 rounded-[10px] bg-red-500/10 border border-red-500/25 text-[13px] text-[var(--danger)] break-words"
              >
                {deleteDialog.error}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={actionBusyId === deleteDialog.user.id}
                onClick={() => setDeleteDialog(null)}
              >
                Отмена
              </Button>
              <Button
                type="submit"
                variant="danger"
                disabled={
                  actionBusyId === deleteDialog.user.id ||
                  deleteDialog.confirmUsername.trim().toLowerCase().replace(/^@+/, '') !==
                    (deleteDialog.user.username || deleteDialog.user.email).trim().toLowerCase()
                }
              >
                {actionBusyId === deleteDialog.user.id ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Удаление…</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>Удалить аккаунт</span>
                  </>
                )}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
