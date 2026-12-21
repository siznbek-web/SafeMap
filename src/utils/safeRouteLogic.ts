import type {
  Incident,
  LatLngPoint,
  RouteMode,
  RouteStepInstruction,
  SafeRouteOption,
  SeverityLevel,
} from '../types/safety.ts';
import { haversineDistanceKm } from './safetyLogic.ts';

export const LANDMARK_UZ_MAP: Record<string, string> = {
  'Центр г. Нурафшон': 'Nurafshon shahri markazi',
  'Центр г. Гулистан': 'Guliston shahri markazi',
  'Центр г. Джизак': 'Jizzax shahri markazi',
  'Центр г. Карши': 'Qarshi shahri markazi',
  'Центр г. Термез': 'Termiz shahri markazi',
  'Центр г. Навои': 'Navoiy shahri markazi',
  'Центр г. Ургенч': 'Urganch shahri markazi',
  'Сквер Амира Темура': 'Amir Temur xiyoboni',
  'Рынок Чорсу': 'Chorsu bozori',
  'Чиланзар (м. Мирзо Улугбек)': 'Chilonzor (Mirzo Ulug‘bek m.)',
  'Юнусабад (Мега Планет)': 'Yunusobod (Mega Planet)',
  'Южный вокзал': 'Janubiy vokzal',
  'Площадь Регистан': 'Registon maydoni',
  'Рынок Сиаб': 'Siyob bozori',
  'Университетский бульвар': 'Universitet xiyoboni',
  'Ж/д вокзал Самарканд': 'Samarqand temir yo‘l vokzali',
  'Ляби-Хауз': 'Labihovuz',
  'Крепость Арк': 'Ark qal’asi',
  'Центральный рынок': 'Markaziy bozor',
  'Парк им. Аль-Фергани': 'Al-Farg‘oniy nomidagi bog‘',
  'Центральный дехканский рынок': 'Markaziy dehqon bozori',
  'Аэропорт Фергана': 'Farg‘ona aeroporti',
  'Площадь Бабура': 'Bobur maydoni',
  'Новый базар': 'Yangi bozor',
  'Ж/д вокзал Андижан': 'Andijon temir yo‘l vokzali',
  'Парк Бабура': 'Bobur bog‘i',
  'Чорсу рынок Наманган': 'Namangan Chorsu bozori',
  'Ж/д вокзал Наманган': 'Namangan temir yo‘l vokzali',
  'Музей им. Савицкого': 'Savitskiy nomidagi muzey',
  'Парк Дустлик': 'Do‘stlik bog‘i',
  'Ж/д вокзал Нукус': 'Nukus temir yo‘l vokzali',
};

export interface RawComputedRoute {
  points: LatLngPoint[];
  distanceMeters: number;
  durationSeconds: number;
  steps?: RouteStepInstruction[];
}

/**
 * Evaluates and ranks real road routes (e.g., returned by Google Maps Route.computeRoutes)
 * against active safety incidents.
 */
