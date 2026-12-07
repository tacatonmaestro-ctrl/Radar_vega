'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { supabase } from '../lib/supabase';
import { computeShortestRoute } from '../lib/shortestRoute';
import type { RoutePoint, StudentStop } from './LiveRouteMap';

const LiveRouteMap = dynamic(() => import('./LiveRouteMap'), {
  ssr: false,
  loading: () => (
    <div className="h-72 w-full rounded-2xl bg-slate-800/80 text-slate-300 text-xs flex items-center justify-center">
      Cargando mapa en vivo...
    </div>
  ),
});

interface ProfileItem {
  id: string;
  full_name: string;
  role: string;
  phone: string | null;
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
  picked_up_at: string | null;
  delivered_at: string | null;
}

interface BusInfo {
  id: string;
  plate_number: string;
  route_name: string;
}

interface BusLocationRow {
  bus_id: string;
  lat: number | string;
  lng: number | string;
  updated_at?: string;
  created_at?: string;
}

interface ParentViewProps {
  currentUser: ProfileItem;
  onLogout: () => void;
}

export default function ParentView({ currentUser, onLogout }: ParentViewProps) {
  const [children, setChildren] = useState<StudentItem[]>([]);
  const [tripsByStudent, setTripsByStudent] = useState<Record<string, TripItem>>({});
  const [busesById, setBusesById] = useState<Record<string, BusInfo>>({});
  const [historyByBus, setHistoryByBus] = useState<Record<string, RoutePoint[]>>({});
  const [loading, setLoading] = useState(true);

  const todayDate = new Date().toISOString().split('T')[0];

  async function loadParentDashboard() {
    setLoading(true);

    const { data: studentsData } = await supabase
      .from('students')
      .select('id, full_name, parent_id, bus_id, pickup_address, pickup_lat, pickup_lng')
      .eq('parent_id', currentUser.id)
      .order('full_name');

    const myKids = studentsData ?? [];
    setChildren(myKids);

    if (myKids.length === 0) {
      setLoading(false);
      return;
    }

    const kidIds = myKids.map((k) => k.id);
    const busIds = Array.from(
      new Set(myKids.map((k) => k.bus_id).filter((id): id is string => Boolean(id)))
    );

    const [tripsRes, busesRes, locsRes] = await Promise.all([
      supabase
        .from('student_trips')
        .select('id, student_id, bus_id, trip_date, status, picked_up_at, delivered_at')
        .in('student_id', kidIds)
        .eq('trip_date', todayDate),
      busIds.length > 0
        ? supabase.from('buses').select('id, plate_number, route_name').in('id', busIds)
        : Promise.resolve({ data: [] }),
      busIds.length > 0
        ? supabase
            .from('bus_locations')
            .select('bus_id, lat, lng, updated_at')
            .in('bus_id', busIds)
            .order('updated_at', { ascending: true })
            .limit(300)
        : Promise.resolve({ data: [] }),
    ]);

    const tripMap: Record<string, TripItem> = {};
    (tripsRes.data ?? []).forEach((t) => {
      tripMap[t.student_id] = t;
    });
    setTripsByStudent(tripMap);

    const busMap: Record<string, BusInfo> = {};
    (busesRes.data ?? []).forEach((b) => {
      busMap[b.id] = b;
    });
    setBusesById(busMap);

    const routeMap: Record<string, RoutePoint[]> = {};
    ((locsRes.data ?? []) as BusLocationRow[]).forEach((row) => {
      if (!row.bus_id) return;
      const lat = Number(row.lat);
      const lng = Number(row.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      if (!routeMap[row.bus_id]) routeMap[row.bus_id] = [];
      routeMap[row.bus_id].push({
        lat,
        lng,
        updated_at: row.updated_at || row.created_at,
      });
    });
    setHistoryByBus(routeMap);

    setLoading(false);
  }

  useEffect(() => {
    loadParentDashboard();

    const tripsChannel = supabase
      .channel('parent-trips-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'student_trips' },
        () => loadParentDashboard()
      )
      .subscribe();

    const locChannel = supabase
      .channel('parent-locations-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bus_locations' },
        (payload) => {
          const row = payload.new as BusLocationRow | undefined;
          if (!row?.bus_id) return;
          const lat = Number(row.lat);
          const lng = Number(row.lng);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

          setHistoryByBus((prev) => {
            const current = prev[row.bus_id] ?? [];
            return {
              ...prev,
              [row.bus_id]: [
                ...current.slice(-299),
                {
                  lat,
                  lng,
                  updated_at: row.updated_at || row.created_at || new Date().toISOString(),
                },
              ],
            };
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(tripsChannel);
      supabase.removeChannel(locChannel);
    };
  }, [currentUser.id]);

  function getStatusText(status: string) {
    switch (status) {
      case 'picked_up':
        return 'A bordo · En camino (Picked Up)';
      case 'delivered':
        return 'Entregado con seguridad (Delivered)';
      case 'absent':
        return 'Ausente hoy (Absent)';
      default:
        return 'Esperando recogida (Pending)';
    }
  }

  function getStatusStyle(status: string) {
    switch (status) {
      case 'picked_up':
        return 'bg-amber-100 text-amber-950 border-amber-300';
      case 'delivered':
        return 'bg-emerald-100 text-emerald-950 border-emerald-300';
      case 'absent':
        return 'bg-rose-100 text-rose-950 border-rose-300';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100 via-slate-50 to-slate-200/70 text-slate-900">
      <header className="sticky top-0 z-20 bg-slate-950/95 backdrop-blur-md text-white border-b border-white/10 shadow-lg">
        <div className="max-w-4xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-bold tracking-tight">
              Radar Vega · Portal de Familias
            </h1>
            <p className="text-xs text-slate-400">
              Bienvenido, <span className="text-slate-200 font-semibold">{currentUser.full_name}</span>
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={loadParentDashboard}
              className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold transition-all cursor-pointer"
            >
              Actualizar
            </button>
            <button
              onClick={onLogout}
              className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-all cursor-pointer"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6 space-y-5">
        {loading ? (
          <div className="rounded-3xl bg-white border border-slate-200 p-10 text-center text-slate-500">
            Consultando estado del viaje...
          </div>
        ) : children.length === 0 ? (
          <div className="rounded-3xl bg-white border border-slate-200 p-8 text-center space-y-2 shadow-sm">
            <h2 className="text-lg font-extrabold text-slate-900">Sin estudiantes vinculados</h2>
            <p className="text-sm text-slate-600">
              Solicita al administrador que asigne tu cuenta como papá/mamá en{' '}
              <strong>Estudiantes</strong>.
            </p>
          </div>
        ) : (
          children.map((child) => {
            const tripStatus = tripsByStudent[child.id]?.status ?? 'pending';
            const bus = child.bus_id ? busesById[child.bus_id] : null;
            const points = child.bus_id ? historyByBus[child.bus_id] ?? [] : [];
            const latest = points.length > 0 ? points[points.length - 1] : null;

            const hasChildCoords =
              typeof child.pickup_lat === 'number' &&
              typeof child.pickup_lng === 'number' &&
              Number.isFinite(child.pickup_lat) &&
              Number.isFinite(child.pickup_lng);

            const routeToChild = computeShortestRoute(
              latest ? { lat: latest.lat, lng: latest.lng } : null,
              hasChildCoords
                ? [
                    {
                      id: child.id,
                      full_name: child.full_name,
                      pickup_address: child.pickup_address,
                      lat: child.pickup_lat!,
                      lng: child.pickup_lng!,
                    },
                  ]
                : []
            );

            const childStop: StudentStop[] = [
              {
                id: child.id,
                full_name: child.full_name,
                pickup_address: child.pickup_address,
                lat: hasChildCoords ? child.pickup_lat! : null,
                lng: hasChildCoords ? child.pickup_lng! : null,
                order: 1,
                distanceFromPrevKm:
                  latest && hasChildCoords ? routeToChild.totalDistanceKm : undefined,
              },
            ];

            return (
              <section
                key={child.id}
                className="rounded-3xl bg-white border border-slate-200/90 p-6 space-y-5 shadow-sm transition-all"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-extrabold text-slate-900">{child.full_name}</h2>
                    <p className="text-xs text-slate-500">Punto de recogida: {child.pickup_address}</p>
                    {bus && (
                      <p className="text-xs text-slate-600 font-medium mt-0.5">
                        Bus {bus.plate_number} · {bus.route_name}
                      </p>
                    )}
                  </div>

                  <span
                    className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-xs font-extrabold ${getStatusStyle(
                      tripStatus
                    )}`}
                  >
                    {tripStatus === 'picked_up' && (
                      <span className="h-2 w-2 rounded-full bg-amber-500 animate-ping" />
                    )}
                    {getStatusText(tripStatus)}
                  </span>
                </div>

                {child.bus_id ? (
                  <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 text-white p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                        <span className="text-sm font-bold tracking-wide">
                          RECORRIDO EN VIVO · {bus ? `${bus.plate_number} (${bus.route_name})` : 'BUS'}
                        </span>
                      </div>
                      {latest?.updated_at && (
                        <span className="text-[11px] font-mono text-slate-300">
                          Última señal: {new Date(latest.updated_at).toLocaleTimeString()}
                        </span>
                      )}
                    </div>

                    <LiveRouteMap
                      points={points}
                      stops={childStop}
                      suggestedRoutePath={routeToChild.polylinePath}
                      busLabel={bus ? `${bus.plate_number} · ${bus.route_name}` : 'Bus escolar'}
                      heightClass="h-72"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                      <span>
                        {latest && hasChildCoords
                          ? `Distancia estimada a casa: ${routeToChild.totalDistanceKm} km`
                          : hasChildCoords
                          ? 'Casa marcada en el mapa · Esperando señal GPS del bus'
                          : 'Aún no se ha guardado el pin de la casa en el minimapa'}
                      </span>
                      <span>
                        <strong className="text-emerald-400">Verde punteado:</strong> Trayecto a casa ·{' '}
                        <strong className="text-blue-400">Azul:</strong> Recorrido bus
                      </span>
                    </div>

                    {latest ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 pt-1 border-t border-white/10">
                        <span className="font-mono">
                          Posición: {latest.lat.toFixed(5)}, {latest.lng.toFixed(5)} · Puntos:{' '}
                          {points.length}
                        </span>
                        <a
                          href={`https://www.openstreetmap.org/?mlat=${latest.lat}&mlon=${latest.lng}#map=16/${latest.lat}/${latest.lng}`}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-amber-300 font-semibold transition-colors"
                        >
                          Abrir en OpenStreetMap
                        </a>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-300">
                        Aún no hay coordenadas registradas para este bus hoy. En cuanto el chofer
                        active su GPS, verás el recorrido aquí automáticamente.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 text-xs text-slate-600">
                    Este estudiante aún no tiene un bus asignado.
                  </div>
                )}
              </section>
            );
          })
        )}
      </main>
    </div>
  );
}