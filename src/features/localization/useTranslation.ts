import { useAppStore } from '../../store/useAppStore';
import { ru } from '../../locales/ru/translation';
import { en } from '../../locales/en/translation';

export function useTranslation() {
  const locale = useAppStore((s) => s.locale);
  const setLocale = useAppStore((s) => s.setLocale);
  const t = locale === 'ru' ? ru : en;

  const formatFollowers = (count: number, options?: { compact?: boolean }) => {
    const safe = Math.max(0, Number(count) || 0);

    if (options?.compact && safe >= 1000) {
      const compactVal = (n: number) => {
        const rounded = n >= 100 ? Math.round(n) : Math.round(n * 10) / 10;
        return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
      };
      if (locale === 'ru') {
        if (safe >= 1_000_000) return `${compactVal(safe / 1_000_000)} млн подписчиков`;
        return `${compactVal(safe / 1000)} тыс. подписчиков`;
      }
      if (safe >= 1_000_000) return `${compactVal(safe / 1_000_000)}M ${t.sidebar.followers}`;
      return `${compactVal(safe / 1000)}K ${t.sidebar.followers}`;
    }

    const formatted = safe.toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-US');
    if (locale === 'en') {
      return `${formatted} ${safe === 1 ? t.sidebar.followerOne : t.sidebar.followers}`;
    }
    const mod10 = safe % 10;
    const mod100 = safe % 100;
    if (mod10 === 1 && mod100 !== 11) return `${formatted} ${t.sidebar.followerOne}`;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
      return `${formatted} ${t.sidebar.followerFew}`;
    }
    return `${formatted} ${t.sidebar.followers}`;
  };

  return { t, locale, setLocale, formatFollowers };
}