export function rankComputedRoutes(
  rawRoutes: RawComputedRoute[],
  incidents: Incident[],
  mode: RouteMode
): SafeRouteOption[] {
  const usable = rawRoutes.filter((r) => r.points.length >= 2);
  if (usable.length === 0) return [];

  const evaluated = usable.map((route, idx) => {
    const ev = evaluateCorridorSafety(route.points, incidents, mode);
    const distanceKm =
      route.distanceMeters > 0
        ? Number((route.distanceMeters / 1000).toFixed(2))
        : ev.distanceKm;
    const durationMinutes =
      route.durationSeconds > 0
        ? Math.max(1, Math.round(route.durationSeconds / 60))
        : ev.durationMinutes;
    return { idx, route, ev, distanceKm, durationMinutes };
  });

  // Reference direct/fastest route for "avoidedCount".
  const shortest = [...evaluated].sort((a, b) => a.distanceKm - b.distanceKm)[0];
  const baseNearby = shortest.ev.nearbyIncidents.length;

  // Sort by highest safety score first, then shorter travel time.
  const sorted = [...evaluated].sort((a, b) => {
    if (b.ev.safetyScore !== a.ev.safetyScore) {
      return b.ev.safetyScore - a.ev.safetyScore;
    }
    return a.durationMinutes - b.durationMinutes;
  });

  const kinds: Array<'safest' | 'balanced' | 'direct'> =
    sorted.length === 1
      ? ['safest']
      : sorted.length === 2
        ? ['safest', 'direct']
        : ['safest', 'balanced', 'direct'];

  return sorted.slice(0, 3).map((item, pos) => {
    const kind = kinds[pos] ?? 'balanced';
    const avoidedCount = Math.max(0, baseNearby - item.ev.nearbyIncidents.length);
    return {
      id: `groute-${kind}-${pos}`,
      label:
        kind === 'safest'
          ? 'Самый безопасный путь'
          : kind === 'balanced'
            ? 'Сбалансированный маршрут'
            : 'Альтернативный (быстрый)',
      kind,
      points: item.route.points,
      distanceKm: item.distanceKm,
      durationMinutes: item.durationMinutes,
      safetyScore: item.ev.safetyScore,
      riskLevel: item.ev.riskLevel,
      nearbyIncidents: item.ev.nearbyIncidents,
      highRiskCount: item.ev.highRiskCount,
      avoidedCount,
      summary:
        item.ev.nearbyIncidents.length === 0
          ? 'На маршруте нет активных инцидентов.'
          : `Рядом с маршрутом: ${item.ev.nearbyIncidents.length} акт. событий.`,
      source: 'google_routes',
      steps: item.route.steps ?? [],
    };
  });
}

export const REGION_LANDMARKS: Record<string, Array<{ label: string; point: LatLngPoint }>> = {
  tashkent: [
    { label: 'Сквер Амира Темура', point: { lat: 41.3111, lng: 69.2797 } },
    { label: 'Рынок Чорсу', point: { lat: 41.3267, lng: 69.2348 } },
    { label: 'Чиланзар (м. Мирзо Улугбек)', point: { lat: 41.2817, lng: 69.2044 } },
    { label: 'Юнусабад (Мега Планет)', point: { lat: 41.3672, lng: 69.2907 } },
    { label: 'Южный вокзал', point: { lat: 41.2589, lng: 69.2227 } },
  ],
  samarkand: [
    { label: 'Площадь Регистан', point: { lat: 39.6547, lng: 66.9756 } },
    { label: 'Рынок Сиаб', point: { lat: 39.6621, lng: 66.9885 } },
    { label: 'Университетский бульвар', point: { lat: 39.6496, lng: 66.9532 } },
    { label: 'Ж/д вокзал Самарканд', point: { lat: 39.6852, lng: 66.9317 } },
  ],
  bukhara: [
    { label: 'Ляби-Хауз', point: { lat: 39.7731, lng: 64.4203 } },
    { label: 'Крепость Арк', point: { lat: 39.7779, lng: 64.4106 } },
    { label: 'Центральный рынок', point: { lat: 39.7662, lng: 64.4295 } },
  ],
  fergana: [
    { label: 'Парк им. Аль-Фергани', point: { lat: 40.3865, lng: 71.7864 } },
    { label: 'Центральный дехканский рынок', point: { lat: 40.3792, lng: 71.7981 } },
    { label: 'Аэропорт Фергана', point: { lat: 40.3588, lng: 71.7450 } },
  ],
  andijan: [
    { label: 'Площадь Бабура', point: { lat: 40.7821, lng: 72.3442 } },
    { label: 'Новый базар', point: { lat: 40.7684, lng: 72.3568 } },
    { label: 'Ж/д вокзал Андижан', point: { lat: 40.7495, lng: 72.3694 } },
  ],
  namangan: [
    { label: 'Парк Бабура', point: { lat: 40.9983, lng: 71.6726 } },
    { label: 'Чорсу рынок Наманган', point: { lat: 41.0082, lng: 71.6562 } },
    { label: 'Ж/д вокзал Наманган', point: { lat: 40.9854, lng: 71.6889 } },
  ],
  nukus: [
    { label: 'Музей им. Савицкого', point: { lat: 42.4637, lng: 59.6134 } },
    { label: 'Парк Дустлик', point: { lat: 42.4565, lng: 59.6221 } },
    { label: 'Ж/д вокзал Нукус', point: { lat: 42.4519, lng: 59.6485 } },
  ],
  tashkent_region: [
    { label: 'Центр г. Нурафшон', point: { lat: 41.0447, lng: 69.3586 } },
  ],
  sirdarya: [
    { label: 'Центр г. Гулистан', point: { lat: 40.4897, lng: 68.7842 } },
  ],
  jizzakh: [
    { label: 'Центр г. Джизак', point: { lat: 40.1158, lng: 67.8422 } },
  ],
  kashkadarya: [
    { label: 'Центр г. Карши', point: { lat: 38.8606, lng: 65.7891 } },
  ],
  surkhandarya: [
    { label: 'Центр г. Термез', point: { lat: 37.2242, lng: 67.2783 } },
  ],
  navoi: [
    { label: 'Центр г. Навои', point: { lat: 40.0844, lng: 65.3792 } },
  ],
  khorezm: [
    { label: 'Центр г. Ургенч', point: { lat: 41.55, lng: 60.6333 } },
  ],
};

