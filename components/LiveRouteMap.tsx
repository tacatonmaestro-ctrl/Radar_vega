'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface RoutePoint {
  lat: number;
  lng: number;
  updated_at?: string;
}

export interface StudentStop {
  id: string;
  full_name: string;
  pickup_address: string;
  lat: number | null;
  lng: number | null;
  order?: number;
  distanceFromPrevKm?: number;
}

interface LiveRouteMapProps {
  points: RoutePoint[];
  stops?: StudentStop[];
  suggestedRoutePath?: [number, number][];
  busLabel?: string;
  heightClass?: string;
}

export default function LiveRouteMap({
  points,
  stops = [],
  suggestedRoutePath = [],
  busLabel = 'Bus escolar',
  heightClass = 'h-72',
}: LiveRouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const validStops = stops.filter(
      (s): s is StudentStop & { lat: number; lng: number } =>
        typeof s.lat === 'number' &&
        typeof s.lng === 'number' &&
        Number.isFinite(s.lat) &&
        Number.isFinite(s.lng)
    );

    const initialCenter: [number, number] =
      points.length > 0
        ? [points[points.length - 1].lat, points[points.length - 1].lng]
        : validStops.length > 0
        ? [validStops[0].lat, validStops[0].lng]
        : [14.4894, -90.6153];

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: 15,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = layerGroup;

    setTimeout(() => {
      map.invalidateSize();
    }, 100);

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layerGroup = layerGroupRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();

    const validPoints = points.filter(
      (p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)
    );

    const validStops = stops.filter(
      (s): s is StudentStop & { lat: number; lng: number } =>
        typeof s.lat === 'number' &&
        typeof s.lng === 'number' &&
        Number.isFinite(s.lat) &&
        Number.isFinite(s.lng)
    );

    // 1. Ruta sugerida más corta (punteada esmeralda)
    if (suggestedRoutePath.length > 1) {
      L.polyline(suggestedRoutePath, {
        color: '#059669',
        weight: 3,
        opacity: 0.85,
        dashArray: '8, 8',
      }).addTo(layerGroup);
    }

    // 2. Puntos de casas de todos los alumnos
    validStops.forEach((stop, idx) => {
      const badge = stop.order ?? idx + 1;
      const icon = L.divIcon({
        className: 'custom-stop-pin',
        html: `<div style="background:#4f46e5;color:#fff;border:2px solid #fff;border-radius:9999px;width:24px;height:24px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;box-shadow:0 2px 6px rgba(0,0,0,0.35)">${badge}</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });

      L.marker([stop.lat, stop.lng], { icon })
        .bindPopup(
          `<strong>#${badge} · ${stop.full_name}</strong><br/><small>${stop.pickup_address}</small>${
            typeof stop.distanceFromPrevKm === 'number'
              ? `<br/><small>Tramo: ${stop.distanceFromPrevKm} km</small>`
              : ''
          }`
        )
        .addTo(layerGroup);
    });

    // 3. Recorrido real del chofer (línea azul) + posición actual (ámbar)
    if (validPoints.length > 0) {
      const latLngs: [number, number][] = validPoints.map((p) => [p.lat, p.lng]);

      if (latLngs.length > 1) {
        L.polyline(latLngs, {
          color: '#2563eb',
          weight: 4,
          opacity: 0.9,
        }).addTo(layerGroup);
      }

      const latest = validPoints[validPoints.length - 1];
      const currentLatLng: [number, number] = [latest.lat, latest.lng];

      const busMarker = L.circleMarker(currentLatLng, {
        radius: 9,
        color: '#ffffff',
        fillColor: '#f59e0b',
        fillOpacity: 1,
        weight: 3,
      })
        .bindPopup(
          `<strong>${busLabel}</strong><br/>${latest.lat.toFixed(5)}, ${latest.lng.toFixed(5)}${
            latest.updated_at
              ? `<br/><small>${new Date(latest.updated_at).toLocaleTimeString()}</small>`
              : ''
          }`
        )
        .addTo(layerGroup);

      busMarker.openPopup();
      map.setView(currentLatLng, map.getZoom() || 15, { animate: true });
    } else if (validStops.length > 0) {
      const bounds = L.latLngBounds(validStops.map((s) => [s.lat, s.lng]));
      map.fitBounds(bounds.pad(0.25));
    }

    map.invalidateSize();
  }, [points, stops, suggestedRoutePath, busLabel]);

  return (
    <div
      className={`w-full ${heightClass} rounded-2xl overflow-hidden border border-slate-200 bg-slate-800 relative z-0`}
    >
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}