import type { LatLngPoint, RouteMode, RouteStepInstruction } from '../types/safety.ts';

/* Free OpenStreetMap services: Nominatim (search) and OSRM (routing). No key, no quota. */

export interface PlaceSuggestion {
  id: string;
  mainText: string;
  secondaryText: string;
  point: LatLngPoint;
}

export async function searchPlaces(
  query: string,
  bias: LatLngPoint,
  lang: 'ru' | 'uz',
  signal?: AbortSignal
): Promise<PlaceSuggestion[]> {
  const d = 0.35;
  const params = new URLSearchParams({
    q: query,
    format: 'jsonv2',
    addressdetails: '0',
    limit: '5',
    countrycodes: 'uz',
    'accept-language': lang === 'uz' ? 'uz,ru' : 'ru',
    viewbox: `${bias.lng - d},${bias.lat + d},${bias.lng + d},${bias.lat - d}`,
  });
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { signal });
  if (!res.ok) throw new Error(`nominatim ${res.status}`);
  const rows = (await res.json()) as Array<{ place_id: number; lat: string; lon: string; display_name: string; name?: string }>;
  return rows.map((r) => {
    const parts = r.display_name.split(',').map((p) => p.trim());
    return {
      id: String(r.place_id),
      mainText: r.name || parts[0] || r.display_name,
      secondaryText: parts.slice(1, 4).join(', '),
      point: { lat: Number(r.lat), lng: Number(r.lon) },
    };
  });
}

export interface OsrmRoute {
  points: LatLngPoint[];
  distanceMeters: number;
  durationSeconds: number;
  steps: RouteStepInstruction[];
}

const MODIFIER_RU: Record<string, string> = {
  left: 'налево',
  right: 'направо',
  'slight left': 'плавно налево',
  'slight right': 'плавно направо',
  'sharp left': 'резко налево',
  'sharp right': 'резко направо',
  straight: 'прямо',
  uturn: 'разворот',
};

function stepText(step: { maneuver: { type: string; modifier?: string }; name?: string }): string {
  const street = step.name ? ` на ${step.name}` : '';
  const mod = step.maneuver.modifier ? MODIFIER_RU[step.maneuver.modifier] ?? '' : '';
  switch (step.maneuver.type) {
    case 'depart':
      return `Начните движение${step.name ? ` по ${step.name}` : ''}`;
    case 'arrive':
      return 'Вы прибыли в точку назначения';
    case 'roundabout':
    case 'rotary':
      return `На кольце выезжайте${street}`;
    case 'turn':
    case 'end of road':
    case 'fork':
      return `Поверните ${mod}${street}`.replace(/\s+/g, ' ').trim();
    default:
      return `${mod ? `Держитесь ${mod}` : 'Продолжайте'}${street}`;
  }
}

export async function computeOsrmRoutes(
  origin: LatLngPoint,
  destination: LatLngPoint,
  mode: RouteMode,
  signal?: AbortSignal
): Promise<OsrmRoute[]> {
  const profile = mode === 'walk' ? 'routed-foot/route/v1/foot' : 'routed-car/route/v1/driving';
  const coords = `${origin.lng},${origin.lat};${destination.lng},${destination.lat}`;
  const url = `https://routing.openstreetmap.de/${profile}/${coords}?overview=full&geometries=geojson&alternatives=true&steps=true`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`osrm ${res.status}`);
  const data = (await res.json()) as {
    code: string;
    routes?: Array<{
      distance: number;
      duration: number;
      geometry: { coordinates: Array<[number, number]> };
      legs: Array<{ steps: Array<{ distance: number; duration: number; name?: string; maneuver: { type: string; modifier?: string } }> }>;
    }>;
  };
  if (data.code !== 'Ok' || !data.routes) return [];
  return data.routes.map((r) => ({
    points: r.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })),
    distanceMeters: Math.round(r.distance),
    durationSeconds: Math.round(r.duration),
    steps: r.legs.flatMap((leg) =>
      leg.steps.map((s) => ({
        instruction: stepText(s),
        distanceMeters: Math.round(s.distance),
        durationSeconds: Math.round(s.duration),
      }))
    ),
  }));
}
