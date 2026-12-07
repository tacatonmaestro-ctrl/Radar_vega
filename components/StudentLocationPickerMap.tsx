'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface StudentLocationPickerMapProps {
  lat: number | null;
  lng: number | null;
  onChange: (lat: number, lng: number) => void;
  heightClass?: string;
}

export default function StudentLocationPickerMap({
  lat,
  lng,
  onChange,
  heightClass = 'h-56',
}: StudentLocationPickerMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const onChangeRef = useRef(onChange);

  onChangeRef.current = onChange;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] =
      lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng)
        ? [lat, lng]
        : [14.4894, -90.6153];

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: 16,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      const nextLat = Number(e.latlng.lat.toFixed(6));
      const nextLng = Number(e.latlng.lng.toFixed(6));
      onChangeRef.current(nextLat, nextLng);
    });

    mapRef.current = map;

    setTimeout(() => {
      map.invalidateSize();
    }, 100);

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (markerRef.current) {
      markerRef.current.remove();
      markerRef.current = null;
    }

    if (lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng)) {
      const marker = L.circleMarker([lat, lng], {
        radius: 9,
        color: '#ffffff',
        fillColor: '#4f46e5',
        fillOpacity: 1,
        weight: 3,
      })
        .bindPopup(`Casa: ${lat.toFixed(5)}, ${lng.toFixed(5)}`)
        .addTo(map);

      markerRef.current = marker;
      map.setView([lat, lng], map.getZoom() || 16, { animate: true });
    }

    map.invalidateSize();
  }, [lat, lng]);

  return (
    <div className="space-y-1.5">
      <div
        className={`w-full ${heightClass} rounded-2xl overflow-hidden border border-indigo-200 bg-slate-800 relative z-0 cursor-crosshair`}
      >
        <div ref={containerRef} className="h-full w-full" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>Haz clic en el minimapa para colocar o mover la casa del alumno.</span>
        {lat !== null && lng !== null ? (
          <span className="font-mono font-semibold text-indigo-700">
            {lat.toFixed(5)}, {lng.toFixed(5)}
          </span>
        ) : (
          <span className="text-amber-700 font-semibold">Sin coordenadas seleccionadas</span>
        )}
      </div>
    </div>
  );
}