/**
 * Shortest distance in kilometers from point `p` to line segment `a -> b`
 * using local equirectangular projection (accurate for city/regional distances).
 */
export function pointToSegmentDistanceKm(
  p: LatLngPoint,
  a: LatLngPoint,
  b: LatLngPoint
): number {
  const refLatRad = ((a.lat + b.lat + p.lat) / 3) * (Math.PI / 180);
  const kmPerDegLat = 111.32;
  const kmPerDegLng = 111.32 * Math.cos(refLatRad);

  const ax = a.lng * kmPerDegLng;
  const ay = a.lat * kmPerDegLat;
  const bx = b.lng * kmPerDegLng;
  const by = b.lat * kmPerDegLat;
  const px = p.lng * kmPerDegLng;
  const py = p.lat * kmPerDegLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-10) {
    return Math.hypot(px - ax, py - ay);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return Math.hypot(px - projX, py - projY);
}

function polylineDistanceKm(points: LatLngPoint[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i += 1) {
    sum += haversineDistanceKm(points[i - 1], points[i]);
  }
  return sum;
}

function buildCurvedPath(
  origin: LatLngPoint,
  destination: LatLngPoint,
  sideMultiplier: number,
  spreadFactor: number
): LatLngPoint[] {
  if (spreadFactor === 0 || sideMultiplier === 0) {
    const mid: LatLngPoint = {
      lat: (origin.lat + destination.lat) / 2,
      lng: (origin.lng + destination.lng) / 2,
    };
    return [origin, mid, destination];
  }

  const refLatRad = ((origin.lat + destination.lat) / 2) * (Math.PI / 180);
  const cosLat = Math.max(0.25, Math.cos(refLatRad));

  const dx = (destination.lng - origin.lng) * cosLat;
  const dy = destination.lat - origin.lat;
  const len = Math.hypot(dx, dy);
  if (len < 1e-5) {
    return [origin, destination];
  }

  // Unit perpendicular vector in scaled planar coordinates.
  const nx = (-dy / len) * sideMultiplier;
  const ny = (dx / len) * sideMultiplier;

  const offset = len * spreadFactor;
  const fractions = [0.22, 0.5, 0.78];
  const weights = [0.68, 1.0, 0.68];

  const waypoints: LatLngPoint[] = fractions.map((f, idx) => {
    const baseLat = origin.lat + (destination.lat - origin.lat) * f;
    const baseLng = origin.lng + (destination.lng - origin.lng) * f;
    return {
      lat: Number((baseLat + ny * offset * weights[idx]).toFixed(5)),
      lng: Number((baseLng + (nx * offset * weights[idx]) / cosLat).toFixed(5)),
    };
  });

  return [origin, ...waypoints, destination];
}

