import { useMemo, useState } from 'react';
import { ArrowRight, Loader2, RefreshCw } from 'lucide-react';
import type {
  AIAnalysisReport,
  ForecastHorizon,
  Incident,
  IncidentCategory,
  PatrolUnit,
  RiskZone,
} from '../types/safety.ts';
import {
  CATEGORY_LABELS,
  UZBEKISTAN_REGIONS,
} from '../utils/safetyLogic.ts';
import { computePredictiveForecast } from '../utils/forecastLogic.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';
import { CommandCenter } from './CommandCenter.tsx';
import { DataTag } from './ui.tsx';

interface AnalyticsViewProps {
  incidents: Incident[];
  patrols: PatrolUnit[];
  riskZones: RiskZone[];
  aiReport: AIAnalysisReport | null;
  onRunAnalysis: (regionId: string) => Promise<void>;
  onFocusRegion: (regionId: string) => void;
}

export function AnalyticsView({
  incidents,
  patrols,
  riskZones,
  aiReport,
  onRunAnalysis,
  onFocusRegion,
}: AnalyticsViewProps) {
  const { lang, t, regionName, categoryLabel, severityLabel } = useLanguage();
  const [focusRegionId, setFocusRegionId] = useState('all');
  const [horizon, setHorizon] = useState<ForecastHorizon>('24h');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const forecast = useMemo(
    () =>
      computePredictiveForecast(incidents, patrols, focusRegionId, horizon, lang),
    [incidents, patrols, focusRegionId, horizon, lang]
  );

  const regionBreakdown = useMemo(() => {
    const cities = UZBEKISTAN_REGIONS.filter((r) => r.id !== 'all');
    const rows = cities.map((city) => {
      const incCount = incidents.filter((i) => i.regionId === city.id).length;
      const activeCount = incidents.filter(
        (i) => i.regionId === city.id && (i.status === 'new' || i.status === 'in_progress')
      ).length;
      const patrolCount = patrols.filter((p) => p.regionId === city.id).length;
      return { id: city.id, name: regionName(city.id), incCount, activeCount, patrolCount };
    });
    const max = Math.max(1, ...rows.map((r) => r.incCount));
    return { rows: rows.sort((a, b) => b.incCount - a.incCount), max };
  }, [incidents, patrols, regionName]);

  const categoryBreakdown = useMemo(() => {
    const keys = Object.keys(CATEGORY_LABELS) as IncidentCategory[];
    const rows = keys
      .map((cat) => ({
        id: cat,
        label: categoryLabel(cat),
        count: incidents.filter((i) => i.category === cat).length,
      }))
      .filter((r) => r.count > 0)
      .sort((a, b) => b.count - a.count);
    const max = Math.max(1, ...rows.map((r) => r.count));
    return { rows, max };
  }, [incidents, categoryLabel]);

  const handleAnalyze = async () => {
    setError(null);
    setRunning(true);
    try {
      await onRunAnalysis(focusRegionId);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t(
              'Не удалось получить прогноз ИИ. Попробуйте снова.',
              'AI prognozini olib bo‘lmadi. Qayta urinib ko‘ring.'
            )
      );
    } finally {
      setRunning(false);
    }
  };

  const trendLabel = (trend: AIAnalysisReport['overallTrend']) => {
    if (trend === 'improving') return t('Снижение нагрузки', 'Yuklama kamaymoqda');
    if (trend === 'elevated') return t('Повышенный уровень риска', 'Yuqori xavf darajasi');
    return t('Стабильная обстановка', 'Barqaror vaziyat');
  };

  return (
    <main className="view-enter mx-auto max-w-[1320px] px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {t('Командный центр: аналитика и прогноз', 'Qo‘mondonlik markazi: tahlil va prognoz')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {t(
              'Предиктивная модель нагрузки по часам и дням недели, кластеризация зон и рекомендации по расстановке патрулей.',
              'Soat va kunlar bo‘yicha yuklama prognozi, xavf hududlari va patrullarni joylashtirish tavsiyalari.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={t('Регион для ИИ-анализа', 'AI tahlil hududi')}
            value={focusRegionId}
            onChange={(e) => setFocusRegionId(e.target.value)}
            className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            {UZBEKISTAN_REGIONS.map((r) => (
              <option key={r.id} value={r.id}>
                {regionName(r.id)}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={running}
            onClick={() => void handleAnalyze()}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {running ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            )}
            {running
              ? t('Анализ данных...', 'Tahlil qilinmoqda...')
              : t('Запустить ИИ-анализ', 'AI tahlilni boshlash')}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      <CommandCenter incidents={incidents} patrols={patrols} onFocusRegion={onFocusRegion} />

      {/* Predictive Time-Horizon Forecast Card */}
      <section className="frost-card mt-6 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              {t('Предиктивная модель риска', 'Xavfning prediktiv modeli')}
              <DataTag kind="forecast">{t('Прогноз ИИ', 'SI prognozi')}</DataTag>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {regionName(focusRegionId)} ·{' '}
              {horizon === 'now'
                ? t('динамика последних часов', 'so‘nggi soatlar dinamikasi')
                : horizon === '24h'
                  ? t('прогноз на ближайшие 24 часа', 'yaqin 24 soatlik prognoz')
                  : t('прогноз на 7 дней вперёд', '7 kunlik prognoz')}
            </p>
          </div>

          <div
            role="group"
            aria-label={t('Горизонт прогноза', 'Prognoz davri')}
            className="segmented"
          >
            {(
              [
                { id: 'now', label: t('Сейчас', 'Hozir') },
                { id: '24h', label: t('Прогноз +24 ч', 'Prognoz +24 s') },
                { id: '7d', label: t('Прогноз +7 д', 'Prognoz +7 k') },
              ] as const
            ).map((opt) => {
              const active = horizon === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setHorizon(opt.id)}
                  aria-pressed={active}
                  className="shrink-0" 
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Forecast Summary KPIs */}
        <div className="mt-4 grid grid-cols-1 gap-4 border-b border-slate-100 pb-4 sm:grid-cols-3">
          <div>
            <div className="text-xs text-slate-500">
              {t('Пиковое окно риска', 'Eng yuqori xavf oynasi')}
            </div>
            <div className="mt-1 font-mono text-lg font-semibold text-red-700 tabular-nums">
              {forecast.peakSlot.label} · {forecast.peakSlot.riskIndex}/100
            </div>
            <div className="text-xs text-slate-500">
              {categoryLabel(forecast.peakSlot.dominantCategory)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">
              {t('Средний индекс нагрузки', 'O‘rtacha yuklama indeksi')}
            </div>
            <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
              {forecast.averageIndex}/100
            </div>
            <div className="text-xs text-slate-500">
              {t('оценено по активным событиям', 'faol hodisalar asosida')}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">
              {t('Ожидаемо обращений за период', 'Kutilayotgan murojaatlar')}
            </div>
            <div className="mt-1 font-mono text-lg font-semibold text-blue-700 tabular-nums">
              ~{forecast.totalExpected}
            </div>
            <div className="text-xs text-slate-500">
              {riskZones.length} {t('локальных кластеров риска', 'ta xavf klasteri')}
            </div>
          </div>
        </div>

        {/* Clean Responsive SVG Bar Chart */}
        <div className="mt-5">
          <div>
            <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
              <span>{t('Индекс риска по интервалам (0–100)', 'Intervallar bo‘yicha xavf indeksi (0–100)')}</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-[#E5384A]" aria-hidden="true" />{t('пиковое окно', 'cho‘qqi oynasi')}</span>
            </div>
            <div className="grid h-44 items-end gap-2 border-b border-slate-200 pb-1" style={{ gridTemplateColumns: `repeat(${forecast.slots.length}, minmax(0, 1fr))` }}>
              {forecast.slots.map((slot) => {
                const isPeak = slot.id === forecast.peakSlot.id;
                const chartMax = Math.max(30, forecast.peakSlot.riskIndex * 1.18);
                const heightPct = Math.max(16, Math.min(92, Math.round((slot.riskIndex / chartMax) * 100)));
                return (
                  <div
                    key={slot.id}
                    className="flex h-full flex-col items-center justify-end gap-1"
                    title={`${slot.label}: ${slot.riskIndex}/100 (~${slot.expectedIncidents})`}
                  >
                    <span className={`text-[11px] font-semibold tabular-nums ${isPeak ? 'text-[#C81E3A]' : 'text-slate-500'}`}>
                      {slot.riskIndex}
                    </span>
                    <div
                      className={`w-full rounded-t-lg transition-[height] duration-500 ${horizon === 'now' || isPeak ? '' : 'hatch-forecast'}`}
                      style={{
                        height: `${heightPct}%`,
                        background: isPeak
                          ? 'repeating-linear-gradient(135deg, rgba(255,255,255,0.28) 0 2px, transparent 2px 7px), linear-gradient(180deg, #FF6B7B 0%, #E5384A 100%)'
                          : horizon === 'now'
                            ? '#1A4FD6'
                            : undefined,
                      }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-1.5 grid gap-2 text-center text-[11px] font-medium text-slate-500 tabular-nums" style={{ gridTemplateColumns: `repeat(${forecast.slots.length}, minmax(0, 1fr))` }}>
              {forecast.slots.map((slot) => (
                <span key={slot.id}>{slot.label}</span>
              ))}
            </div>
          </div>

        </div>
      </section>

      {/* AI Report Panel */}
      <section className="frost-card mt-5 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-4">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            {t('Прогнозная сводка и рекомендации ИИ', 'AI prognoz xulosasi va tavsiyalari')}
            <DataTag kind="forecast">Gemini</DataTag>
          </h2>
          {aiReport ? (
            <div className="text-xs text-slate-500 tabular-nums">
              {trendLabel(aiReport.overallTrend)} ·{' '}
              {new Date(aiReport.generatedAt).toLocaleTimeString(lang === 'uz' ? 'uz-UZ' : 'ru-RU', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </div>
          ) : (
            <div className="text-xs text-slate-500">
              {t('Анализ ещё не запускался', 'Tahlil hali ishga tushirilmagan')}
            </div>
          )}
        </div>

        {!aiReport && !running ? (
          <div className="py-8 text-center">
            <p className="mx-auto max-w-lg text-sm text-slate-600">
              {t(
                'Нажмите «Запустить ИИ-анализ», чтобы получить текстовую сводку и адресные рекомендации по перераспределению экипажей.',
                'Ekipajlarni qayta taqsimlash bo‘yicha matnli xulosa va tavsiyalarni olish uchun «AI tahlilni boshlash» tugmasini bosing.'
              )}
            </p>
          </div>
        ) : running && !aiReport ? (
          <div className="space-y-3 py-6">
            <div className="h-4 w-3/4 animate-pulse rounded bg-slate-100" />
            <div className="h-4 w-2/3 animate-pulse rounded bg-slate-100" />
            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="h-24 animate-pulse rounded-lg bg-slate-100" />
              <div className="h-24 animate-pulse rounded-lg bg-slate-100" />
              <div className="h-24 animate-pulse rounded-lg bg-slate-100" />
            </div>
          </div>
        ) : (
          aiReport && (
            <div className="mt-4 space-y-6">
              <p className="max-w-3xl text-sm leading-relaxed text-slate-800">
                {aiReport.summary}
              </p>

              {aiReport.hotspots.length > 0 && (
                <div>
                  <h3 className="mb-3 text-xs font-medium text-slate-500">
                    {t('Прогнозируемые зоны повышенного внимания', 'Yuqori e’tibor talab etuvchi hududlar')}
                  </h3>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    {aiReport.hotspots.map((spot, idx) => (
                      <div
                        key={`${spot.regionId}-${idx}`}
                        className="flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/50 p-4"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                            <span>{regionName(spot.regionId)}</span>
                            <span
                              className={
                                spot.riskLevel === 'high'
                                  ? 'font-medium text-red-700'
                                  : spot.riskLevel === 'medium'
                                    ? 'font-medium text-amber-700'
                                    : 'font-medium text-blue-700'
                              }
                            >
                              {severityLabel(spot.riskLevel)} {t('риск', 'xavf')}
                            </span>
                          </div>
                          <div className="mt-1.5 text-sm font-semibold text-slate-900">
                            {spot.areaName}
                          </div>
                          <div className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                            {spot.timeWindow} · {t('рек. патрулей:', 'tavsiya patrul:')} {spot.recommendedPatrols}
                          </div>
                          <p className="mt-2 text-xs leading-relaxed text-slate-600">
                            {spot.rationale}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => onFocusRegion(spot.regionId)}
                          className="mt-3 inline-flex items-center gap-1 self-start text-xs font-medium text-blue-700 hover:text-blue-900 cursor-pointer"
                        >
                          {t('Показать на карте', 'Xaritada ko‘rsatish')}
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-6 border-t border-slate-100 pt-5 md:grid-cols-2">
                <div>
                  <h3 className="mb-2.5 text-xs font-medium text-slate-500">
                    {t('Рекомендации по распределению патрулей', 'Patrullarni taqsimlash tavsiyalari')}
                  </h3>
                  <ul className="space-y-2 text-sm text-slate-700">
                    {aiReport.dispatchRecommendations.map((rec, i) => (
                      <li key={i} className="leading-relaxed">
                        <span className="mr-2 font-mono text-xs text-slate-400 tabular-nums">
                          0{i + 1}.
                        </span>
                        {rec}
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h3 className="mb-2.5 text-xs font-medium text-slate-500">
                    {t('Предупреждения для граждан', 'Fuqarolar uchun ogohlantirishlar')}
                  </h3>
                  <ul className="space-y-2 text-sm text-slate-700">
                    {aiReport.citizenAdvisories.map((adv, i) => (
                      <li key={i} className="leading-relaxed">
                        <span className="mr-2 font-mono text-xs text-slate-400 tabular-nums">
                          0{i + 1}.
                        </span>
                        {adv}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )
        )}
      </section>

      {/* Deterministic Breakdown Charts */}
      <div className="mt-5 grid grid-cols-1 gap-5">
        <section className="frost-card rounded-2xl p-5">
          <h2 className="text-sm font-semibold text-slate-900">
            {t('Структура обращений по категориям', 'Murojaatlar tarkibi (toifalar)')}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {t(
              `Выявлено ${riskZones.length} локальных кластеров на основе активных обращений.`,
              `Faol murojaatlar asosida ${riskZones.length} ta xavf klasteri aniqlandi.`
            )}
          </p>
          <div className="mt-4 space-y-3">
            {categoryBreakdown.rows.map((row) => (
              <div key={row.id}>
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-800">{row.label}</span>
                  <span className="font-mono text-slate-600 tabular-nums">{row.count}</span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-slate-700 transition-all"
                    style={{ width: `${Math.round((row.count / categoryBreakdown.max) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
