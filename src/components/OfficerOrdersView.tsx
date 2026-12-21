import { useMemo, useState } from 'react';
import { Check, MapPin, Navigation, Radio } from 'lucide-react';
import type {
  DispatchOrder,
  DispatchStatus,
  UserProfile,
} from '../types/safety.ts';
import { formatCoord } from '../utils/safetyLogic.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';

interface OfficerOrdersViewProps {
  profile: UserProfile;
  dispatches: DispatchOrder[];
  onFocusOrderOnMap: (order: DispatchOrder) => void;
  onUpdateOrderStatus: (id: string, status: DispatchStatus) => Promise<void>;
}

const PRIORITY_CLASS = {
  high: 'text-red-700 font-semibold',
  medium: 'text-amber-700 font-semibold',
  low: 'text-blue-700 font-medium',
};

export function OfficerOrdersView({
  profile,
  dispatches,
  onFocusOrderOnMap,
  onUpdateOrderStatus,
}: OfficerOrdersViewProps) {
  const { t, regionName, severityLabel, dispatchStatusLabel, formatRelativeTime } = useLanguage();
  const [statusFilter, setStatusFilter] = useState<'all' | DispatchStatus>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const regionalOrders = useMemo(
    () => dispatches.filter((d) => d.regionId === profile.regionId),
    [dispatches, profile.regionId]
  );

  const filtered = useMemo(
    () =>
      regionalOrders.filter((d) =>
        statusFilter === 'all' ? true : d.status === statusFilter
      ),
    [regionalOrders, statusFilter]
  );

  const counts = useMemo(
    () => ({
      sent: regionalOrders.filter((d) => d.status === 'sent').length,
      acknowledged: regionalOrders.filter((d) => d.status === 'acknowledged').length,
      completed: regionalOrders.filter((d) => d.status === 'completed').length,
    }),
    [regionalOrders]
  );

  const handleStatus = async (id: string, status: DispatchStatus) => {
    setBusyId(id);
    try {
      await onUpdateOrderStatus(id, status);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <main className="view-enter mx-auto max-w-[1200px] px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-blue-700">
            {t('Офицер', 'Ofitser')} · {regionName(profile.regionId)}
            {profile.callsign ? ` · ${profile.callsign}` : ''}
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            {t('Задания от кол-центра', 'Koll-markaz topshiriqlari')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {t(
              'Входящие указания диспетчера: адрес, описание и координаты для выдвижения в вашей области.',
              'Dispetcher ko‘rsatmalari: hududingiz bo‘ylab chiqish uchun manzil, tavsif va koordinatalar.'
            )}
          </p>
        </div>
      </div>

      <div className="frost-card mt-6 grid grid-cols-3 divide-x divide-slate-200/70 rounded-2xl">
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">
            {t('Новых заданий', 'Yangi topshiriqlar')}
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold text-red-700 tabular-nums">
            {counts.sent}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">
            {t('Приняты к выезду', 'Chiqishga qabul qilindi')}
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold text-blue-700 tabular-nums">
            {counts.acknowledged}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">
            {t('Выполнено', 'Bajarildi')}
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {counts.completed}
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-1.5">
        {(['all', 'sent', 'acknowledged', 'completed'] as const).map((st) => {
          const active = statusFilter === st;
          return (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {st === 'all' ? t('Все задания', 'Barcha topshiriqlar') : dispatchStatusLabel(st)}
            </button>
          );
        })}
      </div>

      <div className="mt-4 space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center text-sm text-slate-500">
            {t(
              `Для области ${regionName(profile.regionId)} нет заданий по выбранному фильтру.`,
              `${regionName(profile.regionId)} hududi uchun tanlangan filtr bo‘yicha topshiriqlar yo‘q.`
            )}
          </div>
        ) : (
          filtered.map((order) => (
            <article
              key={order.id}
              className="frost-card rounded-2xl p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1 font-mono text-slate-700 tabular-nums">
                      <Radio className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                      {order.incidentId}
                    </span>
                    <span>·</span>
                    <span className={PRIORITY_CLASS[order.priority]}>
                      {severityLabel(order.priority)} {t('приоритет', 'ustuvorlik')}
                    </span>
                    <span>·</span>
                    <span>
                      {t('Экипажу:', 'Ekipajga:')} {order.targetCallsign}
                    </span>
                    <span>·</span>
                    <span>{formatRelativeTime(order.createdAt)}</span>
                  </div>

                  <h2 className="mt-1.5 text-base font-semibold text-slate-900">
                    {order.address}
                  </h2>

                  <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
                    {order.message}
                  </p>

                  <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                    <span>
                      {t('Отправитель:', 'Yuboruvchi:')} {order.createdByName}
                    </span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">
                      {formatCoord(order.location)}
                    </span>
                    <span>·</span>
                    <span className="font-medium text-slate-700">
                      {dispatchStatusLabel(order.status)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onFocusOrderOnMap(order)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    <MapPin className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                    {t('Показать на карте', 'Xaritada ko‘rsatish')}
                  </button>

                  {order.status === 'sent' && (
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() => void handleStatus(order.id, 'acknowledged')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                    >
                      <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('Принял выезд', 'Chiqishni qabul qildim')}
                    </button>
                  )}

                  {order.status === 'acknowledged' && (
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() => void handleStatus(order.id, 'completed')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('Выполнено', 'Bajarildi')}
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))
        )}
      </div>
    </main>
  );
}
