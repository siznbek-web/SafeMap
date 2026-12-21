import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { LatLngPoint } from '../types/safety.ts';

/*
 * Small Leaflet + OpenStreetMap adapter that mirrors the subset of the
 * @vis.gl/react-google-maps API this app uses (APIProvider, Map,
 * AdvancedMarker, useMap). No API key, no quota.
 */

const MapContext = createContext<L.Map | null>(null);

export function useMap(): L.Map | null {
  return useContext(MapContext);
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** Kept for API compatibility; OpenStreetMap needs no provider or key. */
export function APIProvider({ children }: { children: ReactNode; [key: string]: unknown }) {
  return <>{children}</>;
}

// CARTO Voyager: soft, readable basemap built on OpenStreetMap data.
const TILE_URL = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>';

export interface MapClickEvent {
  detail: { latLng: LatLngPoint | null };
}

interface MapProps {
  defaultCenter: LatLngPoint;
  defaultZoom: number;
  minZoom?: number;
  maxZoom?: number;
  restriction?: { latLngBounds: { north: number; south: number; east: number; west: number }; strictBounds?: boolean };
  onClick?: (event: MapClickEvent) => void;
  style?: CSSProperties;
  className?: string;
  children?: ReactNode;
  // Google-only props accepted and ignored so call sites stay unchanged.
  [key: string]: unknown;
}

export function Map({
  defaultCenter,
  defaultZoom,
  minZoom = 5,
  maxZoom = 18,
  restriction,
  onClick,
  style,
  className,
  children,
}: MapProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [map, setMap] = useState<L.Map | null>(null);
  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;

  useEffect(() => {
    if (!hostRef.current) return;
    const bounds = restriction
      ? L.latLngBounds(
          [restriction.latLngBounds.south, restriction.latLngBounds.west],
          [restriction.latLngBounds.north, restriction.latLngBounds.east]
        ).pad(0.05)
      : undefined;
    const instance = L.map(hostRef.current, {
      center: [defaultCenter.lat, defaultCenter.lng],
      zoom: defaultZoom,
      minZoom,
      maxZoom,
      zoomControl: false,
      attributionControl: true,
      maxBounds: bounds,
      maxBoundsViscosity: restriction?.strictBounds ? 0.9 : 0.5,
      zoomSnap: 0.5,
      wheelPxPerZoomLevel: 90,
      fadeAnimation: true,
      zoomAnimation: !prefersReducedMotion(),
      preferCanvas: false,
    });
    instance.attributionControl.setPrefix(false);
    L.tileLayer(TILE_URL, {
      attribution: TILE_ATTRIBUTION,
      subdomains: 'abcd',
      maxZoom: 19,
      detectRetina: false,
      crossOrigin: true,
    }).addTo(instance);
    instance.on('click', (e: L.LeafletMouseEvent) => {
      onClickRef.current?.({ detail: { latLng: { lat: e.latlng.lat, lng: e.latlng.lng } } });
    });
    // Container size can settle after layout/animations; keep tiles aligned.
    const ro = new ResizeObserver(() => instance.invalidateSize({ pan: false }));
    ro.observe(hostRef.current);
    setMap(instance);
    return () => {
      ro.disconnect();
      instance.remove();
      setMap(null);
    };
    // Initial view only, matching Google's default* semantics.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    map?.setMinZoom(minZoom);
  }, [map, minZoom]);

  return (
    <div className={`osm-map relative h-full w-full ${className ?? ''}`} style={style}>
      <div ref={hostRef} className="absolute inset-0 z-0 isolate" />
      <MapContext.Provider value={map}>{map ? children : null}</MapContext.Provider>
    </div>
  );
}

interface AdvancedMarkerProps {
  position: LatLngPoint;
  title?: string;
  zIndex?: number;
  onClick?: () => void;
  children?: ReactNode;
  /** 'bottom' mimics Google's AdvancedMarker anchor; 'center' for round pins. */
  anchor?: 'bottom' | 'center';
}

export function AdvancedMarker({ position, title, zIndex = 0, onClick, children, anchor = 'center' }: AdvancedMarkerProps) {
  const map = useMap();
  const [el, setEl] = useState<HTMLElement | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;

  useEffect(() => {
    if (!map) return;
    const marker = L.marker([position.lat, position.lng], {
      icon: L.divIcon({ className: 'osm-marker', html: '', iconSize: undefined }),
      title,
      keyboard: true,
      riseOnHover: true,
      zIndexOffset: zIndex * 100,
    });
    marker.on('click', () => onClickRef.current?.());
    marker.addTo(map);
    markerRef.current = marker;
    setEl(marker.getElement() ?? null);
    return () => {
      marker.remove();
      markerRef.current = null;
      setEl(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  useEffect(() => {
    markerRef.current?.setLatLng([position.lat, position.lng]);
  }, [position.lat, position.lng]);

  useEffect(() => {
    markerRef.current?.setZIndexOffset(zIndex * 100);
  }, [zIndex]);

  if (!el) return null;
  return createPortal(
    <div className={`osm-marker-inner ${anchor === 'bottom' ? 'is-bottom' : ''}`}>{children}</div>,
    el
  );
}

/** Smoothly move the camera (instant when the user prefers reduced motion). */
export function flyMapTo(map: L.Map, center: LatLngPoint, zoom: number) {
  if (prefersReducedMotion()) {
    map.setView([center.lat, center.lng], zoom, { animate: false });
  } else {
    map.flyTo([center.lat, center.lng], zoom, { duration: 0.8, easeLinearity: 0.35 });
  }
}
