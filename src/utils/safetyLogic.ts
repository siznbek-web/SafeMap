import type {
  CreateIncidentInput,
  DispatchStatus,
  Incident,
  IncidentCategory,
  IncidentStatus,
  LatLngPoint,
  MapBounds,
  PatrolStatus,
  PatrolType,
  PatrolUnit,
  RiskZone,
  SafetyStateSnapshot,
  SeverityLevel,
  UserRole,
  UzbekistanRegion,
  WsServerMessage,
} from '../types/safety.ts';

export const UZBEKISTAN_BOUNDS = {
  minLat: 37.0,
  maxLat: 45.7,
  minLng: 55.8,
  maxLng: 73.3,
};

export const UZBEKISTAN_MAP_BOUNDS: MapBounds = {
  north: 45.75,
  south: 37.05,
  west: 55.85,
  east: 73.35,
};

export const REGION_MAP_BOUNDS: Record<string, MapBounds> = {
  tashkent: { north: 41.52, south: 41.10, west: 68.96, east: 69.56 },
  samarkand: { north: 39.82, south: 39.48, west: 66.72, east: 67.22 },
  bukhara: { north: 39.94, south: 39.60, west: 64.20, east: 64.68 },
  fergana: { north: 40.54, south: 40.22, west: 71.56, east: 72.02 },
  andijan: { north: 40.94, south: 40.62, west: 72.12, east: 72.58 },
  namangan: { north: 41.15, south: 40.84, west: 71.44, east: 71.92 },
  nukus: { north: 42.62, south: 42.30, west: 59.38, east: 59.88 },
  tashkent_region: { north: 41.22, south: 40.86, west: 69.10, east: 69.62 },
  sirdarya: { north: 40.67, south: 40.31, west: 68.52, east: 69.04 },
  jizzakh: { north: 40.30, south: 39.94, west: 67.58, east: 68.10 },
  kashkadarya: { north: 39.04, south: 38.68, west: 65.53, east: 66.05 },
  surkhandarya: { north: 37.40, south: 37.04, west: 67.02, east: 67.54 },
  navoi: { north: 40.26, south: 39.90, west: 65.12, east: 65.64 },
  khorezm: { north: 41.73, south: 41.37, west: 60.37, east: 60.89 },
};

export function getRegionBounds(regionId: string): MapBounds {
  return REGION_MAP_BOUNDS[regionId] ?? UZBEKISTAN_MAP_BOUNDS;
}

export function isPointInBounds(point: LatLngPoint, bounds: MapBounds): boolean {
  return (
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    point.lat >= bounds.south &&
    point.lat <= bounds.north &&
    point.lng >= bounds.west &&
    point.lng <= bounds.east
  );
}

export const ROLE_LABELS: Record<UserRole, string> = {
  citizen: 'Гражданский',
  officer: 'Офицер',
  call_center: 'Кол-центр',
};

export const DISPATCH_STATUS_LABELS: Record<DispatchStatus, string> = {
  sent: 'Новое задание',
  acknowledged: 'Принял выезд',
  completed: 'Выполнено',
};

export const REGION_OVD_CONTACTS: Record<
  string,
  { department: string; address: string; deskPhone: string }
> = {
  tashkent: {
    department: 'ГУВД г. Ташкента',
    address: 'г. Ташкент, ул. Саида Барака, 7',
    deskPhone: '102 / +998 71 232-30-40',
  },
  samarkand: {
    department: 'УВД Самаркандской области',
    address: 'г. Самарканд, ул. Амира Темура, 2',
    deskPhone: '102 / +998 66 231-11-02',
  },
  bukhara: {
    department: 'УВД Бухарской области',
    address: 'г. Бухара, ул. Бахоуддина Накшбанда, 11',
    deskPhone: '102 / +998 65 224-11-02',
  },
  fergana: {
    department: 'УВД Ферганской области',
    address: 'г. Фергана, ул. Аль-Фергани, 19',
    deskPhone: '102 / +998 73 244-11-02',
  },
  andijan: {
    department: 'УВД Андижанской области',
    address: 'г. Андижан, ул. Бабура, 15',
    deskPhone: '102 / +998 74 223-11-02',
  },
  namangan: {
    department: 'УВД Наманганской области',
    address: 'г. Наманган, ул. Ислама Каримова, 14',
    deskPhone: '102 / +998 69 227-11-02',
  },
  nukus: {
    department: 'МВД Республики Каракалпакстан',
    address: 'г. Нукус, ул. Турткуль гузари, 20',
    deskPhone: '102 / +998 61 222-11-02',
  },
  tashkent_region: {
    department: 'УВД Ташкентской области',
    address: 'г. Нурафшон',
    deskPhone: '102 / 112',
  },
  sirdarya: {
    department: 'УВД Сырдарьинской области',
    address: 'г. Гулистан',
    deskPhone: '102 / 112',
  },
  jizzakh: {
    department: 'УВД Джизакской области',
    address: 'г. Джизак',
    deskPhone: '102 / 112',
  },
  kashkadarya: {
    department: 'УВД Кашкадарьинской области',
    address: 'г. Карши',
    deskPhone: '102 / 112',
  },
  surkhandarya: {
    department: 'УВД Сурхандарьинской области',
    address: 'г. Термез',
    deskPhone: '102 / 112',
  },
  navoi: {
    department: 'УВД Навоийской области',
    address: 'г. Навои',
    deskPhone: '102 / 112',
  },
  khorezm: {
    department: 'УВД Хорезмской области',
    address: 'г. Ургенч',
    deskPhone: '102 / 112',
  },
};

