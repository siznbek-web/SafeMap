import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowRight, Clock3, Flame, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react';
import type { Incident, PatrolUnit } from '../types/safety.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';
import {
  buildIncidentTimeline,
  buildRecommendations,
  buildRiskHeatmap,
  HEAT_WINDOWS,
  rankRegionsByRisk,
} from '../utils/commandCenterLogic.ts';
import { DataTag, SEVERITY_TONE, useSecondsSince } from './ui.tsx';

interface CommandCenterProps {
  incidents: Incident[];
  patrols: PatrolUnit[];
  onFocusRegion: (regionId: string) => void;
}

export function CommandCenter({ incidents, patrols, onFocusRegion }: CommandCenterProps) {
  const { t, lang, regionName, severityLabel } = useLanguage();
  const [updatedAt, setUpdatedAt] = useState(() => Date.now());
  useEffect(() => setUpdatedAt(Date.now()), [incidents, patrols]);
  const secondsAgo = useSecondsSince(updatedAt);

  const active = useMemo(
    () => incidents.filter((i) => i.status === 'new' || i.status === 'in_progress'),
    [incidents]
  );
  const highActive = active.filter((i) => i.severity === 'high').length;
  const lastHour = incidents.filter((i) => Date.parse(i.reportedAt) > updatedAt - 3_600_000).length;
  const freeCrews = patrols.filter((p) => p.status === 'available').length;
  const etas = active.map((i) => i.estimatedEtaMinutes).filter((v): v is number => typeof v === 'number' && v > 0);
  const avgEta = etas.length ? Math.round(etas.reduce((a, b) => a + b, 0) / etas.length) : null;
  const hasDemo = incidents.some((i) => i.isDemoPreview);

  const timeline = useMemo(() => buildIncidentTimeline(incidents, new Date(updatedAt)), [incidents, updatedAt]);
  const forecastNext = Math.round(
    timeline.filter((p) => p.kind === 'forecast').reduce((a, p) => a + p.value, 0)
  );
  const chartMax = Math.max(2, ...timeline.map((p) => p.value));

  const ranked = useMemo(() => rankRegionsByRisk(incidents, patrols), [incidents, patrols]);
  const heat = useMemo(() => buildRiskHeatmap(ranked), [ranked]);
  const recs = useMemo(() => buildRecommendations(ranked, t), [ranked, t]);

  const updatedLabel = new Date(updatedAt).toLocaleTimeString(lang === 'uz' ? 'uz-UZ' : 'ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const kpis = [
    {
      icon: Activity,
      label: t('Активные обращения', 'Faol murojaatlar'),
      value: active.length,
      sub: t(`+${lastHour} за последний час`, `so‘nggi soatda +${lastHour}`),
      accent: '#1A4FD6',
      kind: 'fact' as const,
    },
    {
      icon: Flame,
      label: t('Высокий риск', 'Yuqori xavf'),
      value: highActive,
      sub: t('требуют немедленной реакции', 'zudlik bilan javob talab qiladi'),
      accent: '#DC2626',
      kind: 'fact' as const,
    },
    {
      icon: ShieldCheck,
      label: t('Свободные экипажи', 'Bo‘sh ekipajlar'),
      value: `${freeCrews}/${patrols.length}`,
      sub: avgEta
        ? t(`среднее прибытие ~${avgEta} мин`, `o‘rtacha yetib kelish ~${avgEta} daq`)
        : t('готовы к назначению', 'biriktirishga tayyor'),
      accent: '#0F7659',
      kind: 'fact' as const,
    },
    {
      icon: TrendingUp,
      label: t('Ожидается за 6 часов', '6 soatda kutilmoqda'),
      value: `~${forecastNext}`,
      sub: t('по профилю нагрузки и текущему темпу', 'yuklama profili va joriy sur’at bo‘yicha'),
      accent: '#6D4ED8',
      kind: 'forecast' as const,
    },
  ];

  return (
    <div className="mt-6 space-y-5">
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 font-medium text-slate-700 shadow-[var(--ds-shadow-card)] tabular-nums">
          <span className="live-dot" aria-hidden="true" />
          {t('Обновлено', 'Yangilandi')} {updatedLabel}
          <span className="text-slate-400">
            · {secondsAgo < 5 ? t('только что', 'hozirgina') : `${secondsAgo} ${t('сек назад', 'soniya oldin')}`}
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <DataTag kind="fact">{t('Факт', 'Fakt')}</DataTag> {t('подтверждённые события', 'tasdiqlangan hodisalar')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <DataTag kind="forecast">{t('Прогноз ИИ', 'SI prognozi')}</DataTag> {t('модельная оценка', 'model bahosi')}
        </span>
        {hasDemo && (
          <span className="inline-flex items-center gap-1.5">
            <DataTag kind="demo">{t('Демо', 'Demo')}</DataTag> {t('учебные данные', 'o‘quv ma’lumotlari')}
          </span>
        )}
      </div>

      {/* KPI cards */}
      <div className="stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className={`kpi-card ${k.kind === 'forecast' ? 'ring-1 ring-violet-200' : ''}`}>
              <span className="kpi-accent" style={{ background: k.accent }} aria-hidden="true" />
              <div className="flex items-start justify-between gap-2">
                <span
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl"
                  style={{ background: `${k.accent}14`, color: k.accent }}
                >
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <DataTag kind={k.kind}>{k.kind === 'fact' ? t('Факт', 'Fakt') : t('Прогноз', 'Prognoz')}</DataTag>
              </div>
              <div className="kpi-value mt-4" style={{ color: k.kind === 'forecast' ? '#5B3FC4' : '#0F1D32' }}>
                {k.value}
              </div>
              <div className="mt-1.5 text-[13px] font-semibold text-slate-800">{k.label}</div>
              <div className="mt-0.5 text-xs text-slate-500">{k.sub}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Dynamics: fact vs forecast */}
        <section className="frost-card rounded-2xl p-5 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">
                {t('Динамика происшествий', 'Hodisalar dinamikasi')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {t('12 часов факта и 6 часов прогноза, обращений в час', '12 soat fakt va 6 soat prognoz, soatiga murojaat')}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11.5px] text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px] bg-[#1A4FD6]" aria-hidden="true" />
                {t('Факт', 'Fakt')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="hatch-forecast h-2.5 w-2.5 rounded-[3px]" aria-hidden="true" />
                {t('Прогноз ИИ', 'SI prognozi')}
              </span>
            </div>
          </div>
          <div
            className="mt-5 grid h-48 items-end gap-1.5 border-b border-slate-200"
            style={{ gridTemplateColumns: `repeat(${timeline.length}, minmax(0, 1fr))` }}
            role="img"
            aria-label={t('График обращений по часам', 'Soatlar bo‘yicha murojaatlar grafigi')}
          >
            {timeline.map((p, idx) => {
              const h = Math.max(3, Math.round((p.value / chartMax) * 100));
              const isNowEdge = p.kind === 'forecast' && timeline[idx - 1]?.kind === 'fact';
              return (
                <div
                  key={`${p.kind}-${idx}`}
                  className={`relative flex h-full flex-col items-center justify-end ${isNowEdge ? 'border-l border-dashed border-slate-300 pl-0.5' : ''}`}
                  title={`${p.label}: ${p.value}`}
                >
                  {isNowEdge && (
                    <span className="absolute -top-0.5 left-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {t('сейчас', 'hozir')}
                    </span>
                  )}
                  {p.value > 0 && (
                    <span className={`mb-1 text-[10.5px] font-semibold tabular-nums ${p.kind === 'forecast' ? 'text-violet-600' : 'text-slate-600'}`}>
                      {p.value}
                    </span>
                  )}
                  <div
                    className={`w-full rounded-t-md transition-[height] duration-500 ${p.kind === 'forecast' ? 'hatch-forecast' : ''}`}
                    style={{
                      height: `${p.value > 0 ? h : 3}%`,
                      background: p.kind === 'fact' ? (p.value > 0 ? '#1A4FD6' : '#DCE4F2') : undefined,
                    }}
                  />
                </div>
              );
            })}
          </div>
          <div
            className="mt-1.5 grid gap-1.5 text-center text-[10.5px] text-slate-500 tabular-nums"
            style={{ gridTemplateColumns: `repeat(${timeline.length}, minmax(0, 1fr))` }}
          >
            {timeline.map((p, idx) => (
              <span key={idx} className={idx % 2 === 0 ? '' : 'invisible sm:visible'}>
                {p.label.slice(0, 2)}
              </span>
            ))}
          </div>
        </section>

        {/* Region risk ranking */}
        <section className="frost-card rounded-2xl p-5 lg:col-span-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">
                {t('Рейтинг регионов по риску', 'Hududlar xavf reytingi')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {t('Активная нагрузка с учётом свободных экипажей', 'Bo‘sh ekipajlarni hisobga olgan faol yuklama')}
              </p>
            </div>
            <DataTag kind="fact">{t('Факт', 'Fakt')}</DataTag>
          </div>
          <ol className="mt-4 space-y-1">
            {ranked.slice(0, 7).map((r, idx) => (
              <li key={r.regionId}>
                <button
                  type="button"
                  onClick={() => onFocusRegion(r.regionId)}
                  className="group flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-slate-50 cursor-pointer"
                >
                  <span className="w-4 text-right font-mono text-xs text-slate-400 tabular-nums">{idx + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2 text-[13px]">
                      <span className="truncate font-semibold text-slate-900 group-hover:text-blue-700">
                        {regionName(r.regionId)}
                      </span>
                      <span className={`text-[11.5px] font-semibold ${SEVERITY_TONE[r.level].text}`}>
                        {r.score} · {severityLabel(r.level)}
                      </span>
                    </span>
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <span
                        className="block h-full rounded-full transition-[width] duration-500"
                        style={{ width: `${Math.max(3, r.score)}%`, background: SEVERITY_TONE[r.level].hex }}
                      />
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Heatmap */}
        <section className="frost-card rounded-2xl p-5 lg:col-span-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">
                {t('Тепловая карта риска по времени суток', 'Kun vaqti bo‘yicha xavf xaritasi')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {t('Ожидаемая нагрузка на ближайшие сутки', 'Yaqin sutka uchun kutilayotgan yuklama')}
              </p>
            </div>
            <DataTag kind="forecast">{t('Прогноз', 'Prognoz')}</DataTag>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-separate border-spacing-1 text-[11.5px]">
              <thead>
                <tr>
                  <th className="w-24" />
                  {HEAT_WINDOWS.map((h) => (
                    <th key={h} className="font-medium text-slate-500 tabular-nums">
                      {String(h).padStart(2, '0')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {heat.map((row) => (
                  <tr key={row.regionId}>
                    <th scope="row" className="truncate pr-1 text-left font-medium text-slate-700">
                      {regionName(row.regionId)}
                    </th>
                    {row.cells.map((v, i) => (
                      <td
                        key={i}
                        title={`${regionName(row.regionId)} · ${String(HEAT_WINDOWS[i]).padStart(2, '0')}:00 · ${Math.round(v * 100)}`}
                        className="h-8 rounded-md"
                        style={{
                          background: `color-mix(in oklab, #E5384A ${Math.round(v * 92)}%, #F1F4F9)`,
                        }}
                      />
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-500">
            {t('ниже', 'past')}
            <span className="h-1.5 flex-1 rounded-full bg-gradient-to-r from-[#F1F4F9] to-[#E5384A]" aria-hidden="true" />
            {t('выше', 'yuqori')}
          </div>
        </section>

        {/* AI recommendations with reasons */}
        <section className="frost-card rounded-2xl p-5 lg:col-span-7">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
                <Sparkles className="h-4 w-4 text-violet-600" aria-hidden="true" />
                {t('Рекомендации ИИ и их причины', 'SI tavsiyalari va sabablari')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {t('Каждый совет объяснён: на каких данных он основан', 'Har bir tavsiya qaysi ma’lumotga asoslangani ko‘rsatilgan')}
              </p>
            </div>
            <DataTag kind="forecast">{t('Прогноз ИИ', 'SI prognozi')}</DataTag>
          </div>
          {recs.length === 0 ? (
            <p className="mt-6 text-center text-sm text-slate-500">
              {t('Обстановка спокойная, перераспределение не требуется.', 'Vaziyat tinch, qayta taqsimlash shart emas.')}
            </p>
          ) : (
            <ul className="stagger mt-4 space-y-2.5">
              {recs.map((r) => (
                <li
                  key={r.regionId}
                  className="sev-edge rounded-xl border border-slate-100 bg-slate-50/60 py-3 pl-4 pr-3"
                  style={{ ['--sev' as string]: SEVERITY_TONE[r.priority].hex }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[13.5px] font-semibold text-slate-900">
                      {r.extraPatrols > 0
                        ? t(
                            `${regionName(r.regionId)}: усилить на +${r.extraPatrols} экипаж${r.extraPatrols > 1 ? 'а' : ''}`,
                            `${regionName(r.regionId)}: +${r.extraPatrols} ekipaj bilan kuchaytirish`
                          )
                        : t(`${regionName(r.regionId)}: держать на контроле`, `${regionName(r.regionId)}: nazoratda ushlash`)}
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-slate-500 tabular-nums">
                      <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                      {r.peakWindow}
                    </span>
                  </div>
                  <ul className="mt-1.5 space-y-0.5 text-xs text-slate-600">
                    {r.reasons.map((reason) => (
                      <li key={reason} className="flex gap-1.5">
                        <span className="text-slate-400" aria-hidden="true">—</span>
                        {reason}
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => onFocusRegion(r.regionId)}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
                  >
                    {t('Открыть на карте', 'Xaritada ochish')}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
