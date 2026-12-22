import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Archive,
  ArrowLeft,
  AtSign,
  Ban,
  Bell,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  Filter,
  Globe,
  Heart,
  HeartOff,
  HelpCircle,
  Info,
  Loader2,
  Lock,
  MessageCircle,
  Monitor,
  Moon,
  Plus,
  Radio,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trash2,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { Button } from '../../components/buttons/Button';
import { Modal } from '../../components/ui/Modal';
import { Avatar } from '../../components/ui/Avatar';
import { PWAInstallControl } from '../../components/ui/PWAInstallControl';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { profileService } from '../../services/profileService';
import { authAdapter } from '../../services/authAdapter';
import { adminService } from '../../services/adminService';
import {
  ContentSubView,
  PrivacySubView,
  SettingsSection,
  ThemeMode,
  UserProfile,
} from '../../types';

type MobileSettingsView =
  | 'root'
  | 'account'
  | 'notifications'
  | 'archive'
  | 'privacy'
  | 'content'
  | 'account_status'
  | 'more_settings'
  | 'appearance_language'
  | 'help'
  | 'info';

const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
}> = ({ checked, onChange, ariaLabel }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    onClick={() => onChange(!checked)}
    className={`w-[46px] h-[28px] rounded-full p-0.5 shrink-0 transition-colors cursor-pointer ${
      checked ? 'bg-[var(--primary-btn-bg)]' : 'bg-[var(--border-strong)]'
    }`}
  >
    <span
      className={`block w-[24px] h-[24px] rounded-full transition-transform ${
        checked
          ? 'translate-x-[18px] bg-[var(--primary-btn-text)]'
          : 'translate-x-0 bg-white'
      }`}
    />
  </button>
);

