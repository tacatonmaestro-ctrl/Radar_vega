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

interface SearchOption {
  id: string;
  label: string;
  sublabel?: string;
}

interface SearchableSelectProps {
  label?: string;
  placeholder: string;
  emptyLabel: string;
  options: SearchOption[];
  value: string;
  onChange: (id: string) => void;
  compact?: boolean;
}

function SearchableSelect({
  label,
  placeholder,
  emptyLabel,
  options,
  value,
  onChange,
  compact = false,
}: SearchableSelectProps) {
  const selectedOption = options.find((opt) => opt.id === value);
  const [query, setQuery] = useState(selectedOption ? selectedOption.label : '');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const current = options.find((opt) => opt.id === value);
    setQuery(current ? current.label : '');
  }, [value, options]);

  const filtered = options.filter((opt) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      opt.label.toLowerCase().includes(q) ||
      (opt.sublabel && opt.sublabel.toLowerCase().includes(q))
    );
  });

  return (
    <div className="relative">
      {label && (
        <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 160)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            if (e.target.value === '') onChange('');
          }}
          placeholder={placeholder}
          className={`w-full rounded-xl border border-slate-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 pr-8 ${
            compact ? 'px-3 py-2 bg-white text-xs font-medium' : 'px-3.5 py-2.5 bg-slate-50 text-sm'
          }`}
        />
        {value && (
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              setQuery('');
              onChange('');
              setOpen(false);
            }}
            title="Quitar asignación"
            className="absolute right-2.5 text-slate-400 hover:text-rose-600 text-xs font-bold cursor-pointer"
          >
            ✕
          </button>
        )}
      </div>

      {open && (
        <div className="absolute z-30 mt-1 w-full max-h-52 overflow-y-auto rounded-xl bg-white border border-slate-200 shadow-xl py-1 text-left">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              setQuery('');
              onChange('');
              setOpen(false);
            }}
            className="w-full px-3 py-2 text-left text-xs text-slate-500 hover:bg-slate-50 border-b border-slate-100 cursor-pointer"
          >
            {emptyLabel}
          </button>

          {filtered.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-slate-400">Sin coincidencias</div>
          ) : (
            filtered.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setQuery(opt.label);
                  onChange(opt.id);
                  setOpen(false);
                }}
                className={`w-full px-3 py-2 text-left hover:bg-blue-50 transition-colors cursor-pointer ${
                  opt.id === value ? 'bg-blue-50/80 font-bold text-blue-800' : 'text-slate-800'
                }`}
              >
                <p className="text-xs font-semibold">{opt.label}</p>
                {opt.sublabel && <p className="text-[11px] text-slate-500">{opt.sublabel}</p>}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export default function AdminPanel({ currentUser, onLogout }: AdminPanelProps) {
  const [activeTab, setActiveTab] = useState<'buses' | 'users' | 'students'>('users');

  const [profiles, setProfiles] = useState<ProfileItem[]>([]);
  const [buses, setBuses] = useState<BusItem[]>([]);
  const [students, setStudents] = useState<StudentItem[]>([]);

  const [loadingData, setLoadingData] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Buscadores de listas
  const [userSearch, setUserSearch] = useState('');
  const [busSearch, setBusSearch] = useState('');
  const [studentSearch, setStudentSearch] = useState('');

  // Crear usuario nuevo (correo + contraseña)
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newRole, setNewRole] = useState<'driver' | 'parent' | 'admin'>('driver');
  const [newPhone, setNewPhone] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);

  // Editar usuario existente
  const [selectedProfileId, setSelectedProfileId] = useState('');
  const [editFullName, setEditFullName] = useState('');
  const [editRole, setEditRole] = useState<'driver' | 'parent' | 'admin'>('driver');
  const [editPhone, setEditPhone] = useState('');
  const [updatingProfile, setUpdatingProfile] = useState(false);

  // Formulario Bus
  const [plateNumber, setPlateNumber] = useState('');
  const [routeName, setRouteName] = useState('');
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [isBusActive, setIsBusActive] = useState(true);
  const [savingBus, setSavingBus] = useState(false);

  // Formulario Estudiante
  const [studentName, setStudentName] = useState('');
  const [pickupAddress, setPickupAddress] = useState('');
  const [selectedParentId, setSelectedParentId] = useState('');
  const [selectedBusId, setSelectedBusId] = useState('');
  const [savingStudent, setSavingStudent] = useState(false);

  function syncEditForm(list: ProfileItem[], preferredId?: string) {
    if (list.length === 0) {
      setSelectedProfileId('');
      setEditFullName('');
      setEditPhone('');
      return;
    }
    const target = list.find((p) => p.id === (preferredId || selectedProfileId)) || list[0];
    setSelectedProfileId(target.id);
    setEditFullName(target.full_name);
    setEditRole(
      target.role === 'admin' || target.role === 'driver' || target.role === 'parent'
        ? target.role
        : 'parent'
    );
    setEditPhone(target.phone ?? '');
  }

  async function loadAllAdminData(preferredProfileId?: string) {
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
      setErrorMsg(`Error perfiles: ${profilesRes.error.message}`);
    } else {
      const list = profilesRes.data ?? [];
      setProfiles(list);
      syncEditForm(list, preferredProfileId);
    }

    if (busesRes.error) setErrorMsg(`Error buses: ${busesRes.error.message}`);
    else setBuses(busesRes.data ?? []);

    if (studentsRes.error) setErrorMsg(`Error estudiantes: ${studentsRes.error.message}`);
    else setStudents(studentsRes.data ?? []);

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

  const driverOptions: SearchOption[] = drivers.map((d) => ({
    id: d.id,
    label: d.full_name,
    sublabel: d.phone ? `Tel: ${d.phone}` : 'Chofer',
  }));

  const parentOptions: SearchOption[] = parents.map((p) => ({
    id: p.id,
    label: p.full_name,
    sublabel: p.phone ? `Tel: ${p.phone}` : 'Encargado',
  }));

  const busOptions: SearchOption[] = buses.map((b) => ({
    id: b.id,
    label: `${b.plate_number} · ${b.route_name}`,
    sublabel: b.is_active ? 'Activo' : 'Inactivo',
  }));

  const allProfileOptions: SearchOption[] = profiles.map((p) => ({
    id: p.id,
    label: p.full_name,
    sublabel: `${p.role}${p.phone ? ` · Tel: ${p.phone}` : ''}`,
  }));

  function getProfileName(id: string | null) {
    if (!id) return 'Sin asignar';
    const found = profiles.find((p) => p.id === id);
    return found ? found.full_name : id.slice(0, 8) + '...';
  }

  function getBusLabel(id: string | null) {
    if (!id) return 'Sin bus';
    const found = buses.find((b) => b.id === id);
    return found ? `${found.plate_number} · ${found.route_name}` : id.slice(0, 8) + '...';
  }

  // Listas filtradas por buscador
  const filteredProfiles = profiles.filter((p) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      p.full_name.toLowerCase().includes(q) ||
      p.role.toLowerCase().includes(q) ||
      (p.phone && p.phone.toLowerCase().includes(q))
    );
  });

  const filteredBuses = buses.filter((b) => {
    const q = busSearch.trim().toLowerCase();
    if (!q) return true;
    const driverName = getProfileName(b.driver_id).toLowerCase();
    return (
      b.plate_number.toLowerCase().includes(q) ||
      b.route_name.toLowerCase().includes(q) ||
      driverName.includes(q)
    );
  });

  const filteredStudents = students.filter((st) => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return true;
    const parentName = getProfileName(st.parent_id).toLowerCase();
    const busText = getBusLabel(st.bus_id).toLowerCase();
    return (
      st.full_name.toLowerCase().includes(q) ||
      st.pickup_address.toLowerCase().includes(q) ||
      parentName.includes(q) ||
      busText.includes(q)
    );
  });

  async function handleCreateNewUser(e: React.FormEvent) {
    e.preventDefault();
    clearAlerts();
    setCreatingUser(true);

    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: newEmail.trim(),
          password: newPassword,
          full_name: newFullName.trim(),
          role: newRole,
          phone: newPhone.trim() || null,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(data.error || 'No se pudo crear el usuario.');
      } else {
        setStatusMsg(
          `Usuario "${newFullName.trim()}" (${newEmail.trim()}) creado con rol ${newRole}.`
        );
        setNewEmail('');
        setNewPassword('');
        setNewFullName('');
        setNewPhone('');
        setNewRole('driver');
        await loadAllAdminData(data.user?.id);
      }
    } catch {
      setErrorMsg('Error de red al crear el usuario.');
    }

    setCreatingUser(false);
  }

  async function handleUpdateExistingProfile(e: React.FormEvent) {
    e.preventDefault();
    clearAlerts();

    if (!selectedProfileId) {
      setErrorMsg('Selecciona un usuario existente.');
      return;
    }

    setUpdatingProfile(true);

    const { data, error } = await supabase
      .from('profiles')
      .update({
        full_name: editFullName.trim(),
        role: editRole,
        phone: editPhone.trim() || null,
      })
      .eq('id', selectedProfileId)
      .select()
      .maybeSingle();

    if (error) {
      setErrorMsg(`No se pudo actualizar el perfil: ${error.message}`);
    } else if (!data) {
      setErrorMsg('No se guardó el cambio en la base de datos.');
    } else {
      setStatusMsg(`Perfil "${data.full_name}" actualizado como ${data.role}.`);
      await loadAllAdminData(data.id);
    }

    setUpdatingProfile(false);
  }

  async function handleCreateBus(e: React.FormEvent) {
    e.preventDefault();
    clearAlerts();
    setSavingBus(true);

    const { data, error } = await supabase
      .from('buses')
      .insert({
        plate_number: plateNumber.trim().toUpperCase(),
        route_name: routeName.trim(),
        driver_id: selectedDriverId || null,
        is_active: isBusActive,
      })
      .select()
      .maybeSingle();

    if (error) {
      setErrorMsg(`No se pudo crear el bus: ${error.message}`);
    } else if (!data) {
      setErrorMsg('No se insertó el bus.');
    } else {
      setStatusMsg(`Bus ${data.plate_number} agregado a la flota.`);
      setPlateNumber('');
      setRouteName('');
      setSelectedDriverId('');
      setIsBusActive(true);
      await loadAllAdminData();
    }
    setSavingBus(false);
  }

  async function handleUpdateBus(busId: string, driverId: string | null, active: boolean) {
    clearAlerts();
    const { data, error } = await supabase
      .from('buses')
      .update({ driver_id: driverId || null, is_active: active })
      .eq('id', busId)
      .select()
      .maybeSingle();

    if (error) setErrorMsg(`No se pudo actualizar el bus: ${error.message}`);
    else if (!data) setErrorMsg('No se actualizó el bus.');
    else {
      setStatusMsg('Configuración del bus actualizada.');
      await loadAllAdminData();
    }
  }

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
      .maybeSingle();

    if (error) {
      setErrorMsg(`No se pudo registrar el estudiante: ${error.message}`);
      setSavingStudent(false);
      return;
    }

    if (!createdStudent) {
      setErrorMsg('No se insertó el estudiante.');
      setSavingStudent(false);
      return;
    }

    if (createdStudent.bus_id) {
      const today = new Date().toISOString().split('T')[0];
      await supabase.from('student_trips').insert({
        student_id: createdStudent.id,
        bus_id: createdStudent.bus_id,
        trip_date: today,
        status: 'pending',
      });
    }

    setStatusMsg(`Estudiante "${createdStudent.full_name}" registrado correctamente.`);
    setStudentName('');
    setPickupAddress('');
    setSelectedParentId('');
    setSelectedBusId('');
    await loadAllAdminData();
    setSavingStudent(false);
  }

  async function handleUpdateStudentAssignment(
    studentId: string,
    parentId: string | null,
    busId: string | null
  ) {
    clearAlerts();
    const { data, error } = await supabase
      .from('students')
      .update({ parent_id: parentId || null, bus_id: busId || null })
      .eq('id', studentId)
      .select()
      .maybeSingle();

    if (error) setErrorMsg(`Error al reasignar: ${error.message}`);
    else if (!data) setErrorMsg('No se actualizó el estudiante.');
    else {
      setStatusMsg('Asignación actualizada.');
      await loadAllAdminData();
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100 via-slate-50 to-slate-200/70 text-slate-900">
      <header className="sticky top-0 z-20 bg-slate-950/95 backdrop-blur-md text-white border-b border-white/10 shadow-lg">
        <div className="max-w-6xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center text-amber-300 font-black text-lg">
              RV
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight">
                Radar Vega · Centro de Control
              </h1>
              <p className="text-xs text-slate-400">
                Admin: <span className="text-slate-200 font-semibold">{currentUser.full_name}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => loadAllAdminData()}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold transition-all cursor-pointer"
            >
              Sincronizar
            </button>
            <button
              onClick={onLogout}
              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-sm transition-all cursor-pointer"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Buses</p>
            <p className="text-3xl font-extrabold text-slate-900 mt-1">{buses.length}</p>
          </div>
          <div className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wider text-blue-500">Choferes</p>
            <p className="text-3xl font-extrabold text-blue-700 mt-1">{drivers.length}</p>
          </div>
          <div className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-600">Papás</p>
            <p className="text-3xl font-extrabold text-emerald-700 mt-1">{parents.length}</p>
          </div>
          <div className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-500">Estudiantes</p>
            <p className="text-3xl font-extrabold text-indigo-700 mt-1">{students.length}</p>
          </div>
        </div>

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

        <div className="inline-flex flex-wrap gap-2 p-1.5 rounded-2xl bg-slate-200/70 border border-slate-300/60">
          {[
            { id: 'users', label: 'Choferes y Papás' },
            { id: 'buses', label: 'Flota y Rutas' },
            { id: 'students', label: 'Estudiantes' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                clearAlerts();
                setActiveTab(tab.id as 'buses' | 'users' | 'students');
              }}
              className={`px-4 py-2 rounded-xl text-sm font-bold transition-all cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-white/60'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loadingData ? (
          <div className="rounded-3xl bg-white border border-slate-200 p-10 text-center text-slate-500 font-medium shadow-sm">
            Cargando registros desde Supabase...
          </div>
        ) : (
          <>
            {activeTab === 'users' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="space-y-6">
                  <form
                    onSubmit={handleCreateNewUser}
                    className="rounded-3xl bg-white border border-slate-200/90 p-6 space-y-4 shadow-sm"
                  >
                    <h2 className="text-lg font-extrabold text-slate-900">Crear nuevo usuario</h2>
                    <p className="text-xs text-slate-500">
                      Crea cuenta con correo y contraseña para choferes o papás.
                    </p>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                        Correo electrónico
                      </label>
                      <input
                        type="email"
                        required
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        placeholder="brayan@correo.com"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                        Contraseña
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Mínimo 6 caracteres"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                        Nombre completo
                      </label>
                      <input
                        type="text"
                        required
                        value={newFullName}
                        onChange={(e) => setNewFullName(e.target.value)}
                        placeholder="Ej. Brayan López"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                        Rol
                      </label>
                      <select
                        value={newRole}
                        onChange={(e) =>
                          setNewRole(e.target.value as 'driver' | 'parent' | 'admin')
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="driver">driver (Chofer)</option>
                        <option value="parent">parent (Papá / Mamá)</option>
                        <option value="admin">admin (Administrador)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                        Teléfono
                      </label>
                      <input
                        type="text"
                        value={newPhone}
                        onChange={(e) => setNewPhone(e.target.value)}
                        placeholder="Ej. 38777262"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={creatingUser}
                      className="w-full py-3 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] disabled:opacity-60 text-white font-bold text-sm shadow-md shadow-blue-600/20 transition-all cursor-pointer"
                    >
                      {creatingUser ? 'Creando usuario...' : 'Crear usuario'}
                    </button>
                  </form>

                  <form
                    onSubmit={handleUpdateExistingProfile}
                    className="rounded-3xl bg-white border border-slate-200/90 p-6 space-y-4 shadow-sm"
                  >
                    <h2 className="text-base font-extrabold text-slate-900">
                      Editar usuario existente
                    </h2>

                    <SearchableSelect
                      label="Buscar usuario"
                      placeholder="Escribe nombre para editar..."
                      emptyLabel="-- Seleccionar usuario --"
                      options={allProfileOptions}
                      value={selectedProfileId}
                      onChange={(id) => {
                        if (id) syncEditForm(profiles, id);
                      }}
                    />

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                        Nombre completo
                      </label>
                      <input
                        type="text"
                        required
                        value={editFullName}
                        onChange={(e) => setEditFullName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                        Rol
                      </label>
                      <select
                        value={editRole}
                        onChange={(e) =>
                          setEditRole(e.target.value as 'driver' | 'parent' | 'admin')
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                      >
                        <option value="driver">driver (Chofer)</option>
                        <option value="parent">parent (Papá / Mamá)</option>
                        <option value="admin">admin (Administrador)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                        Teléfono
                      </label>
                      <input
                        type="text"
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={updatingProfile}
                      className="w-full py-2.5 px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold text-sm transition-all cursor-pointer"
                    >
                      {updatingProfile ? 'Guardando...' : 'Guardar cambios'}
                    </button>
                  </form>
                </div>

                <div className="lg:col-span-2 rounded-3xl bg-white border border-slate-200/90 p-6 space-y-4 shadow-sm h-fit">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Directorio de perfiles ({filteredProfiles.length})
                    </h2>
                    <input
                      type="search"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Buscar por nombre, teléfono o rol..."
                      className="w-full sm:w-72 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  {filteredProfiles.length === 0 ? (
                    <p className="text-sm text-slate-500 py-8 text-center">
                      No se encontraron perfiles con &ldquo;{userSearch}&rdquo;.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {filteredProfiles.map((p) => (
                        <div
                          key={p.id}
                          onClick={() => syncEditForm(profiles, p.id)}
                          className="py-3.5 px-2 rounded-xl hover:bg-slate-50 flex flex-wrap items-center justify-between gap-2 cursor-pointer transition-colors"
                        >
                          <div>
                            <p className="font-bold text-slate-900">{p.full_name}</p>
                            {p.phone && <p className="text-xs text-slate-600">Tel: {p.phone}</p>}
                          </div>
                          <span
                            className={`text-xs px-3 py-1 rounded-full font-bold ${
                              p.role === 'admin'
                                ? 'bg-purple-100 text-purple-900'
                                : p.role === 'driver'
                                ? 'bg-blue-100 text-blue-900'
                                : 'bg-emerald-100 text-emerald-900'
                            }`}
                          >
                            {p.role}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'buses' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <form
                  onSubmit={handleCreateBus}
                  className="rounded-3xl bg-white border border-slate-200/90 p-6 space-y-4 shadow-sm h-fit"
                >
                  <h2 className="text-lg font-extrabold text-slate-900">Nuevo bus</h2>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                      Placa
                    </label>
                    <input
                      type="text"
                      required
                      value={plateNumber}
                      onChange={(e) => setPlateNumber(e.target.value)}
                      placeholder="Ej. P-482BGT"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                      Nombre de ruta
                    </label>
                    <input
                      type="text"
                      required
                      value={routeName}
                      onChange={(e) => setRouteName(e.target.value)}
                      placeholder="Ej. Ruta Amatitlán Norte"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                    />
                  </div>

                  <SearchableSelect
                    label="Chofer asignado"
                    placeholder="Escribe nombre del chofer..."
                    emptyLabel="-- Sin chofer asignado --"
                    options={driverOptions}
                    value={selectedDriverId}
                    onChange={setSelectedDriverId}
                  />

                  <label className="flex items-center gap-2.5 text-sm font-medium text-slate-700 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={isBusActive}
                      onChange={(e) => setIsBusActive(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600"
                    />
                    Bus habilitado en ruta
                  </label>

                  <button
                    type="submit"
                    disabled={savingBus}
                    className="w-full py-3 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-sm transition-all cursor-pointer"
                  >
                    {savingBus ? 'Guardando...' : 'Registrar bus'}
                  </button>
                </form>

                <div className="lg:col-span-2 rounded-3xl bg-white border border-slate-200/90 p-6 space-y-4 shadow-sm">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Flota registrada ({filteredBuses.length})
                    </h2>
                    <input
                      type="search"
                      value={busSearch}
                      onChange={(e) => setBusSearch(e.target.value)}
                      placeholder="Buscar placa, ruta o chofer..."
                      className="w-full sm:w-72 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  {filteredBuses.length === 0 ? (
                    <p className="text-sm text-slate-500 py-8 text-center">
                      No hay buses que coincidan con la búsqueda.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {filteredBuses.map((bus) => (
                        <div
                          key={bus.id}
                          className="p-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-extrabold text-slate-900">
                                {bus.plate_number}
                              </span>
                              <span
                                className={`text-xs px-2.5 py-0.5 rounded-full font-bold ${
                                  bus.is_active
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-slate-200 text-slate-600'
                                }`}
                              >
                                {bus.is_active ? 'Activo' : 'Inactivo'}
                              </span>
                            </div>
                            <p className="text-sm text-slate-600 font-medium">{bus.route_name}</p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Chofer: <strong>{getProfileName(bus.driver_id)}</strong>
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <div className="w-52">
                              <SearchableSelect
                                compact
                                placeholder="Escribir chofer..."
                                emptyLabel="Sin chofer"
                                options={driverOptions}
                                value={bus.driver_id ?? ''}
                                onChange={(newDriverId) =>
                                  handleUpdateBus(bus.id, newDriverId || null, bus.is_active)
                                }
                              />
                            </div>

                            <button
                              onClick={() =>
                                handleUpdateBus(bus.id, bus.driver_id, !bus.is_active)
                              }
                              className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold cursor-pointer"
                            >
                              {bus.is_active ? 'Pausar' : 'Activar'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'students' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <form
                  onSubmit={handleCreateStudent}
                  className="rounded-3xl bg-white border border-slate-200/90 p-6 space-y-4 shadow-sm h-fit"
                >
                  <h2 className="text-lg font-extrabold text-slate-900">Nuevo estudiante</h2>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                      Nombre completo
                    </label>
                    <input
                      type="text"
                      required
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      placeholder="Ej. Sofía Vega"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                      Dirección de recogida
                    </label>
                    <input
                      type="text"
                      required
                      value={pickupAddress}
                      onChange={(e) => setPickupAddress(e.target.value)}
                      placeholder="Ej. 3a Calle 5-20 Zona 1"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                    />
                  </div>

                  <SearchableSelect
                    label="Papá / Encargado"
                    placeholder="Escribe nombre del encargado..."
                    emptyLabel="-- Sin encargado asignado --"
                    options={parentOptions}
                    value={selectedParentId}
                    onChange={setSelectedParentId}
                  />

                  <SearchableSelect
                    label="Bus asignado"
                    placeholder="Escribe placa o ruta..."
                    emptyLabel="-- Sin bus asignado --"
                    options={busOptions}
                    value={selectedBusId}
                    onChange={setSelectedBusId}
                  />

                  <button
                    type="submit"
                    disabled={savingStudent}
                    className="w-full py-3 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-sm transition-all cursor-pointer"
                  >
                    {savingStudent ? 'Guardando...' : 'Registrar estudiante'}
                  </button>
                </form>

                <div className="lg:col-span-2 rounded-3xl bg-white border border-slate-200/90 p-6 space-y-4 shadow-sm">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Estudiantes y rutas asignadas ({filteredStudents.length})
                    </h2>
                    <input
                      type="search"
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder="Buscar alumno, encargado o bus..."
                      className="w-full sm:w-72 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  {filteredStudents.length === 0 ? (
                    <p className="text-sm text-slate-500 py-8 text-center">
                      No hay estudiantes que coincidan con la búsqueda.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {filteredStudents.map((st) => (
                        <div
                          key={st.id}
                          className="p-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 space-y-3"
                        >
                          <div>
                            <p className="font-extrabold text-slate-900">{st.full_name}</p>
                            <p className="text-xs text-slate-600">Recogida: {st.pickup_address}</p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Encargado: <strong>{getProfileName(st.parent_id)}</strong> · Bus:{' '}
                              <strong>{getBusLabel(st.bus_id)}</strong>
                            </p>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <SearchableSelect
                              compact
                              placeholder="Escribir nombre de encargado..."
                              emptyLabel="Sin encargado asignado"
                              options={parentOptions}
                              value={st.parent_id ?? ''}
                              onChange={(newParentId) =>
                                handleUpdateStudentAssignment(
                                  st.id,
                                  newParentId || null,
                                  st.bus_id
                                )
                              }
                            />

                            <SearchableSelect
                              compact
                              placeholder="Escribir placa o ruta..."
                              emptyLabel="Sin bus asignado"
                              options={busOptions}
                              value={st.bus_id ?? ''}
                              onChange={(newBusId) =>
                                handleUpdateStudentAssignment(
                                  st.id,
                                  st.parent_id,
                                  newBusId || null
                                )
                              }
                            />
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