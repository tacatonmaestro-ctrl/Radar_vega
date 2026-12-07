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

  // Estado de ruta y GPS
  const [routeActive, setRouteActive] = useState(false);
  const [lastCoords, setLastCoords] = useState<{ lat: number; lng: number; updatedAt: string } | null>(
    null
  );
  const watchIdRef = useRef<number | null>(null);

  const todayDate = new Date().toISOString().split('T')[0];

  async function loadDriverWorkspace() {
    setLoading(true);
    setErrorMsg(null);

    // 1. Buscar bus asignado a este chofer
    const { data: busData, error: busError } = await supabase
      .from('buses')
      .select('id, plate_number, route_name, driver_id, is_active')
      .eq('driver_id', currentUser.id)
      .limit(1)
      .maybeSingle();

    if (busError) {
      setErrorMsg(`Error al buscar tu bus asignado: ${busError.message}`);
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

    // 2. Cargar niños asignados a ese bus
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

    // 3. Cargar nombres de papás para referencia rápida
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

    // 4. Cargar viajes del día para este bus
    const { data: tripsData, error: tripsError } = await supabase
      .from('student_trips')
      .select('id, student_id, bus_id, trip_date, status, picked_up_at, delivered_at')
      .eq('bus_id', busData.id)
      .eq('trip_date', todayDate);

    if (!tripsError) {
      const mapTrips: Record<string, TripItem> = {};
      (tripsData ?? []).forEach((t) => {
        mapTrips[t.student_id] = t;
      });
      setTripsByStudent(mapTrips);
    }

    // 5. Revisar última ubicación guardada en bus_locations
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
      setErrorMsg(`No se pudo actualizar ubicación GPS: ${error.message}`);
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
      setErrorMsg('Este dispositivo o navegador no soporta geolocalización GPS.');
      return;
    }

    setRouteActive(true);
    setStatusMsg('Ruta iniciada. Enviando ubicación GPS en tiempo real...');

    watchIdRef.current = navigator.geolocation.watchPosition(
      async (position) => {
        await pushBusLocation(position.coords.latitude, position.coords.longitude);
      },
      (err) => {
        setErrorMsg(`Error de GPS: ${err.message}. Asegúrate de permitir el acceso a la ubicación.`);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 10000,
      }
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

    const payload = {
      student_id: student.id,
      bus_id: assignedBus.id,
      trip_date: todayDate,
      status: nextStatus,
      picked_up_at:
        nextStatus === 'picked_up'
          ? existingTrip?.picked_up_at ?? nowIso
          : existingTrip?.picked_up_at ?? null,
      delivered_at: nextStatus === 'delivered' ? nowIso : existingTrip?.delivered_at ?? null,
    };

    const { data, error } = await supabase
      .from('student_trips')
      .upsert(payload, { onConflict: 'student_id,trip_date' })
      .select()
      .single();

    if (error) {
      // Si la tabla no tiene unique en (student_id, trip_date), hacemos update o insert directo
      if (existingTrip) {
        const { data: updated, error: updErr } = await supabase
          .from('student_trips')
          .update({
            status: nextStatus,
            picked_up_at:
              nextStatus === 'picked_up' ? nowIso : existingTrip.picked_up_at,
            delivered_at: nextStatus === 'delivered' ? nowIso : existingTrip.delivered_at,
          })
          .eq('id', existingTrip.id)
          .select()
          .single();

        if (updErr) {
          setErrorMsg(`No se pudo actualizar estado: ${updErr.message}`);
          return;
        }
        if (updated) {
          setTripsByStudent((prev) => ({ ...prev, [student.id]: updated }));
          setStatusMsg(`${student.full_name} marcado como ${formatStatusLabel(nextStatus)}.`);
        }
      } else {
        const { data: inserted, error: insErr } = await supabase
          .from('student_trips')
          .insert(payload)
          .select()
          .single();

        if (insErr) {
          setErrorMsg(`No se pudo crear registro de viaje: ${insErr.message}`);
          return;
        }
        if (inserted) {
          setTripsByStudent((prev) => ({ ...prev, [student.id]: inserted }));
          setStatusMsg(`${student.full_name} marcado como ${formatStatusLabel(nextStatus)}.`);
        }
      }
      return;
    }

    if (data) {
      setTripsByStudent((prev) => ({ ...prev, [student.id]: data }));
      setStatusMsg(`${student.full_name} marcado como ${formatStatusLabel(nextStatus)}.`);
    }
  }

  function formatStatusLabel(status: string) {
    switch (status) {
      case 'picked_up':
        return 'Picked Up (Recogido)';
      case 'delivered':
        return 'Delivered (Entregado)';
      case 'absent':
        return 'Absent (Ausente)';
      default:
        return 'Pending (Pendiente)';
    }
  }

  function getStatusBadgeClass(status: string) {
    switch (status) {
      case 'picked_up':
        return 'bg-amber-100 text-amber-900 border-amber-200';
      case 'delivered':
        return 'bg-emerald-100 text-emerald-900 border-emerald-200';
      case 'absent':
        return 'bg-rose-100 text-rose-900 border-rose-200';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Radar de Buses · Vista Chofer</h1>
            <p className="text-xs text-slate-500">
              Chofer: <span className="font-semibold text-slate-700">{currentUser.full_name}</span> ·
              Fecha: {todayDate}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={loadDriverWorkspace}
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold cursor-pointer"
            >
              Actualizar
            </button>
            <button
              onClick={onLogout}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6 space-y-5">
        {statusMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-medium">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-sm font-medium">
            {errorMsg}
          </div>
        )}

        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500">
            Cargando ruta y lista de estudiantes...
          </div>
        ) : !assignedBus ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-2">
            <h2 className="text-lg font-bold text-slate-900">Aún no tienes un bus asignado</h2>
            <p className="text-sm text-slate-600">
              Pídele al administrador que te asigne un bus en la pestaña{' '}
              <strong>1. Buses y Choferes</strong>.
            </p>
          </div>
        ) : (
          <>
            {/* Tarjeta de control de ruta y GPS */}
            <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-lg font-bold text-slate-900">
                      Bus {assignedBus.plate_number}
                    </span>
                    <span
                      className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${
                        routeActive
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {routeActive ? 'Ruta en curso' : 'Ruta detenida'}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600">{assignedBus.route_name}</p>
                  {lastCoords && (
                    <p className="text-xs text-slate-500 mt-1 font-mono">
                      Última posición: {lastCoords.lat.toFixed(5)}, {lastCoords.lng.toFixed(5)} (
                      {lastCoords.updatedAt})
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {!routeActive ? (
                    <button
                      onClick={handleStartRoute}
                      className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm cursor-pointer"
                    >
                      Iniciar ruta y GPS
                    </button>
                  ) : (
                    <button
                      onClick={handleStopRoute}
                      className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm cursor-pointer"
                    >
                      Detener ruta
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Lista de niños asignados */}
            <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900">
                  Estudiantes asignados ({students.length})
                </h2>
              </div>

              {students.length === 0 ? (
                <p className="text-sm text-slate-500 py-6 text-center">
                  No hay estudiantes asignados a este bus todavía.
                </p>
              ) : (
                <div className="space-y-3">
                  {students.map((student) => {
                    const currentStatus = tripsByStudent[student.id]?.status ?? 'pending';
                    return (
                      <div
                        key={student.id}
                        className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-col md:flex-row md:items-center justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-bold text-slate-900">{student.full_name}</p>
                            <span
                              className={`text-xs px-2.5 py-0.5 rounded-full border font-semibold ${getStatusBadgeClass(
                                currentStatus
                              )}`}
                            >
                              {formatStatusLabel(currentStatus)}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">
                            Dirección: {student.pickup_address}
                          </p>
                          {student.parent_id && (
                            <p className="text-xs text-slate-500">
                              Papá/Mamá: {parentNames[student.parent_id] ?? 'Asignado'}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => handleChangeStudentStatus(student, 'picked_up')}
                            className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            Picked Up
                          </button>
                          <button
                            onClick={() => handleChangeStudentStatus(student, 'delivered')}
                            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            Delivered
                          </button>
                          <button
                            onClick={() => handleChangeStudentStatus(student, 'absent')}
                            className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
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