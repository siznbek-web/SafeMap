import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { flyMapTo, useMap } from '../lib/osmMap.tsx';
import type { Incident, LatLngPoint, RiskZone } from '../types/safety.ts';

interface RiskZoneCircleProps {
  zone: RiskZone;
  onSelect?: (zone: RiskZone) => void;
}

const RISK_STYLE = {
  high: { stroke: '#DC2626', fill: '#DC2626', opacity: 0.14 },
  medium: { stroke: '#D97706', fill: '#D97706', opacity: 0.12 },
  low: { stroke: '#16A34A', fill: '#16A34A', opacity: 0.09 },
};

export function RiskZoneCircle({ zone, onSelect }: RiskZoneCircleProps) {
  const map = useMap();
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!map) return;
    const palette = RISK_STYLE[zone.riskLevel];
    const circle = L.circle([zone.center.lat, zone.center.lng], {
      radius: zone.radiusMeters,
      color: palette.stroke,
      opacity: 0.7,
      weight: 1.5,
      dashArray: '4 4',
      fillColor: palette.fill,
      fillOpacity: palette.opacity,
      interactive: Boolean(onSelectRef.current),
      className: 'osm-risk-zone',
    }).addTo(map);
    circle.on('click', (e) => {
      L.DomEvent.stop(e);
      onSelectRef.current?.(zone);
    });
    return () => {
      circle.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, zone.center.lat, zone.center.lng, zone.radiusMeters, zone.riskLevel]);

  return null;
}

interface HeatmapLayerOverlayProps {
  incidents: Incident[];
}

/** Soft multi-ring radial heatmap drawn with plain circles (no plugin needed). */
export function HeatmapLayerOverlay({ incidents }: HeatmapLayerOverlayProps) {
  const map = useMap();
  const [zoom, setZoom] = useState<number>(12);

  useEffect(() => {
    if (!map) return;
    const update = () => setZoom(Math.round(map.getZoom()));
    update();
    map.on('zoomend', update);
    return () => {
      map.off('zoomend', update);
    };
  }, [map]);

  useEffect(() => {
    if (!map) return;
    const zoomScale =
      zoom <= 6 ? 18 : zoom === 7 ? 10 : zoom === 8 ? 5.5 : zoom === 9 ? 2.8 : zoom === 10 ? 1.7 : 1;
    const group = L.layerGroup();
    for (const inc of incidents) {
      const weight = (inc.severity === 'high' ? 1.35 : inc.severity === 'medium' ? 1.0 : 0.72) * zoomScale;
      const rings =
        inc.severity === 'high'
          ? [
              { radius: 2600 * weight, color: '#F59E0B', opacity: 0.08 },
              { radius: 1650 * weight, color: '#EA580C', opacity: 0.14 },
              { radius: 850 * weight, color: '#DC2626', opacity: 0.24 },
            ]
          : inc.severity === 'medium'
            ? [
                { radius: 2100 * weight, color: '#FACC15', opacity: 0.07 },
                { radius: 1200 * weight, color: '#F59E0B', opacity: 0.14 },
                { radius: 550 * weight, color: '#EA580C', opacity: 0.2 },
              ]
            : [
                { radius: 1600 * weight, color: '#38BDF8', opacity: 0.06 },
                { radius: 850 * weight, color: '#0EA5E9', opacity: 0.12 },
              ];
      for (const ring of rings) {
        L.circle([inc.location.lat, inc.location.lng], {
          radius: ring.radius,
          stroke: false,
          fillColor: ring.color,
          fillOpacity: ring.opacity,
          interactive: false,
        }).addTo(group);
      }
    }
    group.addTo(map);
    return () => {
      group.remove();
    };
  }, [map, incidents, zoom]);

  return null;
}

interface DispatchRoutePolylineProps {
  from: LatLngPoint;
  to: LatLngPoint;
  highlighted?: boolean;
}

export function DispatchRoutePolyline({ from, to, highlighted = false }: DispatchRoutePolylineProps) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    const line = L.polyline(
      [
        [from.lat, from.lng],
        [to.lat, to.lng],
      ],
      {
        color: highlighted ? '#1D4ED8' : '#2563EB',
        opacity: highlighted ? 0.92 : 0.7,
        weight: highlighted ? 3.5 : 2.5,
        dashArray: highlighted ? '8 7' : '5 7',
        lineCap: 'round',
        interactive: false,
        className: 'osm-dispatch-line',
      }
    ).addTo(map);
    return () => {
      line.remove();
    };
  }, [map, from.lat, from.lng, to.lat, to.lng, highlighted]);

  return null;
}

interface RouteCandidatePolylineProps {
  points: LatLngPoint[];
  color: string;
  selected: boolean;
  dashed?: boolean;
  onSelect?: () => void;
}