export const UZBEKISTAN_REGIONS: UzbekistanRegion[] = [
  { id: 'all', name: 'Весь Узбекистан', center: { lat: 41.3775, lng: 64.5853 }, zoom: 6 },
  { id: 'tashkent', name: 'Ташкент', center: { lat: 41.2995, lng: 69.2401 }, zoom: 12 },
  { id: 'samarkand', name: 'Самарканд', center: { lat: 39.6542, lng: 66.9597 }, zoom: 12 },
  { id: 'bukhara', name: 'Бухара', center: { lat: 39.7747, lng: 64.4286 }, zoom: 12 },
  { id: 'fergana', name: 'Фергана', center: { lat: 40.3864, lng: 71.7864 }, zoom: 12 },
  { id: 'andijan', name: 'Андижан', center: { lat: 40.7821, lng: 72.3442 }, zoom: 12 },
  { id: 'namangan', name: 'Наманган', center: { lat: 40.9983, lng: 71.6726 }, zoom: 12 },
  { id: 'nukus', name: 'Нукус', center: { lat: 42.4619, lng: 59.6166 }, zoom: 12 },
  { id: 'tashkent_region', name: 'Ташкентская обл.', center: { lat: 41.0447, lng: 69.3586 }, zoom: 12 },
  { id: 'sirdarya', name: 'Сырдарья', center: { lat: 40.4897, lng: 68.7842 }, zoom: 12 },
  { id: 'jizzakh', name: 'Джизак', center: { lat: 40.1158, lng: 67.8422 }, zoom: 12 },
  { id: 'kashkadarya', name: 'Кашкадарья', center: { lat: 38.8606, lng: 65.7891 }, zoom: 12 },
  { id: 'surkhandarya', name: 'Сурхандарья', center: { lat: 37.2242, lng: 67.2783 }, zoom: 12 },
  { id: 'navoi', name: 'Навои', center: { lat: 40.0844, lng: 65.3792 }, zoom: 12 },
  { id: 'khorezm', name: 'Хорезм', center: { lat: 41.55, lng: 60.6333 }, zoom: 12 },
];

export const CATEGORY_LABELS: Record<IncidentCategory, string> = {
  traffic: 'ДТП и трафик',
  public_order: 'Общественный порядок',
  theft: 'Кража / имущество',
  road_hazard: 'Опасный участок дороги',
  fire_emergency: 'Возгорание / ЧС',
  lighting: 'Освещение и среда',
  other: 'Другое обращение',
};

export const SEVERITY_LABELS: Record<SeverityLevel, string> = {
  low: 'Низкий',
  medium: 'Средний',
  high: 'Высокий',
};

export const INCIDENT_STATUS_LABELS: Record<IncidentStatus, string> = {
  new: 'Новое',
  in_progress: 'В работе',
  resolved: 'Решено',
  dismissed: 'Отклонено',
};

export const PATROL_STATUS_LABELS: Record<PatrolStatus, string> = {
  available: 'Свободен',
  en_route: 'В пути',
  on_scene: 'На месте',
  reserve: 'В резерве',
};

export const PATROL_TYPE_LABELS: Record<PatrolType, string> = {
  car: 'Автопатруль',
  foot: 'Пеший наряд',
  traffic: 'Патруль ДПС',
};

export function getRegionName(regionId: string): string {
  return UZBEKISTAN_REGIONS.find((r) => r.id === regionId)?.name ?? 'Узбекистан';
}

export function haversineDistanceKm(a: LatLngPoint, b: LatLngPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function estimateEtaMinutes(distanceKm: number, patrolType: PatrolType = 'car'): number {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
    return 1;
  }
  const avgSpeedKmh = patrolType === 'foot' ? 5.5 : patrolType === 'traffic' ? 42 : 34;
  // Road factor approximates real city turn/intersection overhead.
  const adjustedKm = distanceKm * (patrolType === 'foot' ? 1.15 : 1.32);
  return Math.max(1, Math.round((adjustedKm / avgSpeedKmh) * 60));
}

