import { useMemo, useState } from 'react';
import { Image as ImageIcon, MapPin, Navigation, Search, Trash2, X } from 'lucide-react';
import type {
  Incident,
  IncidentCategory,
  IncidentStatus,
  PatrolUnit,
  SeverityLevel,
} from '../types/safety.ts';
import {
  CATEGORY_LABELS,
  filterIncidents,
  INCIDENT_STATUS_LABELS,
  SEVERITY_LABELS,
  UZBEKISTAN_REGIONS,
} from '../utils/safetyLogic.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';

interface IncidentsViewProps {
  incidents: Incident[];
  patrols: PatrolUnit[];
  onFocusOnMap: (incident: Incident) => void;
  onDispatchNearest: (incidentId: string) => Promise<void>;
  onUpdateStatus: (id: string, status: IncidentStatus) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onOpenReport: () => void;
}

const SEVERITY_TEXT_CLASS: Record<SeverityLevel, string> = {
  high: 'text-red-700 font-medium',
  medium: 'text-amber-700 font-medium',
  low: 'text-blue-700 font-medium',
};

export function IncidentsView({
  incidents,
  patrols,
  onFocusOnMap,
  onDispatchNearest,
  onUpdateStatus,
  onDelete,
  onOpenReport,
}: IncidentsViewProps) {
  const {
    t,
    regionName,
    categoryLabel,
    severityLabel,
    incidentStatusLabel,
    formatRelativeTime,
  } = useLanguage();

  const [regionId, setRegionId] = useState('all');
  const [category, setCategory] = useState<'all' | IncidentCategory>('all');
  const [severity, setSeverity] = useState<'all' | SeverityLevel>('all');
  const [status, setStatus] = useState<'all' | IncidentStatus>('all');
  const [search, setSearch] = useState('');
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);

  const filtered = useMemo(
    () => filterIncidents(incidents, { regionId, category, severity, status, search }),
    [incidents, regionId, category, severity, status, search]
  );

  const stats = useMemo(() => {
    const active = incidents.filter(
      (i) => i.status === 'new' || i.status === 'in_progress'
    ).length;
    const high = incidents.filter(
      (i) => i.severity === 'high' && (i.status === 'new' || i.status === 'in_progress')
    ).length;
    const resolved = incidents.filter((i) => i.status === 'resolved').length;
    return { total: incidents.length, active, high, resolved };
  }, [incidents]);

  return (
    <main className="view-enter mx-auto max-w-[1400px] px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {t('Реестр инцидентов', 'Hodisalar reestri')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {t(
              'Обращения граждан и оперативные события по регионам Узбекистана в реальном времени.',
              'O‘zbekiston hududlari bo‘yicha fuqarolar murojaatlari va real vaqtdagi tezkor hodisalar.'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenReport}
          className="btn-tactile btn-primary-frost rounded-lg px-4 py-2 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
        >
          {t('Добавить обращение', 'Murojaat qo‘shish')}
        </button>
      </div>

      {/* KPI Strip */}
      <div className="frost-card mt-6 grid grid-cols-2 divide-y divide-slate-200/70 rounded-2xl sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">{t('Всего обращений', 'Jami murojaatlar')}</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {stats.total}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">{t('В работе и новых', 'Jarayonda va yangi')}</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-blue-700 tabular-nums">
            {stats.active}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">{t('Высокий риск', 'Yuqori xavf')}</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-red-700 tabular-nums">
            {stats.high}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">{t('Решено', 'Hal etildi')}</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {stats.resolved}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="frost-card mt-5 flex flex-wrap items-center gap-3 rounded-2xl p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('Поиск по ID, адресу, описанию...', 'ID, manzil, tavsif bo‘yicha qidirish...')}
            aria-label={t('Поиск инцидентов', 'Hodisalarni qidirish')}
            className="w-full rounded-lg border border-slate-200 bg-white/90 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <select
          aria-label={t('Фильтр по региону', 'Hudud bo‘yicha filtr')}
          value={regionId}
          onChange={(e) => setRegionId(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white/90 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
        >
          {UZBEKISTAN_REGIONS.map((r) => (
            <option key={r.id} value={r.id}>
              {regionName(r.id)}
            </option>
          ))}
        </select>

        <select
          aria-label={t('Фильтр по категории', 'Toifa bo‘yicha filtr')}
          value={category}
          onChange={(e) => setCategory(e.target.value as 'all' | IncidentCategory)}
          className="rounded-lg border border-slate-200 bg-white/90 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
        >
          <option value="all">{t('Все категории', 'Barcha toifalar')}</option>
          {(Object.keys(CATEGORY_LABELS) as IncidentCategory[]).map((key) => (
            <option key={key} value={key}>
              {categoryLabel(key)}
            </option>
          ))}
        </select>

        <select
          aria-label={t('Фильтр по уровню опасности', 'Xavf darajasi bo‘yicha filtr')}
          value={severity}
          onChange={(e) => setSeverity(e.target.value as 'all' | SeverityLevel)}
          className="rounded-lg border border-slate-200 bg-white/90 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
        >
          <option value="all">{t('Любой риск', 'Har qanday xavf')}</option>
          {(Object.keys(SEVERITY_LABELS) as SeverityLevel[]).map((key) => (
            <option key={key} value={key}>
              {severityLabel(key)}
            </option>
          ))}
        </select>

        <select
          aria-label={t('Фильтр по статусу', 'Holat bo‘yicha filtr')}
          value={status}
          onChange={(e) => setStatus(e.target.value as 'all' | IncidentStatus)}
          className="rounded-lg border border-slate-200 bg-white/90 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
        >
          <option value="all">{t('Все статусы', 'Barcha holatlar')}</option>
          {(Object.keys(INCIDENT_STATUS_LABELS) as IncidentStatus[]).map((key) => (
            <option key={key} value={key}>
              {incidentStatusLabel(key)}
            </option>
          ))}
        </select>
      </div>

      {/* Data Table */}
      <div className="frost-card mt-4 overflow-hidden rounded-2xl">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200/70 text-sm">
            <thead className="bg-slate-50/75 text-left text-xs font-medium text-slate-600">
              <tr>
                <th className="px-4 py-3 whitespace-nowrap">ID</th>
                <th className="px-4 py-3">{t('Событие и адрес', 'Hodisa va manzil')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{t('Регион', 'Hudud')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{t('Риск', 'Xavf')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{t('Патруль', 'Patrul')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{t('Статус', 'Holat')}</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">{t('Действия', 'Amallar')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100/80">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-sm text-slate-500">
                    {t(
                      'По выбранным параметрам происшествия не найдены.',
                      'Tanlangan parametrlar bo‘yicha hodisalar topilmadi.'
                    )}
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const assignedPatrol = item.assignedPatrolId
                    ? patrols.find((p) => p.id === item.assignedPatrolId)
                    : undefined;
                  return (
                    <tr key={item.id} className="transition-colors hover:bg-blue-50/35">
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                        {item.id}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-900">{item.title}</span>
                          {item.photoUrl && (
                            <button
                              type="button"
                              onClick={() => setPhotoPreviewUrl(item.photoUrl ?? null)}
                              aria-label={`${t('Открыть фото инцидента', 'Hodisa suratini ochish')} ${item.id}`}
                              title={t('Посмотреть фото', 'Suratni ko‘rish')}
                              className="btn-tactile inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-blue-700 hover:bg-blue-50 cursor-pointer shrink-0"
                            >
                              <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {categoryLabel(item.category)} · {item.address} ·{' '}
                          {formatRelativeTime(item.reportedAt)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                        {regionName(item.regionId)}
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        <span className={SEVERITY_TEXT_CLASS[item.severity]}>
                          {severityLabel(item.severity)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                        {assignedPatrol ? (
                          <span>
                            {assignedPatrol.callsign}
                            {item.estimatedEtaMinutes
                              ? ` · ~${item.estimatedEtaMinutes} ${t('мин', 'daq')}`
                              : ''}
                          </span>
                        ) : (
                          <span className="text-slate-400">{t('Не назначен', 'Biriktirilmagan')}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <select
                          aria-label={`${t('Статус инцидента', 'Hodisa holati')} ${item.id}`}
                          value={item.status}
                          onChange={(e) =>
                            void onUpdateStatus(item.id, e.target.value as IncidentStatus)
                          }
                          className="rounded-md border border-slate-200 bg-white/90 px-2 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                        >
                          {(Object.keys(INCIDENT_STATUS_LABELS) as IncidentStatus[]).map(
                            (st) => (
                              <option key={st} value={st}>
                                {incidentStatusLabel(st)}
                              </option>
                            )
                          )}
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onFocusOnMap(item)}
                            aria-label={`${t('Показать инцидент на карте', 'Hodisani xaritada ko‘rsatish')} ${item.id}`}
                            title={t('Показать на карте', 'Xaritada ko‘rsatish')}
                            className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white/90 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                          >
                            <MapPin className="h-3.5 w-3.5" />
                          </button>
                          {!assignedPatrol &&
                            (item.status === 'new' || item.status === 'in_progress') && (
                              <button
                                type="button"
                                onClick={() => void onDispatchNearest(item.id)}
                                aria-label={`${t('Направить патруль к инциденту', 'Patrulni hodisaga yuborish')} ${item.id}`}
                                title={t('Направить ближайший патруль', 'Eng yaqin patrulni yuborish')}
                                className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-md border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 cursor-pointer"
                              >
                                <Navigation className="h-3.5 w-3.5" />
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() => void onDelete(item.id)}
                            aria-label={`${t('Удалить инцидент', 'Hodisani o‘chirish')} ${item.id}`}
                            title={t('Удалить', 'O‘chirish')}
                            className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white/90 text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {photoPreviewUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={t('Просмотр фотографии инцидента', 'Hodisa suratini ko‘rish')}
          onClick={() => setPhotoPreviewUrl(null)}
        >
          <div
            className="modal-enter relative max-h-[90vh] max-w-3xl overflow-hidden rounded-2xl bg-white p-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPhotoPreviewUrl(null)}
              aria-label={t('Закрыть просмотр фото', 'Suratni yopish')}
              className="btn-tactile absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-900/75 text-white hover:bg-slate-900 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={photoPreviewUrl}
              alt={t('Фотография происшествия', 'Hodisa surati')}
              referrerPolicy="no-referrer"
              className="max-h-[82vh] w-auto rounded-lg object-contain"
            />
          </div>
        </div>
      )}
    </main>
  );
}
