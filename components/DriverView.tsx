'use client';

import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';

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

interface DriverViewProps {
  currentUser: ProfileItem;
  onLogout: () => void;
}

type TripStatus = 'pending' | 'picked_up' | 'delivered' | 'absent';

export default function DriverView({ currentUser, onLogout }: DriverViewProps) {
  const [assignedBus, setAssignedBus] = useState<BusItem | null>(null);
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [tripsByStudent, setTripsByStudent] = useState<Record<string, TripItem>>({});
  const [parentNames, setParentNames] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [routeActive, setRouteActive] = useState(false);
  const [lastCoords, setLastCoords] = useState<{
    lat: number;
    lng: number;
    updatedAt: string;
  } | null>(null);
  const watchIdRef = useRef<number | null>(null);

  const todayDate = new Date().toISOString().split('T')[0];

  async function loadDriverWorkspace() {
    setLoading(true);
    setErrorMsg(null);

    const { data: busData, error: busError } = await supabase
      .from('buses')
      .select('id, plate_number, route_name, driver_id, is_active')
      .eq('driver_id', currentUser.id)
      .limit(1)
      .maybeSingle();

    if (busError) {
      setErrorMsg(`Error al cargar tu bus: ${busError.message}`);
      setLoading(false);
      return;
    }

    if (!busData) {
      setAssignedBus(null);
      setStudents([]);
      setLoading(false);
      return;
    }

    setAssignedBus(busData);

    const { data: studentsData, error: studentsError } = await supabase
      .from('students')
      .select('id, full_name, parent_id, bus_id, pickup_address')
      .eq('bus_id', busData.id)
      .order('full_name');

    if (studentsError) {
      setErrorMsg(`Error al cargar estudiantes: ${studentsError.message}`);
      setLoading(false);
      return;
    }

    const listStudents = studentsData ?? [];
    setStudents(listStudents);

    const parentIds = Array.from(
      new Set(listStudents.map((s) => s.parent_id).filter((id): id is string => Boolean(id)))
    );

    if (parentIds.length > 0) {
      const { data: parentsData } = await supabase
        .from('profiles')
        .select('id, full_name')
        .in('id', parentIds);

      const mapParents: Record<string, string> = {};
      (parentsData ?? []).forEach((p) => {
        mapParents[p.id] = p.full_name;
      });
      setParentNames(mapParents);
    }

    const { data: tripsData } = await supabase
      .from('student_trips')
      .select('id, student_id, bus_id, trip_date, status, picked_up_at, delivered_at')
      .eq('bus_id', busData.id)
      .eq('trip_date', todayDate);

    const mapTrips: Record<string, TripItem> = {};
    (tripsData ?? []).forEach((t) => {
      mapTrips[t.student_id] = t;
    });
    setTripsByStudent(mapTrips);

    const { data: locData } = await supabase
      .from('bus_locations')
      .select('bus_id, lat, lng, updated_at')
      .eq('bus_id', busData.id)
      .maybeSingle();

    if (locData) {
      setLastCoords({
        lat: Number(locData.lat),
        lng: Number(locData.lng),
        updatedAt: new Date(locData.updated_at).toLocaleTimeString(),
      });
    }

    setLoading(false);
  }

  useEffect(() => {
    loadDriverWorkspace();
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, [currentUser.id]);

  async function pushBusLocation(lat: number, lng: number) {
    if (!assignedBus) return;
    const nowIso = new Date().toISOString();

    const { error } = await supabase.from('bus_locations').upsert({
      bus_id: assignedBus.id,
      lat,
      lng,
      updated_at: nowIso,
    });

    if (error) {
      setErrorMsg(`No se pudo enviar GPS: ${error.message}`);
    } else {
      setLastCoords({
        lat,
        lng,
        updatedAt: new Date(nowIso).toLocaleTimeString(),
      });
    }
  }

  function handleStartRoute() {
    setErrorMsg(null);
    setStatusMsg(null);

    if (!assignedBus) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrorMsg('Este dispositivo no soporta geolocalización.');
      return;
    }

    setRouteActive(true);
    setStatusMsg('Ruta activa · Transmitiendo ubicación GPS en tiempo real.');

    watchIdRef.current = navigator.geolocation.watchPosition(
      async (position) => {
        await pushBusLocation(position.coords.latitude, position.coords.longitude);
      },
      (err) => {
        setErrorMsg(`GPS: ${err.message}. Verifica permisos de ubicación.`);
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
    );
  }

  function handleStopRoute() {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setRouteActive(false);
    setStatusMsg('Ruta detenida.');
  }

  async function handleChangeStudentStatus(student: StudentItem, nextStatus: TripStatus) {
    if (!assignedBus) return;
    setErrorMsg(null);
    setStatusMsg(null);

    const existingTrip = tripsByStudent[student.id];
    const nowIso = new Date().toISOString();

    if (existingTrip) {
      const { data: updated, error: updErr } = await supabase
        .from('student_trips')
        .update({
          status: nextStatus,
          picked_up_at:
            nextStatus === 'picked_up'
              ? existingTrip.picked_up_at ?? nowIso
              : existingTrip.picked_up_at,
          delivered_at: nextStatus === 'delivered' ? nowIso : existingTrip.delivered_at,
        })
        .eq('id', existingTrip.id)
        .select()
        .single();

      if (updErr) {
        setErrorMsg(`Error al actualizar: ${updErr.message}`);
        return;
      }
      if (updated) {
        setTripsByStudent((prev) => ({ ...prev, [student.id]: updated }));
        setStatusMsg(`${student.full_name} → ${formatStatusLabel(nextStatus)}`);
      }
    } else {
      const { data: inserted, error: insErr } = await supabase
        .from('student_trips')
        .insert({
          student_id: student.id,
          bus_id: assignedBus.id,
          trip_date: todayDate,
          status: nextStatus,
          picked_up_at: nextStatus === 'picked_up' ? nowIso : null,
          delivered_at: nextStatus === 'delivered' ? nowIso : null,
        })
        .select()
        .single();

      if (insErr) {
        setErrorMsg(`Error al crear viaje: ${insErr.message}`);
        return;
      }
      if (inserted) {
        setTripsByStudent((prev) => ({ ...prev, [student.id]: inserted }));
        setStatusMsg(`${student.full_name} → ${formatStatusLabel(nextStatus)}`);
      }
    }
  }

  function formatStatusLabel(status: string) {
    switch (status) {
      case 'picked_up':
        return 'Picked Up · Recogido';
      case 'delivered':
        return 'Delivered · Entregado';
      case 'absent':
        return 'Absent · Ausente';
      default:
        return 'Pending · Pendiente';
    }
  }

  function getStatusBadgeClass(status: string) {
    switch (status) {
      case 'picked_up':
        return 'bg-amber-100 text-amber-900 border-amber-300';
      case 'delivered':
        return 'bg-emerald-100 text-emerald-900 border-emerald-300';
      case 'absent':
        return 'bg-rose-100 text-rose-900 border-rose-300';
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
              Radar Vega · Consola Chofer
            </h1>
            <p className="text-xs text-slate-400">
              Chofer: <span className="text-slate-200 font-semibold">{currentUser.full_name}</span> ·{' '}
              {todayDate}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={loadDriverWorkspace}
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
        {statusMsg && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-semibold shadow-sm">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-sm font-semibold shadow-sm">
            {errorMsg}
          </div>
        )}

        {loading ? (
          <div className="rounded-3xl bg-white border border-slate-200 p-10 text-center text-slate-500">
            Cargando ruta asignada...
          </div>
        ) : !assignedBus ? (
          <div className="rounded-3xl bg-white border border-slate-200 p-8 text-center space-y-2 shadow-sm">
            <h2 className="text-lg font-extrabold text-slate-900">Sin bus asignado</h2>
            <p className="text-sm text-slate-600">
              Solicita al administrador que asigne tu usuario a un bus en <strong>Flota y Rutas</strong>.
            </p>
          </div>
        ) : (
          <>
            <section className="rounded-3xl bg-white border border-slate-200/90 p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <span className="text-xl font-extrabold text-slate-900">
                      Bus {assignedBus.plate_number}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs px-3 py-1 rounded-full font-bold ${
                        routeActive
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {routeActive && (
                        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-ping" />
                      )}
                      {routeActive ? 'GPS EN VIVO' : 'EN ESPERA'}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600 font-medium">{assignedBus.route_name}</p>
                  {lastCoords && (
                    <p className="text-xs text-slate-500 font-mono pt-0.5">
                      Coords: {lastCoords.lat.toFixed(5)}, {lastCoords.lng.toFixed(5)} ·{' '}
                      {lastCoords.updatedAt}
                    </p>
                  )}
                </div>

                <div>
                  {!routeActive ? (
                    <button
                      onClick={handleStartRoute}
                      className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 active:scale-[0.99] text-white font-bold text-sm shadow-lg shadow-emerald-600/20 transition-all cursor-pointer"
                    >
                      Iniciar ruta y GPS
                    </button>
                  ) : (
                    <button
                      onClick={handleStopRoute}
                      className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-rose-600 hover:bg-rose-700 active:scale-[0.99] text-white font-bold text-sm shadow-lg shadow-rose-600/20 transition-all cursor-pointer"
                    >
                      Detener ruta
                    </button>
                  )}
                </div>
              </div>
            </section>

            <section className="rounded-3xl bg-white border border-slate-200/90 p-6 space-y-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-extrabold text-slate-900">
                  Pasajeros del día ({students.length})
                </h2>
              </div>

              {students.length === 0 ? (
                <p className="text-sm text-slate-500 py-8 text-center">
                  No hay estudiantes asignados a este bus.
                </p>
              ) : (
                <div className="space-y-3">
                  {students.map((student) => {
                    const currentStatus = tripsByStudent[student.id]?.status ?? 'pending';
                    return (
                      <div
                        key={student.id}
                        className="p-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-extrabold text-slate-900">{student.full_name}</p>
                            <span
                              className={`text-xs px-2.5 py-0.5 rounded-full border font-bold ${getStatusBadgeClass(
                                currentStatus
                              )}`}
                            >
                              {formatStatusLabel(currentStatus)}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">{student.pickup_address}</p>
                          {student.parent_id && (
                            <p className="text-xs text-slate-500">
                              Papá/Mamá: {parentNames[student.parent_id] ?? 'Asignado'}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => handleChangeStudentStatus(student, 'picked_up')}
                            className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 active:scale-[0.98] text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
                          >
                            Picked Up
                          </button>
                          <button
                            onClick={() => handleChangeStudentStatus(student, 'delivered')}
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
                          >
                            Delivered
                          </button>
                          <button
                            onClick={() => handleChangeStudentStatus(student, 'absent')}
                            className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
                          >
                            Absent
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