export interface NearestPatrolMatch {
  patrol: PatrolUnit;
  distanceKm: number;
  etaMinutes: number;
}

export function findNearestAvailablePatrol(
  location: LatLngPoint,
  patrols: PatrolUnit[],
  preferredRegionId?: string
): NearestPatrolMatch | null {
  const available = patrols.filter((p) => p.status === 'available');
  if (available.length === 0) {
    return null;
  }

  const sameRegion = preferredRegionId
    ? available.filter((p) => p.regionId === preferredRegionId)
    : [];
  const candidates = sameRegion.length > 0 ? sameRegion : available;

  let best: NearestPatrolMatch | null = null;
  for (const patrol of candidates) {
    const distanceKm = haversineDistanceKm(patrol.location, location);
    if (!best || distanceKm < best.distanceKm) {
      best = {
        patrol,
        distanceKm: Number(distanceKm.toFixed(2)),
        etaMinutes: estimateEtaMinutes(distanceKm, patrol.type),
      };
    }
  }
  return best;
}

export function findNearestRegionId(location: LatLngPoint): string {
  const cities = UZBEKISTAN_REGIONS.filter((r) => r.id !== 'all');
  let bestId = 'tashkent';
  let bestDistance = Infinity;
  for (const region of cities) {
    const dist = haversineDistanceKm(location, region.center);
    if (dist < bestDistance) {
      bestDistance = dist;
      bestId = region.id;
    }
  }
  return bestId;
}

export function isPointInUzbekistan(location: LatLngPoint): boolean {
  return (
    Number.isFinite(location.lat) &&
    Number.isFinite(location.lng) &&
    location.lat >= UZBEKISTAN_BOUNDS.minLat &&
    location.lat <= UZBEKISTAN_BOUNDS.maxLat &&
    location.lng >= UZBEKISTAN_BOUNDS.minLng &&
    location.lng <= UZBEKISTAN_BOUNDS.maxLng
  );
}

export function validateIncidentInput(input: Partial<CreateIncidentInput>): Record<string, string> {
  const errors: Record<string, string> = {};
  const title = (input.title ?? '').trim();
  const address = (input.address ?? '').trim();
  const description = (input.description ?? '').trim();

  if (title.length < 4) {
    errors.title = 'Укажите краткий заголовок (минимум 4 символа).';
  }
  if (address.length < 3) {
    errors.address = 'Укажите адрес или ориентир.';
  }
  if (description.length < 10) {
    errors.description = 'Опишите ситуацию подробнее (минимум 10 символов).';
  }
  if (!input.location || !isPointInUzbekistan(input.location)) {
    errors.location = 'Выберите корректные координаты в пределах Узбекистана.';
  }
  if (!input.category || !(input.category in CATEGORY_LABELS)) {
    errors.category = 'Выберите категорию происшествия.';
  }
  if (!input.severity || !(input.severity in SEVERITY_LABELS)) {
    errors.severity = 'Выберите уровень опасности.';
  }
  if (input.anonymous === false) {
    const contact = (input.reporterContact ?? '').trim();
    if (contact.length < 5) {
      errors.reporterContact = 'Укажите телефон или почту, либо отметьте «Анонимно».';
    }
  }
  return errors;
}