export interface CorridorEvaluation {
  distanceKm: number;
  durationMinutes: number;
  safetyScore: number;
  riskPenalty: number;
  riskLevel: SeverityLevel;
  nearbyIncidents: Incident[];
  highRiskCount: number;
}

export function evaluateCorridorSafety(
  points: LatLngPoint[],
  incidents: Incident[],
  mode: RouteMode
): CorridorEvaluation {
  const activeIncidents = incidents.filter(
    (inc) => inc.status === 'new' || inc.status === 'in_progress'
  );
  const rawKm = polylineDistanceKm(points);
  const roadFactor = mode === 'walk' ? 1.16 : 1.28;
  const distanceKm = Number(Math.max(0.1, rawKm * roadFactor).toFixed(2));
  const avgSpeedKmh = mode === 'walk' ? 4.8 : 28;
  const durationMinutes = Math.max(1, Math.round((distanceKm / avgSpeedKmh) * 60));

  let riskPenalty = 0;
  let highRiskCount = 0;
  const nearbyIncidents: Incident[] = [];

  for (const inc of activeIncidents) {
    let minDistKm = Infinity;
    for (let i = 1; i < points.length; i += 1) {
      const d = pointToSegmentDistanceKm(inc.location, points[i - 1], points[i]);
      if (d < minDistKm) minDistKm = d;
    }

    const hazardRadiusKm =
      inc.severity === 'high' ? 1.25 : inc.severity === 'medium' ? 0.9 : 0.65;
    if (minDistKm <= hazardRadiusKm) {
      nearbyIncidents.push(inc);
      const proximity = 1 - minDistKm / hazardRadiusKm;
      const baseWeight = inc.severity === 'high' ? 38 : inc.severity === 'medium' ? 22 : 10;
      riskPenalty += baseWeight * (0.45 + 0.55 * proximity);
      if (inc.severity === 'high') {
        highRiskCount += 1;
      }
    }
  }

  const safetyScore = Math.max(5, Math.min(100, Math.round(100 - riskPenalty)));
  const riskLevel: SeverityLevel =
    safetyScore >= 75 ? 'low' : safetyScore >= 45 ? 'medium' : 'high';

  return {
    distanceKm,
    durationMinutes,
    safetyScore,
    riskPenalty,
    riskLevel,
    nearbyIncidents,
    highRiskCount,
  };
}

