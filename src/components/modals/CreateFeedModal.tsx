import React, { useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../buttons/Button';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { feedAdapter } from '../../services/feedAdapter';

export const CreateFeedModal: React.FC = () => {
  const open = useAppStore((s) => s.isCreateFeedOpen);
  const setOpen = useAppStore((s) => s.setCreateFeedOpen);
  const isBackendConnected = useAppStore((s) => s.isBackendConnected);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const lists = useAppStore((s) => s.lists);
  const setLists = useAppStore((s) => s.setLists);
  const pushToast = useAppStore((s) => s.pushToast);
  const { t, locale } = useTranslation();

  const [name, setName] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleClose = () => {
    if (saving) return;
    setOpen(false);
    setName('');
    setIsPublic(false);
  };

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed || saving) return;
    if (!isBackendConnected || !currentUserId) {
      pushToast(t.backend.unavailableAction);
      return;
    }

    setSaving(true);
    const res = await feedAdapter.createCustomList({
      ownerId: currentUserId,
      name: trimmed,
      isPublic,
    });
    setSaving(false);

    if (!res.ok || !res.data) {
      pushToast(res.message || (locale === 'ru' ? 'Не удалось создать ленту' : 'Failed to create feed'));
      return;
    }

    setLists([res.data, ...lists]);
    pushToast(locale === 'ru' ? 'Лента создана' : 'Feed created');
    setOpen(false);
    setName('');
    setIsPublic(false);
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      maxWidthClass="max-w-[520px]"
      ariaLabel={t.columns.createFeedModalTitle}
    >
      <div className="h-[54px] px-5 border-b border-[var(--border)] flex items-center justify-between">
        <button
          type="button"
          onClick={handleClose}
          className="text-[15px] text-[var(--foreground)] hover:opacity-75 transition-opacity cursor-pointer"
        >
          {t.common.cancel}
        </button>
        <h2 className="text-[16px] font-bold text-[var(--foreground)]">
          {t.columns.createFeedModalTitle}
        </h2>
        <span className="w-14" aria-hidden="true" />
      </div>

      <div className="p-5 space-y-5">
        <div className="pb-4 border-b border-[var(--border)]">
          <label className="block text-[13px] font-semibold text-[var(--foreground)] mb-1">
            {t.columns.feedNameLabel}
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t.columns.feedNamePlaceholder}
            className="w-full bg-transparent text-[16px] md:text-[15px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none"
          />
        </div>

        <div className="pb-4 border-b border-[var(--border)] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[15px] font-semibold text-[var(--foreground)]">
              {t.columns.publicFeedLabel}
            </p>
            <p className="text-[13px] text-[var(--muted)] mt-1 leading-relaxed">
              {t.columns.publicFeedSub}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isPublic}
            aria-label={t.columns.publicFeedLabel}
            onClick={() => setIsPublic((v) => !v)}
            className={`w-[44px] h-[26px] rounded-full p-0.5 shrink-0 transition-colors cursor-pointer ${
              isPublic ? 'bg-[var(--primary-btn-bg)]' : 'bg-[var(--border-strong)]'
            }`}
          >
            <span
              className={`block w-[22px] h-[22px] rounded-full transition-transform ${
                isPublic
                  ? 'translate-x-[18px] bg-[var(--primary-btn-text)]'
                  : 'translate-x-0 bg-white'
              }`}
            />
          </button>
        </div>

        <div className="space-y-3">
          <p className="text-[14px] font-semibold text-[var(--foreground)]">
            {t.columns.inThisFeed}
          </p>
          <button
            type="button"
            disabled={!isBackendConnected}
            className="w-full h-[46px] px-4 rounded-[12px] border border-[var(--border)] bg-[var(--background)]/60 flex items-center gap-3 text-[14px] font-medium text-[var(--foreground)] disabled:opacity-50 disabled:cursor-not-allowed hover:bg-[var(--surface-hover)] transition-colors"
          >
            <Plus className="w-4 h-4 text-[var(--muted)]" />
            <span>{t.columns.addTopicsOrProfiles}</span>
          </button>
          {!isBackendConnected && (
            <p className="text-[12px] text-[var(--muted)]">{t.backend.notConnectedInline}</p>
          )}
        </div>
      </div>

      <div className="px-5 py-4 border-t border-[var(--border)] flex justify-end">
        <Button
          variant="primary"
          size="md"
          disabled={!isBackendConnected || !name.trim() || saving}
          title={!isBackendConnected ? t.backend.unavailableAction : undefined}
          onClick={() => void handleSave()}
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : t.common.save}
        </Button>
      </div>
    </Modal>
  );
};