export function RouteCandidatePolyline({ points, color, selected, dashed = false, onSelect }: RouteCandidatePolylineProps) {
  const map = useMap();
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!map || points.length < 2) return;
    const latlngs = points.map((p) => [p.lat, p.lng] as [number, number]);
    const group = L.layerGroup();
    // White casing under the selected route keeps it readable over any tile.
    if (selected && !dashed) {
      L.polyline(latlngs, { color: '#FFFFFF', weight: 9, opacity: 0.9, interactive: false, lineCap: 'round', lineJoin: 'round' }).addTo(group);
    }
    const line = L.polyline(latlngs, {
      color,
      opacity: selected ? 0.95 : 0.5,
      weight: selected ? 5 : 3.5,
      dashArray: dashed ? '6 9' : undefined,
      lineCap: 'round',
      lineJoin: 'round',
      interactive: Boolean(onSelectRef.current),
    }).addTo(group);
    line.on('click', (e) => {
      L.DomEvent.stop(e);
      onSelectRef.current?.();
    });
    group.addTo(map);
    if (selected) line.bringToFront();
    return () => {
      group.remove();
    };
  }, [map, points, color, selected, dashed]);

  return null;
}

interface MapViewportControllerProps {
  center: LatLngPoint;
  zoom: number;
  triggerKey: string;
}

export function MapViewportController({ center, zoom, triggerKey }: MapViewportControllerProps) {
  const map = useMap();
  const lastKeyRef = useRef<string>('');

  useEffect(() => {
    if (!map || lastKeyRef.current === triggerKey) return;
    const first = lastKeyRef.current === '';
    lastKeyRef.current = triggerKey;
    if (first) {
      map.setView([center.lat, center.lng], zoom, { animate: false });
    } else {
      flyMapTo(map, center, zoom);
    }
  }, [map, center.lat, center.lng, zoom, triggerKey]);

  return null;
}

interface UserGpsAccuracyCircleProps {
  center: LatLngPoint;
  accuracyMeters: number;
}

export function UserGpsAccuracyCircle({ center, accuracyMeters }: UserGpsAccuracyCircleProps) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    const circle = L.circle([center.lat, center.lng], {
      radius: Math.max(25, Math.min(2500, accuracyMeters)),
      color: '#1D4ED8',
      opacity: 0.45,
      weight: 1.5,
      fillColor: '#3B82F6',
      fillOpacity: 0.14,
      interactive: false,
    }).addTo(map);
    return () => {
      circle.remove();
    };
  }, [map, center.lat, center.lng, accuracyMeters]);

  return null;
}

interface RouteFitBoundsControllerProps {
  points: LatLngPoint[];
  triggerKey: string;
}

export function RouteFitBoundsController({ points, triggerKey }: RouteFitBoundsControllerProps) {
  const map = useMap();
  const lastKeyRef = useRef('');

  useEffect(() => {
    if (!map || points.length < 2 || lastKeyRef.current === triggerKey) return;
    lastKeyRef.current = triggerKey;
    const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number]));
    map.flyToBounds(bounds, {
      paddingTopLeft: [64, 64],
      paddingBottomRight: [64, 72],
      duration: 0.8,
      animate: !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    });
  }, [map, points, triggerKey]);

  return null;
}

interface MapZoomControlsProps {
  onResetUzbekistan: () => void;
  resetLabel?: string;
  resetTitle?: string;
  controlsGroupLabel?: string;
  zoomInLabel?: string;
  zoomOutLabel?: string;
  minZoom?: number;
}

export function MapZoomControls({
  onResetUzbekistan,
  resetLabel = 'UZ',
  resetTitle = 'Весь Узбекистан',
  controlsGroupLabel = 'Управление масштабом карты',
  zoomInLabel = 'Приблизить карту',
  zoomOutLabel = 'Отдалить карту',
  minZoom = 6,
}: MapZoomControlsProps) {
  const map = useMap();

  const handleZoom = (delta: number) => {
    if (!map) return;
    const current = Math.round(map.getZoom() ?? 11);
    const next = Math.min(18, Math.max(minZoom, current + delta));
    map.setZoom(next, { animate: true });
  };

  return (
    <div
      className="frost-card absolute bottom-[78px] right-3 z-20 flex flex-col overflow-hidden rounded-xl"
      role="group"
      aria-label={controlsGroupLabel}
    >
      <button
        type="button"
        onClick={() => handleZoom(1)}
        aria-label={zoomInLabel}
        title={zoomInLabel}
        className="btn-tactile flex h-9 w-10 items-center justify-center border-b border-slate-200/70 text-base font-semibold text-slate-800 hover:bg-white cursor-pointer"
      >
        +
      </button>
      <button
        type="button"
        onClick={() => handleZoom(-1)}
        aria-label={zoomOutLabel}
        title={zoomOutLabel}
        className="btn-tactile flex h-9 w-10 items-center justify-center border-b border-slate-200/70 text-base font-semibold text-slate-800 hover:bg-white cursor-pointer"
      >
        −
      </button>
      <button
        type="button"
        onClick={onResetUzbekistan}
        aria-label={resetTitle}
        title={resetTitle}
        className="btn-tactile flex h-9 w-10 items-center justify-center px-1 text-[10px] font-semibold tracking-tight text-blue-700 hover:bg-blue-50 cursor-pointer"
      >
        {resetLabel}
      </button>
    </div>
  );
}
