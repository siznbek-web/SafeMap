/// <reference types="google.maps" />
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  ArrowLeftRight,
  Car,
  Compass,
  Footprints,
  LocateFixed,
  Navigation2,
  Route,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  Incident,
  LatLngPoint,
  RouteMode,
  RouteStepInstruction,
  SafeRouteOption,
  UserProfile,
} from '../types/safety.ts';
import {
  formatCoord,
  getRegionBounds,
  UZBEKISTAN_MAP_BOUNDS,
  UZBEKISTAN_REGIONS,
} from '../utils/safetyLogic.ts';
import {
  generateSafeRoutes,
  rankComputedRoutes,
  REGION_LANDMARKS,
  type RawComputedRoute,
} from '../utils/safeRouteLogic.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';
import {
  HeatmapLayerOverlay,
  MapViewportController,
  MapZoomControls,
  RouteCandidatePolyline,
  RouteFitBoundsController,
  UserGpsAccuracyCircle,
} from './MapOverlays.tsx';

interface SafeRouteViewProps {
  profile: UserProfile;
  incidents: Incident[];
  mapsApiKey: string;
  mapsQuotaExceeded: boolean;
}

interface GpsReading {
  point: LatLngPoint;
  accuracy: number;
  heading: number | null;
  speedKmh: number | null;
  updatedAt: number;
}

type GpsStatus = 'idle' | 'locating' | 'active' | 'denied' | 'outside';

const ROUTE_COLORS = {
  safest: '#0F7659',
  balanced: '#D97706',
  direct: '#C81E3A',
};

function isInsideUzbekistan(pt: LatLngPoint): boolean {
  return (
    pt.lat >= UZBEKISTAN_MAP_BOUNDS.south &&
    pt.lat <= UZBEKISTAN_MAP_BOUNDS.north &&
    pt.lng >= UZBEKISTAN_MAP_BOUNDS.west &&
    pt.lng <= UZBEKISTAN_MAP_BOUNDS.east
  );
}

function toLatLngPoint(val: unknown): LatLngPoint | null {
  if (!val || typeof val !== 'object') return null;
  const obj = val as { lat?: number | (() => number); lng?: number | (() => number) };
  const lat = typeof obj.lat === 'function' ? obj.lat() : obj.lat;
  const lng = typeof obj.lng === 'function' ? obj.lng() : obj.lng;
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  return { lat, lng };
}

