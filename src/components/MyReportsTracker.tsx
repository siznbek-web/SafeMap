import { CheckCircle2, CircleDot, Clock3, XCircle } from 'lucide-react';
import type { Incident } from '../types/safety.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';

const STORAGE_KEY = 'safemap_my_reports_v1';

export function loadMyReportIds(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 20) : [];
  } catch {
    return [];
  }
}

export function rememberMyReport(id: string): void {
  try {
    const next = [id, ...loadMyReportIds().filter((x) => x !== id)].slice(0, 20);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('safemap-my-reports'));
  } catch {
    // Storage unavailable: tracking is a convenience only.
  }
}

interface Props {
  incidents: Incident[];
  ids: string[];
}

/** Delivery-style progress for the citizen's own reports. */
export function MyReportsTracker({ incidents, ids }: Props) {
  const { t, formatRelativeTime } = useLanguage();
  const mine = ids
    .map((id) => incidents.find((i) => i.id === id))
    .filter((i): i is Incident => Boolean(i))
    .slice(0, 3);

  if (mine.length === 0) return null;

  const steps = [
    t('Принято', 'Qabul qilindi'),
    t('Экипаж работает', 'Ekipaj ishlamoqda'),
    t('Решено', 'Hal qilindi'),
  ];

  return (
    <section className="border-b border-slate-200/80 px-5 py-4" aria-labelledby="my-reports-title">
      <h2 id="my-reports-title" className="mb-3 text-sm font-semibold text-slate-900">
        {t('Мои обращения', 'Mening murojaatlarim')}
      </h2>
      <ul className="space-y-3">
        {mine.map((inc) => {
          const dismissed = inc.status === 'dismissed';
          const stage = inc.status === 'resolved' ? 2 : inc.status === 'in_progress' ? 1 : 0;
          const caption = dismissed
            ? t('Обращение отклонено дежурным', 'Murojaat navbatchi tomonidan rad etildi')
            : stage === 0
              ? t('Дежурный 102 получил сообщение и подбирает экипаж', '102 navbatchisi xabarni oldi va ekipaj tanlamoqda')
              : stage === 1
                ? t('Патруль назначен и направляется на место', 'Patrul tayinlandi va joyga yo‘l olmoqda')
                : t('Проблема устранена. Спасибо, что сообщили', 'Muammo bartaraf etildi. Xabar berganingiz uchun rahmat');
          return (
            <li key={inc.id} className="rounded-xl bg-white p-3.5 ring-1 ring-slate-200">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 text-[14px] font-semibold leading-snug text-slate-900">{inc.title}</p>
                <span className="shrink-0 text-[12px] text-slate-500">{formatRelativeTime(inc.updatedAt)}</span>
              </div>
              {dismissed ? (
                <p className="mt-2 flex items-center gap-1.5 text-[13px] text-slate-600">
                  <XCircle className="h-4 w-4 text-slate-400" aria-hidden="true" />
                  {caption}
                </p>
              ) : (
                <>
                  <ol className="tracker mt-3 grid grid-cols-3 gap-1" aria-label={t('Ход обращения', 'Murojaat holati')}>
                    {steps.map((label, idx) => {
                      const done = idx < stage || (idx === 2 && stage === 2);
                      const current = idx === stage && stage !== 2;
                      return (
                        <li key={label} aria-current={current ? 'step' : undefined}>
                          <div
                            className={`h-1.5 rounded-full ${
                              done ? 'bg-[#16B5A3]' : current ? 'tracker-current bg-[#2F6BFF]' : 'bg-slate-200'
                            }`}
                          />
                          <span
                            className={`mt-1.5 flex items-center gap-1 text-[11.5px] font-medium ${
                              done ? 'text-[#0E8F80]' : current ? 'text-[#1A4FD6]' : 'text-slate-400'
                            }`}
                          >
                            {done ? (
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            ) : current ? (
                              <CircleDot className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <Clock3 className="h-3 w-3" aria-hidden="true" />
                            )}
                            {label}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                  <p className="mt-2 text-[13px] leading-snug text-slate-600">{caption}</p>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
