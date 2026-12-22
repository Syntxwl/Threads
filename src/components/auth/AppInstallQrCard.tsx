import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { useTranslation } from '../../features/localization/useTranslation';

/**
 * Genuine scannable QR code install card positioned in the bottom-right corner on desktop
 * and adapted cleanly below the form on mobile/tablet so it never overlaps inputs.
 */
export const AppInstallQrCard: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [svgDataUrl, setSvgDataUrl] = useState<string>('');
  const { t } = useTranslation();

  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  const targetUrl =
    env?.VITE_APP_DOWNLOAD_URL?.trim() ||
    (typeof window !== 'undefined' ? window.location.origin : '');

  useEffect(() => {
    if (!targetUrl) return;
    let active = true;
    QRCode.toDataURL(targetUrl, {
      width: 148,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#f3f5f7',
        light: '#00000000',
      },
    })
      .then((url) => {
        if (active) setSvgDataUrl(url);
      })
      .catch(() => {
        if (active) setSvgDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [targetUrl]);

  if (!svgDataUrl) return null;

  return (
    <div className={`flex flex-col items-center gap-2.5 ${className}`}>
      <p className="text-[12px] text-[var(--muted)] text-center leading-snug max-w-[170px]">
        {t.auth.scanToInstall}
      </p>
      <a
        href={targetUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={targetUrl}
        className="p-3 rounded-[18px] bg-[#161616] border border-[var(--border)] shadow-[0_8px_28px_rgba(0,0,0,0.35)] hover:scale-[1.03] active:scale-[0.98] transition-transform duration-200 cursor-pointer block"
      >
        <img
          src={svgDataUrl}
          alt={t.auth.scanToInstall}
          width={126}
          height={126}
          className="w-[126px] h-[126px] block rounded-[6px]"
        />
      </a>
    </div>
  );
};
