import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Reorder, useDragControls } from 'framer-motion';
import { ChevronRight, Plus } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { FeedOrderId } from '../../types';

interface SortableFeedRowProps {
  id: FeedOrderId;
  label: string;
  subtitle?: string;
  isTopicFeed: boolean;
  onOpenFeed: () => void;
}

const SortableFeedRow: React.FC<SortableFeedRowProps> = ({
  id,
  label,
  subtitle,
  isTopicFeed,
  onOpenFeed,
}) => {
  const dragControls = useDragControls();

  return (
    <Reorder.Item
      value={id}
      dragListener={false}
      dragControls={dragControls}
      whileDrag={{
        scale: 1.015,
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
        zIndex: 20,
      }}
      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
      className="min-h-[54px] px-4 py-2.5 rounded-[12px] bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-3 select-none touch-none"
    >
      <div className="flex items-center gap-3.5 min-w-0 flex-1">
        {/* Two-bar drag handle matching Video 4 (00:50–00:51) */}
        <button
          type="button"
          onPointerDown={(e) => dragControls.start(e)}
          aria-label={`Reorder ${label}`}
          className="w-6 h-8 -ml-1 flex flex-col items-center justify-center gap-[4px] text-[var(--muted)] hover:text-[var(--foreground)] cursor-grab active:cursor-grabbing shrink-0 touch-none"
        >
          <span className="w-[14px] h-[1.5px] rounded-full bg-current" />
          <span className="w-[14px] h-[1.5px] rounded-full bg-current" />
        </button>

        <div className="min-w-0 flex-1">
          <p className="text-[14.5px] font-semibold text-[var(--foreground)] truncate leading-snug">
            {label}
          </p>
          {subtitle && (
            <p className="text-[12px] text-[var(--muted)] mt-0.5 leading-none">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {isTopicFeed && (
        <button
          type="button"
          onClick={onOpenFeed}
          aria-label={label}
          className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer shrink-0"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      )}
    </Reorder.Item>
  );
};

/**
 * «Редактирование лент» modal matching Video 4 (00:49–00:52).
 * Supports mouse & touch drag-and-drop reordering, persists deduplicated feed order
 * directly into store + localStorage, and syncs live with LeftSidebar.
 */
export const FeedEditorModal: React.FC = () => {
  const isOpen = useAppStore((s) => s.isFeedEditorOpen);
  const setOpen = useAppStore((s) => s.setFeedEditorOpen);
  const feedOrder = useAppStore((s) => s.feedOrder);
  const setFeedOrder = useAppStore((s) => s.setFeedOrder);
  const setActiveFeed = useAppStore((s) => s.setActiveFeed);
  const setCreateFeedOpen = useAppStore((s) => s.setCreateFeedOpen);
  const pushToast = useAppStore((s) => s.pushToast);

  const navigate = useNavigate();
  const { t } = useTranslation();

  const [localOrder, setLocalOrder] = useState<FeedOrderId[]>(feedOrder);

  useEffect(() => {
    if (isOpen) {
      setLocalOrder(feedOrder);
    }
  }, [isOpen, feedOrder]);

  const handleDone = () => {
    const changed = localOrder.some((id, idx) => id !== feedOrder[idx]);
    setFeedOrder(localOrder);
    if (changed) {
      pushToast(t.feedEditor.savedOrderToast);
    }
    setOpen(false);
  };

  const getMeta = (id: FeedOrderId) => {
    switch (id) {
      case 'for_you':
        return { label: t.feedEditor.forYou, isTopicFeed: false };
      case 'following':
        return { label: t.feedEditor.following, isTopicFeed: false };
      case 'ghost_posts':
        return { label: t.feedEditor.ghostPosts, isTopicFeed: false };
      case 'ai_threads':
        return {
          label: t.feedEditor.aiThreads,
          subtitle: t.feedEditor.topicCountSingle,
          isTopicFeed: true,
        };
      case 'tech_threads':
        return {
          label: t.feedEditor.techThreads,
          subtitle: t.feedEditor.topicCountSingle,
          isTopicFeed: true,
        };
    }
  };

  const handleCancel = () => {
    setLocalOrder(feedOrder);
    setOpen(false);
  };

  return (
    <Modal
      open={isOpen}
      onClose={handleDone}
      maxWidthClass="max-w-[460px]"
      ariaLabel={t.feedEditor.title}
      mobileSheet
    >
      {/* Header: Mobile iOS sheet (Отмена | Редактирование лент | Готово), Desktop (Готово | Title) */}
      <div className="h-[52px] sm:h-[54px] px-4 sm:px-5 border-b border-[var(--border)] flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={handleCancel}
          className="sm:hidden min-h-[44px] px-1 flex items-center text-[15px] font-normal text-[var(--foreground)] active:opacity-65 transition-opacity cursor-pointer"
        >
          {t.composer.cancel}
        </button>
        <button
          type="button"
          onClick={handleDone}
          className="hidden sm:inline-flex items-center text-[15px] font-medium text-[var(--foreground)] hover:opacity-75 transition-opacity cursor-pointer"
        >
          {t.feedEditor.done}
        </button>

        <h2 className="text-[15.5px] font-bold text-[var(--foreground)] truncate px-2">
          {t.feedEditor.title}
        </h2>

        <button
          type="button"
          onClick={handleDone}
          className="sm:hidden min-h-[44px] px-1 flex items-center text-[15px] font-semibold text-[var(--foreground)] active:opacity-65 transition-opacity cursor-pointer"
        >
          {t.feedEditor.done}
        </button>
        <span className="hidden sm:block w-12" aria-hidden="true" />
      </div>

      {/* Body */}
      <div className="p-4 sm:p-5 pb-safe max-h-[76dvh] sm:max-h-[74vh] overflow-y-auto space-y-5">
        {/* Create New Feed action card matching 00:50 */}
        <button
          type="button"
          onClick={() => {
            setFeedOrder(localOrder);
            setOpen(false);
            setCreateFeedOpen(true);
          }}
          className="w-full h-[54px] px-4 rounded-[12px] bg-[var(--background)] border border-[var(--border)] hover:bg-[var(--surface-hover)] flex items-center gap-3.5 transition-colors cursor-pointer"
        >
          <span className="w-7 h-7 rounded-full border border-[var(--border-strong)] flex items-center justify-center text-[var(--foreground)] shrink-0">
            <Plus className="w-4 h-4" />
          </span>
          <span className="text-[14.5px] font-semibold text-[var(--foreground)]">
            {t.feedEditor.createNew}
          </span>
        </button>

        {/* Drag hint + Sortable Feed List */}
        <div>
          <p className="text-[13px] font-semibold text-[var(--foreground)] mb-2.5">
            {t.feedEditor.dragHint}
          </p>

          <Reorder.Group
            axis="y"
            values={localOrder}
            onReorder={setLocalOrder}
            className="space-y-2"
          >
            {localOrder.map((id) => {
              const meta = getMeta(id);
              return (
                <SortableFeedRow
                  key={id}
                  id={id}
                  label={meta.label}
                  subtitle={meta.subtitle}
                  isTopicFeed={meta.isTopicFeed}
                  onOpenFeed={() => {
                    setFeedOrder(localOrder);
                    setActiveFeed(id);
                    setOpen(false);
                    navigate('/');
                  }}
                />
              );
            })}
          </Reorder.Group>
        </div>
      </div>
    </Modal>
  );
};
