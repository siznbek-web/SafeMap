import { useMemo, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Car,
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

  return (
    <div className="view-enter flex flex-col-reverse lg:h-[calc(100vh-60px)] lg:flex-row">
      {/* Left Operational Rail */}
      <aside className="frost-rail flex w-full flex-col border-t lg:w-[348px] lg:shrink-0 lg:border-t-0 lg:border-r lg:overflow-y-auto">
        <div className="border-b border-slate-200/70 px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-sm font-semibold text-slate-900">
              {t('Оперативная карта', 'Tezkor xarita')}
            </h1>
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 tabular-nums">
              <Radio
                className={`h-3.5 w-3.5 ${
                  connectionState === 'connected'
                    ? 'text-emerald-600'
                    : 'text-amber-600'
                }`}
                aria-hidden="true"
              />
              {connectionLabel}
            </span>
          </div>

          <div className="frost-panel-soft mt-3 grid grid-cols-3 divide-x divide-slate-200/70 rounded-xl">
            <div className="px-2.5 py-2">
              <div className="font-mono text-lg font-semibold leading-tight text-slate-900 tabular-nums">
                {activeCount}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">{t('Активных', 'Faol')}</div>
            </div>
            <div className="px-2.5 py-2">
              <div className="font-mono text-lg font-semibold leading-tight text-red-700 tabular-nums">
                {highRiskCount}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">{t('Зон риска', 'Xavf zonasi')}</div>
            </div>
            <div className="px-2.5 py-2">
              <div className="font-mono text-lg font-semibold leading-tight text-emerald-700 tabular-nums">
                {availablePatrolsCount}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">{t('Свободно', 'Bo‘sh')}</div>
            </div>
          </div>
        </div>

        {/* Region Filter */}
        <div className="border-b border-slate-200/70 px-4 py-3">
          <div className="mb-1.5 block text-xs font-medium text-slate-600">
            {regionLocked
              ? t('Закреплённая область службы', 'Biriktirilgan xizmat hududi')
              : t('Регион Узбекистана', 'O‘zbekiston hududi')}
          </div>
          {regionLocked ? (
            <div className="rounded-lg border border-slate-200/80 bg-white/80 px-3 py-2 text-sm font-medium text-slate-900">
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
              className="w-full rounded-lg border border-slate-200 bg-white/90 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {UZBEKISTAN_REGIONS.map((r) => (
                <option key={r.id} value={r.id}>
                  {regionName(r.id)}
                </option>
              ))}
            </select>
          )}

          <label
            htmlFor="map-category-select"
            className="mb-1.5 mt-3 block text-xs font-medium text-slate-600"
          >
            {t('Тип происшествия', 'Hodisa turi')}
          </label>
          <select
            id="map-category-select"
            value={categoryFilter}
            onChange={(e) => {
              setSelectedZone(null);
              setCategoryFilter(e.target.value as 'all' | IncidentCategory);
            }}
            className="w-full rounded-lg border border-slate-200 bg-white/90 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">{t('Все категории', 'Barcha toifalar')}</option>
            {(Object.keys(CATEGORY_LABELS) as IncidentCategory[]).map((key) => (
              <option key={key} value={key}>
                {categoryLabel(key)}
              </option>
            ))}
          </select>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {(['all', 'high', 'medium', 'low'] as const).map((level) => {
              const active = severityFilter === level;
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => setSeverityFilter(level)}
                  className={`btn-tactile rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'bg-white/80 text-slate-600 hover:bg-white'
                  }`}
                >
                  {level === 'all' ? t('Все', 'Barchasi') : severityLabel(level)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Layer Controls */}
        <div className="border-b border-slate-200/70 px-4 py-3">
          <div className="mb-2 text-xs font-medium text-slate-600">{t('Слои карты', 'Xarita qatlamlari')}</div>
          <div className="flex flex-col gap-1.5 text-sm">
            <label className="flex items-center justify-between gap-2 text-slate-800 cursor-pointer">
              <span className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-red-600" aria-hidden="true" />
                {t('Инциденты', 'Hodisalar')}
              </span>
              <input
                type="checkbox"
                checked={showIncidents}
                onChange={(e) => setShowIncidents(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-slate-800 cursor-pointer">
              <span className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full bg-gradient-to-br from-amber-400 via-orange-500 to-red-600"
                  aria-hidden="true"
                />
                {t('Тепловая карта (ИИ)', 'Issiqlik xaritasi (SI)')}
              </span>
              <input
                type="checkbox"
                checked={showHeatmap}
                onChange={(e) => setShowHeatmap(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-slate-800 cursor-pointer">
              <span className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full border border-red-600 bg-red-600/20"
                  aria-hidden="true"
                />
                {t('Зоны риска (ИИ)', 'Xavf zonalari (SI)')}
              </span>
              <input
                type="checkbox"
                checked={showRiskZones}
                onChange={(e) => setShowRiskZones(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-slate-800 cursor-pointer">
              <span className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-700" aria-hidden="true" />
                {t('Патрульные экипажи', 'Patrul ekipajlari')}
              </span>
              <input
                type="checkbox"
                checked={showPatrols}
                onChange={(e) => setShowPatrols(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
            </label>
          </div>
        </div>

        {/* Active Incidents Queue */}
        <div className="flex-1 divide-y divide-slate-100/80">
          <div className="px-4 py-2.5 text-xs font-medium text-slate-500">
            {t('Активные события', 'Faol hodisalar')} · {visibleIncidents.length}
          </div>
          {visibleIncidents.length === 0 ? (
            <div className="px-4 py-6 text-center text-sm text-slate-500">
              {t(
                'В выбранном регионе и фильтре нет активных происшествий.',
                'Tanlangan hudud va filtrda faol hodisalar yo‘q.'
              )}
            </div>
          ) : (
            visibleIncidents.map((item) => {
              const isSelected = item.id === selectedIncidentId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectPatrol(null);
                    setSelectedZone(null);
                    onSelectIncident(item.id);
                  }}
                  className={`btn-tactile block w-full px-4 py-3 text-left cursor-pointer ${
                    isSelected ? 'bg-blue-50/75' : 'hover:bg-white/75'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2 text-[11px] text-slate-500">
                    <span className="font-mono tabular-nums">{item.id}</span>
                    <span>
                      <span className={SEVERITY_COLORS[item.severity].text}>
                        {severityLabel(item.severity)}
                      </span>
                      {' · '}
                      {formatRelativeTime(item.reportedAt)}
                    </span>
                  </div>
                  <div className="mt-1 text-sm font-medium text-slate-900 line-clamp-1">
                    {item.title}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 line-clamp-1">
                    {item.address} · {incidentStatusLabel(item.status)}
                  </div>
                </button>
              );
            })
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
          <div className="modal-enter frost-card absolute bottom-3 left-3 right-3 z-20 max-w-md rounded-2xl bg-white/95 p-4 sm:left-auto sm:right-4 sm:top-4 sm:bottom-auto sm:w-[340px]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <span className="font-mono tabular-nums">{selectedIncident.id}</span>
                  <span>·</span>
                  <span className={SEVERITY_COLORS[selectedIncident.severity].text}>
                    {severityLabel(selectedIncident.severity)} {t('риск', 'xavf')}
                  </span>
                  <span>·</span>
                  <span>{incidentStatusLabel(selectedIncident.status)}</span>
                </div>
                <h2 className="mt-1 text-sm font-semibold text-slate-900">
                  {selectedIncident.title}
                </h2>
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

            <p className="mt-2 text-xs leading-relaxed text-slate-600">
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
                <div className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-900">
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
                  onClick={async () => {
                    setBusyAction(true);
                    try {
                      await onDispatchNearest(selectedIncident.id);
                    } finally {
                      setBusyAction(false);
                    }
                  }}
                  className="btn-tactile btn-primary-frost flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium disabled:opacity-60 cursor-pointer"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  {t('Направить', 'Yuborish')} {nearestMatch.patrol.callsign} (~{nearestMatch.etaMinutes}{' '}
                  {t('мин', 'daq')}, {nearestMatch.distanceKm} {t('км', 'km')})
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
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={async () => {
                    setBusyAction(true);
                    try {
                      await onUpdateIncidentStatus(selectedIncident.id, 'resolved');
                      onSelectIncident(null);
                    } finally {
                      setBusyAction(false);
                    }
                  }}
                  className="btn-tactile flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                >
                  {t('Отметить решённым', 'Hal etilgan deb belgilash')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Selected Patrol Inspector */}
        {selectedPatrol && !selectedIncident && (
          <div className="modal-enter frost-card absolute bottom-3 left-3 right-3 z-20 max-w-md rounded-2xl bg-white/95 p-4 sm:left-auto sm:right-4 sm:top-4 sm:bottom-auto sm:w-[320px]">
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
            <div className="mt-2 text-xs text-slate-600">
              {selectedPatrol.district} · {t('Сотрудников:', 'Xodimlar:')} {selectedPatrol.officersCount}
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
          <div className="modal-enter frost-card absolute bottom-3 left-3 right-3 z-20 max-w-md rounded-2xl bg-white/95 p-4 sm:left-auto sm:right-4 sm:top-4 sm:bottom-auto sm:w-[300px]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs text-slate-500">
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
        <div className="pointer-events-none absolute bottom-2 left-3 z-10 hidden rounded-lg bg-white/88 px-2.5 py-1 text-[11px] text-slate-600 shadow-sm backdrop-blur-sm sm:block">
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
