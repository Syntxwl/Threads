import React, { useState } from 'react';
import { Download, Share, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { Modal } from './Modal';
import { Button } from '../buttons/Button';
import { useTranslation } from '../../features/localization/useTranslation';

interface PWAInstallControlProps {
  variant?: 'row' | 'button';
}

export const PWAInstallControl: React.FC<PWAInstallControlProps> = ({ variant = 'row' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [iosGuideOpen, setIosGuideOpen] = useState(false);
  const { locale } = useTranslation();

  if (isInstalled) return null;

  const isRu = locale === 'ru';
  const label = isRu ? 'Установить как приложение' : 'Install web app';
  const subLabel = isIOS
    ? isRu
      ? 'Добавить на экран «Домой» в Safari'
      : 'Add to Home Screen in Safari'
    : isRu
    ? 'Быстрый запуск в полноэкранном режиме'
    : 'Launch full-screen from your home screen';

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setIosGuideOpen(true);
  };

  return (
    <>
      {variant === 'row' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full py-4 flex items-center justify-between gap-4 text-left hover:opacity-85 transition-opacity cursor-pointer"
        >
          <span className="flex items-center gap-3 min-w-0">
            <Smartphone className="w-[20px] h-[20px] text-[var(--foreground)] shrink-0" />
            <span className="min-w-0">
              <span className="block text-[15px] font-medium text-[var(--foreground)] truncate">
                {label}
              </span>
              <span className="block text-[12.5px] text-[var(--muted)] truncate">
                {subLabel}
              </span>
            </span>
          </span>
          <Download className="w-4 h-4 text-[var(--muted)] shrink-0" />
        </button>
      ) : (
        <Button variant="outline" size="sm" onClick={handleClick}>
          <Download className="w-3.5 h-3.5" />
          <span>{label}</span>
        </Button>
      )}

      <Modal
        open={iosGuideOpen}
        onClose={() => setIosGuideOpen(false)}
        maxWidthClass="max-w-[380px]"
        ariaLabel={label}
      >
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-3">
            <img
              src="/brand/icon-192.png"
              alt="Threads Clone"
              className="w-11 h-11 rounded-[12px] shrink-0"
            />
            <div>
              <h3 className="text-[16px] font-bold text-[var(--foreground)]">
                {isRu ? 'Установка на экран «Домой»' : 'Add to Home Screen'}
              </h3>
              <p className="text-[12.5px] text-[var(--muted)]">Threads Clone PWA</p>
            </div>
          </div>

          <ol className="space-y-2.5 text-[14px] text-[var(--foreground-secondary)] leading-relaxed">
            <li className="flex items-start gap-2.5">
              <span className="font-semibold text-[var(--foreground)]">1.</span>
              <span>
                {isIOS
                  ? isRu
                    ? 'Нажмите кнопку «Поделиться» в нижней панели Safari.'
                    : 'Tap the Share button in the Safari toolbar.'
                  : isRu
                  ? 'Откройте меню браузера (⋮) в правом верхнем углу.'
                  : 'Open your browser menu (⋮) in the top right.'}
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="font-semibold text-[var(--foreground)]">2.</span>
              <span className="inline-flex items-center gap-1.5 flex-wrap">
                {isIOS ? (
                  <>
                    <Share className="w-3.5 h-3.5 inline text-[var(--foreground)]" />
                    {isRu
                      ? 'Выберите «На экран «Домой» и нажмите «Добавить».'
                      : 'Choose "Add to Home Screen" and tap Add.'}
                  </>
                ) : isRu ? (
                  'Выберите «Установить приложение» или «Добавить на главный экран».'
                ) : (
                  'Select "Install app" or "Add to Home screen".'
                )}
              </span>
            </li>
          </ol>

          <Button variant="primary" fullWidth onClick={() => setIosGuideOpen(false)}>
            {isRu ? 'Понятно' : 'Got it'}
          </Button>
        </div>
      </Modal>
    </>
  );
};
