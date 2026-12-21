import { useMemo, useState } from 'react';
import { MapPin, Plus } from 'lucide-react';
import type { Incident, PatrolStatus, PatrolUnit } from '../types/safety.ts';
import {
  formatCoord,
  PATROL_STATUS_LABELS,
  UZBEKISTAN_REGIONS,
} from '../utils/safetyLogic.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';

interface PatrolsViewProps {
  patrols: PatrolUnit[];
  incidents: Incident[];
  onFocusOnMap: (patrol: PatrolUnit) => void;
  onUpdateStatus: (id: string, status: PatrolStatus) => Promise<void>;
  onOpenAddPatrol: () => void;
}

const STATUS_COLOR: Record<PatrolStatus, string> = {
  available: 'text-emerald-700 font-medium',
  en_route: 'text-blue-700 font-medium',
  on_scene: 'text-amber-700 font-medium',
  reserve: 'text-slate-600 font-medium',
};

export function PatrolsView({
  patrols,
  incidents,
  onFocusOnMap,
  onUpdateStatus,
  onOpenAddPatrol,
}: PatrolsViewProps) {
  const { t, regionName, patrolStatusLabel, patrolTypeLabel } = useLanguage();
  const [regionId, setRegionId] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PatrolStatus>('all');

  const filtered = useMemo(
    () =>
      patrols.filter((p) => {
        if (regionId !== 'all' && p.regionId !== regionId) return false;
        if (statusFilter !== 'all' && p.status !== statusFilter) return false;
        return true;
      }),
    [patrols, regionId, statusFilter]
  );

  const summary = useMemo(() => {
    return {
      total: patrols.length,
      available: patrols.filter((p) => p.status === 'available').length,
      active: patrols.filter((p) => p.status === 'en_route' || p.status === 'on_scene').length,
      officers: patrols.reduce((acc, p) => acc + p.officersCount, 0),
    };
  }, [patrols]);

  return (
    <main className="view-enter mx-auto max-w-[1400px] px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {t('Патрульные подразделения', 'Patrul bo‘linmalari')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {t(
              'Распределение свободных и занятых экипажей по городам и секторам Узбекистана.',
              'O‘zbekiston shaharlari va sektorlari bo‘ylab bo‘sh va band ekipajlar taqsimoti.'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAddPatrol}
          className="btn-tactile btn-primary-frost inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('Добавить экипаж', 'Ekipaj qo‘shish')}
        </button>
      </div>

      <div className="frost-card mt-6 grid grid-cols-2 divide-y divide-slate-200/70 rounded-2xl sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">{t('Всего экипажей', 'Jami ekipajlar')}</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {summary.total}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">{t('Свободны', 'Bo‘sh')}</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {summary.available}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">{t('На выезде / месте', 'Yo‘lda / joyida')}</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-blue-700 tabular-nums">
            {summary.active}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">{t('Сотрудников на смене', 'Navbatdagi xodimlar')}</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {summary.officers}
          </div>
        </div>
      </div>

      <div className="frost-card mt-5 flex flex-wrap items-center gap-3 rounded-2xl p-3">
        <select
          aria-label={t('Фильтр патрулей по региону', 'Patrullarni hudud bo‘yicha filtrlash')}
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

        <div className="flex flex-wrap gap-1.5">
          {(['all', 'available', 'en_route', 'on_scene', 'reserve'] as const).map((st) => {
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`btn-tactile rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-white/80 text-slate-600 hover:bg-white'
                }`}
              >
                {st === 'all' ? t('Все статусы', 'Barcha holatlar') : patrolStatusLabel(st)}
              </button>
            );
          })}
        </div>
      </div>

      <div className="frost-card mt-4 overflow-hidden rounded-2xl">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200/70 text-sm">
            <thead className="bg-slate-50/75 text-left text-xs font-medium text-slate-600">
              <tr>
                <th className="px-4 py-3 whitespace-nowrap">{t('Позывной', 'Chaqiruv nomi')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{t('Тип', 'Turi')}</th>
                <th className="px-4 py-3">{t('Регион и сектор', 'Hudud va sektor')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{t('Состав', 'Tarkib')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{t('Назначение', 'Topshiriq')}</th>
                <th className="px-4 py-3 whitespace-nowrap">{t('Статус', 'Holat')}</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">{t('Карта', 'Xarita')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100/80">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-sm text-slate-500">
                    {t(
                      'Патрули по выбранному фильтру отсутствуют.',
                      'Tanlangan filtr bo‘yicha patrullar topilmadi.'
                    )}
                  </td>
                </tr>
              ) : (
                filtered.map((patrol) => {
                  const assignedInc = patrol.assignedIncidentId
                    ? incidents.find((i) => i.id === patrol.assignedIncidentId)
                    : undefined;
                  return (
                    <tr key={patrol.id} className="transition-colors hover:bg-blue-50/35">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{patrol.callsign}</div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {formatCoord(patrol.location)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                        {patrolTypeLabel(patrol.type)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-slate-900">{regionName(patrol.regionId)}</div>
                        <div className="text-xs text-slate-500">{patrol.district}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap tabular-nums">
                        <span className="font-mono">{patrol.officersCount}</span>{' '}
                        {t('чел.', 'kishi')}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                        {assignedInc ? (
                          <span>
                            <span className="font-mono">{assignedInc.id}</span> ·{' '}
                            {assignedInc.title.slice(0, 26)}
                            {assignedInc.title.length > 26 ? '…' : ''}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <select
                          aria-label={`${t('Статус патруля', 'Patrul holati')} ${patrol.callsign}`}
                          value={patrol.status}
                          onChange={(e) =>
                            void onUpdateStatus(patrol.id, e.target.value as PatrolStatus)
                          }
                          className={`rounded-md border border-slate-200 bg-white/90 px-2 py-1 text-xs focus:border-blue-600 focus:outline-none ${STATUS_COLOR[patrol.status]}`}
                        >
                          {(Object.keys(PATROL_STATUS_LABELS) as PatrolStatus[]).map((st) => (
                            <option key={st} value={st} className="text-slate-900">
                              {patrolStatusLabel(st)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onFocusOnMap(patrol)}
                          aria-label={`${t('Показать патруль на карте', 'Patrulni xaritada ko‘rsatish')} ${patrol.callsign}`}
                          className="btn-tactile inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white/90 px-2.5 text-xs font-medium text-slate-700 hover:bg-white cursor-pointer"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          {t('Открыть', 'Ochish')}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