export function generateSafeRoutes(
  origin: LatLngPoint,
  destination: LatLngPoint,
  incidents: Incident[],
  mode: RouteMode
): SafeRouteOption[] {
  const directPoints = buildCurvedPath(origin, destination, 0, 0);
  const directEval = evaluateCorridorSafety(directPoints, incidents, mode);

  const candidates = [
    { key: 'direct', points: directPoints, evalResult: directEval },
    {
      key: 'left_soft',
      points: buildCurvedPath(origin, destination, 1, 0.24),
      evalResult: evaluateCorridorSafety(
        buildCurvedPath(origin, destination, 1, 0.24),
        incidents,
        mode
      ),
    },
    {
      key: 'right_soft',
      points: buildCurvedPath(origin, destination, -1, 0.24),
      evalResult: evaluateCorridorSafety(
        buildCurvedPath(origin, destination, -1, 0.24),
        incidents,
        mode
      ),
    },
    {
      key: 'left_wide',
      points: buildCurvedPath(origin, destination, 1, 0.44),
      evalResult: evaluateCorridorSafety(
        buildCurvedPath(origin, destination, 1, 0.44),
        incidents,
        mode
      ),
    },
    {
      key: 'right_wide',
      points: buildCurvedPath(origin, destination, -1, 0.44),
      evalResult: evaluateCorridorSafety(
        buildCurvedPath(origin, destination, -1, 0.44),
        incidents,
        mode
      ),
    },
  ];

  const detours = candidates.filter((c) => c.key !== 'direct');

  // Safest route: highest safetyScore, tie-break by shorter duration.
  const safestCandidate = [...candidates].sort((a, b) => {
    if (b.evalResult.safetyScore !== a.evalResult.safetyScore) {
      return b.evalResult.safetyScore - a.evalResult.safetyScore;
    }
    return a.evalResult.durationMinutes - b.evalResult.durationMinutes;
  })[0];

  // Balanced route: pick a distinct detour different from safestCandidate.
  const balancedPool = detours.filter((c) => c.key !== safestCandidate.key);
  const balancedCandidate = [...balancedPool].sort((a, b) => {
    const scoreA = a.evalResult.safetyScore - a.evalResult.durationMinutes * 0.9;
    const scoreB = b.evalResult.safetyScore - b.evalResult.durationMinutes * 0.9;
    return scoreB - scoreA;
  })[0];

  const baseNearby = directEval.nearbyIncidents.length;

  const safestAvoided = Math.max(0, baseNearby - safestCandidate.evalResult.nearbyIncidents.length);
  const safestSummary =
    safestAvoided > 0
      ? `Обходит ${safestAvoided} ${safestAvoided === 1 ? 'очаг' : 'очага/очагов'} инцидентов по пути.`
      : safestCandidate.evalResult.nearbyIncidents.length === 0
        ? 'На маршруте нет активных инцидентов в опасной близости.'
        : 'Оптимальный коридор с минимальной плотностью инцидентов.';

  const options: SafeRouteOption[] = [
    {
      id: 'route-safest',
      label: 'Безопасный путь',
      kind: 'safest',
      points: safestCandidate.points,
      distanceKm: safestCandidate.evalResult.distanceKm,
      durationMinutes: safestCandidate.evalResult.durationMinutes,
      safetyScore: safestCandidate.evalResult.safetyScore,
      riskLevel: safestCandidate.evalResult.riskLevel,
      nearbyIncidents: safestCandidate.evalResult.nearbyIncidents,
      highRiskCount: safestCandidate.evalResult.highRiskCount,
      avoidedCount: safestAvoided,
      summary: safestSummary,
    },
    {
      id: 'route-balanced',
      label: 'Сбалансированный обход',
      kind: 'balanced',
      points: balancedCandidate.points,
      distanceKm: balancedCandidate.evalResult.distanceKm,
      durationMinutes: balancedCandidate.evalResult.durationMinutes,
      safetyScore: balancedCandidate.evalResult.safetyScore,
      riskLevel: balancedCandidate.evalResult.riskLevel,
      nearbyIncidents: balancedCandidate.evalResult.nearbyIncidents,
      highRiskCount: balancedCandidate.evalResult.highRiskCount,
      avoidedCount: Math.max(0, baseNearby - balancedCandidate.evalResult.nearbyIncidents.length),
      summary: 'Компромисс между временем в пути и удалённостью от проблемных зон.',
    },
    {
      id: 'route-direct',
      label: 'Прямой маршрут',
      kind: 'direct',
      points: directPoints,
      distanceKm: directEval.distanceKm,
      durationMinutes: directEval.durationMinutes,
      safetyScore: directEval.safetyScore,
      riskLevel: directEval.riskLevel,
      nearbyIncidents: directEval.nearbyIncidents,
      highRiskCount: directEval.highRiskCount,
      avoidedCount: 0,
      summary:
        directEval.nearbyIncidents.length > 0
          ? `Проходит рядом с ${directEval.nearbyIncidents.length} активными инцидентами.`
          : 'Короткий прямой коридор без зафиксированных угроз.',
    },
  ];

  // Ensure safest option doesn't accidentally reuse exact direct route when detours are strictly safer.
  return options;
}
