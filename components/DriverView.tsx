'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { supabase } from '../lib/supabase';
import { computeShortestRoute } from '../lib/shortestRoute';
import type { RoutePoint, StudentStop } from './LiveRouteMap';

const LiveRouteMap = dynamic(() => import('./LiveRouteMap'), {
  ssr: false,
  loading: () => (
    <div className="h-72 w-full rounded-2xl bg-slate-800/80 text-slate-300 text-xs flex items-center justify-center animate-pulse">
      Cargando mapa del recorrido...
    </div>
  ),
});

interface ProfileItem {
  id: string;
  full_name: string;
  role: string;
  phone: string | null;
}

interface BusItem {
  id: string;
  plate_number: string;
  route_name: string;
  driver_id: string | null;
  is_active: boolean;
}

interface StudentItem {
  id: string;
  full_name: string;
  parent_id: string | null;
  bus_id: string | null;
  pickup_address: string;
  pickup_lat?: number | null;
  pickup_lng?: number | null;
}

interface TripItem {
  id: string;
  student_id: string;
  bus_id: string;
  trip_date: string;
  status: 'pending' | 'picked_up' | 'delivered' | 'absent' | string;
}

interface DriverViewProps {
  currentUser: ProfileItem;
  onLogout: () => void;
}

export default function DriverView({ currentUser, onLogout }: DriverViewProps) {
  const [bus, setBus] = useState<BusItem | null>(null);
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [tripsByStudent, setTripsByStudent] = useState<Record<string, TripItem>>({});
  const [routePoints, setRoutePoints] = useState<RoutePoint[]>([]);
  const [tracking, setTracking] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string>('EN ESPERA · GPS detenido');
  const [showMiniMap, setShowMiniMap] = useState(true);
  const [loading, setLoading] = useState(true);
  const [updatingStudentId, setUpdatingStudentId] = useState<string | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const todayDate = new Date().toISOString().split('T')[0];

  async function loadDriverWorkspace() {
    setLoading(true);

    const { data: busData } = await supabase
      .from('buses')
      .select('id, plate_number, route_name, driver_id, is_active')
      .eq('driver_id', currentUser.id)
      .limit(1)
      .maybeSingle();

    const assignedBus = busData ?? null;
    setBus(assignedBus);

    if (!assignedBus) {
      setStudents([]);
      setRoutePoints([]);
      setLoading(false);
      return;
    }

    const [studentsRes, tripsRes, locsRes] = await Promise.all([
      supabase
        .from('students')
        .select('id, full_name, parent_id, bus_id, pickup_address, pickup_lat, pickup_lng')
        .eq('bus_id', assignedBus.id)
        .order('full_name'),
      supabase
        .from('student_trips')
        .select('id, student_id, bus_id, trip_date, status')
        .eq('bus_id', assignedBus.id)
        .eq('trip_date', todayDate),
      supabase
        .from('bus_locations')
        .select('lat, lng, updated_at')
        .eq('bus_id', assignedBus.id)
        .order('updated_at', { ascending: true })
        .limit(300),
    ]);

    setStudents(studentsRes.data ?? []);

    const map: Record<string, TripItem> = {};
    (tripsRes.data ?? []).forEach((t) => {
      map[t.student_id] = t;
    });
    setTripsByStudent(map);

    const pts: RoutePoint[] = (locsRes.data ?? [])
      .map((r) => ({
        lat: Number(r.lat),
        lng: Number(r.lng),
        updated_at: r.updated_at,
      }))
      .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));

    setRoutePoints(pts);
    setLoading(false);
  }

  async function sendLocation(busId: string, lat: number, lng: number) {
    const nowIso = new Date().toISOString();
    const { error } = await supabase.from('bus_locations').insert({
      bus_id: busId,
      lat,
      lng,
      updated_at: nowIso,
    });

    if (error) {
      setGpsStatus(`Error enviando GPS: ${error.message}`);
      return;
    }

    setRoutePoints((prev) => [
      ...prev.slice(-299),
      { lat, lng, updated_at: nowIso },
    ]);
    setGpsStatus(`EN RUTA · (${lat.toFixed(5)}, ${lng.toFixed(5)})`);
  }

  function startGpsTracking() {
    if (!bus) return;
    if (!('geolocation' in navigator)) {
      setGpsStatus('Este navegador no soporta geolocalización.');
      return;
    }

    setTracking(true);
    setGpsStatus('Solicitando permiso de ubicación...');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        sendLocation(bus.id, pos.coords.latitude, pos.coords.longitude);
      },
      (err) => {
        setGpsStatus(`Permiso/GPS: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        sendLocation(bus.id, pos.coords.latitude, pos.coords.longitude);
      },
      (err) => {
        setGpsStatus(`Error GPS: ${err.message}`);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );

    watchIdRef.current = watchId;
  }

  function stopGpsTracking() {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setTracking(false);
    setGpsStatus('EN ESPERA · GPS detenido');
  }

  async function handleTripStatus(studentId: string, status: 'picked_up' | 'delivered' | 'absent') {
    if (!bus) return;
    setUpdatingStudentId(studentId);
    const existing = tripsByStudent[studentId];

    if (existing) {
      const { data } = await supabase
        .from('student_trips')
        .update({ status })
        .eq('id', existing.id)
        .select()
        .maybeSingle();

      if (data) {
        setTripsByStudent((prev) => ({ ...prev, [studentId]: data }));
      }
    } else {
      const { data } = await supabase
        .from('student_trips')
        .insert({
          student_id: studentId,
          bus_id: bus.id,
          trip_date: todayDate,
          status,
        })
        .select()
        .maybeSingle();

      if (data) {
        setTripsByStudent((prev) => ({ ...prev, [studentId]: data }));
      }
    }

    setTimeout(() => {
      setUpdatingStudentId((curr) => (curr === studentId ? null : curr));
    }, 250);
  }

  useEffect(() => {
    loadDriverWorkspace();
    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, [currentUser.id]);

  const latestPoint = routePoints.length > 0 ? routePoints[routePoints.length - 1] : null;

  const stopsWithCoords = students.filter(
    (s): s is StudentItem & { pickup_lat: number; pickup_lng: number } =>
      typeof s.pickup_lat === 'number' &&
      typeof s.pickup_lng === 'number' &&
      Number.isFinite(s.pickup_lat) &&
      Number.isFinite(s.pickup_lng)
  );

  const shortestRoute = computeShortestRoute(
    latestPoint ? { lat: latestPoint.lat, lng: latestPoint.lng } : null,
    stopsWithCoords.map((s) => ({
      id: s.id,
      full_name: s.full_name,
      pickup_address: s.pickup_address,
      lat: s.pickup_lat,
      lng: s.pickup_lng,
    }))
  );

  const mapStops: StudentStop[] = shortestRoute.orderedStops.map((s) => ({
    id: s.id,
    full_name: s.full_name,
    pickup_address: s.pickup_address,
    lat: s.lat,
    lng: s.lng,
    order: s.order,
    distanceFromPrevKm: s.distanceFromPrevKm,
  }));

  const missingCoordsCount = students.length - stopsWithCoords.length;

  const btnEffect =
    'transform-gpu transition-all duration-200 ease-out hover:-translate-y-0.5 active:scale-[0.97] active:translate-y-0 cursor-pointer';

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100 via-slate-50 to-slate-200/70 text-slate-900">
      <header className="sticky top-0 z-20 bg-slate-950/95 backdrop-blur-md text-white border-b border-white/10 shadow-lg">
        <div className="max-w-5xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-bold tracking-tight">
              Radar Vega · Consola Chofer
            </h1>
            <p className="text-xs text-slate-400">
              Chofer: <span className="text-slate-200 font-semibold">{currentUser.full_name}</span> ·{' '}
              {todayDate}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadDriverWorkspace}
              className={`px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 hover:shadow-md border border-white/15 text-xs font-semibold ${btnEffect}`}
            >
              Actualizar
            </button>
            <button
              type="button"
              onClick={onLogout}
              className={`px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 hover:shadow-lg hover:shadow-rose-600/35 text-white text-xs font-semibold shadow-sm ${btnEffect}`}
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        {loading ? (
          <div className="rounded-3xl bg-white border border-slate-200 p-10 text-center text-slate-500 animate-pulse">
            Cargando ruta y pasajeros...
          </div>
        ) : !bus ? (
          <div className="rounded-3xl bg-white border border-slate-200 p-8 text-center space-y-2">
            <h2 className="text-lg font-extrabold text-slate-900">Sin autobús asignado</h2>
            <p className="text-sm text-slate-600">
              Pide al administrador que asigne tu perfil a un autobús en <strong>Flota y Rutas</strong>.
            </p>
          </div>
        ) : (
          <>
            <section className="rounded-3xl bg-white border border-slate-200/90 p-6 space-y-4 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-extrabold text-slate-900">
                      Autobús {bus.plate_number}
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border transition-colors ${
                        tracking
                          ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {tracking && (
                        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-ping" />
                      )}
                      {tracking ? 'EN RUTA' : 'EN ESPERA'}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-600 mt-0.5">{bus.route_name}</p>
                  <p className="text-xs font-mono text-slate-500 mt-1">
                    {latestPoint
                      ? `Coordenadas: ${latestPoint.lat.toFixed(5)}, ${latestPoint.lng.toFixed(5)}${
                          latestPoint.updated_at
                            ? ` · ${new Date(latestPoint.updated_at).toLocaleTimeString()}`
                            : ''
                        }`
                      : gpsStatus}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowMiniMap((prev) => !prev)}
                    className={`px-3.5 py-2.5 rounded-2xl bg-indigo-50 hover:bg-indigo-100 hover:shadow-md hover:shadow-indigo-600/15 border border-indigo-200 text-indigo-900 text-xs font-extrabold ${btnEffect}`}
                  >
                    {showMiniMap ? 'Ocultar minimapa' : 'Ver minimapa'}
                  </button>

                  {!tracking ? (
                    <button
                      type="button"
                      onClick={startGpsTracking}
                      className={`px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 hover:shadow-lg hover:shadow-emerald-600/35 text-white text-xs font-extrabold shadow-md shadow-emerald-600/20 ${btnEffect}`}
                    >
                      Iniciar ruta y GPS
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopGpsTracking}
                      className={`px-4 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 hover:shadow-lg hover:shadow-amber-500/35 text-slate-950 text-xs font-extrabold shadow-md shadow-amber-500/20 ${btnEffect}`}
                    >
                      Detener GPS
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
                <div className={showMiniMap ? 'lg:col-span-2 space-y-2' : 'lg:col-span-3 space-y-2'}>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Mapa principal de ruta
                  </p>
                  <LiveRouteMap
                    points={routePoints}
                    stops={mapStops}
                    suggestedRoutePath={shortestRoute.polylinePath}
                    busLabel={`${bus.plate_number} · ${bus.route_name}`}
                    heightClass="h-72"
                  />
                </div>

                {showMiniMap && (
                  <div className="rounded-2xl border border-indigo-200 bg-slate-900 text-white p-3.5 space-y-2.5 shadow-md">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold tracking-wide text-indigo-300">
                        MINIMAPA DE RUTA
                      </span>
                      <span className="text-[11px] font-mono text-emerald-300">
                        {shortestRoute.totalDistanceKm} km
                      </span>
                    </div>

                    <LiveRouteMap
                      points={routePoints}
                      stops={mapStops}
                      suggestedRoutePath={shortestRoute.polylinePath}
                      busLabel={`${bus.plate_number}`}
                      heightClass="h-44"
                    />

                    <div className="text-[11px] text-slate-300 space-y-1">
                      <p>
                        Paradas en orden: <strong>{mapStops.length}</strong> de{' '}
                        <strong>{students.length}</strong>
                      </p>
                      {mapStops[0] && (
                        <p className="text-emerald-300 font-semibold truncate">
                          Siguiente: #{mapStops[0].order} {mapStops[0].full_name}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  Ruta sugerida: <strong>{shortestRoute.totalDistanceKm} km</strong> · Puntos de
                  pasajeros: <strong>{mapStops.length}</strong>
                </span>
                <span>
                  <strong className="text-emerald-700">Verde:</strong> Línea de ruta ·{' '}
                  <strong className="text-blue-600">Azul:</strong> Recorrido real
                </span>
              </div>

              {missingCoordsCount > 0 && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  Hay {missingCoordsCount} pasajero(s) sin coordenadas guardadas. El administrador
                  puede fijar su casa en el minimapa desde <strong>Estudiantes</strong>.
                </p>
              )}

              {shortestRoute.orderedStops.length > 0 && (
                <div className="pt-2 space-y-2">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    Orden sugerido de visita (ruta más corta)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {shortestRoute.orderedStops.map((stop) => (
                      <div
                        key={stop.id}
                        className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 flex items-center justify-between gap-2 text-xs transition-transform duration-150 hover:-translate-y-0.5"
                      >
                        <div>
                          <span className="font-extrabold text-emerald-900">
                            #{stop.order} {stop.full_name}
                          </span>
                          <p className="text-[11px] text-slate-600">{stop.pickup_address}</p>
                        </div>
                        <span className="font-mono text-[11px] font-bold text-emerald-800 shrink-0">
                          {stop.distanceFromPrevKm} km
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <section className="rounded-3xl bg-white border border-slate-200/90 p-6 space-y-4 shadow-sm">
              <h2 className="text-lg font-extrabold text-slate-900">
                Pasajeros del día ({students.length})
              </h2>

              {students.length === 0 ? (
                <p className="text-sm text-slate-500">No hay pasajeros asignados a este autobús.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {students.map((st) => {
                    const currentStatus = tripsByStudent[st.id]?.status ?? 'pending';
                    const isBusy = updatingStudentId === st.id;

                    return (
                      <div
                        key={st.id}
                        className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div>
                          <p className="font-bold text-slate-900">{st.full_name}</p>
                          <p className="text-xs text-slate-500">
                            {st.pickup_address}{' '}
                            {typeof st.pickup_lat === 'number' && typeof st.pickup_lng === 'number'
                              ? `· (${st.pickup_lat.toFixed(4)}, ${st.pickup_lng.toFixed(4)})`
                              : '· Sin coordenada'}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleTripStatus(st.id, 'picked_up')}
                            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold ${btnEffect} ${
                              currentStatus === 'picked_up'
                                ? 'bg-amber-400 text-slate-950 shadow-md shadow-amber-400/35 ring-2 ring-amber-300'
                                : 'bg-slate-100 hover:bg-amber-100 hover:shadow-sm text-slate-800'
                            }`}
                          >
                            Recogido
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleTripStatus(st.id, 'delivered')}
                            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold ${btnEffect} ${
                              currentStatus === 'delivered'
                                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/35 ring-2 ring-emerald-300'
                                : 'bg-slate-100 hover:bg-emerald-100 hover:shadow-sm text-slate-800'
                            }`}
                          >
                            Entregado
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleTripStatus(st.id, 'absent')}
                            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold ${btnEffect} ${
                              currentStatus === 'absent'
                                ? 'bg-rose-600 text-white shadow-md shadow-rose-600/35 ring-2 ring-rose-300'
                                : 'bg-slate-100 hover:bg-rose-100 hover:shadow-sm text-slate-800'
                            }`}
                          >
                            Ausente
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}