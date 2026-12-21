import { useEffect, useMemo, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  Crosshair,
  Database,
  Footprints,
  Image as ImageIcon,
  LogIn,
  LogOut,
  Navigation,
  Radio,
  Send,
  Shield,
  X,
} from 'lucide-react';
import type {
  Incident,
  IncidentCategory,
  IncidentStatus,
  LatLngPoint,
  MapBounds,
  PatrolStatus,
  PatrolUnit,
  RiskZone,
  SeverityLevel,
  UserRole,
} from '../types/safety.ts';
import {
  CATEGORY_LABELS,
  computeRiskZones,
  findNearestAvailablePatrol,
  formatCoord,
  PATROL_STATUS_LABELS,
  UZBEKISTAN_REGIONS,
} from '../utils/safetyLogic.ts';
import type { ConnectionState } from '../hooks/useSafetySocket.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';
import {
  DispatchRoutePolyline,
  HeatmapLayerOverlay,
  MapViewportController,
  MapZoomControls,
  RiskZoneCircle,
} from './MapOverlays.tsx';
import { ConfirmButton, DataTag, IncidentStatusBadge, PatrolStatusBadge, useSecondsSince } from './ui.tsx';

interface SafetyMapViewProps {
  incidents: Incident[];
  patrols: PatrolUnit[];
  riskZones: RiskZone[];
  alerts: Array<{
    id: string;
    regionId: string;
    severity: SeverityLevel;
    title: string;
    message: string;
    createdAt: string;
  }>;
  connectionState: ConnectionState;
  connectedClients: number;
  selectedRegionId: string;
  onRegionChange: (regionId: string) => void;
  selectedIncidentId: string | null;
  onSelectIncident: (id: string | null) => void;
  selectedPatrolId: string | null;
  onSelectPatrol: (id: string | null) => void;
  pickMode: boolean;
  onCancelPickMode: () => void;
  onMapPointPicked: (point: LatLngPoint) => void;
  onDispatchNearest: (incidentId: string) => Promise<void>;
  onUpdateIncidentStatus: (id: string, status: IncidentStatus) => Promise<void>;
  onUpdatePatrolStatus: (id: string, status: PatrolStatus) => Promise<void>;
  onOpenReportAt: (point: LatLngPoint) => void;
  focusTriggerKey: string;
  mapsApiKey: string;
  mapsQuotaExceeded: boolean;
  userRole: UserRole;
  mapBounds: MapBounds;
  minZoom: number;
  regionLocked?: boolean;
  onSendDispatch?: (incident: Incident) => void;
  user: { email: string | null; displayName: string | null } | null;
  isAdmin: boolean;
  canSeedDemoData: boolean;
  seeding: boolean;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSeedDemoData: () => Promise<void>;
}

const SEVERITY_COLORS: Record<SeverityLevel, { bg: string; border: string; text: string }> = {
  high: { bg: '#DC2626', border: '#991B1B', text: 'text-red-700' },
  medium: { bg: '#D97706', border: '#92400E', text: 'text-amber-700' },
  low: { bg: '#2563EB', border: '#1E40AF', text: 'text-blue-700' },
};

const PATROL_COLORS: Record<PatrolStatus, string> = {
  available: '#0F7659',
  en_route: '#1A4FD6',
  on_scene: '#D97706',
  reserve: '#64748B',
};

