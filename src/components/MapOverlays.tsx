/// <reference types="google.maps" />
import { useEffect, useRef, useState } from 'react';
import { useMap } from '@vis.gl/react-google-maps';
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
  const circleRef = useRef<google.maps.Circle | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.Circle) {
      return;
    }

    const palette = RISK_STYLE[zone.riskLevel];
    const circle = new google.maps.Circle({
      map,
      center: { lat: zone.center.lat, lng: zone.center.lng },
      radius: zone.radiusMeters,
      strokeColor: palette.stroke,
      strokeOpacity: 0.65,
      strokeWeight: 1.5,
      fillColor: palette.fill,
      fillOpacity: palette.opacity,
      clickable: Boolean(onSelectRef.current),
      zIndex: zone.riskLevel === 'high' ? 3 : zone.riskLevel === 'medium' ? 2 : 1,
    });

    const listener = circle.addListener('click', () => {
      onSelectRef.current?.(zone);
    });

    circleRef.current = circle;

    return () => {
      listener.remove();
      circle.setMap(null);
      circleRef.current = null;
    };
  }, [map, zone.center.lat, zone.center.lng, zone.radiusMeters, zone.riskLevel]);

  return null;
}

interface HeatmapLayerOverlayProps {
  incidents: Incident[];
}

/**
 * Multi-ring radial heatmap overlay built with native google.maps.Circle instances.
 * Works reliably without deprecated visualization.HeatmapLayer or WebGL2.
 */
export function HeatmapLayerOverlay({ incidents }: HeatmapLayerOverlayProps) {
  const map = useMap();
  const circlesRef = useRef<google.maps.Circle[]>([]);
  const [zoom, setZoom] = useState<number>(12);

  useEffect(() => {
    if (!map) return;
    setZoom(map.getZoom() ?? 12);
    const listener = map.addListener('zoom_changed', () => {
      setZoom(map.getZoom() ?? 12);
    });
    return () => {
      listener.remove();
    };
  }, [map]);

  useEffect(() => {
    // Cleanup prior instances before redrawing.
    for (const c of circlesRef.current) {
      c.setMap(null);
    }
    circlesRef.current = [];

    if (!map || typeof google === 'undefined' || !google.maps?.Circle) {
      return;
    }

    // Scale softly on country-wide overview zooms so risk density remains visible across Uzbekistan.
    const zoomScale =
      zoom <= 6 ? 18 : zoom === 7 ? 10 : zoom === 8 ? 5.5 : zoom === 9 ? 2.8 : zoom === 10 ? 1.7 : 1;

    const created: google.maps.Circle[] = [];
    for (const inc of incidents) {
      const weight =
        (inc.severity === 'high' ? 1.35 : inc.severity === 'medium' ? 1.0 : 0.72) *
        zoomScale;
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
        const circle = new google.maps.Circle({
          map,
          center: { lat: inc.location.lat, lng: inc.location.lng },
          radius: ring.radius,
          strokeWeight: 0,
          fillColor: ring.color,
          fillOpacity: ring.opacity,
          clickable: false,
          zIndex: 0,
        });
        created.push(circle);
      }
    }

    circlesRef.current = created;

    return () => {
      for (const c of circlesRef.current) {
        c.setMap(null);
      }
      circlesRef.current = [];
    };
  }, [map, incidents, zoom]);

  return null;
}

interface DispatchRoutePolylineProps {
  from: LatLngPoint;
  to: LatLngPoint;
  highlighted?: boolean;
}

