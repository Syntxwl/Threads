import React, { useEffect, useRef, useState } from 'react';
import { Camera, ChevronRight, Loader2, Trash2 } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Avatar } from '../ui/Avatar';
import { Button } from '../buttons/Button';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { profileService, normalizeUsername } from '../../services/profileService';
import { validateAvatarFile } from '../../services/storageService';

const SwitchControl: React.FC<{
  checked: boolean;
  onChange: () => void;
  ariaLabel: string;
}> = ({ checked, onChange, ariaLabel }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    onClick={onChange}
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

export const EditProfileModal: React.FC = () => {
  const isOpen = useAppStore((s) => s.isEditProfileOpen);
  const setOpen = useAppStore((s) => s.setEditProfileOpen);
  const users = useAppStore((s) => s.users);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const isBackendConnected = useAppStore((s) => s.isBackendConnected);
  const upsertUsers = useAppStore((s) => s.upsertUsers);
  const settings = useAppStore((s) => s.settings);
  const updateSetting = useAppStore((s) => s.updateSetting);
  const pushToast = useAppStore((s) => s.pushToast);

  const { t, locale } = useTranslation();
  const me = currentUserId ? users.find((u) => u.id === currentUserId) : null;

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [link, setLink] = useState('');
  const [topicsInput, setTopicsInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);

  const avatarInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen && me) {
      setDisplayName(me.displayName);
      setUsername(me.username);
      setBio(me.bio);
      setLink(me.link ?? '');
      setTopicsInput(me.topics.join(', '));
      setErrorText(null);
      setAvatarPreview(null);
    }
  }, [isOpen, me]);

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!isBackendConnected || !me) {
      pushToast(t.backend.unavailableAction);
      return;
    }

    const check = validateAvatarFile(file);
    if (!check.valid) {
      setErrorText(
        check.reason === 'size'
          ? locale === 'ru'
            ? 'Аватар должен быть не больше 5 МБ'
            : 'Avatar must be 5 MB or smaller'
          : locale === 'ru'
            ? 'Допустимые форматы: JPG, PNG, WebP, GIF'
            : 'Allowed formats: JPG, PNG, WebP, GIF'
      );
      return;
    }

    setErrorText(null);
    const localPreview = URL.createObjectURL(file);
    setAvatarPreview(localPreview);
    setAvatarUploading(true);

    const res = await profileService.uploadAndSetAvatar(me.id, file, me.avatarPath);
    setAvatarUploading(false);
    URL.revokeObjectURL(localPreview);
    setAvatarPreview(null);

    if (!res.ok || !res.data) {
      setErrorText(
        res.message ||
          (locale === 'ru' ? 'Не удалось загрузить аватар' : 'Failed to upload avatar')
      );
      return;
    }

    upsertUsers([res.data]);
    pushToast(locale === 'ru' ? 'Аватар обновлён' : 'Avatar updated');
  };

  const handleRemoveAvatar = async () => {
    if (!isBackendConnected || !me || (!me.avatarImage && !me.avatarPath)) return;
    setErrorText(null);
    setAvatarUploading(true);
    const res = await profileService.removeAvatar(me.id, me.avatarPath);
    setAvatarUploading(false);
    if (!res.ok || !res.data) {
      setErrorText(
        res.message ||
          (locale === 'ru' ? 'Не удалось удалить аватар' : 'Failed to remove avatar')
      );
      return;
    }
    upsertUsers([res.data]);
    pushToast(locale === 'ru' ? 'Аватар удалён' : 'Avatar removed');
  };

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (saving || avatarUploading) return;
    if (!isBackendConnected || !me) {
      pushToast(t.backend.unavailableAction);
      return;
    }

    setErrorText(null);
    const cleanUsername = normalizeUsername(username);
    if (cleanUsername.length < 3 || cleanUsername.length > 30) {
      setErrorText(
        locale === 'ru'
          ? 'Имя пользователя: от 3 до 30 символов (a-z, 0-9, ., _)'
          : 'Username must be 3–30 characters (a-z, 0-9, ., _)'
      );
      return;
    }

    setSaving(true);

    // Real uniqueness check when username changed
    if (cleanUsername !== me.username.toLowerCase()) {
      const avail = await profileService.checkUsernameAvailable(cleanUsername);
      if (avail.ok && avail.data === false) {
        setSaving(false);
        setErrorText(
          locale === 'ru' ? 'Это имя пользователя уже занято' : 'This username is already taken'
        );
        return;
      }
    }

    const parsedTopics = topicsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const res = await profileService.updateProfile(me.id, {
      displayName,
      username: cleanUsername,
      bio,
      link: link.trim() || null,
      topics: parsedTopics,
      isPrivate: settings.privateProfile,
    });

    setSaving(false);

    if (!res.ok || !res.data) {
      setErrorText(
        res.message ||
          (locale === 'ru' ? 'Не удалось сохранить профиль' : 'Failed to update profile')
      );
      return;
    }

    upsertUsers([res.data]);
    pushToast(locale === 'ru' ? 'Профиль сохранён' : 'Profile saved');
    setOpen(false);
  };

  const previewUser = me
    ? { ...me, avatarImage: avatarPreview || me.avatarImage }
    : null;

  return (
    <Modal
      open={isOpen}
      onClose={() => {
        if (!saving && !avatarUploading) setOpen(false);
      }}
      maxWidthClass="max-w-[520px]"
      ariaLabel={t.profile.editProfile}
      mobileFullScreen
    >
      <div className="sm:hidden pt-safe border-b border-[var(--border)] bg-[var(--surface-elevated)] shrink-0">
        <div className="h-[52px] px-4 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={saving || avatarUploading}
            onClick={() => setOpen(false)}
            className="text-[15.5px] text-[var(--foreground)] active:opacity-70 cursor-pointer shrink-0 disabled:opacity-50"
          >
            {t.common.cancel}
          </button>
          <h2 className="text-[15.5px] font-bold text-[var(--foreground)] truncate">
            {t.profile.editProfile}
          </h2>
          <button
            type="button"
            disabled={saving || avatarUploading}
            onClick={() => void handleSave()}
            className="text-[15.5px] font-bold text-[var(--foreground)] active:opacity-70 cursor-pointer shrink-0 disabled:opacity-50 inline-flex items-center gap-1"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{t.profile.editModal.save}</span>
          </button>
        </div>
      </div>

      <form
        onSubmit={(e) => void handleSave(e)}
        className="flex-1 p-5 sm:p-6 sm:max-h-[84vh] overflow-y-auto space-y-4 pb-safe"
      >
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={(e) => void handleAvatarSelected(e)}
        />

        <div className="flex items-start justify-between gap-4 pb-3.5 border-b border-[var(--border)]">
          <div className="flex-1 space-y-1">
            <label className="text-[13px] font-semibold text-[var(--foreground)] block">
              {t.profile.editModal.name}
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              disabled={!isBackendConnected || saving}
              className="w-full bg-transparent text-[16px] md:text-[15px] text-[var(--foreground)] disabled:opacity-50 focus:outline-none"
            />
          </div>

          <div className="flex flex-col items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={!isBackendConnected || avatarUploading}
              onClick={() => avatarInputRef.current?.click()}
              className="relative group cursor-pointer disabled:cursor-not-allowed rounded-full"
              title={locale === 'ru' ? 'Изменить аватар' : 'Change avatar'}
              aria-label={locale === 'ru' ? 'Изменить аватар' : 'Change avatar'}
            >
              <Avatar user={previewUser} size="lg" />
              <span className="absolute inset-0 rounded-full bg-black/45 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                {avatarUploading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
              </span>
            </button>
            {isBackendConnected && me?.avatarImage && (
              <button
                type="button"
                disabled={avatarUploading}
                onClick={() => void handleRemoveAvatar()}
                className="inline-flex items-center gap-1 text-[11px] text-[var(--danger)] hover:underline cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3 h-3" />
                <span>{locale === 'ru' ? 'Удалить' : 'Remove'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="pb-3 border-b border-[var(--border)] space-y-1">
          <label className="text-[13px] font-semibold text-[var(--foreground)] block">
            {t.profile.editModal.username}
          </label>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            disabled={!isBackendConnected || saving}
            className="w-full bg-transparent text-[16px] md:text-[15px] text-[var(--foreground)] disabled:opacity-50 focus:outline-none"
          />
        </div>

        <div className="pb-3 border-b border-[var(--border)] space-y-1">
          <label className="text-[13px] font-semibold text-[var(--foreground)] block">
            {t.profile.editModal.bio}
          </label>
          <textarea
            rows={2}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            disabled={!isBackendConnected || saving}
            className="w-full bg-transparent text-[16px] md:text-[14px] text-[var(--foreground)] disabled:opacity-50 focus:outline-none resize-none"
          />
        </div>

        <div className="pb-3 border-b border-[var(--border)] space-y-1">
          <label className="text-[13px] font-semibold text-[var(--foreground)] block">
            {t.profile.editModal.topics}
          </label>
          <input
            type="text"
            value={topicsInput}
            onChange={(e) => setTopicsInput(e.target.value)}
            disabled={!isBackendConnected || saving}
            className="w-full bg-transparent text-[16px] md:text-[14px] text-[var(--foreground)] disabled:opacity-50 focus:outline-none"
          />
        </div>

        <div className="pb-3 border-b border-[var(--border)] space-y-1">
          <label className="text-[13px] font-semibold text-[var(--foreground)] block">
            {t.profile.editModal.link}
          </label>
          <input
            type="text"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            disabled={!isBackendConnected || saving}
            placeholder="https://"
            className="w-full bg-transparent text-[16px] md:text-[14px] text-[var(--accent)] disabled:opacity-50 focus:outline-none"
          />
        </div>

        <div className="pb-3 border-b border-[var(--border)] flex items-center justify-between gap-4">
          <p className="text-[14px] font-semibold text-[var(--foreground)]">
            {t.profile.editModal.showInstagramBadge}
          </p>
          <SwitchControl
            checked={settings.showInstagramBadge}
            onChange={() => updateSetting('showInstagramBadge', !settings.showInstagramBadge)}
            ariaLabel={t.profile.editModal.showInstagramBadge}
          />
        </div>

        <div className="pb-3 border-b border-[var(--border)] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[14px] font-semibold text-[var(--foreground)]">
              {t.profile.editModal.showRecentViews}
            </p>
            <p className="text-[12px] text-[var(--muted)] mt-1 leading-relaxed">
              {t.profile.editModal.showRecentViewsSub}
            </p>
          </div>
          <SwitchControl
            checked={settings.showRecentViews}
            onChange={() => updateSetting('showRecentViews', !settings.showRecentViews)}
            ariaLabel={t.profile.editModal.showRecentViews}
          />
        </div>

        <div className="pb-2">
          <button
            type="button"
            onClick={() => updateSetting('privateProfile', !settings.privateProfile)}
            className="w-full flex items-center justify-between gap-4 text-left cursor-pointer"
          >
            <p className="text-[14px] font-semibold text-[var(--foreground)]">
              {t.profile.editModal.privateProfile}
            </p>
            <span className="inline-flex items-center gap-1 text-[13px] text-[var(--muted)] shrink-0">
              <span>{settings.privateProfile ? t.common.private : t.common.public}</span>
              <ChevronRight className="w-4 h-4" />
            </span>
          </button>
          <p className="text-[12px] text-[var(--muted)] mt-1 leading-relaxed">
            {t.profile.editModal.privateProfileSub}
          </p>
        </div>

        {errorText && (
          <p role="alert" className="text-[12.5px] text-[var(--danger)] leading-snug">
            {errorText}
          </p>
        )}

        {!isBackendConnected && (
          <p className="text-[12px] text-[var(--muted)]">{t.backend.notConnectedInline}</p>
        )}

        <div className="hidden sm:block">
          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={saving || avatarUploading || !isBackendConnected}
          >
            {saving ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{t.profile.editModal.save}</span>
              </span>
            ) : (
              t.profile.editModal.save
            )}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