export function computeRiskZones(incidents: Incident[]): RiskZone[] {
  const active = incidents.filter((i) => i.status === 'new' || i.status === 'in_progress');
  const clusters: Array<{
    regionId: string;
    items: Incident[];
    center: LatLngPoint;
  }> = [];

  // Cluster incidents within 2.5 km into localized predictive risk zones.
  for (const incident of active) {
    let matchedCluster = clusters.find(
      (c) =>
        c.regionId === incident.regionId &&
        haversineDistanceKm(c.center, incident.location) <= 2.5
    );
    if (!matchedCluster) {
      matchedCluster = {
        regionId: incident.regionId,
        items: [],
        center: { ...incident.location },
      };
      clusters.push(matchedCluster);
    }
    matchedCluster.items.push(incident);
    const count = matchedCluster.items.length;
    matchedCluster.center = {
      lat:
        matchedCluster.items.reduce((acc, item) => acc + item.location.lat, 0) / count,
      lng:
        matchedCluster.items.reduce((acc, item) => acc + item.location.lng, 0) / count,
    };
  }

  return clusters
    .map((cluster, idx) => {
      let score = 0;
      const categoryCounts: Partial<Record<IncidentCategory, number>> = {};
      for (const item of cluster.items) {
        score += item.severity === 'high' ? 35 : item.severity === 'medium' ? 20 : 10;
        categoryCounts[item.category] = (categoryCounts[item.category] ?? 0) + 1;
      }
      const riskScore = Math.min(100, score);
      const riskLevel: SeverityLevel =
        riskScore >= 55 ? 'high' : riskScore >= 30 ? 'medium' : 'low';
      const dominantCategory = (Object.entries(categoryCounts).sort(
        (a, b) => (b[1] ?? 0) - (a[1] ?? 0)
      )[0]?.[0] ?? 'other') as IncidentCategory;

      return {
        id: `zone-${cluster.regionId}-${idx + 1}`,
        regionId: cluster.regionId,
        label: `${getRegionName(cluster.regionId)} · зона риска ${idx + 1}`,
        center: {
          lat: Number(cluster.center.lat.toFixed(5)),
          lng: Number(cluster.center.lng.toFixed(5)),
        },
        radiusMeters: Math.min(1800, 650 + cluster.items.length * 260),
        riskLevel,
        incidentCount: cluster.items.length,
        riskScore,
        dominantCategory,
      };
    })
    .sort((a, b) => b.riskScore - a.riskScore);
}

export interface IncidentFilters {
  regionId: string;
  category?: 'all' | IncidentCategory;
  severity: 'all' | SeverityLevel;
  status: 'all' | IncidentStatus;
  search: string;
}

export function filterIncidents(incidents: Incident[], filters: IncidentFilters): Incident[] {
  const query = filters.search.trim().toLowerCase();
  return incidents.filter((item) => {
    if (filters.regionId !== 'all' && item.regionId !== filters.regionId) {
      return false;
    }
    if (filters.category && filters.category !== 'all' && item.category !== filters.category) {
      return false;
    }
    if (filters.severity !== 'all' && item.severity !== filters.severity) {
      return false;
    }
    if (filters.status !== 'all' && item.status !== filters.status) {
      return false;
    }
    if (query.length > 0) {
      const hay = [
        item.id,
        item.title,
        item.address,
        item.description,
        CATEGORY_LABELS[item.category],
        getRegionName(item.regionId),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(query)) {
        return false;
      }
    }
    return true;
  });
}

export function applyWsMessage(
  state: SafetyStateSnapshot,
  message: WsServerMessage
): SafetyStateSnapshot {
  switch (message.type) {
    case 'state:init':
      return message.payload;

    case 'incident:created': {
      if (state.incidents.some((i) => i.id === message.payload.id)) {
        return state;
      }
      return {
        ...state,
        incidents: [message.payload, ...state.incidents],
      };
    }

    case 'incident:updated': {
      const exists = state.incidents.some((i) => i.id === message.payload.id);
      if (!exists) {
        return {
          ...state,
          incidents: [message.payload, ...state.incidents],
        };
      }
      return {
        ...state,
        incidents: state.incidents.map((i) =>
          i.id === message.payload.id ? message.payload : i
        ),
      };
    }

    case 'incident:deleted': {
      return {
        ...state,
        incidents: state.incidents.filter((i) => i.id !== message.payload.id),
      };
    }

    case 'patrol:created': {
      if (state.patrols.some((p) => p.id === message.payload.id)) {
        return state;
      }
      return {
        ...state,
        patrols: [...state.patrols, message.payload],
      };
    }

    case 'patrol:updated': {
      const exists = state.patrols.some((p) => p.id === message.payload.id);
      if (!exists) {
        return {
          ...state,
          patrols: [...state.patrols, message.payload],
        };
      }
      return {
        ...state,
        patrols: state.patrols.map((p) =>
          p.id === message.payload.id ? message.payload : p
        ),
      };
    }

    case 'alert:created': {
      if (state.alerts.some((a) => a.id === message.payload.id)) {
        return state;
      }
      return {
        ...state,
        alerts: [message.payload, ...state.alerts].slice(0, 20),
      };
    }

    case 'ai:updated':
      return {
        ...state,
        lastAiReport: message.payload,
      };

    case 'presence:count':
      return {
        ...state,
        connectedClients: message.payload.count,
      };

    default:
      return state;
  }
}

export function formatRelativeTimeRu(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.max(0, Math.floor(diffMs / 60000));
  if (minutes < 1) return 'только что';
  if (minutes < 60) return `${minutes} мин назад`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ч назад`;
  const days = Math.floor(hours / 24);
  return `${days} дн назад`;
}

export function formatCoord(point: LatLngPoint): string {
  return `${point.lat.toFixed(4)}, ${point.lng.toFixed(4)}`;
}