export function DispatchRoutePolyline({
  from,
  to,
  highlighted = false,
}: DispatchRoutePolylineProps) {
  const map = useMap();
  const lineRef = useRef<google.maps.Polyline | null>(null);

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.Polyline) {
      return;
    }

    const polyline = new google.maps.Polyline({
      map,
      path: [
        { lat: from.lat, lng: from.lng },
        { lat: to.lat, lng: to.lng },
      ],
      strokeColor: highlighted ? '#1D4ED8' : '#2563EB',
      strokeOpacity: highlighted ? 0.92 : 0.65,
      strokeWeight: highlighted ? 3.5 : 2,
      icons: [
        {
          icon: {
            path: 'M 0,-1 0,1',
            strokeOpacity: 1,
            scale: highlighted ? 3 : 2,
          },
          offset: '0',
          repeat: '12px',
        },
      ],
      geodesic: true,
      zIndex: highlighted ? 5 : 2,
    });

    lineRef.current = polyline;

    return () => {
      polyline.setMap(null);
      lineRef.current = null;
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

export function RouteCandidatePolyline({
  points,
  color,
  selected,
  dashed = false,
  onSelect,
}: RouteCandidatePolylineProps) {
  const map = useMap();
  const lineRef = useRef<google.maps.Polyline | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.Polyline || points.length < 2) {
      return;
    }

    const polyline = new google.maps.Polyline({
      map,
      path: points.map((p) => ({ lat: p.lat, lng: p.lng })),
      strokeColor: color,
      strokeOpacity: dashed ? 0 : selected ? 0.94 : 0.42,
      strokeWeight: selected ? 5 : 3,
      icons: dashed
        ? [
            {
              icon: {
                path: 'M 0,-1 0,1',
                strokeOpacity: selected ? 0.9 : 0.48,
                scale: selected ? 3.5 : 2.5,
              },
              offset: '0',
              repeat: '12px',
            },
          ]
        : undefined,
      clickable: Boolean(onSelectRef.current),
      geodesic: true,
      zIndex: selected ? 14 : 6,
    });

    const listener = polyline.addListener('click', () => {
      onSelectRef.current?.();
    });

    lineRef.current = polyline;

    return () => {
      listener.remove();
      polyline.setMap(null);
      lineRef.current = null;
    };
  }, [map, points, color, selected, dashed]);

  return null;
}

interface MapViewportControllerProps {
  center: LatLngPoint;
  zoom: number;
  triggerKey: string;
}

export function MapViewportController({
  center,
  zoom,
  triggerKey,
}: MapViewportControllerProps) {
  const map = useMap();
  const lastKeyRef = useRef<string>('');

  useEffect(() => {
    if (!map || lastKeyRef.current === triggerKey) return;
    lastKeyRef.current = triggerKey;
    map.panTo({ lat: center.lat, lng: center.lng });
    map.setZoom(zoom);
  }, [map, center.lat, center.lng, zoom, triggerKey]);

  return null;
}

interface UserGpsAccuracyCircleProps {
  center: LatLngPoint;
  accuracyMeters: number;
}

export function UserGpsAccuracyCircle({
  center,
  accuracyMeters,
}: UserGpsAccuracyCircleProps) {
  const map = useMap();
  const circleRef = useRef<google.maps.Circle | null>(null);

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.Circle) {
      return;
    }

    const radius = Math.max(25, Math.min(2500, accuracyMeters));
    const circle = new google.maps.Circle({
      map,
      center: { lat: center.lat, lng: center.lng },
      radius,
      strokeColor: '#1D4ED8',
      strokeOpacity: 0.45,
      strokeWeight: 1.5,
      fillColor: '#3B82F6',
      fillOpacity: 0.14,
      clickable: false,
      zIndex: 8,
    });
    circleRef.current = circle;

    return () => {
      circle.setMap(null);
      circleRef.current = null;
    };
  }, [map, center.lat, center.lng, accuracyMeters]);

  return null;
}

interface RouteFitBoundsControllerProps {
  points: LatLngPoint[];
  triggerKey: string;
}

export function RouteFitBoundsController({
  points,
  triggerKey,
}: RouteFitBoundsControllerProps) {
  const map = useMap();
  const lastKeyRef = useRef('');

  useEffect(() => {
    if (!map || points.length < 2 || lastKeyRef.current === triggerKey) return;
    if (typeof google === 'undefined' || !google.maps?.LatLngBounds) return;
    lastKeyRef.current = triggerKey;
    const bounds = new google.maps.LatLngBounds();
    for (const pt of points) {
      bounds.extend({ lat: pt.lat, lng: pt.lng });
    }
    map.fitBounds(bounds, { top: 64, right: 64, bottom: 72, left: 64 });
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
    const current = map.getZoom() ?? 11;
    const next = Math.min(18, Math.max(minZoom, current + delta));
    map.setZoom(next);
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
