import { useEffect, useMemo, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  MapPin,
  Phone,
  Shield,
  ShieldAlert,
} from 'lucide-react';
import type {
  Incident,
  LatLngPoint,
  SafetyAlert,
  UserProfile,
} from '../types/safety.ts';
import {
  formatCoord,
  getRegionBounds,
  REGION_OVD_CONTACTS,
  UZBEKISTAN_REGIONS,
} from '../utils/safetyLogic.ts';
import {
  HeatmapLayerOverlay,
  MapViewportController,
  MapZoomControls,
} from './MapOverlays.tsx';
import { useLanguage } from '../i18n/LanguageContext.tsx';

interface CitizenReportViewProps {
  profile: UserProfile;
  incidents: Incident[];
  alerts: SafetyAlert[];
  mapsApiKey: string;
  mapsQuotaExceeded: boolean;
  onOpenReportModal: (point: LatLngPoint) => void;
  onOpenSos: (point: LatLngPoint) => void;
  onOpenSafeRoute: () => void;
}

import { loadMyReportIds, MyReportsTracker } from './MyReportsTracker.tsx';

export function CitizenReportView({
  profile,
  incidents,
  alerts,
  mapsApiKey,
  mapsQuotaExceeded,
  onOpenReportModal,
  onOpenSos,
  onOpenSafeRoute,
}: CitizenReportViewProps) {
  const { lang, t, regionName, severityLabel } = useLanguage();
  const region =
    UZBEKISTAN_REGIONS.find((r) => r.id === profile.regionId) ??
    UZBEKISTAN_REGIONS[1];
  const bounds = useMemo(() => getRegionBounds(profile.regionId), [profile.regionId]);
  const ovd = REGION_OVD_CONTACTS[profile.regionId] ?? REGION_OVD_CONTACTS.tashkent;

  const [pickedPoint, setPickedPoint] = useState<LatLngPoint>(region.center);
  const [myReportIds, setMyReportIds] = useState<string[]>(() => loadMyReportIds());
  useEffect(() => {
    const sync = () => setMyReportIds(loadMyReportIds());
    window.addEventListener('safemap-my-reports', sync);
    return () => window.removeEventListener('safemap-my-reports', sync);
  }, []);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [viewportKey, setViewportKey] = useState(`citizen-${profile.regionId}`);
  const [initialMapLang] = useState<'ru' | 'uz'>(() => (lang === 'uz' ? 'uz' : 'ru'));

  const regionIncidents = useMemo(
    () =>
      incidents.filter(
        (i) =>
          i.regionId === profile.regionId &&
          (i.status === 'new' || i.status === 'in_progress')
      ),
    [incidents, profile.regionId]
  );

  const highRiskCount = useMemo(
    () => regionIncidents.filter((i) => i.severity === 'high').length,
    [regionIncidents]
  );

  const regionAlerts = useMemo(
    () => alerts.filter((a) => a.regionId === profile.regionId || a.regionId === 'all'),
    [alerts, profile.regionId]
  );

  return (
    <div className="view-enter flex flex-col-reverse lg:h-[calc(100vh-60px)] lg:flex-row">
      {/* Left Rail: OVD 102 + SOS + Report CTA + Alerts */}
      <aside className="frost-rail flex w-full flex-col border-t lg:w-[382px] lg:shrink-0 lg:border-t-0 lg:border-r lg:overflow-y-auto">
        <div className="border-b border-slate-200 px-5 py-4">
          <div className="text-xs font-medium text-blue-700">
            {t('Кабинет гражданина', 'Fuqaro kabineti')} · {regionName(profile.regionId)}
          </div>
          <h1 className="mt-1 text-lg font-bold tracking-tight text-slate-900">
            {t('Сообщить и ОВД 102', 'Xabar berish va IIB 102')}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {t(
              'Отметьте точку на карте области, отправьте сообщение или активируйте экстренный SOS с геолокацией.',
              'Viloyat xaritasida nuqta belgilang, xabar yuboring yoki geolokatsiyali favqulodda SOS tugmasidan foydalaning.'
            )}
          </p>
        </div>

        {/* Emergency OVD 102 + SOS Block */}
        <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Phone className="h-4 w-4 text-red-700 shrink-0" aria-hidden="true" />
            {t('Экстренная помощь и ОВД 102', 'Shoshilinch yordam va IIB 102')}
          </div>

          <button
            type="button"
            onClick={() => onOpenSos(pickedPoint)}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-red-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-red-800 cursor-pointer"
          >
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            {t('Экстренный сигнал SOS', 'Favqulodda SOS signali')}
          </button>

          <div className="text-xs text-slate-700">
            <div className="font-medium text-slate-900">{ovd.department}</div>
            <div className="mt-0.5 text-slate-600">{ovd.address}</div>
            <div className="mt-1 font-mono text-xs text-slate-800 tabular-nums">
              {ovd.deskPhone}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <a
              href="tel:102"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50"
            >
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              {t('Позвонить 102', '102 ga qo‘ng‘iroq')}
            </a>
            <a
              href="tel:112"
              className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              {t('Служба 112', '112 xizmati')}
            </a>
          </div>
        </div>

        {/* High-risk live regional notice */}
        {highRiskCount > 0 && (
          <div className="border-b border-amber-200 bg-amber-50 px-5 py-3 text-xs text-amber-950">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
              <span>
                {t(
                  `В регионе ${regionName(profile.regionId)} зафиксировано ${highRiskCount} активных зон повышенного риска. Рекомендуем проверить безопасный маршрут.`,
                  `${regionName(profile.regionId)} hududida ${highRiskCount} ta yuqori xavfli nuqta qayd etilgan. Xavfsiz yo‘lni tekshirishni tavsiya qilamiz.`
                )}
              </span>
            </div>
          </div>
        )}

        {/* Selected Map Point Report Action */}
        <div className="border-b border-slate-200 px-5 py-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-700">
              {t('Выбранная точка', 'Tanlangan nuqta')}
            </span>
            <span className="font-mono text-slate-600 tabular-nums">
              {formatCoord(pickedPoint)}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenReportModal(pickedPoint)}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 cursor-pointer"
          >
            <MapPin className="h-4 w-4" aria-hidden="true" />
            {t('Сообщить о происшествии', 'Hodisa haqida xabar berish')}
          </button>
          <button
            type="button"
            onClick={onOpenSafeRoute}
            className="flex h-9 w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            {t('Подобрать безопасный путь А → Б', 'Xavfsiz yo‘l tanlash A → B')}
          </button>
        </div>

        {/* Layer toggle */}
        <div className="border-b border-slate-200 px-5 py-3">
          <label className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <span>{t('Показывать тепловую карту риска', 'Xavf issiqlik xaritasini ko‘rsatish')}</span>
            <input
              type="checkbox"
              checked={showHeatmap}
              onChange={(e) => setShowHeatmap(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-700"
            />
          </label>
        </div>

        <MyReportsTracker incidents={incidents} ids={myReportIds} />

        {/* Regional Safety Alerts */}
        <div className="flex-1 px-5 py-4">
          <div className="mb-2.5 flex items-center justify-between text-xs font-medium text-slate-600">
            <span>{t('Оповещения по региону', 'Hudud ogohlantirishlari')}</span>
            <span className="font-mono tabular-nums">
              {regionIncidents.length} {t('акт.', 'faol')}
            </span>
          </div>
          {regionAlerts.length === 0 ? (
            <p className="text-xs text-slate-500">
              {t(
                `Активных экстренных предупреждений по региону ${regionName(profile.regionId)} нет.`,
                `${regionName(profile.regionId)} hududida faol shoshilinch ogohlantirishlar yo‘q.`
              )}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {regionAlerts.slice(0, 4).map((alert) => (
                <div key={alert.id} className="p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{alert.title}</span>
                    <span
                      className={
                        alert.severity === 'high'
                          ? 'font-medium text-red-700 shrink-0'
                          : 'font-medium text-amber-700 shrink-0'
                      }
                    >
                      {severityLabel(alert.severity)}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600 leading-relaxed">{alert.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>

      {/* Right Region-Bounded Interactive Map */}
      <div className="relative h-[52vh] min-h-[340px] w-full flex-none bg-slate-200 lg:h-auto lg:min-h-0 lg:flex-1">
        <div className="pointer-events-none absolute left-3 top-3 z-20 rounded-lg border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-medium text-slate-800 shadow-sm">
          {t(
            'Нажмите на карту области, чтобы отметить точку обращения',
            'Nuqtani belgilash uchun viloyat xaritasiga bosing'
          )}
        </div>

        {mapsApiKey && !mapsQuotaExceeded ? (
          <APIProvider apiKey={mapsApiKey} libraries={['marker']} language={initialMapLang} region="UZ">
            <div className="h-full w-full" data-testid="citizen-map-canvas">
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={region.center}
                defaultZoom={12}
                minZoom={10}
                restriction={{ latLngBounds: bounds, strictBounds: true }}
                gestureHandling="greedy"
                streetViewControl={false}
                mapTypeControl={false}
                fullscreenControl={false}
                zoomControl={false}
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                onClick={(event) => {
                  const ll = event.detail.latLng;
                  if (!ll) return;
                  setPickedPoint({ lat: ll.lat, lng: ll.lng });
                }}
                style={{ width: '100%', height: '100%', cursor: 'crosshair' }}
              >
                <MapViewportController
                  center={region.center}
                  zoom={12}
                  triggerKey={viewportKey}
                />

                <MapZoomControls
                  onResetUzbekistan={() => setViewportKey(`citizen-${Date.now()}`)}
                  resetLabel={t('Обл.', 'Vil.')}
                  resetTitle={t(`Центр области (${regionName(profile.regionId)})`, `Viloyat markazi (${regionName(profile.regionId)})`)}
                  controlsGroupLabel={t('Управление масштабом карты', 'Xarita masshtabini boshqarish')}
                  zoomInLabel={t('Приблизить карту', 'Xaritani yaqinlashtirish')}
                  zoomOutLabel={t('Отдалить карту', 'Xaritani uzoqlashtirish')}
                  minZoom={10}
                />

                {showHeatmap && <HeatmapLayerOverlay incidents={regionIncidents} />}

                {regionIncidents.map((inc) => (
                  <AdvancedMarker
                    key={inc.id}
                    position={inc.location}
                    title={inc.title}
                    zIndex={20}
                  >
                    <div
                      className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-white shadow"
                      style={{
                        backgroundColor:
                          inc.severity === 'high'
                            ? '#DC2626'
                            : inc.severity === 'medium'
                              ? '#D97706'
                              : '#2563EB',
                      }}
                    >
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    </div>
                  </AdvancedMarker>
                ))}

                <AdvancedMarker position={pickedPoint} title={t('Точка вашего сообщения', 'Xabar nuqtasi')} zIndex={40}>
                  <div className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-slate-900 bg-blue-700 text-white shadow-lg">
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                  </div>
                </AdvancedMarker>
              </GoogleMap>
            </div>
          </APIProvider>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-slate-100 px-6 text-center">
            <Shield className="h-10 w-10 text-slate-400" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-slate-900">
              {t('Карта временно недоступна', 'Xarita vaqtincha mavjud emas')}
            </h2>
            <p className="mt-1 max-w-md text-sm text-slate-600">
              {t(
                'Вы можете отправить SOS, сообщение о происшествии через форму или позвонить в ОВД 102.',
                'SOS yuborishingiz, forma orqali xabar berishingiz yoki IIB 102 ga qo‘ng‘iroq qilishingiz mumkin.'
              )}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