export function SafetyMapView({
  incidents,
  patrols,
  riskZones,
  alerts,
  connectionState,
  connectedClients,
  selectedRegionId,
  onRegionChange,
  selectedIncidentId,
  onSelectIncident,
  selectedPatrolId,
  onSelectPatrol,
  pickMode,
  onCancelPickMode,
  onMapPointPicked,
  onDispatchNearest,
  onUpdateIncidentStatus,
  onUpdatePatrolStatus,
  onOpenReportAt,
  focusTriggerKey,
  mapsApiKey,
  mapsQuotaExceeded,
  userRole,
  mapBounds,
  minZoom,
  regionLocked = false,
  onSendDispatch,
  user,
  isAdmin,
  canSeedDemoData,
  seeding,
  onSignIn,
  onSignOut,
  onSeedDemoData,
}: SafetyMapViewProps) {
  const {
    lang,
    t,
    regionName,
    categoryLabel,
    severityLabel,
    incidentStatusLabel,
    patrolStatusLabel,
    patrolTypeLabel,
    formatRelativeTime,
  } = useLanguage();

  const [showIncidents, setShowIncidents] = useState(true);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [showRiskZones, setShowRiskZones] = useState(true);
  const [showPatrols, setShowPatrols] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<'all' | IncidentCategory>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | SeverityLevel>('all');
  const [selectedZone, setSelectedZone] = useState<RiskZone | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);
  const [initialMapLang] = useState<'ru' | 'uz'>(() => (lang === 'uz' ? 'uz' : 'ru'));

  const [lastUpdateAt, setLastUpdateAt] = useState(() => Date.now());
  useEffect(() => {
    setLastUpdateAt(Date.now());
  }, [incidents, patrols]);
  const secondsSinceUpdate = useSecondsSince(lastUpdateAt);

  const activeRegion =
    UZBEKISTAN_REGIONS.find((r) => r.id === selectedRegionId) ??
    UZBEKISTAN_REGIONS[1];

  const visibleIncidents = useMemo(
    () =>
      incidents.filter((item) => {
        if (item.status === 'resolved' || item.status === 'dismissed') return false;
        if (selectedRegionId !== 'all' && item.regionId !== selectedRegionId) return false;
        if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
        if (severityFilter !== 'all' && item.severity !== severityFilter) return false;
        return true;
      }),
    [incidents, selectedRegionId, categoryFilter, severityFilter]
  );

  const visiblePatrols = useMemo(
    () =>
      patrols.filter((p) =>
        selectedRegionId === 'all' ? true : p.regionId === selectedRegionId
      ),
    [patrols, selectedRegionId]
  );

  const visibleZones = useMemo(() => {
    const source =
      categoryFilter === 'all' && severityFilter === 'all'
        ? riskZones
        : computeRiskZones(visibleIncidents);
    return source.filter((z) =>
      selectedRegionId === 'all' ? true : z.regionId === selectedRegionId
    );
  }, [riskZones, visibleIncidents, selectedRegionId, categoryFilter, severityFilter]);

  const selectedIncident = useMemo(
    () => incidents.find((i) => i.id === selectedIncidentId) ?? null,
    [incidents, selectedIncidentId]
  );

  const selectedPatrol = useMemo(
    () => patrols.find((p) => p.id === selectedPatrolId) ?? null,
    [patrols, selectedPatrolId]
  );

  const nearestMatch = useMemo(() => {
    if (!selectedIncident || selectedIncident.assignedPatrolId) return null;
    return findNearestAvailablePatrol(
      selectedIncident.location,
      patrols,
      selectedIncident.regionId
    );
  }, [selectedIncident, patrols]);

  const activeCount = useMemo(
    () =>
      incidents.filter(
        (i) =>
          (i.status === 'new' || i.status === 'in_progress') &&
          (selectedRegionId === 'all' ? true : i.regionId === selectedRegionId)
      ).length,
    [incidents, selectedRegionId]
  );
  const highRiskCount = useMemo(
    () => visibleZones.filter((z) => z.riskLevel === 'high').length,
    [visibleZones]
  );
  const availablePatrolsCount = useMemo(
    () => visiblePatrols.filter((p) => p.status === 'available').length,
    [visiblePatrols]
  );

  const assignedRoutes = useMemo(() => {
    const routes: Array<{ id: string; from: LatLngPoint; to: LatLngPoint; highlighted: boolean }> = [];
    for (const patrol of visiblePatrols) {
      if (patrol.assignedIncidentId && (patrol.status === 'en_route' || patrol.status === 'on_scene')) {
        const inc = incidents.find((i) => i.id === patrol.assignedIncidentId);
        if (inc) {
          routes.push({
            id: `${patrol.id}-${inc.id}`,
            from: patrol.location,
            to: inc.location,
            highlighted:
              inc.id === selectedIncidentId || patrol.id === selectedPatrolId,
          });
        }
      }
    }
    return routes;
  }, [visiblePatrols, incidents, selectedIncidentId, selectedPatrolId]);

  const viewportCenter = selectedIncident
    ? selectedIncident.location
    : selectedPatrol
      ? selectedPatrol.location
      : activeRegion.center;

  const viewportZoom = selectedIncident || selectedPatrol ? 14 : activeRegion.zoom;
  const viewportKey = `${focusTriggerKey}-${selectedRegionId}-${selectedIncidentId ?? ''}-${selectedPatrolId ?? ''}`;

  const connectionLabel =
    connectionState === 'connected'
      ? `${t('Онлайн', 'Onlayn')} · ${Math.max(1, connectedClients)} ${t('сес.', 'ses.')}`
      : connectionState === 'reconnecting'
        ? t('Переподключение...', 'Qayta ulanmoqda...')
        : connectionState === 'offline'
          ? t('Нет связи WS', 'WS aloqa yo‘q')
          : t('Подключение...', 'Ulanmoqda...');

  const severityRank: Record<SeverityLevel, number> = { high: 0, medium: 1, low: 2 };
  const queue = [...visibleIncidents].sort(
    (x, y) =>
      severityRank[x.severity] - severityRank[y.severity] ||
      Date.parse(y.reportedAt) - Date.parse(x.reportedAt)
  );

  const layerToggles: Array<{
    id: string;
    label: string;
    on: boolean;
    set: (v: boolean) => void;
    swatch: string;
  }> = [
    { id: 'inc', label: t('Происшествия', 'Hodisalar'), on: showIncidents, set: setShowIncidents, swatch: 'bg-red-600' },
    { id: 'pat', label: t('Экипажи', 'Ekipajlar'), on: showPatrols, set: setShowPatrols, swatch: 'bg-emerald-700' },
    { id: 'heat', label: t('Тепловая (ИИ)', 'Issiqlik (SI)'), on: showHeatmap, set: setShowHeatmap, swatch: 'bg-gradient-to-br from-amber-400 via-orange-500 to-red-600' },
    { id: 'zones', label: t('Зоны риска (ИИ)', 'Xavf zonalari (SI)'), on: showRiskZones, set: setShowRiskZones, swatch: 'border-2 border-violet-600 bg-violet-200' },
  ];

  const dispatchNearestFor = async (incidentId: string) => {
    setBusyAction(true);
    try {
      await onDispatchNearest(incidentId);
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="view-enter flex flex-col-reverse lg:h-[calc(100vh-60px)] lg:flex-row">
      {/* Left Operational Rail */}
      <aside className="frost-rail flex w-full flex-col border-t lg:w-[372px] lg:shrink-0 lg:border-t-0 lg:border-r lg:overflow-y-auto">
        <div className="px-4 pb-4 pt-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-[15px] font-semibold text-slate-900">
              {t('Оперативная карта', 'Tezkor xarita')}
            </h1>
            <span
              className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-[11.5px] font-semibold tabular-nums ${
                connectionState === 'connected'
                  ? 'bg-emerald-50 text-emerald-800'
                  : connectionState === 'offline'
                    ? 'bg-red-50 text-red-700'
                    : 'bg-amber-50 text-amber-800'
              }`}
              title={t('Состояние канала реального времени', 'Real vaqt kanali holati')}
            >
              <span
                className={`live-dot ${
                  connectionState === 'connected' ? '' : connectionState === 'offline' ? 'is-off' : 'is-warn'
                }`}
                aria-hidden="true"
              />
              {connectionLabel}
            </span>
          </div>
          <div className="mt-1 text-[11.5px] text-slate-500 tabular-nums">
            {regionName(selectedRegionId)} · {t('обновлено', 'yangilandi')}{' '}
            {secondsSinceUpdate < 5
              ? t('только что', 'hozirgina')
              : `${secondsSinceUpdate} ${t('сек назад', 'soniya oldin')}`}
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2">
            {[
              { v: activeCount, l: t('Активных', 'Faol'), c: 'text-slate-900', bar: 'bg-slate-900' },
              { v: highRiskCount, l: t('Зон риска', 'Xavf zonasi'), c: 'text-red-700', bar: 'bg-red-600' },
              { v: availablePatrolsCount, l: t('Свободно', 'Bo‘sh'), c: 'text-emerald-700', bar: 'bg-emerald-600' },
            ].map((k) => (
              <div key={k.l} className="relative overflow-hidden rounded-xl bg-white px-3 py-2.5 shadow-[var(--ds-shadow-card)]">
                <div className={`font-display text-2xl font-semibold leading-none tabular-nums ${k.c}`}>{k.v}</div>
                <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                  <span className={`h-1.5 w-1.5 rounded-full ${k.bar}`} aria-hidden="true" />
                  {k.l}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Layers — four clear toggles, no checkbox clutter */}
        <div className="border-t border-slate-200/70 px-4 py-3">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {t('Слои карты', 'Xarita qatlamlari')}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {layerToggles.map((l) => (
              <button
                key={l.id}
                type="button"
                aria-pressed={l.on}
                onClick={() => l.set(!l.on)}
                className="layer-chip"
              >
                <span className={`layer-swatch ${l.swatch}`} aria-hidden="true" />
                <span className="truncate">{l.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Filters */}
        <div className="border-t border-slate-200/70 px-4 py-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0">
              <div className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {regionLocked ? t('Область', 'Hudud') : t('Регион', 'Hudud')}
              </div>
              {regionLocked ? (
                <div className="truncate rounded-[10px] border border-slate-200/80 bg-white px-3 py-2 text-sm font-medium text-slate-900">
                  {regionName(selectedRegionId)}
                </div>
              ) : (
                <select
                  id="map-region-select"
                  aria-label={t('Регион Узбекистана', 'O‘zbekiston hududi')}
                  value={selectedRegionId}
                  onChange={(e) => {
                    onSelectIncident(null);
                    onSelectPatrol(null);
                    setSelectedZone(null);
                    onRegionChange(e.target.value);
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {UZBEKISTAN_REGIONS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {regionName(r.id)}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="min-w-0">
              <label
                htmlFor="map-category-select"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500"
              >
                {t('Тип', 'Turi')}
              </label>
              <select
                id="map-category-select"
                value={categoryFilter}
                onChange={(e) => {
                  setSelectedZone(null);
                  setCategoryFilter(e.target.value as 'all' | IncidentCategory);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="all">{t('Все категории', 'Barcha toifalar')}</option>
                {(Object.keys(CATEGORY_LABELS) as IncidentCategory[]).map((key) => (
                  <option key={key} value={key}>
                    {categoryLabel(key)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div role="group" aria-label={t('Уровень риска', 'Xavf darajasi')} className="segmented mt-2.5 flex w-full">
            {(['all', 'high', 'medium', 'low'] as const).map((level) => (
              <button
                key={level}
                type="button"
                aria-pressed={severityFilter === level}
                onClick={() => setSeverityFilter(level)}
                className="flex flex-1 items-center justify-center gap-1.5"
              >
                {level !== 'all' && (
                  <span className="h-2 w-2 rounded-full" style={{ background: SEVERITY_COLORS[level].bg }} aria-hidden="true" />
                )}
                {level === 'all' ? t('Все', 'Barchasi') : severityLabel(level)}
              </button>
            ))}
          </div>
        </div>

        {/* Active Incidents Queue — prioritised by severity, then recency */}
        <div className="flex-1 border-t border-slate-200/70 bg-slate-50/60">
          <div className="sticky top-0 z-[1] flex items-center justify-between bg-slate-50/95 px-4 py-2.5 backdrop-blur">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {t('Активные происшествия', 'Faol hodisalar')}
            </span>
            <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">
              {visibleIncidents.length}
            </span>
          </div>
          {queue.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-slate-500">
              {t(
                'В выбранном регионе и фильтре нет активных происшествий.',
                'Tanlangan hudud va filtrda faol hodisalar yo‘q.'
              )}
            </div>
          ) : (
            <ul className="stagger space-y-2 px-3 pb-3">
              {queue.map((item) => {
                const isSelected = item.id === selectedIncidentId;
                const assigned = item.assignedPatrolId
                  ? patrols.find((p) => p.id === item.assignedPatrolId)?.callsign ?? item.assignedPatrolId
                  : null;
                return (
                  <li
                    key={item.id}
                    className={`sev-edge overflow-hidden rounded-xl bg-white transition-shadow ${
                      isSelected
                        ? 'shadow-[0_0_0_2px_#1A4FD6,0_8px_20px_-12px_rgba(26,79,214,0.6)]'
                        : 'shadow-[var(--ds-shadow-card)] hover:shadow-[var(--ds-shadow-raised)]'
                    }`}
                    style={{ ['--sev' as string]: SEVERITY_COLORS[item.severity].bg }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectPatrol(null);
                        setSelectedZone(null);
                        onSelectIncident(item.id);
                      }}
                      aria-pressed={isSelected}
                      className="block w-full px-3.5 pb-2 pt-2.5 text-left cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="flex items-center gap-1.5">
                          <span className={`font-semibold ${SEVERITY_COLORS[item.severity].text}`}>
                            {severityLabel(item.severity)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{formatRelativeTime(item.reportedAt)}</span>
                          {item.isDemoPreview && <DataTag kind="demo">{t('Демо', 'Demo')}</DataTag>}
                        </span>
                        <IncidentStatusBadge status={item.status} label={incidentStatusLabel(item.status)} />
                      </div>
                      <div className="mt-1 text-[13.5px] font-semibold leading-snug text-slate-900 line-clamp-2">
                        {item.title}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 line-clamp-1">{item.address}</div>
                    </button>
                    <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-3.5 py-1.5 text-[11.5px]">
                      <span className="font-mono text-slate-400 tabular-nums">{item.id}</span>
                      {assigned ? (
                        <span className="inline-flex items-center gap-1 font-medium text-blue-700">
                          <Navigation className="h-3 w-3" aria-hidden="true" />
                          {assigned}
                          {item.estimatedEtaMinutes ? ` · ~${item.estimatedEtaMinutes} ${t('мин', 'daq')}` : ''}
                        </span>
                      ) : userRole !== 'citizen' ? (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void dispatchNearestFor(item.id)}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50 cursor-pointer"
                        >
                          <Navigation className="h-3 w-3" aria-hidden="true" />
                          {t('Назначить ближайший', 'Eng yaqinini yuborish')}
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Citizen Safety Warnings */}
        {alerts.length > 0 && (
          <div className="border-t border-slate-200/70 bg-sky-50/45 px-4 py-3">
            <div className="mb-2 text-xs font-medium text-slate-700">
              {t('Предупреждения для граждан', 'Fuqarolar uchun ogohlantirishlar')}
            </div>
            <div className="space-y-2.5">
              {alerts.slice(0, 2).map((alert) => (
                <div key={alert.id} className="text-xs leading-relaxed">
                  <div className="font-medium text-slate-900">{alert.title}</div>
                  <div className="text-slate-600">{alert.message}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Operator Auth & Database Controls */}
        <div className="border-t border-slate-200/70 bg-white/70 px-4 py-3 space-y-2">
          {!user ? (
            <button
              type="button"
              onClick={() => void onSignIn()}
              className="btn-tactile flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <LogIn className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
              {t('Войти как оператор (Google)', 'Operator sifatida kirish (Google)')}
            </button>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] text-slate-500">
                  {isAdmin ? t('Оператор', 'Operator') : t('Пользователь', 'Foydalanuvchi')}
                </div>
                <div className="truncate text-xs font-medium text-slate-900">
                  {user.email ?? user.displayName ?? t('Аккаунт Google', 'Google hisobi')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="btn-tactile inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                {t('Выйти', 'Chiqish')}
              </button>
            </div>
          )}

          {isAdmin && canSeedDemoData && (
            <button
              type="button"
              disabled={seeding}
              onClick={() => void onSeedDemoData()}
              className="btn-tactile flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              {seeding
                ? t('Сохранение...', 'Saqlanmoqda...')
                : t('Загрузить демо-данные в БД', 'Bazaga demo ma’lumotlarni yuklash')}
            </button>
          )}
        </div>

        <div className="border-t border-slate-200/70 px-4 py-2.5 text-[11px] text-slate-500 sm:hidden">
          {t(
            'Аналитический MVP · При экстренной угрозе звоните 102 или 112',
            'Tahliliy MVP · Favqulodda xavfda 102 yoki 112 raqamiga qo‘ng‘iroq qiling'
          )}
        </div>
      </aside>

      {/* Main Map Surface */}
      <div className="relative h-[54vh] min-h-[340px] w-full flex-none bg-slate-200 lg:h-auto lg:min-h-0 lg:flex-1">
        {pickMode && (
          <div className="frost-card view-enter absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-3 rounded-xl px-4 py-2 text-sm text-slate-900">
            <Crosshair className="h-4 w-4 text-blue-700 shrink-0" />
            <span className="whitespace-nowrap">
              {t('Нажмите на карту, чтобы указать точку происшествия', 'Hodisa nuqtasini belgilash uchun xaritaga bosing')}
            </span>
            <button
              type="button"
              onClick={onCancelPickMode}
              className="btn-tactile rounded px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              {t('Отмена', 'Bekor qilish')}
            </button>
          </div>
        )}

        {mapsApiKey && !mapsQuotaExceeded ? (
          <APIProvider apiKey={mapsApiKey} libraries={['marker']} language={initialMapLang} region="UZ">
            <div className="h-full w-full" data-testid="safemap-canvas">
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={activeRegion.center}
                defaultZoom={activeRegion.zoom}
                minZoom={minZoom}
                restriction={{ latLngBounds: mapBounds, strictBounds: true }}
                gestureHandling="greedy"
                streetViewControl={false}
                mapTypeControl={false}
                fullscreenControl={false}
                zoomControl={false}
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                onClick={(event) => {
                  const latLng = event.detail.latLng;
                  if (!latLng) return;
                  if (pickMode) {
                    onMapPointPicked({ lat: latLng.lat, lng: latLng.lng });
                  } else {
                    onSelectIncident(null);
                    onSelectPatrol(null);
                    setSelectedZone(null);
                  }
                }}
                style={{ width: '100%', height: '100%', cursor: pickMode ? 'crosshair' : 'grab' }}
              >
                <MapViewportController
                  center={viewportCenter}
                  zoom={viewportZoom}
                  triggerKey={viewportKey}
                />

                <MapZoomControls
                  onResetUzbekistan={() => {
                    onSelectIncident(null);
                    onSelectPatrol(null);
                    setSelectedZone(null);
                    onRegionChange(regionLocked ? selectedRegionId : 'all');
                  }}
                  resetLabel={regionLocked ? t('Обл.', 'Vil.') : 'UZ'}
                  resetTitle={
                    regionLocked
                      ? `${t('Центр области', 'Hudud markazi')} (${regionName(selectedRegionId)})`
                      : t('Показать весь Узбекистан', 'Butun O‘zbekistonni ko‘rsatish')
                  }
                  controlsGroupLabel={t('Управление масштабом карты', 'Xarita masshtabini boshqarish')}
                  zoomInLabel={t('Приблизить карту', 'Xaritani yaqinlashtirish')}
                  zoomOutLabel={t('Отдалить карту', 'Xaritani uzoqlashtirish')}
                  minZoom={minZoom}
                />

                {showHeatmap && <HeatmapLayerOverlay incidents={visibleIncidents} />}

                {showRiskZones &&
                  visibleZones.map((zone) => (
                    <RiskZoneCircle
                      key={zone.id}
                      zone={zone}
                      onSelect={(z) => {
                        onSelectIncident(null);
                        onSelectPatrol(null);
                        setSelectedZone(z);
                      }}
                    />
                  ))}

                {showPatrols &&
                  assignedRoutes.map((route) => (
                    <DispatchRoutePolyline
                      key={route.id}
                      from={route.from}
                      to={route.to}
                      highlighted={route.highlighted}
                    />
                  ))}

                {showIncidents &&
                  visibleIncidents.map((incident) => {
                    const colors = SEVERITY_COLORS[incident.severity];
                    const selected = incident.id === selectedIncidentId;
                    return (
                      <AdvancedMarker
                        key={incident.id}
                        position={incident.location}
                        title={incident.title}
                        zIndex={selected ? 40 : incident.severity === 'high' ? 30 : 20}
                        onClick={() => {
                          onSelectPatrol(null);
                          setSelectedZone(null);
                          onSelectIncident(incident.id);
                        }}
                      >
                        <div
                          className={`flex h-8 w-8 items-center justify-center rounded-full border-2 text-white shadow-md transition-transform ${
                            selected ? 'scale-125' : 'hover:scale-110'
                          }`}
                          style={{
                            backgroundColor: colors.bg,
                            borderColor: selected ? '#0F172A' : '#FFFFFF',
                          }}
                        >
                          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                        </div>
                      </AdvancedMarker>
                    );
                  })}

                {showPatrols &&
                  visiblePatrols.map((patrol) => {
                    const bg = PATROL_COLORS[patrol.status];
                    const selected = patrol.id === selectedPatrolId;
                    return (
                      <AdvancedMarker
                        key={patrol.id}
                        position={patrol.location}
                        title={`${patrol.callsign} (${patrolStatusLabel(patrol.status)})`}
                        zIndex={selected ? 38 : 15}
                        onClick={() => {
                          onSelectIncident(null);
                          setSelectedZone(null);
                          onSelectPatrol(patrol.id);
                        }}
                      >
                        <div
                          className={`flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold text-white shadow-md transition-transform ${
                            selected ? 'scale-110' : 'hover:scale-105'
                          }`}
                          style={{
                            backgroundColor: bg,
                            borderColor: selected ? '#0F172A' : '#FFFFFF',
                          }}
                        >
                          {patrol.type === 'foot' ? (
                            <Footprints className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : patrol.type === 'traffic' ? (
                            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Car className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span className="whitespace-nowrap">{patrol.callsign}</span>
                        </div>
                      </AdvancedMarker>
                    );
                  })}
              </GoogleMap>
            </div>
          </APIProvider>
        ) : (
          <div className="frost-canvas flex h-full w-full flex-col items-center justify-center px-6 text-center">
            <Shield className="h-10 w-10 text-slate-400" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-slate-900">
              {mapsQuotaExceeded
                ? t('Лимит запросов карты временно исчерпан', 'Xarita so‘rovlari limiti vaqtincha tugadi')
                : t('Интерактивная карта недоступна', 'Interaktiv xarita mavjud emas')}
            </h2>
            <p className="mt-1 max-w-md text-sm text-slate-600">
              {t(
                'Список инцидентов, координация патрулей, отчёты граждан и ИИ-аналитика продолжают работать в полном объёме.',
                'Hodisalar ro‘yxati, patrullar muvofiqlashtiruvi, murojaatlar va SI tahlili to‘liq ishlashda davom etmoqda.'
              )}
            </p>
            <button
              type="button"
              onClick={() => onOpenReportAt(activeRegion.center)}
              className="btn-tactile btn-primary-frost mt-4 rounded-lg px-4 py-2 text-sm font-medium cursor-pointer"
            >
              {t('Сообщить о происшествии', 'Hodisa haqida xabar berish')}
            </button>
          </div>
        )}

        {/* Selected Incident Inspector Drawer */}
        {selectedIncident && (
          <div
            key={selectedIncident.id}
            className="sheet-enter ui-floating absolute bottom-3 left-3 right-3 z-20 max-h-[calc(100%-24px)] max-w-md overflow-y-auto p-4 pt-0 sm:left-auto sm:right-4 sm:top-4 sm:bottom-auto sm:w-[360px]"
          >
            <div
              className="-mx-4 mb-3 h-1.5"
              style={{ background: SEVERITY_COLORS[selectedIncident.severity].bg }}
              aria-hidden="true"
            />
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${SEVERITY_COLORS[selectedIncident.severity].text}`}
                    style={{ backgroundColor: `${SEVERITY_COLORS[selectedIncident.severity].bg}14` }}
                  >
                    {severityLabel(selectedIncident.severity)} {t('риск', 'xavf')}
                  </span>
                  <IncidentStatusBadge
                    status={selectedIncident.status}
                    label={incidentStatusLabel(selectedIncident.status)}
                  />
                  <span className="font-mono tabular-nums text-slate-400">{selectedIncident.id}</span>
                </div>
                <h2 className="mt-1.5 text-[15px] font-semibold leading-snug text-slate-900">
                  {selectedIncident.title}
                </h2>
                <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                  {formatRelativeTime(selectedIncident.reportedAt)} · {regionName(selectedIncident.regionId)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectIncident(null)}
                aria-label={t('Закрыть карточку инцидента', 'Hodisa oynasini yopish')}
                className="btn-tactile rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2.5 text-[13px] leading-relaxed text-slate-700">
              {selectedIncident.description}
            </p>

            {selectedIncident.photoUrl && (
              <div className="mt-2.5">
                {failedPhotoUrl === selectedIncident.photoUrl ? (
                  <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
                    <ImageIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t('Фотография недоступна для загрузки', 'Suratni yuklab bo‘lmadi')}</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPhotoPreviewUrl(selectedIncident.photoUrl ?? null)}
                    aria-label={t('Открыть фотографию инцидента в полном размере', 'Hodisa suratini to‘liq ochish')}
                    className="group relative block w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100 cursor-pointer"
                  >
                    <img
                      src={selectedIncident.photoUrl}
                      alt={selectedIncident.title}
                      referrerPolicy="no-referrer"
                      onError={() => setFailedPhotoUrl(selectedIncident.photoUrl ?? null)}
                      className="h-32 w-full object-cover transition-transform group-hover:scale-[1.02]"
                    />
                  </button>
                )}
              </div>
            )}

            <dl className="mt-3 grid grid-cols-2 gap-2 border-y border-slate-100 py-2.5 text-xs">
              <div>
                <dt className="text-slate-500">{t('Категория', 'Toifa')}</dt>
                <dd className="font-medium text-slate-900">
                  {categoryLabel(selectedIncident.category)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">{t('Координаты', 'Koordinatalar')}</dt>
                <dd className="font-mono text-slate-900 tabular-nums">
                  {formatCoord(selectedIncident.location)}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500">{t('Адрес', 'Manzil')}</dt>
                <dd className="font-medium text-slate-900">{selectedIncident.address}</dd>
              </div>
            </dl>

            <div className="mt-3 space-y-2">
              {selectedIncident.assignedPatrolId ? (
                <div className="flex items-center gap-2 rounded-xl bg-blue-50 px-3 py-2.5 text-[13px] text-blue-900">
                  <Navigation className="h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
                  {t('Назначен экипаж', 'Biriktirilgan ekipaj')}{' '}
                  <span className="font-semibold">
                    {patrols.find((p) => p.id === selectedIncident.assignedPatrolId)?.callsign ??
                      selectedIncident.assignedPatrolId}
                  </span>
                  {selectedIncident.estimatedEtaMinutes
                    ? ` · ~${selectedIncident.estimatedEtaMinutes} ${t('мин', 'daq')}`
                    : ''}
                </div>
              ) : nearestMatch ? (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void dispatchNearestFor(selectedIncident.id)}
                  className="btn-tactile btn-primary-frost flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left disabled:opacity-60 cursor-pointer"
                >
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15">
                    <Navigation className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold">
                      {busyAction
                        ? t('Назначаем…', 'Yuborilmoqda…')
                        : `${t('Направить ближайший', 'Eng yaqinini yuborish')}: ${nearestMatch.patrol.callsign}`}
                    </span>
                    <span className="block text-[11.5px] text-white/80 tabular-nums">
                      ~{nearestMatch.etaMinutes} {t('мин', 'daq')} · {nearestMatch.distanceKm} {t('км', 'km')}
                    </span>
                  </span>
                </button>
              ) : (
                <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  {t(
                    'Нет свободных патрулей для автоматического назначения.',
                    'Avtomatik biriktirish uchun bo‘sh patrul yo‘q.'
                  )}
                </div>
              )}

              {userRole === 'call_center' && onSendDispatch && (
                <button
                  type="button"
                  onClick={() => onSendDispatch(selectedIncident)}
                  className="btn-tactile flex w-full items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-800 hover:bg-blue-100 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('Отправить задание офицеру', 'Ofitserga topshiriq yuborish')}
                </button>
              )}

              <div className="flex gap-2">
                <ConfirmButton
                  disabled={busyAction}
                  onConfirm={async () => {
                    setBusyAction(true);
                    try {
                      await onUpdateIncidentStatus(selectedIncident.id, 'resolved');
                      onSelectIncident(null);
                    } finally {
                      setBusyAction(false);
                    }
                  }}
                  confirmLabel={t('Нажмите ещё раз, чтобы закрыть', 'Yopish uchun yana bosing')}
                  className="btn-tactile flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                  armedClassName="!border-emerald-300 !bg-emerald-50 !text-emerald-800"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  {t('Отметить решённым', 'Hal etilgan deb belgilash')}
                </ConfirmButton>
              </div>
            </div>
          </div>
        )}

        {/* Selected Patrol Inspector */}
        {selectedPatrol && !selectedIncident && (
          <div key={selectedPatrol.id} className="sheet-enter ui-floating absolute bottom-3 left-3 right-3 z-20 max-w-md p-4 sm:left-auto sm:right-4 sm:top-4 sm:bottom-auto sm:w-[320px]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs text-slate-500">
                  {patrolTypeLabel(selectedPatrol.type)} · {regionName(selectedPatrol.regionId)}
                </div>
                <h2 className="mt-0.5 text-sm font-semibold text-slate-900">
                  {t('Экипаж', 'Ekipaj')} {selectedPatrol.callsign}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onSelectPatrol(null)}
                aria-label={t('Закрыть карточку патруля', 'Patrul oynasini yopish')}
                className="btn-tactile rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <PatrolStatusBadge status={selectedPatrol.status} label={patrolStatusLabel(selectedPatrol.status)} />
              <span>
                {selectedPatrol.district} · {t('Сотрудников:', 'Xodimlar:')} {selectedPatrol.officersCount}
              </span>
            </div>
            <div className="mt-3">
              <label
                htmlFor="inspector-patrol-status"
                className="mb-1 block text-xs font-medium text-slate-600"
              >
                {t('Статус экипажа', 'Ekipaj holati')}
              </label>
              <select
                id="inspector-patrol-status"
                value={selectedPatrol.status}
                onChange={(e) =>
                  void onUpdatePatrolStatus(
                    selectedPatrol.id,
                    e.target.value as PatrolStatus
                  )
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {(Object.keys(PATROL_STATUS_LABELS) as PatrolStatus[]).map((status) => (
                  <option key={status} value={status}>
                    {patrolStatusLabel(status)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Selected Risk Zone Card */}
        {selectedZone && !selectedIncident && !selectedPatrol && (
          <div className="sheet-enter ui-floating absolute bottom-3 left-3 right-3 z-20 max-w-md p-4 sm:left-auto sm:right-4 sm:top-4 sm:bottom-auto sm:w-[300px]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <DataTag kind="forecast">{t('Прогноз ИИ', 'SI prognozi')}</DataTag>
                  {t('Кластер риска', 'Xavf klasteri')} · {severityLabel(selectedZone.riskLevel)}
                </div>
                <h2 className="mt-0.5 text-sm font-semibold text-slate-900">
                  {selectedZone.label}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedZone(null)}
                aria-label={t('Закрыть зону риска', 'Xavf zonasini yopish')}
                className="btn-tactile rounded-md p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-slate-500">{t('Активных событий', 'Faol hodisalar')}</span>
                <div className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                  {selectedZone.incidentCount}
                </div>
              </div>
              <div>
                <span className="text-slate-500">{t('Индекс нагрузки', 'Yuklama indeksi')}</span>
                <div className="font-mono text-base font-semibold text-red-700 tabular-nums">
                  {selectedZone.riskScore} / 100
                </div>
              </div>
            </div>
            <div className="mt-2 text-xs text-slate-600">
              {t('Основная категория:', 'Asosiy toifa:')} {categoryLabel(selectedZone.dominantCategory)}
            </div>
          </div>
        )}

        {/* Quiet Legal/Emergency Disclaimer */}
        {mapsApiKey && !mapsQuotaExceeded && (showPatrols || showIncidents) && (
          <div className="map-legend ui-floating pointer-events-none absolute left-3 top-3 z-10 hidden px-3 py-2.5 sm:block">
            {showIncidents && (
              <div className="flex items-center gap-3">
                {(['high', 'medium', 'low'] as const).map((lvl) => (
                  <span key={lvl} className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full ring-2 ring-white" style={{ background: SEVERITY_COLORS[lvl].bg }} />
                    {severityLabel(lvl)}
                  </span>
                ))}
              </div>
            )}
            {showPatrols && (
              <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${showIncidents ? 'mt-1.5 border-t border-slate-100 pt-1.5' : ''}`}>
                {(Object.keys(PATROL_COLORS) as PatrolStatus[]).map((st) => (
                  <span key={st} className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: PATROL_COLORS[st] }} />
                    {patrolStatusLabel(st)}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="pointer-events-none absolute bottom-2 left-3 z-10 hidden rounded-lg bg-white/90 px-2.5 py-1 text-[11px] text-slate-600 shadow-sm backdrop-blur-sm sm:block">
          {t(
            'Аналитический MVP · При экстренной угрозе звоните 102 или 112',
            'Tahliliy MVP · Favqulodda xavfda 102 yoki 112 raqamiga qo‘ng‘iroq qiling'
          )}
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
    </div>
  );
}
