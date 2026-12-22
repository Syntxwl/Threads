import React from 'react';
import { Link } from 'react-router-dom';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';

export const MiniInsightsCard: React.FC = () => {
  const insights = useAppStore((s) => s.insights);
  const { t, locale } = useTranslation();

  const metrics = [
    {
      label: t.sidebar.views,
      value: insights ? insights.views.toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-US') : '—',
    },
    {
      label: t.sidebar.viewers,
      value: insights ? insights.viewers.toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-US') : '—',
    },
    {
      label: t.sidebar.interactions,
      value: insights
        ? insights.interactions.toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-US')
        : '—',
    },
    {
      label: t.sidebar.newFollowers,
      value: insights ? `${insights.netFollowers >= 0 ? '+' : ''}${insights.netFollowers}` : '—',
    },
  ];

  return (
    <section className="rounded-[18px] bg-[var(--surface)] border border-[var(--border)] p-4">
      <div className="flex items-center justify-between mb-3.5">
        <h2 className="text-[15px] font-bold text-[var(--foreground)]">
          {t.sidebar.insightsTitle}
        </h2>
        <span className="text-[12px] font-medium text-[var(--muted)] tabular-nums">
          {t.sidebar.last30Days}
        </span>
      </div>

      {!insights ? (
        <p className="text-[13px] text-[var(--muted)] leading-relaxed py-2">
          {t.sidebar.noInsightsYet}
        </p>
      ) : (
        <div className="space-y-3">
          {metrics.map((m) => (
            <div key={m.label} className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[12px] text-[var(--muted)]">{m.label}</p>
                <p className="text-[18px] font-bold text-[var(--foreground)] tabular-nums leading-tight">
                  {m.value}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      <Link
        to="/insights"
        className="mt-4 pt-3 border-t border-[var(--border)] block text-[13px] font-semibold text-[var(--foreground)] hover:underline"
      >
        {t.sidebar.seeAllInsights}
      </Link>
    </section>
  );
};
