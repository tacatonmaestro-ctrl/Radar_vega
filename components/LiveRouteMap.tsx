'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface RoutePoint {
  lat: number;
  lng: number;
  updated_at?: string;
}

interface LiveRouteMapProps {
  points: RoutePoint[];
  busLabel?: string;
  heightClass?: string;
}

export default function LiveRouteMap({
  points,
  busLabel = 'Bus escolar',
  heightClass = 'h-72',
}: LiveRouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] =
      points.length > 0
        ? [points[points.length - 1].lat, points[points.length - 1].lng]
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

    if (validPoints.length === 0) return;

    const latLngs: [number, number][] = validPoints.map((p) => [p.lat, p.lng]);

    if (latLngs.length > 1) {
      L.polyline(latLngs, {
        color: '#2563eb',
        weight: 4,
        opacity: 0.85,
      }).addTo(layerGroup);

      L.circleMarker(latLngs[0], {
        radius: 6,
        color: '#0f172a',
        fillColor: '#10b981',
        fillOpacity: 1,
        weight: 2,
      })
        .bindPopup('Inicio del recorrido')
        .addTo(layerGroup);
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
    map.invalidateSize();
  }, [points, busLabel]);

  return (
    <div
      className={`w-full ${heightClass} rounded-2xl overflow-hidden border border-slate-200 bg-slate-800 relative z-0`}
    >
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}