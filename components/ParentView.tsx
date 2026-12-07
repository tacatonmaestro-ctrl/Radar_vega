'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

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

interface BusLocation {
  bus_id: string;
  lat: number;
  lng: number;
  updated_at: string;
}

interface ParentViewProps {
  currentUser: ProfileItem;
  onLogout: () => void;
}

export default function ParentView({ currentUser, onLogout }: ParentViewProps) {
  const [children, setChildren] = useState<StudentItem[]>([]);
  const [tripsByStudent, setTripsByStudent] = useState<Record<string, TripItem>>({});
  const [busesById, setBusesById] = useState<Record<string, BusInfo>>({});
  const [locationsByBus, setLocationsByBus] = useState<Record<string, BusLocation>>({});
  const [loading, setLoading] = useState(true);

  const todayDate = new Date().toISOString().split('T')[0];

  async function loadParentDashboard() {
    setLoading(true);

    const { data: studentsData } = await supabase
      .from('students')
      .select('id, full_name, parent_id, bus_id, pickup_address')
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

    const locMap: Record<string, BusLocation> = {};
    (locsRes.data ?? []).forEach((l) => {
      locMap[l.bus_id] = {
        bus_id: l.bus_id,
        lat: Number(l.lat),
        lng: Number(l.lng),
        updated_at: l.updated_at,
      };
    });
    setLocationsByBus(locMap);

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
          const row = payload.new as BusLocation | undefined;
          if (row && row.bus_id) {
            setLocationsByBus((prev) => ({
              ...prev,
              [row.bus_id]: {
                bus_id: row.bus_id,
                lat: Number(row.lat),
                lng: Number(row.lng),
                updated_at: row.updated_at,
              },
            }));
          }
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
            const canSeeLiveMap = tripStatus === 'picked_up';
            const bus = child.bus_id ? busesById[child.bus_id] : null;
            const loc = child.bus_id ? locationsByBus[child.bus_id] : null;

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
                    {canSeeLiveMap && (
                      <span className="h-2 w-2 rounded-full bg-amber-500 animate-ping" />
                    )}
                    {getStatusText(tripStatus)}
                  </span>
                </div>

                {canSeeLiveMap ? (
                  <div className="rounded-2xl overflow-hidden border border-amber-300/80 bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 text-white p-5 space-y-4 shadow-inner">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                        <span className="text-sm font-bold tracking-wide">
                          MAPA EN VIVO · HIJO A BORDO
                        </span>
                      </div>
                      {loc && (
                        <span className="text-[11px] font-mono text-slate-300">
                          Actualizado: {new Date(loc.updated_at).toLocaleTimeString()}
                        </span>
                      )}
                    </div>

                    {loc ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="rounded-xl bg-white/10 border border-white/10 p-4">
                          <p className="text-[11px] uppercase tracking-wider text-slate-300">
                            Coordenadas actuales del bus
                          </p>
                          <p className="text-base font-mono font-bold text-amber-300 mt-1">
                            {loc.lat.toFixed(5)}, {loc.lng.toFixed(5)}
                          </p>
                        </div>

                        <div className="rounded-xl bg-white/10 border border-white/10 p-4 flex items-center justify-between">
                          <div>
                            <p className="text-[11px] uppercase tracking-wider text-slate-300">
                              Ubicación externa
                            </p>
                            <p className="text-xs text-slate-200 mt-1">Abrir en mapa</p>
                          </div>
                          <a
                            href={`https://www.openstreetmap.org/?mlat=${loc.lat}&mlon=${loc.lng}#map=16/${loc.lat}/${loc.lng}`}
                            target="_blank"
                            rel="noreferrer"
                            className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition-all"
                          >
                            Ver mapa
                          </a>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-300">
                        Tu hijo ya fue marcado como <strong>Picked Up</strong>. Esperando la primera
                        señal GPS del bus...
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 text-xs text-slate-600 flex items-center justify-between">
                    <span>
                      Por privacidad y seguridad, el mapa en vivo se activa únicamente cuando{' '}
                      <strong>{child.full_name}</strong> está en estado <strong>Picked Up</strong>.
                    </span>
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