const RadioRow: React.FC<{
  label: string;
  selected: boolean;
  onSelect: () => void;
}> = ({ label, selected, onSelect }) => (
  <button
    type="button"
    onClick={onSelect}
    className="w-full py-3.5 flex items-center justify-between gap-4 text-left cursor-pointer group"
  >
    <span className="text-[15px] text-[var(--foreground)]">{label}</span>
    <span
      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
        selected
          ? 'border-[var(--foreground)]'
          : 'border-[var(--border-strong)] group-hover:border-[var(--muted)]'
      }`}
    >
      {selected && <span className="w-2.5 h-2.5 rounded-full bg-[var(--foreground)]" />}
    </span>
  </button>
);

/**
 * Responsive Settings & Privacy architecture:
 * - Desktop (lg+): Preserves 2-column Threads Web settings layout intact.
 * - Mobile (<lg): Native iOS drill-down Settings stack (video 00:24–00:41) with centered
 *   top bar, compact icon rows, dedicated Privacy screen, Account Status, More Settings,
 *   Info screen, Switch Profile, and Log Out confirmation.
 */
export const SettingsPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const initialIsPrivacyRoute = location.pathname.endsWith('/privacy');
  const [section, setSection] = useState<SettingsSection>('privacy');
  const [mobileView, setMobileView] = useState<MobileSettingsView>(
    initialIsPrivacyRoute ? 'privacy' : 'root'
  );
  const [privacySub, setPrivacySub] = useState<PrivacySubView>(null);
  const [contentSub, setContentSub] = useState<ContentSubView>(null);
  const [infoModal, setInfoModal] = useState<
    null | 'restricted' | 'blocked' | 'hidden_profiles' | 'following_list'
  >(null);
  const [wordDraft, setWordDraft] = useState('');
  const [infoModalUsers, setInfoModalUsers] = useState<UserProfile[]>([]);
  const [infoModalLoading, setInfoModalLoading] = useState(false);
  const [infoModalError, setInfoModalError] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [isProtectedSuperAdmin, setIsProtectedSuperAdmin] = useState(false);
  const [accountMetaLoading, setAccountMetaLoading] = useState(false);
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [deleteConfirmUsername, setDeleteConfirmUsername] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteAcknowledged, setDeleteAcknowledged] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const settings = useAppStore((s) => s.settings);
  const updateSetting = useAppStore((s) => s.updateSetting);
  const addHiddenWord = useAppStore((s) => s.addHiddenWord);
  const removeHiddenWord = useAppStore((s) => s.removeHiddenWord);
  const resetPreferences = useAppStore((s) => s.resetPreferences);
  const users = useAppStore((s) => s.users);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const isBackendConnected = useAppStore((s) => s.isBackendConnected);
  const setActiveFeed = useAppStore((s) => s.setActiveFeed);
  const isSuperAdmin = useAppStore((s) => s.isSuperAdmin);
  const setAccountSwitcherOpen = useAppStore((s) => s.setAccountSwitcherOpen);
  const setLogoutConfirmOpen = useAppStore((s) => s.setLogoutConfirmOpen);
  const setReportProblemOpen = useAppStore((s) => s.setReportProblemOpen);
  const signOutSession = useAppStore((s) => s.signOutSession);
  const pushToast = useAppStore((s) => s.pushToast);

  const { t, locale, setLocale } = useTranslation();
  const me = currentUserId ? users.find((u) => u.id === currentUserId) : null;
  const isRu = locale === 'ru';

  useEffect(() => {
    const viewingAccount = section === 'account' || mobileView === 'account';
    if (!viewingAccount || !isBackendConnected || !currentUserId) return;
    let cancelled = false;
    setAccountMetaLoading(true);
    Promise.all([authAdapter.getCurrentSession(), adminService.fetchMyRoleInfo()])
      .then(([session, roleRes]) => {
        if (cancelled) return;
        const email = session?.email?.trim().toLowerCase() ?? null;
        setAccountEmail(email);
        // Strictly server-verified role flag — no client-side email bypass
        setIsProtectedSuperAdmin(Boolean(roleRes.ok && roleRes.data?.is_super_admin));
      })
      .finally(() => {
        if (!cancelled) setAccountMetaLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [section, mobileView, isBackendConnected, currentUserId]);

  useEffect(() => {
    if (location.pathname.endsWith('/privacy')) {
      setSection('privacy');
      setMobileView('privacy');
      setPrivacySub(null);
    }
  }, [location.pathname]);

  // Load real moderation / following list when infoModal opens
  useEffect(() => {
    if (!infoModal) return;
    if (!isBackendConnected || !currentUserId) {
      setInfoModalUsers([]);
      setInfoModalError(null);
      setInfoModalLoading(false);
      return;
    }

    let active = true;
    setInfoModalLoading(true);
    setInfoModalError(null);

    const req =
      infoModal === 'following_list'
        ? profileService.fetchFollowList(currentUserId, 'following', currentUserId)
        : profileService.fetchModerationList(
            currentUserId,
            infoModal === 'hidden_profiles' ? 'hidden' : infoModal
          );

    req
      .then((res) => {
        if (!active) return;
        if (res.ok && res.data) {
          setInfoModalUsers(res.data);
        } else {
          setInfoModalError(
            res.message || (isRu ? 'Не удалось загрузить список' : 'Failed to load list')
          );
          setInfoModalUsers([]);
        }
      })
      .finally(() => {
        if (active) setInfoModalLoading(false);
      });

    return () => {
      active = false;
    };
  }, [infoModal, isBackendConnected, currentUserId, isRu]);

  const handleRemoveFromInfoModal = async (targetUserId: string) => {
    if (!infoModal || !currentUserId || removingId) return;
    setRemovingId(targetUserId);
    try {
      const res =
        infoModal === 'following_list'
          ? await profileService.toggleFollowRemote(currentUserId, targetUserId, false)
          : await profileService.setModerationRelation(
              currentUserId,
              targetUserId,
              infoModal === 'hidden_profiles' ? 'hidden' : infoModal,
              false
            );
      if (res.ok) {
        setInfoModalUsers((prev) => prev.filter((u) => u.id !== targetUserId));
      } else {
        pushToast(res.message || (isRu ? 'Не удалось обновить список' : 'Failed to update list'));
      }
    } finally {
      setRemovingId(null);
    }
  };

  const handleSelectSection = (next: SettingsSection) => {
    setSection(next);
    setPrivacySub(null);
    setContentSub(null);
  };

  const handleMobileBack = () => {
    if (privacySub) {
      setPrivacySub(null);
      return;
    }
    if (contentSub) {
      setContentSub(null);
      return;
    }
    if (mobileView !== 'root') {
      if (location.pathname.endsWith('/privacy')) {
        navigate('/settings', { replace: true });
      }
      setMobileView('root');
      return;
    }
    navigate(-1);
  };

  const navItems: {
    id: SettingsSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'account', label: t.settings.sections.account, icon: UserCog },
    { id: 'privacy', label: t.settings.sections.privacy, icon: Lock },
    { id: 'content', label: t.settings.sections.content, icon: SlidersHorizontal },
    { id: 'account_status', label: t.settings.sections.account_status, icon: UserCheck },
    { id: 'notifications', label: t.settings.sections.notifications, icon: Bell },
    { id: 'appearance_language', label: t.settings.sections.appearance_language, icon: Globe },
    { id: 'more_settings', label: t.settings.sections.more_settings, icon: Settings2 },
    { id: 'help', label: t.settings.sections.help, icon: HelpCircle },
  ];

  const themeCards: {
    id: ThemeMode;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'light', label: t.moreMenu.light, icon: Sun },
    { id: 'dark', label: t.moreMenu.dark, icon: Moon },
    { id: 'system', label: t.moreMenu.auto, icon: Monitor },
  ];

  const getPrivacySubTitle = (sub: Exclude<PrivacySubView, null>) => {
    const map: Record<Exclude<PrivacySubView, null>, string> = {
      private_profile: t.settings.privacy.privateProfile,
      mentions_tags: t.settings.privacy.mentions,
      online_status: t.settings.privacy.onlineStatus,
      messages_policy: t.settings.privacy.messages,
      restricted_profiles: t.settings.privacy.restrictedProfiles,
      blocked_profiles: t.settings.privacy.blockedProfiles,
      hidden_likes: t.settings.privacy.hiddenLikes,
    };
    return map[sub];
  };

  const getContentSubTitle = (sub: Exclude<ContentSubView, null>) => {
    const map: Record<Exclude<ContentSubView, null>, string> = {
      hidden_profiles: t.settings.content.hiddenProfiles,
      hidden_words: t.settings.content.hiddenWords,
      hide_unwanted_replies: t.settings.content.hideUnwantedReplies,
      hide_counts: t.settings.content.hideCounts,
      sensitive_content: t.settings.content.sensitiveMedia,
      political_content: t.settings.content.politicalContent,
    };
    return map[sub];
  };

  const getDesktopHeaderTitle = (): string => {
    if (section === 'privacy' && privacySub) return getPrivacySubTitle(privacySub);
    if (section === 'content' && contentSub) return getContentSubTitle(contentSub);
    return t.settings.sections[section];
  };

  const getMobileHeaderTitle = (): string => {
    if (mobileView === 'privacy' && privacySub) return getPrivacySubTitle(privacySub);
    if (mobileView === 'content' && contentSub) return getContentSubTitle(contentSub);
    switch (mobileView) {
      case 'root':
        return t.settings.title;
      case 'account':
        return t.settings.sections.account;
      case 'notifications':
        return t.settings.sections.notifications;
      case 'archive':
        return t.moreMenu.archive;
      case 'privacy':
        return t.settings.sections.privacy;
      case 'content':
        return t.settings.sections.content;
      case 'account_status':
        return isRu ? 'Статус профиля' : 'Account status';
      case 'more_settings':
        return t.settings.sections.more_settings;
      case 'appearance_language':
        return t.settings.sections.appearance_language;
      case 'help':
        return isRu ? 'Помощь' : 'Help';
      case 'info':
        return isRu ? 'Информация' : 'About';
    }
  };

  const hasActiveDesktopSubView =
    (section === 'privacy' && Boolean(privacySub)) ||
    (section === 'content' && Boolean(contentSub));

  const renderPrivacyPanel = () => {
    if (!privacySub) {
      return (
        <div className="divide-y divide-[var(--border)]">
          <button
            type="button"
            onClick={() => setPrivacySub('private_profile')}
            className="w-full py-4 flex items-center justify-between gap-4 hover:opacity-85 active:opacity-70 cursor-pointer text-left"
          >
            <span className="inline-flex items-center gap-3.5 text-[15px] font-medium text-[var(--foreground)]">
              <Lock className="w-[19px] h-[19px] text-[var(--foreground)]/85 shrink-0" strokeWidth={1.75} />
              <span>{t.settings.privacy.privateProfile}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[14px] text-[var(--muted)] shrink-0">
              <span>{settings.privateProfile ? t.common.private : t.common.public}</span>
              <ChevronRight className="w-4 h-4" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setPrivacySub('mentions_tags')}
            className="w-full py-4 flex items-center justify-between gap-4 hover:opacity-85 active:opacity-70 cursor-pointer text-left"
          >
            <span className="inline-flex items-center gap-3.5 text-[15px] font-medium text-[var(--foreground)]">
              <AtSign className="w-[19px] h-[19px] text-[var(--foreground)]/85 shrink-0" strokeWidth={1.75} />
              <span>{t.settings.privacy.mentions}</span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--muted)] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setPrivacySub('online_status')}
            className="w-full py-4 flex items-center justify-between gap-4 hover:opacity-85 active:opacity-70 cursor-pointer text-left"
          >
            <span className="inline-flex items-center gap-3.5 text-[15px] font-medium text-[var(--foreground)]">
              <Radio className="w-[19px] h-[19px] text-[var(--foreground)]/85 shrink-0" strokeWidth={1.75} />
              <span>{t.settings.privacy.onlineStatus}</span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--muted)] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setPrivacySub('messages_policy')}
            className="w-full py-4 flex items-center justify-between gap-4 hover:opacity-85 active:opacity-70 cursor-pointer text-left"
          >
            <span className="inline-flex items-center gap-3.5 text-[15px] font-medium text-[var(--foreground)]">
              <MessageCircle className="w-[19px] h-[19px] text-[var(--foreground)]/85 shrink-0" strokeWidth={1.75} />
              <span>{t.settings.privacy.messages}</span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--muted)] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setInfoModal('restricted')}
            className="w-full py-4 flex items-center justify-between gap-4 hover:opacity-85 active:opacity-70 cursor-pointer text-left"
          >
            <span className="inline-flex items-center gap-3.5 text-[15px] font-medium text-[var(--foreground)]">
              <ShieldAlert className="w-[19px] h-[19px] text-[var(--foreground)]/85 shrink-0" strokeWidth={1.75} />
              <span>{t.settings.privacy.restrictedProfiles}</span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--muted)] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setInfoModal('blocked')}
            className="w-full py-4 flex items-center justify-between gap-4 hover:opacity-85 active:opacity-70 cursor-pointer text-left"
          >
            <span className="inline-flex items-center gap-3.5 text-[15px] font-medium text-[var(--foreground)]">
              <Ban className="w-[19px] h-[19px] text-[var(--foreground)]/85 shrink-0" strokeWidth={1.75} />
              <span>{t.settings.privacy.blockedProfiles}</span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--muted)] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setInfoModal('following_list')}
            className="w-full py-4 flex items-center justify-between gap-4 hover:opacity-85 active:opacity-70 cursor-pointer text-left"
          >
            <span className="inline-flex items-center gap-3.5 text-[15px] font-medium text-[var(--foreground)]">
              <Users className="w-[19px] h-[19px] text-[var(--foreground)]/85 shrink-0" strokeWidth={1.75} />
              <span>{isRu ? 'Профили, на которые вы подписаны' : 'Profiles you follow'}</span>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--muted)] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setPrivacySub('hidden_likes')}
            className="w-full py-4 flex items-center justify-between gap-4 hover:opacity-85 active:opacity-70 cursor-pointer text-left"
          >
            <span className="inline-flex items-center gap-3.5 text-[15px] font-medium text-[var(--foreground)]">
              <HeartOff className="w-[19px] h-[19px] text-[var(--foreground)]/85 shrink-0" strokeWidth={1.75} />
              <span>{t.settings.privacy.hiddenLikes}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[14px] text-[var(--muted)] shrink-0">
              <span>
                {settings.privateLikes
                  ? t.settings.moreSettings.enabled
                  : t.settings.moreSettings.disabled}
              </span>
              <ChevronRight className="w-4 h-4" />
            </span>
          </button>
        </div>
      );
    }

    if (privacySub === 'private_profile') {
      return (
        <div className="flex items-start justify-between gap-5">
          <div>
            <p className="text-[15px] font-semibold text-[var(--foreground)]">
              {t.settings.privacy.privateProfile}
            </p>
            <p className="mt-1.5 text-[13.5px] text-[var(--muted)] leading-relaxed">
              {t.settings.privacy.privateProfileSub}
            </p>
          </div>
          <ToggleSwitch
            checked={settings.privateProfile}
            onChange={(val) => updateSetting('privateProfile', val)}
            ariaLabel={t.settings.privacy.privateProfile}
          />
        </div>
      );
    }

    if (privacySub === 'mentions_tags') {
      return (
        <div className="space-y-8">
          <div>
            <p className="text-[15px] font-semibold text-[var(--foreground)]">
              {t.settings.privacy.whoCanMention}
            </p>
            <p className="mt-1 text-[13px] text-[var(--muted)] mb-3">
              {t.settings.privacy.whoCanMentionSub}
            </p>
            <div className="divide-y divide-[var(--border)]">
              <RadioRow
                label={t.settings.privacy.anyone}
                selected={settings.mentionsPolicy === 'all'}
                onSelect={() => updateSetting('mentionsPolicy', 'all')}
              />
              <RadioRow
                label={t.settings.privacy.followingOnly}
                selected={settings.mentionsPolicy === 'following'}
                onSelect={() => updateSetting('mentionsPolicy', 'following')}
              />
              <RadioRow
                label={t.settings.privacy.nobody}
                selected={settings.mentionsPolicy === 'nobody'}
                onSelect={() => updateSetting('mentionsPolicy', 'nobody')}
              />
            </div>
          </div>

          <div className="pt-6 border-t border-[var(--border)]">
            <p className="text-[15px] font-semibold text-[var(--foreground)]">
              {t.settings.privacy.whoCanTag}
            </p>
            <p className="mt-1 text-[13px] text-[var(--muted)] mb-3">
              {t.settings.privacy.whoCanTagSub}
            </p>
            <div className="divide-y divide-[var(--border)]">
              <RadioRow
                label={t.settings.privacy.all}
                selected={settings.tagsPolicy === 'all'}
                onSelect={() => updateSetting('tagsPolicy', 'all')}
              />
              <RadioRow
                label={t.settings.privacy.followingOnly}
                selected={settings.tagsPolicy === 'following'}
                onSelect={() => updateSetting('tagsPolicy', 'following')}
              />
              <RadioRow
                label={t.settings.privacy.nobody}
                selected={settings.tagsPolicy === 'nobody'}
                onSelect={() => updateSetting('tagsPolicy', 'nobody')}
              />
            </div>
          </div>
        </div>
      );
    }

    if (privacySub === 'online_status') {
      return (
        <div>
          <p className="text-[15px] font-semibold text-[var(--foreground)]">
            {t.settings.privacy.onlineStatusQuestion}
          </p>
          <p className="mt-1 text-[13px] text-[var(--muted)] mb-4">
            {t.settings.privacy.onlineStatusSub}
          </p>
          <div className="divide-y divide-[var(--border)]">
            <RadioRow
              label={t.settings.privacy.all}
              selected={settings.onlineStatus === 'all'}
              onSelect={() => updateSetting('onlineStatus', 'all')}
            />
            <RadioRow
              label={t.settings.privacy.followingOnly}
              selected={settings.onlineStatus === 'followers'}
              onSelect={() => updateSetting('onlineStatus', 'followers')}
            />
            <RadioRow
              label={t.settings.privacy.mutualsOnly}
              selected={settings.onlineStatus === 'mutuals'}
              onSelect={() => updateSetting('onlineStatus', 'mutuals')}
            />
            <RadioRow
              label={t.settings.privacy.nobody}
              selected={settings.onlineStatus === 'nobody'}
              onSelect={() => updateSetting('onlineStatus', 'nobody')}
            />
          </div>
        </div>
      );
    }

    if (privacySub === 'messages_policy') {
      return (
        <div>
          <p className="text-[15px] font-semibold text-[var(--foreground)]">
            {t.settings.privacy.messagesQuestion}
          </p>
          <p className="mt-1 text-[13px] text-[var(--muted)] mb-4">
            {t.settings.privacy.messagesSub}
          </p>
          <div className="divide-y divide-[var(--border)]">
            <RadioRow
              label={t.settings.privacy.messagesFollowingOnly}
              selected={settings.messagesPolicy === 'following'}
              onSelect={() => updateSetting('messagesPolicy', 'following')}
            />
            <RadioRow
              label={t.settings.privacy.all}
              selected={settings.messagesPolicy === 'all'}
              onSelect={() => updateSetting('messagesPolicy', 'all')}
            />
          </div>
        </div>
      );
    }

    return (
      <div className="flex items-start justify-between gap-5">
        <div>
          <p className="text-[15px] font-semibold text-[var(--foreground)]">
            {t.settings.privacy.hiddenLikes}
          </p>
          <p className="mt-1.5 text-[13.5px] text-[var(--muted)] leading-relaxed">
            {t.settings.privacy.hiddenLikesSub}
          </p>
        </div>
        <ToggleSwitch
          checked={settings.privateLikes}
          onChange={(val) => updateSetting('privateLikes', val)}
          ariaLabel={t.settings.privacy.hiddenLikes}
        />
      </div>
    );
  };

  const renderContentPanel = () => {
    if (!contentSub) {
      return (
        <div className="divide-y divide-[var(--border)]">
          <button
            type="button"
            onClick={() => setInfoModal('hidden_profiles')}
            className="w-full py-4 flex items-center justify-between gap-4 hover:opacity-85 cursor-pointer text-left"
          >
            <span className="inline-flex items-center gap-3.5 text-[15px] font-medium text-[var(--foreground)]">
              <UserX className="w-[19px] h-[19px] text-[var(--muted)]" />
              {t.settings.content.hiddenProfiles}
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--muted)]" />
          </button>

          <button
            type="button"
            onClick={() => setContentSub('hidden_words')}
            className="w-full py-4 flex items-center justify-between gap-4 hover:opacity-85 cursor-pointer text-left"
          >
            <span className="inline-flex items-center gap-3.5 text-[15px] font-medium text-[var(--foreground)]">
              <Filter className="w-[19px] h-[19px] text-[var(--muted)]" />
              {t.settings.content.hiddenWords}
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--muted)]" />
          </button>

          <div className="py-4 flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-3.5 text-[15px] font-medium text-[var(--foreground)]">
              <EyeOff className="w-[19px] h-[19px] text-[var(--muted)]" />
              {t.settings.content.hideUnwantedReplies}
            </span>
            <ToggleSwitch
              checked={settings.hideUnwantedReplies}
              onChange={(val) => updateSetting('hideUnwantedReplies', val)}
              ariaLabel={t.settings.content.hideUnwantedReplies}
            />
          </div>

          <div className="py-4 flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-3.5 text-[15px] font-medium text-[var(--foreground)]">
              <HeartOff className="w-[19px] h-[19px] text-[var(--muted)]" />
              {t.settings.content.hideCounts}
            </span>
            <ToggleSwitch
              checked={settings.hideCounts}
              onChange={(val) => updateSetting('hideCounts', val)}
              ariaLabel={t.settings.content.hideCounts}
            />
          </div>

          <div className="py-4 flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-3.5 text-[15px] font-medium text-[var(--foreground)]">
              <ShieldCheck className="w-[19px] h-[19px] text-[var(--muted)]" />
              {t.settings.content.sensitiveMedia}
            </span>
            <button
              type="button"
              onClick={() =>
                updateSetting(
                  'sensitiveMedia',
                  settings.sensitiveMedia === 'standard' ? 'less' : 'standard'
                )
              }
              className="inline-flex items-center gap-1.5 text-[14px] text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer shrink-0"
            >
              <span>
                {settings.sensitiveMedia === 'standard'
                  ? t.settings.content.standard
                  : t.settings.content.less}
              </span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setContentSub('political_content')}
            className="w-full py-4 flex items-center justify-between gap-4 hover:opacity-85 cursor-pointer text-left"
          >
            <span className="inline-flex items-center gap-3.5 text-[15px] font-medium text-[var(--foreground)]">
              <SlidersHorizontal className="w-[19px] h-[19px] text-[var(--muted)]" />
              {t.settings.content.politicalContent}
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--muted)]" />
          </button>
        </div>
      );
    }

    if (contentSub === 'hidden_words') {
      return (
        <div className="space-y-6">
          <div className="flex items-start justify-between gap-4 pb-5 border-b border-[var(--border)]">
            <div>
              <p className="text-[15px] font-semibold text-[var(--foreground)]">
                {t.settings.content.hiddenWordsTitle}
              </p>
              <p className="mt-1 text-[13px] text-[var(--muted)]">
                {t.settings.content.hiddenWordsSub}
              </p>
            </div>
            <ToggleSwitch
              checked={settings.hiddenWordsEnabled}
              onChange={(val) => updateSetting('hiddenWordsEnabled', val)}
              ariaLabel={t.settings.content.hiddenWordsTitle}
            />
          </div>

          <div>
            <p className="text-[15px] font-semibold text-[var(--foreground)]">
              {t.settings.content.customFilters}
            </p>
            <p className="mt-1 text-[13px] text-[var(--muted)] mb-4">
              {t.settings.content.customFiltersSub}
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!wordDraft.trim()) return;
                addHiddenWord(wordDraft);
                setWordDraft('');
              }}
              className="flex items-center gap-2 mb-4"
            >
              <input
                type="text"
                value={wordDraft}
                onChange={(e) => setWordDraft(e.target.value)}
                placeholder={t.settings.content.filterPlaceholder}
                className="flex-1 h-[42px] px-3.5 rounded-[12px] bg-[var(--surface)] border border-[var(--border)] text-[16px] md:text-[14px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
              <Button type="submit" variant="primary" size="md" disabled={!wordDraft.trim()}>
                <Plus className="w-4 h-4" />
                {t.settings.content.add}
              </Button>
            </form>

            {settings.customHiddenWords.length > 0 && (
              <div className="divide-y divide-[var(--border)] rounded-[14px] border border-[var(--border)] bg-[var(--surface)]">
                {settings.customHiddenWords.map((word) => (
                  <div
                    key={word}
                    className="px-4 py-2.5 flex items-center justify-between gap-2"
                  >
                    <span className="text-[14px] text-[var(--foreground)]">{word}</span>
                    <button
                      type="button"
                      onClick={() => removeHiddenWord(word)}
                      aria-label={t.lists.delete}
                      className="text-[var(--muted)] hover:text-[var(--danger)] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="flex items-start justify-between gap-5">
        <div>
          <p className="text-[15px] font-semibold text-[var(--foreground)]">
            {t.settings.content.recommendPolitical}
          </p>
          <p className="mt-1.5 text-[13px] text-[var(--muted)] leading-relaxed">
            {t.settings.content.politicalContentSub}
          </p>
        </div>
        <ToggleSwitch
          checked={settings.recommendPolitical}
          onChange={(val) => updateSetting('recommendPolitical', val)}
          ariaLabel={t.settings.content.recommendPolitical}
        />
      </div>
    );
  };

  const renderAccountStatusPanel = () => (
    <div className="space-y-6">
      <div className="p-4 rounded-[16px] bg-[var(--surface)] border border-[var(--border)] flex items-center gap-3.5">
        <Avatar user={me} size="lg" />
        <div className="min-w-0">
          <p className="text-[15px] font-bold text-[var(--foreground)] truncate">
            {me ? `@${me.username}` : t.profile.guestTitle}
          </p>
          <p className="text-[13px] text-[var(--muted)] truncate">
            {me ? me.displayName : t.settings.accountStatus.guestNote}
          </p>
        </div>
      </div>

      <div>
        <h2 className="text-[15px] font-semibold text-[var(--foreground)] mb-3">
          {t.settings.accountStatus.actionsTaken}
        </h2>
        <div className="divide-y divide-[var(--border)] border-t border-b border-[var(--border)]">
          {[
            {
              title: t.settings.accountStatus.removedContent,
              sub: t.settings.accountStatus.removedContentSub,
            },
            {
              title: t.settings.accountStatus.nonRecommended,
              sub: t.settings.accountStatus.nonRecommendedSub,
            },
            {
              title: t.settings.accountStatus.unavailableFeatures,
              sub: t.settings.accountStatus.unavailableFeaturesSub,
            },
          ].map((item) => (
            <div key={item.title} className="py-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[14.5px] font-medium text-[var(--foreground)]">{item.title}</p>
                <p className="text-[13px] text-[var(--muted)] mt-0.5">{item.sub}</p>
              </div>
              <CheckCircle2 className="w-5 h-5 text-[var(--foreground)] shrink-0" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  const handleOpenDeleteModal = () => {
    setDeleteConfirmUsername('');
    setDeletePassword('');
    setDeleteAcknowledged(false);
    setDeleteError(null);
    setDeleteAccountOpen(true);
  };

  const handleConfirmDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!me || deleteBusy || isProtectedSuperAdmin) return;
    const expectedUsername = me.username.trim().toLowerCase();
    const typedUsername = deleteConfirmUsername.trim().toLowerCase().replace(/^@+/, '');

    if (!deleteAcknowledged) {
      setDeleteError(
        isRu
          ? 'Подтвердите, что вы понимаете необратимость удаления.'
          : 'Please confirm that you understand this action is irreversible.'
      );
      return;
    }
    if (typedUsername !== expectedUsername) {
      setDeleteError(
        isRu
          ? `Введите точное имя пользователя: ${me.username}`
          : `Enter your exact username: ${me.username}`
      );
      return;
    }
    if (accountEmail && !deletePassword.trim()) {
      setDeleteError(
        isRu
          ? 'Введите текущий пароль для подтверждения личности.'
          : 'Enter your current password to confirm your identity.'
      );
      return;
    }

    setDeleteBusy(true);
    setDeleteError(null);
    const res = await profileService.deleteOwnAccount({
      email: accountEmail,
      password: deletePassword,
      confirmUsername: typedUsername,
    });
    setDeleteBusy(false);

    if (!res.ok) {
      setDeleteError(
        res.message ||
          (isRu ? 'Не удалось удалить аккаунт.' : 'Failed to delete account.')
      );
      return;
    }

    setDeleteAccountOpen(false);
    await authAdapter.signOut();
    signOutSession();
    pushToast(isRu ? 'Аккаунт окончательно удалён.' : 'Your account has been permanently deleted.');
    navigate('/login', { replace: true });
  };

  const renderAccountPanel = () => (
    <div className="space-y-6">
      <div className="p-4 rounded-[16px] bg-[var(--surface)] border border-[var(--border)] flex items-center gap-3.5">
        <Avatar user={me} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold text-[var(--foreground)] truncate">
            {me ? `@${me.username}` : t.profile.guestTitle}
          </p>
          <p className="text-[13px] text-[var(--muted)] truncate">
            {accountMetaLoading
              ? isRu
                ? 'Загрузка данных аккаунта…'
                : 'Loading account info…'
              : accountEmail || (me ? me.displayName : t.settings.accountStatus.guestNote)}
          </p>
        </div>
      </div>

      {isProtectedSuperAdmin && (
        <div className="p-4 rounded-[16px] bg-[var(--surface)] border border-[var(--border-strong)] flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[var(--foreground)] shrink-0 mt-0.5" />
          <div className="space-y-1 min-w-0">
            <p className="text-[14.5px] font-semibold text-[var(--foreground)]">
              {isRu ? 'Защищённый аккаунт владельца (SUPER_ADMIN)' : 'Protected owner account (SUPER_ADMIN)'}
            </p>
            <p className="text-[13px] text-[var(--muted)] leading-relaxed">
              {isRu
                ? 'Этот аккаунт защищён на уровне сервера и базы данных. Самостоятельное удаление через интерфейс отключено.'
                : 'This account is protected server-side at the database level. Self-deletion via the interface is disabled.'}
            </p>
          </div>
        </div>
      )}

      <section className="p-5 rounded-[16px] bg-[var(--surface)] border border-red-500/30 space-y-4">
        <div className="flex items-start gap-3">
          <span className="w-9 h-9 rounded-[10px] bg-red-500/10 flex items-center justify-center shrink-0">
            <Trash2 className="w-4.5 h-4.5 text-[var(--danger)]" />
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="text-[15.5px] font-bold text-[var(--foreground)]">
              {isRu ? 'Удалить аккаунт' : 'Delete account'}
            </h2>
            <p className="text-[13px] text-[var(--muted)] leading-relaxed">
              {isRu
                ? 'Аккаунт и связанные данные будут удалены без возможности восстановления.'
                : 'Your account and associated data will be permanently deleted.'}
            </p>
          </div>
        </div>

        <ul className="space-y-1.5 text-[13px] text-[var(--foreground-secondary)] pl-4 list-disc">
          <li>
            {isRu
              ? 'Удаляются: профиль, публикации, ответы, лайки, репосты, закладки, подписки, уведомления и переписки.'
              : 'Deleted: profile, posts, replies, likes, reposts, bookmarks, follows, notifications, and messages.'}
          </li>
          <li>
            {isRu
              ? 'Очищаются ваши файлы в хранилище: аватар, медиа из постов и вложения в сообщениях.'
              : 'Removed from storage: avatar, post media, and message attachments.'}
          </li>
          <li>
            {isRu
              ? 'В журнале безопасности сохраняется обезличенная запись о факте удаления.'
              : 'An anonymized deletion record is retained in the security audit log.'}
          </li>
        </ul>

        <div className="pt-1 flex flex-wrap items-center gap-3">
          <Button
            variant="danger"
            size="md"
            disabled={!isBackendConnected || !me || isProtectedSuperAdmin}
            onClick={handleOpenDeleteModal}
          >
            <Trash2 className="w-4 h-4" />
            <span>{isRu ? 'Удалить аккаунт' : 'Delete account'}</span>
          </Button>
          {!isBackendConnected && (
            <span className="text-[12.5px] text-[var(--muted)]">
              {isRu ? 'Требуется подключение к Supabase.' : 'Supabase connection required.'}
            </span>
          )}
        </div>
      </section>
    </div>
  );

  const renderNotificationsPanel = () => (
    <div className="divide-y divide-[var(--border)]">
      {[
        { key: 'pauseNotifications' as const, label: t.settings.notifications.pauseAll },
        { key: 'notifyLikes' as const, label: t.settings.notifications.likes },
        { key: 'notifyReplies' as const, label: t.settings.notifications.replies },
        { key: 'notifyMentions' as const, label: t.settings.notifications.mentions },
        { key: 'notifyFollows' as const, label: t.settings.notifications.follows },
        { key: 'notifyMessages' as const, label: t.settings.notifications.messages },
      ].map((row) => (
        <div key={row.key} className="py-4 flex items-center justify-between gap-4">
          <p className="text-[15px] font-medium text-[var(--foreground)]">{row.label}</p>
          <ToggleSwitch
            checked={settings[row.key]}
            onChange={(val) => updateSetting(row.key, val)}
            ariaLabel={row.label}
          />
        </div>
      ))}
    </div>
  );

  const renderAppearanceLanguagePanel = () => (
    <div className="space-y-8">
      <section>
        <h2 className="text-[15px] font-semibold text-[var(--foreground)]">
          {t.settings.appearanceLanguage.themeTitle}
        </h2>
        <p className="text-[13px] text-[var(--muted)] mt-1 mb-4">
          {t.settings.appearanceLanguage.themeSub}
        </p>
        <div className="grid grid-cols-3 gap-2.5">
          {themeCards.map((card) => {
            const Icon = card.icon;
            const active = theme === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setTheme(card.id)}
                className={`p-3.5 rounded-[14px] border flex flex-col items-center gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--surface)] border-[var(--foreground)] text-[var(--foreground)]'
                    : 'bg-[var(--surface)]/50 border-[var(--border)] text-[var(--muted)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[13.5px] font-semibold">{card.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="pt-6 border-t border-[var(--border)]">
        <h2 className="text-[15px] font-semibold text-[var(--foreground)]">
          {t.settings.appearanceLanguage.languageTitle}
        </h2>
        <p className="text-[13px] text-[var(--muted)] mt-1 mb-4">
          {t.settings.appearanceLanguage.languageSub}
        </p>
        <div className="grid grid-cols-2 gap-2.5">
          {(
            [
              { id: 'ru', label: t.settings.appearanceLanguage.russian, code: 'RU' },
              { id: 'en', label: t.settings.appearanceLanguage.english, code: 'EN' },
            ] as const
          ).map((lang) => {
            const active = locale === lang.id;
            return (
              <button
                key={lang.id}
                type="button"
                onClick={() => setLocale(lang.id)}
                className={`h-[48px] px-4 rounded-[14px] border flex items-center justify-between transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--surface)] border-[var(--foreground)] text-[var(--foreground)] font-semibold'
                    : 'bg-[var(--surface)]/50 border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)]'
                }`}
              >
                <span className="text-[14px]">{lang.label}</span>
                <span className="text-[12px] font-mono">{lang.code}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );

  const renderMoreSettingsPanel = (includeAppearance = false) => (
    <div className="divide-y divide-[var(--border)]">
      {includeAppearance && (
        <div className="pb-6">{renderAppearanceLanguagePanel()}</div>
      )}

      <div className="py-4 flex items-center justify-between gap-4">
        <p className="text-[15px] font-medium text-[var(--foreground)]">
          {t.settings.moreSettings.fediverse}
        </p>
        <ToggleSwitch
          checked={settings.fediverseEnabled}
          onChange={(val) => updateSetting('fediverseEnabled', val)}
          ariaLabel={t.settings.moreSettings.fediverse}
        />
      </div>

      <PWAInstallControl variant="row" />

      <div className="py-4 flex items-center justify-between gap-4">
        <p className="text-[15px] font-medium text-[var(--foreground)]">
          {t.settings.moreSettings.sitePermissions}
        </p>
        <span className="text-[13px] text-[var(--muted)]">
          {t.settings.content.standard}
        </span>
      </div>

      <div className="py-5">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            resetPreferences();
            pushToast(t.settings.moreSettings.resetToast);
          }}
        >
          {t.settings.moreSettings.resetPreferences}
        </Button>
      </div>
    </div>
  );

  const renderHelpPanel = () => (
    <div className="divide-y divide-[var(--border)]">
      <button
        type="button"
        onClick={() => setReportProblemOpen(true)}
        className="w-full py-4 flex items-center justify-between text-[15px] font-medium text-[var(--foreground)] text-left cursor-pointer hover:opacity-80"
      >
        <span>{t.moreMenu.reportProblem}</span>
        <ChevronRight className="w-4 h-4 text-[var(--muted)]" />
      </button>
      {[
        t.settings.help.privacySafetyHelp,
        t.settings.help.supportRequests,
        t.settings.help.helpCenter,
      ].map((label) => (
        <div
          key={label}
          className="py-4 flex items-center justify-between text-[15px] font-medium text-[var(--foreground)]"
        >
          <span>{label}</span>
          <ChevronRight className="w-4 h-4 text-[var(--muted)]" />
        </div>
      ))}
    </div>
  );

  const renderInfoPanel = () => (
    <div className="space-y-6">
      <div className="divide-y divide-[var(--border)]">
        {[
          isRu ? 'О вашем профиле' : 'About your profile',
          t.settings.help.privacyPolicy,
          t.settings.help.termsOfUse,
          t.settings.help.cookiePolicy,
        ].map((label) => (
          <div
            key={label}
            className="py-4 flex items-center justify-between text-[15px] font-medium text-[var(--foreground)]"
          >
            <span>{label}</span>
            <ChevronRight className="w-4 h-4 text-[var(--muted)]" />
          </div>
        ))}
      </div>

      <div className="p-4 rounded-[14px] bg-[var(--surface)] border border-[var(--border)] space-y-1">
        <p className="text-[13.5px] font-semibold text-[var(--foreground)]">Threads Clone · Syntx</p>
        <p className="text-[12.5px] text-[var(--muted)] leading-relaxed">
          {t.brand.disclaimer}
        </p>
      </div>
    </div>
  );

  // Mobile Root Settings Rows matching iPhone video 00:24–00:41 & Section 9
  const mobileRootRows = [
    {
      id: 'account',
      label: t.settings.sections.account,
      icon: UserCog,
      onClick: () => setMobileView('account'),
    },
    {
      id: 'notifications',
      label: t.settings.sections.notifications,
      icon: Bell,
      onClick: () => setMobileView('notifications'),
    },
    {
      id: 'saved',
      label: t.nav.saved,
      icon: Bookmark,
      onClick: () => navigate('/saved'),
    },
    {
      id: 'likes',
      label: isRu ? 'Нравится' : 'Your likes',
      icon: Heart,
      onClick: () => {
        setActiveFeed('liked');
        navigate('/');
      },
    },
    {
      id: 'archive',
      label: t.moreMenu.archive,
      icon: Archive,
      onClick: () => setMobileView('archive'),
    },
    {
      id: 'privacy',
      label: t.settings.sections.privacy,
      icon: Lock,
      onClick: () => {
        setPrivacySub(null);
        setMobileView('privacy');
      },
    },
    {
      id: 'content',
      label: t.settings.sections.content,
      icon: SlidersHorizontal,
      onClick: () => {
        setContentSub(null);
        setMobileView('content');
      },
    },
    {
      id: 'account_status',
      label: isRu ? 'Статус профиля' : 'Account status',
      icon: UserCheck,
      onClick: () => setMobileView('account_status'),
    },
    {
      id: 'more_settings',
      label: t.settings.sections.more_settings,
      icon: Settings2,
      onClick: () => setMobileView('more_settings'),
    },
    {
      id: 'help',
      label: isRu ? 'Помощь' : 'Help',
      icon: HelpCircle,
      onClick: () => setMobileView('help'),
    },
    ...(isSuperAdmin
      ? [
          {
            id: 'admin_panel',
            label: isRu ? 'Админ-панель' : 'Admin Panel',
            icon: ShieldCheck,
            onClick: () => navigate('/admin'),
          },
        ]
      : []),
    {
      id: 'info',
      label: isRu ? 'Информация' : 'About',
      icon: Info,
      onClick: () => setMobileView('info'),
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)]">
      {/* ================= MOBILE iOS SETTINGS STACK (< lg) ================= */}
      <div className="lg:hidden flex-1 flex flex-col">
        <header className="sticky top-0 z-30 pt-safe bg-[var(--background)]/92 backdrop-blur-xl border-b border-[var(--border)]">
          <div className="h-[48px] px-3 grid grid-cols-[44px_1fr_44px] items-center">
            <button
              type="button"
              onClick={handleMobileBack}
              aria-label={t.common.back}
              className="w-11 h-11 -ml-1.5 rounded-full flex items-center justify-center text-[var(--foreground)] active:scale-90 transition-transform cursor-pointer"
            >
              <ChevronLeft className="w-[26px] h-[26px]" strokeWidth={2} />
            </button>
            <h1 className="text-[16px] font-bold text-[var(--foreground)] text-center truncate">
              {getMobileHeaderTitle()}
            </h1>
            <span aria-hidden="true" />
          </div>
        </header>

        <div className="flex-1 overflow-x-clip">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${mobileView}-${privacySub ?? ''}-${contentSub ?? ''}`}
              initial={{ opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
              className="px-4 py-2 pb-28"
            >
              {mobileView === 'root' && (
                <div>
                  <div className="divide-y divide-[var(--border)]/65">
                    {mobileRootRows.map((row) => {
                      const Icon = row.icon;
                      return (
                        <button
                          key={row.id}
                          type="button"
                          onClick={row.onClick}
                          className="w-full min-h-[54px] py-3 flex items-center justify-between gap-4 text-left active:opacity-65 transition-opacity cursor-pointer"
                        >
                          <span className="flex items-center gap-3.5 text-[15.5px] font-normal text-[var(--foreground)]">
                            <Icon className="w-[21px] h-[21px] text-[var(--foreground)] shrink-0" strokeWidth={1.7} />
                            <span>{row.label}</span>
                          </span>
                          <ChevronRight className="w-4 h-4 text-[var(--muted)] shrink-0" />
                        </button>
                      );
                    })}
                  </div>

                  {/* Account Actions matching iPhone video 00:25 */}
                  <div className="mt-3 pt-2 border-t border-[var(--border)] space-y-1">
                    <button
                      type="button"
                      onClick={() => setAccountSwitcherOpen(true)}
                      className="w-full min-h-[48px] py-2.5 flex items-center gap-3 text-[15.5px] font-medium text-[var(--accent)] active:opacity-70 transition-opacity cursor-pointer text-left"
                    >
                      <UserPlus className="w-[20px] h-[20px] shrink-0" strokeWidth={1.8} />
                      <span>{isRu ? 'Переключить профиль' : 'Switch profile'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setLogoutConfirmOpen(true)}
                      className="w-full min-h-[48px] py-2.5 text-[15.5px] font-medium text-[var(--danger)] active:opacity-70 transition-opacity cursor-pointer text-left"
                    >
                      {t.moreMenu.logOut}
                    </button>
                  </div>
                </div>
              )}

              {mobileView === 'account' && <div className="pt-3">{renderAccountPanel()}</div>}
              {mobileView === 'privacy' && <div className="pt-2">{renderPrivacyPanel()}</div>}
              {mobileView === 'content' && <div className="pt-2">{renderContentPanel()}</div>}
              {mobileView === 'account_status' && (
                <div className="pt-3">{renderAccountStatusPanel()}</div>
              )}
              {mobileView === 'notifications' && (
                <div className="pt-2">{renderNotificationsPanel()}</div>
              )}
              {mobileView === 'archive' && (
                <div className="py-16 text-center space-y-2">
                  <div className="w-12 h-12 mx-auto rounded-full bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center text-[var(--muted)]">
                    <Archive className="w-5 h-5" />
                  </div>
                  <p className="text-[15px] font-semibold text-[var(--foreground)]">
                    {isRu ? 'Архив пуст' : 'Archive is empty'}
                  </p>
                  <p className="text-[13.5px] text-[var(--muted)] max-w-[280px] mx-auto leading-relaxed">
                    {isRu
                      ? 'Архивированные ветки появятся здесь после подключения Backend.'
                      : 'Archived threads will appear here once Backend is connected.'}
                  </p>
                </div>
              )}
              {mobileView === 'more_settings' && (
                <div className="pt-3">{renderMoreSettingsPanel(true)}</div>
              )}
              {mobileView === 'help' && <div className="pt-2">{renderHelpPanel()}</div>}
              {mobileView === 'info' && <div className="pt-2">{renderInfoPanel()}</div>}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* ================= DESKTOP 2-COLUMN SETTINGS (lg+, preserved) ================= */}
      <div className="hidden lg:flex flex-1 flex-col">
        <header className="sticky top-0 z-20 h-[56px] px-8 border-b border-[var(--border)] bg-[var(--background)]/92 backdrop-blur-md flex items-center gap-3">
          {hasActiveDesktopSubView && (
            <button
              type="button"
              onClick={() => {
                setPrivacySub(null);
                setContentSub(null);
              }}
              aria-label={t.common.back}
              className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <h1 className="text-[16px] font-bold text-[var(--foreground)]">
            {getDesktopHeaderTitle()}
          </h1>
        </header>

        <div className="flex-1 flex flex-row">
          <aside className="w-[300px] shrink-0 border-r border-[var(--border)] p-4">
            <nav className="flex flex-col gap-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectSection(item.id)}
                    className={`h-[44px] px-3.5 rounded-[12px] flex items-center gap-3 text-[14px] whitespace-nowrap shrink-0 transition-colors cursor-pointer text-left ${
                      active
                        ? 'bg-[var(--surface-hover)] text-[var(--foreground)] font-semibold'
                        : 'text-[var(--foreground-secondary)] font-medium hover:bg-[var(--surface-hover)]/60 hover:text-[var(--foreground)]'
                    }`}
                  >
                    <Icon className="w-[18px] h-[18px] shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}

              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => navigate('/admin')}
                  className="mt-2 h-[44px] px-3.5 rounded-[12px] flex items-center gap-3 text-[14px] font-semibold text-[var(--foreground)] hover:bg-[var(--surface-hover)]/60 whitespace-nowrap shrink-0 transition-colors cursor-pointer text-left border border-[var(--border)]"
                >
                  <ShieldCheck className="w-[18px] h-[18px] text-[var(--accent)] shrink-0" />
                  <span>{isRu ? 'Админ-панель' : 'Admin Panel'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setAccountSwitcherOpen(true)}
                className="mt-1 h-[44px] px-3.5 rounded-[12px] flex items-center gap-3 text-[14px] font-medium text-[var(--accent)] hover:bg-[var(--surface-hover)]/60 whitespace-nowrap shrink-0 transition-colors cursor-pointer text-left"
              >
                <UserPlus className="w-[18px] h-[18px] shrink-0" />
                <span>{isRu ? 'Переключить профиль' : 'Switch profile'}</span>
              </button>
            </nav>
          </aside>

          <div className="flex-1 p-8 max-w-[660px]">
            {section === 'account' && renderAccountPanel()}
            {section === 'privacy' && renderPrivacyPanel()}
            {section === 'content' && renderContentPanel()}
            {section === 'account_status' && renderAccountStatusPanel()}
            {section === 'notifications' && renderNotificationsPanel()}
            {section === 'appearance_language' && renderAppearanceLanguagePanel()}
            {section === 'more_settings' && renderMoreSettingsPanel(false)}
            {section === 'help' && renderHelpPanel()}
          </div>
        </div>
      </div>

      {/* Real-DB Account Lists Modals (Restricted / Blocked / Hidden / Following Profiles) */}
      <Modal
        open={Boolean(infoModal)}
        onClose={() => setInfoModal(null)}
        maxWidthClass="max-w-[420px]"
        ariaLabel="Account list"
      >
        <div className="p-6 space-y-4">
          <h3 className="text-[16px] font-bold text-[var(--foreground)] text-center">
            {infoModal === 'restricted'
              ? t.settings.privacy.restrictedTitle
              : infoModal === 'blocked'
              ? t.settings.privacy.blockedTitle
              : infoModal === 'following_list'
              ? isRu
                ? 'Профили, на которые вы подписаны'
                : 'Profiles you follow'
              : t.settings.content.hiddenProfiles}
          </h3>

          {infoModalLoading ? (
            <div className="py-8 flex items-center justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--muted)]" />
            </div>
          ) : infoModalError ? (
            <p className="text-[14px] text-[var(--danger)] text-center">{infoModalError}</p>
          ) : infoModalUsers.length > 0 ? (
            <div className="max-h-[300px] overflow-y-auto divide-y divide-[var(--border)]">
              {infoModalUsers.map((user) => (
                <div
                  key={user.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setInfoModal(null);
                      navigate(`/u/${user.username}`);
                    }}
                    className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                  >
                    <Avatar user={user} size="sm" />
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-[var(--foreground)] truncate">
                        {user.username}
                      </p>
                      <p className="text-[12px] text-[var(--muted)] truncate">
                        {user.displayName}
                      </p>
                    </div>
                  </button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={removingId === user.id}
                    onClick={() => void handleRemoveFromInfoModal(user.id)}
                  >
                    {removingId === user.id
                      ? '...'
                      : infoModal === 'blocked'
                      ? isRu
                        ? 'Разблок.'
                        : 'Unblock'
                      : infoModal === 'following_list'
                      ? isRu
                        ? 'Отписаться'
                        : 'Unfollow'
                      : isRu
                      ? 'Убрать'
                      : 'Remove'}
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[14px] text-[var(--muted)] leading-relaxed text-center">
              {infoModal === 'restricted'
                ? t.settings.privacy.restrictedSub
                : infoModal === 'blocked'
                ? t.settings.privacy.blockedSub
                : infoModal === 'following_list'
                ? isBackendConnected && currentUserId
                  ? isRu
                    ? 'Вы пока ни на кого не подписаны.'
                    : 'You are not following anyone yet.'
                  : isRu
                  ? 'Список подписок загрузится после подключения Backend и авторизации.'
                  : 'Your following list will load once Backend and authentication are connected.'
                : t.settings.content.hiddenProfilesEmpty}
            </p>
          )}

          <div className="pt-1 flex justify-center">
            <Button variant="outline" size="sm" onClick={() => setInfoModal(null)}>
              {t.common.close}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Self Account Deletion Confirmation Modal */}
      <Modal
        open={deleteAccountOpen}
        onClose={() => {
          if (!deleteBusy) setDeleteAccountOpen(false);
        }}
        maxWidthClass="max-w-[440px]"
        ariaLabel={isRu ? 'Удаление аккаунта' : 'Delete account'}
      >
        <form onSubmit={(e) => void handleConfirmDeleteAccount(e)} className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-full bg-red-500/10 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5 text-[var(--danger)]" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[17px] font-bold text-[var(--foreground)]">
                {isRu ? 'Удалить аккаунт навсегда?' : 'Delete account permanently?'}
              </h2>
              <p className="mt-1 text-[13px] text-[var(--muted)] leading-relaxed">
                {isRu
                  ? 'Это действие необратимо. Ваши публикации, ответы, медиафайлы, лайки, подписки и сообщения будут удалены.'
                  : 'This action cannot be undone. Your posts, replies, media files, likes, follows, and messages will be permanently removed.'}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label
                htmlFor="delete-confirm-username"
                className="block text-[12.5px] font-semibold text-[var(--foreground)] mb-1.5"
              >
                {isRu
                  ? `Введите имя пользователя (${me?.username ?? ''})`
                  : `Type your username (${me?.username ?? ''})`}
              </label>
              <input
                id="delete-confirm-username"
                type="text"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={deleteConfirmUsername}
                onChange={(e) => {
                  setDeleteConfirmUsername(e.target.value);
                  if (deleteError) setDeleteError(null);
                }}
                disabled={deleteBusy}
                placeholder={me?.username ?? 'username'}
                className="w-full h-[44px] px-3.5 rounded-[12px] bg-[var(--background)] border border-[var(--border-strong)] text-[16px] md:text-[14px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--danger)]"
              />
            </div>

            {accountEmail && (
              <div>
                <label
                  htmlFor="delete-confirm-password"
                  className="block text-[12.5px] font-semibold text-[var(--foreground)] mb-1.5"
                >
                  {isRu ? 'Текущий пароль' : 'Current password'}
                </label>
                <input
                  id="delete-confirm-password"
                  type="password"
                  autoComplete="current-password"
                  value={deletePassword}
                  onChange={(e) => {
                    setDeletePassword(e.target.value);
                    if (deleteError) setDeleteError(null);
                  }}
                  disabled={deleteBusy}
                  placeholder="••••••••"
                  className="w-full h-[44px] px-3.5 rounded-[12px] bg-[var(--background)] border border-[var(--border-strong)] text-[16px] md:text-[14px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--danger)]"
                />
              </div>
            )}

            <label className="flex items-start gap-2.5 cursor-pointer select-none pt-1">
              <input
                type="checkbox"
                checked={deleteAcknowledged}
                disabled={deleteBusy}
                onChange={(e) => {
                  setDeleteAcknowledged(e.target.checked);
                  if (deleteError) setDeleteError(null);
                }}
                className="mt-0.5 w-4 h-4 accent-[var(--danger)] shrink-0"
              />
              <span className="text-[13px] text-[var(--foreground-secondary)] leading-snug">
                {isRu
                  ? 'Я понимаю, что восстановить аккаунт и публикации будет невозможно.'
                  : 'I understand that my account and content cannot be recovered.'}
              </span>
            </label>
          </div>

          {deleteError && (
            <div
              role="alert"
              className="p-3 rounded-[12px] bg-red-500/10 border border-red-500/25 text-[13px] text-[var(--danger)] leading-snug"
            >
              {deleteError}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="secondary"
              disabled={deleteBusy}
              onClick={() => setDeleteAccountOpen(false)}
            >
              {t.common.cancel}
            </Button>
            <Button
              type="submit"
              variant="danger"
              disabled={
                deleteBusy ||
                !deleteAcknowledged ||
                !me ||
                deleteConfirmUsername.trim().toLowerCase().replace(/^@+/, '') !==
                  me.username.trim().toLowerCase()
              }
            >
              {deleteBusy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isRu ? 'Удаление…' : 'Deleting…'}</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-4 h-4" />
                  <span>{isRu ? 'Удалить навсегда' : 'Delete permanently'}</span>
                </>
              )}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
