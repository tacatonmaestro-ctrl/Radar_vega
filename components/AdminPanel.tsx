'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

interface ProfileItem {
  id: string;
  full_name: string;
  role: 'admin' | 'driver' | 'parent' | string;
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

interface AdminPanelProps {
  currentUser: ProfileItem;
  onLogout: () => void;
}

export default function AdminPanel({ currentUser, onLogout }: AdminPanelProps) {
  const [activeTab, setActiveTab] = useState<'buses' | 'users' | 'students'>('buses');

  const [profiles, setProfiles] = useState<ProfileItem[]>([]);
  const [buses, setBuses] = useState<BusItem[]>([]);
  const [students, setStudents] = useState<StudentItem[]>([]);

  const [loadingData, setLoadingData] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Estado formulario Bus
  const [plateNumber, setPlateNumber] = useState('');
  const [routeName, setRouteName] = useState('');
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [isBusActive, setIsBusActive] = useState(true);
  const [savingBus, setSavingBus] = useState(false);

  // Estado formulario Perfil (Chofer / Papá)
  const [profileAuthId, setProfileAuthId] = useState('');
  const [profileFullName, setProfileFullName] = useState('');
  const [profileRole, setProfileRole] = useState<'driver' | 'parent' | 'admin'>('driver');
  const [profilePhone, setProfilePhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Estado formulario Estudiante
  const [studentName, setStudentName] = useState('');
  const [pickupAddress, setPickupAddress] = useState('');
  const [selectedParentId, setSelectedParentId] = useState('');
  const [selectedBusId, setSelectedBusId] = useState('');
  const [savingStudent, setSavingStudent] = useState(false);

  async function loadAllAdminData() {
    setLoadingData(true);
    setErrorMsg(null);

    const [profilesRes, busesRes, studentsRes] = await Promise.all([
      supabase.from('profiles').select('id, full_name, role, phone').order('full_name'),
      supabase
        .from('buses')
        .select('id, plate_number, route_name, driver_id, is_active')
        .order('plate_number'),
      supabase
        .from('students')
        .select('id, full_name, parent_id, bus_id, pickup_address')
        .order('full_name'),
    ]);

    if (profilesRes.error) {
      setErrorMsg(`Error cargando perfiles: ${profilesRes.error.message}`);
    } else {
      setProfiles(profilesRes.data ?? []);
    }

    if (busesRes.error) {
      setErrorMsg(`Error cargando buses: ${busesRes.error.message}`);
    } else {
      setBuses(busesRes.data ?? []);
    }

    if (studentsRes.error) {
      setErrorMsg(`Error cargando estudiantes: ${studentsRes.error.message}`);
    } else {
      setStudents(studentsRes.data ?? []);
    }

    setLoadingData(false);
  }

  useEffect(() => {
    loadAllAdminData();
  }, []);

  function clearAlerts() {
    setStatusMsg(null);
    setErrorMsg(null);
  }

  const drivers = profiles.filter((p) => p.role === 'driver');
  const parents = profiles.filter((p) => p.role === 'parent');

  function getProfileName(id: string | null) {
    if (!id) return 'Sin asignar';
    const found = profiles.find((p) => p.id === id);
    return found ? found.full_name : id.slice(0, 8) + '...';
  }

  function getBusLabel(id: string | null) {
    if (!id) return 'Sin bus';
    const found = buses.find((b) => b.id === id);
    return found ? `${found.plate_number} (${found.route_name})` : id.slice(0, 8) + '...';
  }

  // Crear nuevo Bus
  async function handleCreateBus(e: React.FormEvent) {
    e.preventDefault();
    clearAlerts();
    setSavingBus(true);

    const { error } = await supabase.from('buses').insert({
      plate_number: plateNumber.trim().toUpperCase(),
      route_name: routeName.trim(),
      driver_id: selectedDriverId || null,
      is_active: isBusActive,
    });

    if (error) {
      setErrorMsg(`No se pudo crear el bus: ${error.message}`);
    } else {
      setStatusMsg('Bus registrado correctamente.');
      setPlateNumber('');
      setRouteName('');
      setSelectedDriverId('');
      setIsBusActive(true);
      await loadAllAdminData();
    }

    setSavingBus(false);
  }

  // Cambiar chofer o estado activo de un bus existente
  async function handleUpdateBus(busId: string, driverId: string | null, active: boolean) {
    clearAlerts();
    const { error } = await supabase
      .from('buses')
      .update({ driver_id: driverId || null, is_active: active })
      .eq('id', busId);

    if (error) {
      setErrorMsg(`No se pudo actualizar el bus: ${error.message}`);
    } else {
      setStatusMsg('Bus actualizado.');
      await loadAllAdminData();
    }
  }

  // Guardar / vincular perfil (Chofer / Papá / Admin) con su Auth User UID
  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    clearAlerts();
    setSavingProfile(true);

    const cleanId = profileAuthId.trim();
    const { error } = await supabase.from('profiles').upsert({
      id: cleanId,
      full_name: profileFullName.trim(),
      role: profileRole,
      phone: profilePhone.trim() || null,
    });

    if (error) {
      setErrorMsg(
        `No se pudo guardar el perfil: ${error.message}. Verifica que el UID exista primero en Authentication > Users.`
      );
    } else {
      setStatusMsg(`Perfil "${profileFullName.trim()}" guardado con rol ${profileRole}.`);
      setProfileAuthId('');
      setProfileFullName('');
      setProfilePhone('');
      setProfileRole('driver');
      await loadAllAdminData();
    }

    setSavingProfile(false);
  }

  // Crear Estudiante y generar su registro de viaje del día si tiene bus asignado
  async function handleCreateStudent(e: React.FormEvent) {
    e.preventDefault();
    clearAlerts();
    setSavingStudent(true);

    const { data: createdStudent, error } = await supabase
      .from('students')
      .insert({
        full_name: studentName.trim(),
        pickup_address: pickupAddress.trim(),
        parent_id: selectedParentId || null,
        bus_id: selectedBusId || null,
      })
      .select()
      .single();

    if (error) {
      setErrorMsg(`No se pudo registrar el estudiante: ${error.message}`);
      setSavingStudent(false);
      return;
    }

    if (createdStudent && createdStudent.bus_id) {
      const today = new Date().toISOString().split('T')[0];
      await supabase.from('student_trips').insert({
        student_id: createdStudent.id,
        bus_id: createdStudent.bus_id,
        trip_date: today,
        status: 'pending',
      });
    }

    setStatusMsg('Estudiante registrado y asignado correctamente.');
    setStudentName('');
    setPickupAddress('');
    setSelectedParentId('');
    setSelectedBusId('');
    await loadAllAdminData();
    setSavingStudent(false);
  }

  // Reasignar bus o papá a un estudiante existente
  async function handleUpdateStudentAssignment(
    studentId: string,
    parentId: string | null,
    busId: string | null
  ) {
    clearAlerts();
    const { error } = await supabase
      .from('students')
      .update({
        parent_id: parentId || null,
        bus_id: busId || null,
      })
      .eq('id', studentId);

    if (error) {
      setErrorMsg(`No se pudo actualizar la asignación: ${error.message}`);
    } else {
      setStatusMsg('Asignación del estudiante actualizada.');
      await loadAllAdminData();
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      {/* Encabezado */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Radar de Buses Escolares · Panel Admin
            </h1>
            <p className="text-xs text-slate-500">
              Sesión: <span className="font-semibold text-slate-700">{currentUser.full_name}</span>{' '}
              ({currentUser.role})
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={loadAllAdminData}
              className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium cursor-pointer"
            >
              Actualizar datos
            </button>
            <button
              onClick={onLogout}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-sm font-medium cursor-pointer"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {/* Tarjetas resumen */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-xs text-slate-500 font-medium">Buses</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{buses.length}</p>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-xs text-slate-500 font-medium">Choferes</p>
            <p className="text-2xl font-bold text-blue-700 mt-1">{drivers.length}</p>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-xs text-slate-500 font-medium">Papás</p>
            <p className="text-2xl font-bold text-emerald-700 mt-1">{parents.length}</p>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-xs text-slate-500 font-medium">Estudiantes</p>
            <p className="text-2xl font-bold text-indigo-700 mt-1">{students.length}</p>
          </div>
        </div>

        {/* Mensajes de estado o error */}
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

        {/* Pestañas de navegación */}
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => {
              clearAlerts();
              setActiveTab('buses');
            }}
            className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer ${
              activeTab === 'buses'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            1. Buses y Choferes
          </button>
          <button
            onClick={() => {
              clearAlerts();
              setActiveTab('users');
            }}
            className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer ${
              activeTab === 'users'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            2. Choferes y Papás (Perfiles)
          </button>
          <button
            onClick={() => {
              clearAlerts();
              setActiveTab('students');
            }}
            className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer ${
              activeTab === 'students'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            3. Estudiantes y Rutas
          </button>
        </div>

        {loadingData ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500">
            Cargando información desde Supabase...
          </div>
        ) : (
          <>
            {/* PESTAÑA 1: BUSES */}
            {activeTab === 'buses' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <form
                  onSubmit={handleCreateBus}
                  className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 h-fit"
                >
                  <h2 className="text-lg font-bold text-slate-900">Registrar nuevo bus</h2>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Placa del bus
                    </label>
                    <input
                      type="text"
                      required
                      value={plateNumber}
                      onChange={(e) => setPlateNumber(e.target.value)}
                      placeholder="Ej. P-482BGT"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Nombre de la ruta
                    </label>
                    <input
                      type="text"
                      required
                      value={routeName}
                      onChange={(e) => setRouteName(e.target.value)}
                      placeholder="Ej. Ruta Amatitlán Norte"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Chofer asignado
                    </label>
                    <select
                      value={selectedDriverId}
                      onChange={(e) => setSelectedDriverId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option value="">-- Sin asignar por ahora --</option>
                      {drivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.full_name} {d.phone ? `(${d.phone})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isBusActive}
                      onChange={(e) => setIsBusActive(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    Bus activo en operación
                  </label>

                  <button
                    type="submit"
                    disabled={savingBus}
                    className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-semibold text-sm cursor-pointer"
                  >
                    {savingBus ? 'Guardando...' : 'Guardar bus'}
                  </button>
                </form>

                <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <h2 className="text-lg font-bold text-slate-900">Buses registrados</h2>

                  {buses.length === 0 ? (
                    <p className="text-sm text-slate-500 py-6 text-center">
                      Aún no hay buses creados. Usa el formulario de la izquierda para agregar el
                      primero.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {buses.map((bus) => (
                        <div
                          key={bus.id}
                          className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900">{bus.plate_number}</span>
                              <span
                                className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                                  bus.is_active
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-slate-200 text-slate-600'
                                }`}
                              >
                                {bus.is_active ? 'Activo' : 'Inactivo'}
                              </span>
                            </div>
                            <p className="text-sm text-slate-600">{bus.route_name}</p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Chofer actual: <strong>{getProfileName(bus.driver_id)}</strong>
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              aria-label={`Chofer para ${bus.plate_number}`}
                              value={bus.driver_id ?? ''}
                              onChange={(e) =>
                                handleUpdateBus(bus.id, e.target.value || null, bus.is_active)
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                            >
                              <option value="">Sin chofer</option>
                              {drivers.map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.full_name}
                                </option>
                              ))}
                            </select>

                            <button
                              onClick={() =>
                                handleUpdateBus(bus.id, bus.driver_id, !bus.is_active)
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-medium cursor-pointer"
                            >
                              {bus.is_active ? 'Desactivar' : 'Activar'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* PESTAÑA 2: PERFILES (CHOFERES Y PAPÁS) */}
            {activeTab === 'users' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <form
                  onSubmit={handleSaveProfile}
                  className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 h-fit"
                >
                  <h2 className="text-lg font-bold text-slate-900">
                    Vincular perfil de usuario
                  </h2>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Primero crea el usuario en <strong>Supabase → Authentication → Users</strong> y
                    pega aquí su <strong>User UID</strong> para asignarle rol de Chofer o Papá.
                  </p>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      User UID (de Authentication)
                    </label>
                    <input
                      type="text"
                      required
                      value={profileAuthId}
                      onChange={(e) => setProfileAuthId(e.target.value)}
                      placeholder="Ej. 433f112f-b40f-46e4-bf21-..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Nombre completo
                    </label>
                    <input
                      type="text"
                      required
                      value={profileFullName}
                      onChange={(e) => setProfileFullName(e.target.value)}
                      placeholder="Ej. Carlos Méndez"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Rol</label>
                    <select
                      value={profileRole}
                      onChange={(e) =>
                        setProfileRole(e.target.value as 'driver' | 'parent' | 'admin')
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option value="driver">driver (Chofer)</option>
                      <option value="parent">parent (Papá / Mamá)</option>
                      <option value="admin">admin (Administrador)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Teléfono (opcional)
                    </label>
                    <input
                      type="text"
                      value={profilePhone}
                      onChange={(e) => setProfilePhone(e.target.value)}
                      placeholder="Ej. 55551234"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-semibold text-sm cursor-pointer"
                  >
                    {savingProfile ? 'Guardando...' : 'Guardar perfil'}
                  </button>
                </form>

                <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <h2 className="text-lg font-bold text-slate-900">Perfiles registrados</h2>

                  <div className="divide-y divide-slate-200">
                    {profiles.map((p) => (
                      <div
                        key={p.id}
                        className="py-3 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-semibold text-slate-900">{p.full_name}</p>
                          <p className="text-xs text-slate-500 font-mono">{p.id}</p>
                          {p.phone && <p className="text-xs text-slate-600">Tel: {p.phone}</p>}
                        </div>
                        <span
                          className={`text-xs px-3 py-1 rounded-full font-semibold ${
                            p.role === 'admin'
                              ? 'bg-purple-100 text-purple-800'
                              : p.role === 'driver'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {p.role}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* PESTAÑA 3: ESTUDIANTES Y ASIGNACIONES */}
            {activeTab === 'students' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <form
                  onSubmit={handleCreateStudent}
                  className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 h-fit"
                >
                  <h2 className="text-lg font-bold text-slate-900">Registrar estudiante</h2>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Nombre del estudiante
                    </label>
                    <input
                      type="text"
                      required
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      placeholder="Ej. Sofía Vega"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Dirección de recogida
                    </label>
                    <input
                      type="text"
                      required
                      value={pickupAddress}
                      onChange={(e) => setPickupAddress(e.target.value)}
                      placeholder="Ej. 3a Calle 5-20 Zona 1, Amatitlán"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Papá o Mamá asignado
                    </label>
                    <select
                      value={selectedParentId}
                      onChange={(e) => setSelectedParentId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option value="">-- Seleccionar papá/mamá --</option>
                      {parents.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.full_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Bus asignado
                    </label>
                    <select
                      value={selectedBusId}
                      onChange={(e) => setSelectedBusId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      <option value="">-- Seleccionar bus --</option>
                      {buses.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.plate_number} · {b.route_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="submit"
                    disabled={savingStudent}
                    className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-semibold text-sm cursor-pointer"
                  >
                    {savingStudent ? 'Guardando...' : 'Guardar estudiante'}
                  </button>
                </form>

                <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <h2 className="text-lg font-bold text-slate-900">
                    Estudiantes y asignaciones actuales
                  </h2>

                  {students.length === 0 ? (
                    <p className="text-sm text-slate-500 py-6 text-center">
                      Aún no hay estudiantes registrados. Agrega uno desde el formulario.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {students.map((st) => (
                        <div
                          key={st.id}
                          className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3"
                        >
                          <div>
                            <p className="font-bold text-slate-900">{st.full_name}</p>
                            <p className="text-xs text-slate-600">Recogida: {st.pickup_address}</p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Papá: <strong>{getProfileName(st.parent_id)}</strong> · Bus:{' '}
                              <strong>{getBusLabel(st.bus_id)}</strong>
                            </p>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <select
                              aria-label={`Papá de ${st.full_name}`}
                              value={st.parent_id ?? ''}
                              onChange={(e) =>
                                handleUpdateStudentAssignment(
                                  st.id,
                                  e.target.value || null,
                                  st.bus_id
                                )
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                            >
                              <option value="">Sin papá asignado</option>
                              {parents.map((p) => (
                                <option key={p.id} value={p.id}>
                                  Papá: {p.full_name}
                                </option>
                              ))}
                            </select>

                            <select
                              aria-label={`Bus de ${st.full_name}`}
                              value={st.bus_id ?? ''}
                              onChange={(e) =>
                                handleUpdateStudentAssignment(
                                  st.id,
                                  st.parent_id,
                                  e.target.value || null
                                )
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                            >
                              <option value="">Sin bus asignado</option>
                              {buses.map((b) => (
                                <option key={b.id} value={b.id}>
                                  Bus: {b.plate_number} ({b.route_name})
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}