function stripHtmlTags(raw: string): string {
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

interface PlacesInputBoxProps {
  label: string;
  placeholder: string;
  onSelectPlace: (pt: LatLngPoint, name: string) => void;
  regionBiasCenter: LatLngPoint;
  regionCode: string;
}

function PlacesInputBox({
  label,
  placeholder,
  onSelectPlace,
  regionBiasCenter,
}: PlacesInputBoxProps) {
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastQueryRef = useRef('');

  useEffect(() => {
    if (!placesLib) return;
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      setItems([]);
      setLoading(false);
      return;
    }
    if (lastQueryRef.current === trimmed) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        lastQueryRef.current = trimmed;
        setLoading(true);
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const res = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: trimmed,
          sessionToken: sessionTokenRef.current,
          includedRegionCodes: ['uz'],
          locationBias: {
            center: regionBiasCenter,
            radius: 30000,
          },
        });
        if (!cancelled) {
          setItems((res.suggestions ?? []).slice(0, 5));
          setOpen(true);
        }
      } catch {
        if (!cancelled) {
          setItems([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, query, regionBiasCenter.lat, regionBiasCenter.lng]);

  const handlePick = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    try {
      const prediction = suggestion.placePrediction;
      if (!prediction) return;
      const place = prediction.toPlace();
      await place.fetchFields({ fields: ['location', 'displayName', 'formattedAddress'] });
      sessionTokenRef.current = null;
      const loc = toLatLngPoint(place.location);
      const display = String(place.displayName ?? place.formattedAddress ?? query).trim();
      if (loc) {
        onSelectPlace(loc, display);
        setQuery(display);
        setOpen(false);
        setItems([]);
      }
    } catch {
      setOpen(false);
    }
  };

  if (!placesLib) return null;

  return (
    <div className="relative mt-2">
      <Search
        className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
        aria-hidden="true"
      />
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onFocus={() => items.length > 0 && setOpen(true)}
        placeholder={placeholder}
        aria-label={label}
        className="w-full rounded-md border border-slate-200 bg-white/95 py-1.5 pl-8 pr-7 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
      />
      {query && (
        <button
          type="button"
          onClick={() => {
            setQuery('');
            setItems([]);
            setOpen(false);
            lastQueryRef.current = '';
          }}
          aria-label="Clear search"
          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
      {open && items.length > 0 && (
        <ul className="absolute left-0 right-0 top-full z-40 mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {items.map((sug, idx) => {
            const pred = sug.placePrediction;
            if (!pred) return null;
            const mainText = pred.mainText?.text ?? pred.text?.text ?? '';
            const secText = pred.secondaryText?.text ?? '';
            return (
              <li key={`${pred.placeId ?? idx}`}>
                <button
                  type="button"
                  onClick={() => void handlePick(sug)}
                  className="block w-full px-3 py-1.5 text-left text-xs hover:bg-blue-50 cursor-pointer"
                >
                  <div className="font-medium text-slate-900 line-clamp-1">{mainText}</div>
                  {secText && (
                    <div className="text-[11px] text-slate-500 line-clamp-1">{secText}</div>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {loading && (
        <span className="sr-only">Searching...</span>
      )}
    </div>
  );
}

interface RealRoutesFetcherProps {
  origin: LatLngPoint;
  destination: LatLngPoint;
  mode: RouteMode;
  onResult: (routes: RawComputedRoute[] | null, status: 'ok' | 'fallback' | 'loading') => void;
}

function RealRoutesFetcher({
  origin,
  destination,
  mode,
  onResult,
}: RealRoutesFetcherProps) {
  const routesLib = useMapsLibrary('routes');
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const lastKeyRef = useRef('');

  const reqKey = `${origin.lat.toFixed(4)},${origin.lng.toFixed(4)}->${destination.lat.toFixed(4)},${destination.lng.toFixed(4)}:${mode}`;

  useEffect(() => {
    if (!routesLib || !routesLib.Route?.computeRoutes) return;
    if (lastKeyRef.current === reqKey) return;
    lastKeyRef.current = reqKey;

    let cancelled = false;
    onResultRef.current(null, 'loading');

    const travelMode = (mode === 'walk'
      ? 'WALKING'
      : 'DRIVING') as google.maps.TravelMode;

    routesLib.Route.computeRoutes({
      origin: { lat: origin.lat, lng: origin.lng },
      destination: { lat: destination.lat, lng: destination.lng },
      travelMode,
      computeAlternativeRoutes: true,
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
    })
      .then((res) => {
        if (cancelled) return;
        const routes = res?.routes ?? [];
        if (routes.length === 0) {
          onResultRef.current(null, 'fallback');
          return;
        }

        const parsed: RawComputedRoute[] = routes
          .map((rt) => {
            const rawPath = (rt as { path?: unknown[] }).path ?? [];
            const points = rawPath
              .map(toLatLngPoint)
              .filter((p): p is LatLngPoint => p !== null);

            const legs = ((rt as { legs?: Array<{ steps?: Array<{ instructions?: string; navigationInstruction?: { instructions?: string }; distanceMeters?: number; durationMillis?: number }> }> }).legs) ?? [];
            const steps: RouteStepInstruction[] = [];
            for (const leg of legs) {
              for (const step of leg.steps ?? []) {
                const text =
                  step.instructions ??
                  step.navigationInstruction?.instructions ??
                  '';
                const clean = stripHtmlTags(text);
                if (clean) {
                  steps.push({
                    instruction: clean,
                    distanceMeters:
                      typeof step.distanceMeters === 'number'
                        ? Math.round(step.distanceMeters)
                        : undefined,
                    durationSeconds:
                      typeof step.durationMillis === 'number'
                        ? Math.round(step.durationMillis / 1000)
                        : undefined,
                  });
                }
              }
            }

            return {
              points,
              distanceMeters: Number((rt as { distanceMeters?: number }).distanceMeters ?? 0),
              durationSeconds: Math.round(
                Number((rt as { durationMillis?: number }).durationMillis ?? 0) / 1000
              ),
              steps,
            };
          })
          .filter((r) => r.points.length >= 2);

        if (parsed.length === 0) {
          onResultRef.current(null, 'fallback');
          return;
        }
        onResultRef.current(parsed, 'ok');
      })
      .catch(() => {
        if (!cancelled) {
          onResultRef.current(null, 'fallback');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, reqKey, origin.lat, origin.lng, destination.lat, destination.lng, mode]);

  return null;
}

function SafeRouteInner({
  profile,
  incidents,
  mapsApiKey,
  mapsQuotaExceeded,
  initialMapLang,
}: SafeRouteViewProps & { initialMapLang: 'ru' | 'uz' }) {
  const { t, regionName, landmarkLabel } = useLanguage();
  const region =
    UZBEKISTAN_REGIONS.find((r) => r.id === profile.regionId) ??
    UZBEKISTAN_REGIONS[1];
  const bounds = useMemo(() => getRegionBounds(profile.regionId), [profile.regionId]);
  const landmarks = REGION_LANDMARKS[profile.regionId] ?? [];

  const [pointA, setPointA] = useState<LatLngPoint>(
    landmarks[0]?.point ?? region.center
  );
  const [pointB, setPointB] = useState<LatLngPoint>(
    landmarks[1]?.point ?? {
      lat: region.center.lat + 0.025,
      lng: region.center.lng - 0.03,
    }
  );
  const [pointALabel, setPointALabel] = useState<string>('');
  const [pointBLabel, setPointBLabel] = useState<string>('');
  const [pickingSlot, setPickingSlot] = useState<'A' | 'B'>('B');
  const [mode, setMode] = useState<RouteMode>('walk');
  const [selectedRouteId, setSelectedRouteId] = useState<string>('');
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [viewportKey, setViewportKey] = useState(`route-${profile.regionId}`);
  const [fitTriggerKey, setFitTriggerKey] = useState('');
  const [manualViewportCenter, setManualViewportCenter] = useState<LatLngPoint>(region.center);
  const [manualViewportZoom, setManualViewportZoom] = useState(12);

  // Real Routes API state
  const [rawGoogleRoutes, setRawGoogleRoutes] = useState<RawComputedRoute[] | null>(null);
  const [routeEngineState, setRouteEngineState] = useState<'idle' | 'loading' | 'ok' | 'fallback'>('idle');
  const [showSteps, setShowSteps] = useState(true);

  // Live GPS tracking state
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>('idle');
  const [gpsReading, setGpsReading] = useState<GpsReading | null>(null);
  const [followGps, setFollowGps] = useState(false);
  const [gpsErrorMsg, setGpsErrorMsg] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);

  const regionIncidents = useMemo(
    () =>
      incidents.filter(
        (i) =>
          i.regionId === profile.regionId &&
          (i.status === 'new' || i.status === 'in_progress')
      ),
    [incidents, profile.regionId]
  );

  const fallbackRoutes = useMemo(
    () => generateSafeRoutes(pointA, pointB, regionIncidents, mode),
    [pointA, pointB, regionIncidents, mode]
  );

  const computedGoogleRoutes = useMemo(() => {
    if (!rawGoogleRoutes || rawGoogleRoutes.length === 0) return [];
    return rankComputedRoutes(rawGoogleRoutes, regionIncidents, mode);
  }, [rawGoogleRoutes, regionIncidents, mode]);

  const routes: SafeRouteOption[] =
    routeEngineState === 'ok' && computedGoogleRoutes.length > 0
      ? computedGoogleRoutes
      : fallbackRoutes;

  const activeRoute =
    routes.find((r) => r.id === selectedRouteId) ?? routes[0];

  useEffect(() => {
    if (routes.length > 0 && !routes.some((r) => r.id === selectedRouteId)) {
      setSelectedRouteId(routes[0].id);
    }
  }, [routes, selectedRouteId]);

  const stopGpsWatch = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setFollowGps(false);
    setGpsStatus('idle');
  }, []);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const startLiveGps = useCallback(
    (assignToPointA: boolean) => {
      setGpsErrorMsg(null);
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setGpsStatus('denied');
        setGpsErrorMsg(
          t(
            'Геолокация не поддерживается этим браузером.',
            'Bu brauzer geolokatsiyani qo‘llab-quvvatlamaydi.'
          )
        );
        return;
      }

      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }

      setGpsStatus('locating');
      let appliedToA = false;

      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const nextPt: LatLngPoint = {
            lat: Number(pos.coords.latitude.toFixed(5)),
            lng: Number(pos.coords.longitude.toFixed(5)),
          };
          const speedKmh =
            typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed)
              ? Number((pos.coords.speed * 3.6).toFixed(1))
              : null;
          const reading: GpsReading = {
            point: nextPt,
            accuracy: Math.round(pos.coords.accuracy || 35),
            heading:
              typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
                ? pos.coords.heading
                : null,
            speedKmh,
            updatedAt: Date.now(),
          };
          setGpsReading(reading);

          if (!isInsideUzbekistan(nextPt)) {
            setGpsStatus('outside');
            setGpsErrorMsg(
              t(
                'GPS-сигнал за пределами Узбекистана. Показаны ориентиры выбранной области.',
                'GPS signali O‘zbekistondan tashqarida. Tanlangan hudud mo‘ljallari ko‘rsatildi.'
              )
            );
            return;
          }

          setGpsStatus('active');
          setGpsErrorMsg(null);
          if (assignToPointA && !appliedToA) {
            appliedToA = true;
            setPointA(nextPt);
            setPointALabel(t('Моё местоположение (GPS)', 'Mening joylashuvim (GPS)'));
            setManualViewportCenter(nextPt);
            setManualViewportZoom(14);
            setViewportKey(`gps-a-${Date.now()}`);
          }
          if (followGps) {
            setManualViewportCenter(nextPt);
            setManualViewportZoom(15);
            setViewportKey(`gps-follow-${Date.now()}`);
          }
        },
        (err) => {
          setGpsStatus('denied');
          setGpsErrorMsg(
            err.code === err.PERMISSION_DENIED
              ? t(
                  'Доступ к GPS запрещён в настройках браузера. Выберите точку А на карте или из списка.',
                  'Brauzerda GPS ruxsati berilmagan. A nuqtani xaritadan yoki ro‘yxatdan tanlang.'
                )
              : t(
                  'Не удалось получить координаты GPS. Проверьте сигнал устройства.',
                  'GPS koordinatalarini olib bo‘lmadi. Qurilma signalini tekshiring.'
                )
          );
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 3000 }
      );
    },
    [followGps, t]
  );

  const handleRoutesResult = useCallback(
    (computed: RawComputedRoute[] | null, status: 'ok' | 'fallback' | 'loading') => {
      if (status === 'loading') {
        setRouteEngineState('loading');
        return;
      }
      if (status === 'ok' && computed) {
        setRawGoogleRoutes(computed);
        setRouteEngineState('ok');
        setFitTriggerKey(`fit-${Date.now()}`);
      } else {
        setRawGoogleRoutes(null);
        setRouteEngineState('fallback');
      }
    },
    []
  );

  const handleSwap = () => {
    setPointA(pointB);
    setPointB(pointA);
    setPointALabel(pointBLabel);
    setPointBLabel(pointALabel);
    setFitTriggerKey(`swap-${Date.now()}`);
  };

  const localizedRouteLabel = (kind: 'safest' | 'balanced' | 'direct') => {
    if (kind === 'safest') return t('Самый безопасный', 'Eng xavfsiz yo‘l');
    if (kind === 'balanced') return t('Сбалансированный', 'Muvozanatli yo‘l');
    return t('Самый короткий / быстрый', 'Eng qisqa / tezkor yo‘l');
  };

  const localizedRouteSummary = (
    kind: 'safest' | 'balanced' | 'direct',
    nearbyCount: number
  ) => {
    if (nearbyCount === 0) {
      return t(
        'Активных инцидентов рядом с маршрутом не зафиксировано.',
        'Marshrut yaqinida faol hodisalar qayd etilmagan.'
      );
    }
    if (kind === 'safest') {
      return t(
        `Обходной путь с минимальным риском: рядом ${nearbyCount} акт. событий.`,
        `Minimal xavfli aylanma yo‘l: yaqinida ${nearbyCount} ta faol hodisa.`
      );
    }
    if (kind === 'balanced') {
      return t(
        `Компромисс по времени и безопасности: рядом ${nearbyCount} акт. событий.`,
        `Vaqt va xavfsizlik muvozanati: yaqinida ${nearbyCount} ta faol hodisa.`
      );
    }
    return t(
      `Проходит ближе к ${nearbyCount} акт. событиям.`,
      `${nearbyCount} ta faol hodisaga yaqinroq o‘tadi.`
    );
  };

  const activeSteps = activeRoute?.steps ?? [];

  return (
    <div className="view-enter flex flex-col-reverse lg:h-[calc(100vh-60px)] lg:flex-row">
      {/* Left Route Planner Rail */}
      <aside className="frost-rail flex w-full flex-col border-t lg:w-[404px] lg:shrink-0 lg:border-t-0 lg:border-r lg:overflow-y-auto">
        <div className="border-b border-slate-200/70 px-5 py-4">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-emerald-700">
            <span>
              {t('GPS-навигатор безопасности', 'GPS xavfsizlik navigatori')} · {regionName(profile.regionId)}
            </span>
            <span className="font-mono text-[10px] text-slate-500">
              {routeEngineState === 'ok'
                ? 'Google Routes'
                : routeEngineState === 'loading'
                  ? t('расчёт...', 'hisob...')
                  : t('коридор', 'koridor')}
            </span>
          </div>
          <h1 className="mt-1 text-lg font-bold tracking-tight text-slate-900">
            {t('Безопасный путь от А до Б', 'A dan B gacha xavfsiz yo‘l')}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {t(
              'Живой GPS-трекинг, поиск адресов и реальные маршруты Google Maps с оценкой риска по пути.',
              'Jonli GPS kuzatuvi, manzil qidirish va xavf bahosi bilan haqiqiy Google Maps marshrutlari.'
            )}
          </p>

          {/* Live GPS Controls */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                gpsStatus === 'active' ? stopGpsWatch() : startLiveGps(true)
              }
              className={`btn-tactile inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                gpsStatus === 'active'
                  ? 'btn-festive-pine'
                  : 'btn-primary-frost'
              }`}
            >
              <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
              {gpsStatus === 'locating'
                ? t('Определение GPS...', 'GPS aniqlanmoqda...')
                : gpsStatus === 'active'
                  ? t('GPS активен · стоп', 'GPS faol · to‘xtatish')
                  : t('Старт с моего GPS', 'Mening GPS dan boshlash')}
            </button>

            {gpsStatus === 'active' && (
              <button
                type="button"
                onClick={() => {
                  const next = !followGps;
                  setFollowGps(next);
                  if (next && gpsReading) {
                    setManualViewportCenter(gpsReading.point);
                    setManualViewportZoom(15);
                    setViewportKey(`gps-follow-${Date.now()}`);
                  }
                }}
                aria-pressed={followGps}
                className={`btn-tactile inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                  followGps
                    ? 'border-blue-300 bg-blue-50 text-blue-800'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                {t('Следовать', 'Kuzatish')}
              </button>
            )}
          </div>

          {gpsReading && gpsStatus === 'active' && (
            <div className="frost-panel-soft mt-2 flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-700 tabular-nums">
              <span className="font-mono">{formatCoord(gpsReading.point)}</span>
              <span>
                ±<span className="font-mono">{gpsReading.accuracy}</span> {t('м', 'm')}
                {gpsReading.speedKmh !== null && gpsReading.speedKmh > 0.5
                  ? ` · ${gpsReading.speedKmh} ${t('км/ч', 'km/s')}`
                  : ''}
              </span>
            </div>
          )}

          {gpsErrorMsg && (
            <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50/90 px-2.5 py-1.5 text-[11px] text-amber-900">
              {gpsErrorMsg}
            </div>
          )}
        </div>

        {/* Mode + A/B Controls */}
        <div className="border-b border-slate-200/70 px-5 py-4 space-y-3">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100/90 p-1">
            <button
              type="button"
              onClick={() => setMode('walk')}
              className={`btn-tactile inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold cursor-pointer ${
                mode === 'walk'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Footprints className="h-3.5 w-3.5" aria-hidden="true" />
              {t('Пешком', 'Piyoda')}
            </button>
            <button
              type="button"
              onClick={() => setMode('drive')}
              className={`btn-tactile inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold cursor-pointer ${
                mode === 'drive'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Car className="h-3.5 w-3.5" aria-hidden="true" />
              {t('На авто', 'Avtomobilda')}
            </button>
          </div>

          <div className="space-y-2">
            <div
              className={`rounded-xl border p-2.5 transition-colors ${
                pickingSlot === 'A'
                  ? 'border-blue-500 bg-blue-50/50'
                  : 'border-slate-200/80 bg-white/85'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setPickingSlot('A')}
                  className="btn-tactile flex items-center gap-2 text-xs font-semibold text-slate-900 cursor-pointer"
                >
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white">
                    A
                  </span>
                  <span>
                    {pointALabel || t('Откуда', 'Qayerdan')}{' '}
                    {pickingSlot === 'A' ? t('(клик по карте)', '(xaritaga bosing)') : ''}
                  </span>
                </button>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                  {formatCoord(pointA)}
                </span>
              </div>

              {mapsApiKey && !mapsQuotaExceeded && (
                <PlacesInputBox
                  label={t('Поиск адреса точки А', 'A nuqta manzilini qidirish')}
                  placeholder={t('Поиск адреса в Узбекистане...', 'O‘zbekistonda manzil qidirish...')}
                  regionBiasCenter={region.center}
                  regionCode="uz"
                  onSelectPlace={(pt, name) => {
                    setPointA(pt);
                    setPointALabel(name);
                    setFitTriggerKey(`pa-${Date.now()}`);
                  }}
                />
              )}

              <select
                aria-label={t('Выбрать ориентир точки А', 'A nuqta mo‘ljalini tanlash')}
                onChange={(e) => {
                  const lm = landmarks.find((l) => l.label === e.target.value);
                  if (lm) {
                    setPointA(lm.point);
                    setPointALabel(landmarkLabel(lm.label));
                    setFitTriggerKey(`lma-${Date.now()}`);
                  }
                }}
                defaultValue=""
                className="mt-2 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="" disabled>
                  {t('Быстрый выбор ориентира...', 'Mo‘ljalni tez tanlash...')}
                </option>
                {landmarks.map((lm) => (
                  <option key={lm.label} value={lm.label}>
                    {landmarkLabel(lm.label)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSwap}
                className="btn-tactile inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-white cursor-pointer"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                {t('Поменять местами', 'O‘rnini almashtirish')}
              </button>
            </div>

            <div
              className={`rounded-xl border p-2.5 transition-colors ${
                pickingSlot === 'B'
                  ? 'border-blue-500 bg-blue-50/50'
                  : 'border-slate-200/80 bg-white/85'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setPickingSlot('B')}
                  className="btn-tactile flex items-center gap-2 text-xs font-semibold text-slate-900 cursor-pointer"
                >
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-blue-700 text-[10px] font-bold text-white">
                    B
                  </span>
                  <span>
                    {pointBLabel || t('Куда', 'Qayerga')}{' '}
                    {pickingSlot === 'B' ? t('(клик по карте)', '(xaritaga bosing)') : ''}
                  </span>
                </button>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                  {formatCoord(pointB)}
                </span>
              </div>

              {mapsApiKey && !mapsQuotaExceeded && (
                <PlacesInputBox
                  label={t('Поиск адреса точки Б', 'B nuqta manzilini qidirish')}
                  placeholder={t('Поиск пункта назначения...', 'Manzilni qidirish...')}
                  regionBiasCenter={region.center}
                  regionCode="uz"
                  onSelectPlace={(pt, name) => {
                    setPointB(pt);
                    setPointBLabel(name);
                    setFitTriggerKey(`pb-${Date.now()}`);
                  }}
                />
              )}

              <select
                aria-label={t('Выбрать ориентир точки Б', 'B nuqta mo‘ljalini tanlash')}
                onChange={(e) => {
                  const lm = landmarks.find((l) => l.label === e.target.value);
                  if (lm) {
                    setPointB(lm.point);
                    setPointBLabel(landmarkLabel(lm.label));
                    setFitTriggerKey(`lmb-${Date.now()}`);
                  }
                }}
                defaultValue=""
                className="mt-2 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="" disabled>
                  {t('Быстрый выбор ориентира...', 'Mo‘ljalni tez tanlash...')}
                </option>
                {landmarks.map((lm) => (
                  <option key={lm.label} value={lm.label}>
                    {landmarkLabel(lm.label)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-center justify-between gap-2 pt-1 text-xs font-medium text-slate-700 cursor-pointer">
            <span>{t('Показать тепловую карту инцидентов', 'Hodisalar issiqlik xaritasini ko‘rsatish')}</span>
            <input
              type="checkbox"
              checked={showHeatmap}
              onChange={(e) => setShowHeatmap(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-700"
            />
          </label>
        </div>

        {/* Route Options List */}
        <div className="flex-1 divide-y divide-slate-100/80">
          <div className="px-5 py-2.5 text-xs font-medium text-slate-500">
            {t(
              `Варианты маршрута · учтено ${regionIncidents.length} акт. событий`,
              `Marshrut variantlari · ${regionIncidents.length} ta faol hodisa hisobga olingan`
            )}
          </div>

          {routes.map((route) => {
            const selected = route.id === activeRoute.id;
            const color = ROUTE_COLORS[route.kind];
            return (
              <button
                key={route.id}
                type="button"
                onClick={() => {
                  setSelectedRouteId(route.id);
                  setFitTriggerKey(`sel-${route.id}-${Date.now()}`);
                }}
                className={`btn-tactile block w-full px-5 py-3.5 text-left cursor-pointer ${
                  selected ? 'bg-blue-50/55' : 'hover:bg-white/75'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: color }}
                      aria-hidden="true"
                    />
                    <span className="text-sm font-semibold text-slate-900">
                      {localizedRouteLabel(route.kind)}
                    </span>
                  </div>
                  <span
                    className="font-mono text-sm font-semibold tabular-nums"
                    style={{ color }}
                  >
                    {route.safetyScore}/100
                  </span>
                </div>

                <div className="mt-1.5 flex items-center gap-3 text-xs text-slate-600 tabular-nums">
                  <span>
                    <span className="font-mono">{route.distanceKm}</span> {t('км', 'km')}
                  </span>
                  <span>·</span>
                  <span>
                    ~<span className="font-mono">{route.durationMinutes}</span> {t('мин', 'daq')}
                  </span>
                  <span>·</span>
                  <span>
                    {t('риск-точек:', 'xavf nuqtalari:')}{' '}
                    <span className="font-mono">{route.nearbyIncidents.length}</span>
                  </span>
                </div>

                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  {localizedRouteSummary(route.kind, route.nearbyIncidents.length)}
                </p>
              </button>
            );
          })}

          {activeRoute.kind === 'safest' && activeRoute.avoidedCount > 0 && (
            <div className="px-5 py-3.5">
              <div className="flex items-start gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/90 p-3 text-xs text-emerald-900">
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" aria-hidden="true" />
                <div>
                  {t(
                    `Рекомендуемый путь обходит ${activeRoute.avoidedCount} ${activeRoute.avoidedCount === 1 ? 'опасный участок' : 'опасных участка/участков'} относительно прямого маршрута.`,
                    `Tavsiya etilgan yo‘l to‘g‘ri marshrutga nisbatan ${activeRoute.avoidedCount} ta xavfli hududni aylanib o‘tadi.`
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Turn-by-turn directions when returned by Google Routes */}
          {activeSteps.length > 0 && (
            <div className="px-5 py-3.5">
              <button
                type="button"
                onClick={() => setShowSteps((v) => !v)}
                className="btn-tactile flex w-full items-center justify-between text-xs font-semibold text-slate-800 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Navigation2 className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                  {t('Пошаговые указания', 'Bosqichma-bosqich ko‘rsatmalar')} ({activeSteps.length})
                </span>
                <span className="text-slate-500">{showSteps ? '−' : '+'}</span>
              </button>

              {showSteps && (
                <ol className="mt-2.5 space-y-2 border-t border-slate-100 pt-2.5">
                  {activeSteps.slice(0, 8).map((st, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-xs text-slate-700">
                      <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-slate-200 font-mono text-[10px] font-semibold text-slate-700">
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div>{st.instruction}</div>
                        {typeof st.distanceMeters === 'number' && st.distanceMeters > 0 && (
                          <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                            {st.distanceMeters >= 1000
                              ? `${(st.distanceMeters / 1000).toFixed(1)} ${t('км', 'km')}`
                              : `${st.distanceMeters} ${t('м', 'm')}`}
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Right Interactive Safe Route Map */}
      <div className="relative h-[52vh] min-h-[340px] w-full flex-none bg-slate-200 lg:h-auto lg:min-h-0 lg:flex-1">
        <div className="frost-card pointer-events-none absolute left-3 top-3 z-20 flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-medium text-slate-800">
          <Route className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
          <span>
            {t('Выбор точки', 'Nuqtani tanlash')}{' '}
            <strong className="font-semibold">{pickingSlot}</strong>:{' '}
            {t('нажмите на карту', 'xaritaga bosing')}
          </span>
        </div>

        {mapsApiKey && !mapsQuotaExceeded ? (
          <div className="h-full w-full" data-testid="safe-route-map">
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
                if (pickingSlot === 'A') {
                  setPointA({ lat: ll.lat, lng: ll.lng });
                  setPointALabel('');
                  setPickingSlot('B');
                } else {
                  setPointB({ lat: ll.lat, lng: ll.lng });
                  setPointBLabel('');
                  setPickingSlot('A');
                }
              }}
              style={{ width: '100%', height: '100%', cursor: 'crosshair' }}
            >
              <RealRoutesFetcher
                origin={pointA}
                destination={pointB}
                mode={mode}
                onResult={handleRoutesResult}
              />

              <MapViewportController
                center={manualViewportCenter}
                zoom={manualViewportZoom}
                triggerKey={viewportKey}
              />

              <RouteFitBoundsController
                points={activeRoute.points}
                triggerKey={fitTriggerKey}
              />

              <MapZoomControls
                onResetUzbekistan={() => {
                  setManualViewportCenter(region.center);
                  setManualViewportZoom(12);
                  setViewportKey(`route-${Date.now()}`);
                }}
                resetLabel={t('Обл.', 'Vil.')}
                resetTitle={`${t('Центр области', 'Hudud markazi')} (${regionName(profile.regionId)})`}
                controlsGroupLabel={t('Управление масштабом карты', 'Xarita masshtabini boshqarish')}
                zoomInLabel={t('Приблизить карту', 'Xaritani yaqinlashtirish')}
                zoomOutLabel={t('Отдалить карту', 'Xaritani uzoqlashtirish')}
                minZoom={10}
              />

              {showHeatmap && <HeatmapLayerOverlay incidents={regionIncidents} />}

              {routes.map((route) => (
                <RouteCandidatePolyline
                  key={route.id}
                  points={route.points}
                  color={ROUTE_COLORS[route.kind]}
                  selected={route.id === activeRoute.id}
                  dashed={route.kind === 'direct' && route.source !== 'google_routes'}
                  onSelect={() => setSelectedRouteId(route.id)}
                />
              ))}

              {regionIncidents.map((inc) => (
                <AdvancedMarker
                  key={inc.id}
                  position={inc.location}
                  title={inc.title}
                  zIndex={18}
                >
                  <div
                    className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white text-white shadow"
                    style={{
                      backgroundColor:
                        inc.severity === 'high'
                          ? '#DC2626'
                          : inc.severity === 'medium'
                            ? '#D97706'
                            : '#2563EB',
                    }}
                  >
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  </div>
                </AdvancedMarker>
              ))}

              {gpsReading && gpsStatus === 'active' && (
                <>
                  <UserGpsAccuracyCircle
                    center={gpsReading.point}
                    accuracyMeters={gpsReading.accuracy}
                  />
                  <AdvancedMarker
                    position={gpsReading.point}
                    title={t('Ваше GPS-местоположение', 'Sizning GPS joylashuvingiz')}
                    zIndex={50}
                  >
                    <div className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-blue-600 shadow-lg" />
                  </AdvancedMarker>
                </>
              )}

              <AdvancedMarker position={pointA} title={t('Точка А (старт)', 'A nuqta (boshlanish)')} zIndex={45}>
                <div className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-slate-900 text-xs font-bold text-white shadow-lg">
                  A
                </div>
              </AdvancedMarker>

              <AdvancedMarker position={pointB} title={t('Точка Б (финиш)', 'B nuqta (manzil)')} zIndex={45}>
                <div className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-blue-700 text-xs font-bold text-white shadow-lg">
                  B
                </div>
              </AdvancedMarker>
            </GoogleMap>
          </div>
        ) : (
          <div className="frost-canvas flex h-full w-full flex-col items-center justify-center px-6 text-center">
            <Route className="h-10 w-10 text-slate-400" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-slate-900">
              {t('Карта временно недоступна', 'Xarita vaqtincha mavjud emas')}
            </h2>
            <p className="mt-1 max-w-md text-sm text-slate-600">
              {t(
                'Оценка безопасности маршрутов рассчитана слева по координатам точек А и Б.',
                'Marshrut xavfsizligi chap tomonda A va B koordinatalari bo‘yicha hisoblangan.'
              )}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export function SafeRouteView(props: SafeRouteViewProps) {
  const { lang } = useLanguage();
  const [initialMapLang] = useState<'ru' | 'uz'>(() => (lang === 'uz' ? 'uz' : 'ru'));

  if (!props.mapsApiKey || props.mapsQuotaExceeded) {
    return <SafeRouteInner {...props} initialMapLang={initialMapLang} />;
  }

  return (
    <APIProvider
      apiKey={props.mapsApiKey}
      libraries={['marker', 'routes', 'places']}
      language={initialMapLang}
      region="UZ"
    >
      <SafeRouteInner {...props} initialMapLang={initialMapLang} />
    </APIProvider>
  );
}
