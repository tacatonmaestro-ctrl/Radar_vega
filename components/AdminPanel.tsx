'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { supabase } from '../lib/supabase';
import type { RoutePoint, StudentStop } from './LiveRouteMap';

const LiveRouteMap = dynamic(() => import('./LiveRouteMap'), {
  ssr: false,
  loading: () => (
    <div className="h-80 w-full rounded-2xl bg-slate-800/80 text-slate-300 text-xs flex items-center justify-center">
      Cargando mapa de flota...
    </div>
  ),
});

const StudentLocationPickerMap = dynamic(() => import('./StudentLocationPickerMap'), {
  ssr: false,
  loading: () => (
    <div className="h-56 w-full rounded-2xl bg-slate-800/80 text-slate-300 text-xs flex items-center justify-center">
      Cargando minimapa...
    </div>
  ),
});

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
  pickup_lat?: number | null;
  pickup_lng?: number | null;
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
  const [activeTab, setActiveTab] = useState<'buses' | 'users' | 'students' | 'map'>('users');

  const [profiles, setProfiles] = useState<ProfileItem[]>([]);
  const [buses, setBuses] = useState<BusItem[]>([]);
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [historyByBus, setHistoryByBus] = useState<Record<string, RoutePoint[]>>({});
  const [mapBusId, setMapBusId] = useState<string>('');

  const [loadingData, setLoadingData] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [userSearch, setUserSearch] = useState('');
  const [busSearch, setBusSearch] = useState('');
  const [studentSearch, setStudentSearch] = useState('');

  // Crear usuario nuevo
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

  // Formulario Nuevo Estudiante + minimapa
  const [studentName, setStudentName] = useState('');
  const [pickupAddress, setPickupAddress] = useState('');
  const [selectedParentId, setSelectedParentId] = useState('');
  const [selectedBusId, setSelectedBusId] = useState('');
  const [newStudentLat, setNewStudentLat] = useState<number | null>(null);
  const [newStudentLng, setNewStudentLng] = useState<number | null>(null);
  const [showNewStudentPicker, setShowNewStudentPicker] = useState(false);
  const [savingStudent, setSavingStudent] = useState(false);

  // Minimapa de edición por estudiante existente
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [draftLat, setDraftLat] = useState<number | null>(null);
  const [draftLng, setDraftLng] = useState<number | null>(null);
  const [savingCoordId, setSavingCoordId] = useState<string | null>(null);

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

    const [profilesRes, busesRes, studentsRes, locsRes] = await Promise.all([
      supabase.from('profiles').select('id, full_name, role, phone').order('full_name'),
      supabase
        .from('buses')
        .select('id, plate_number, route_name, driver_id, is_active')
        .order('plate_number'),
      supabase
        .from('students')
        .select('id, full_name, parent_id, bus_id, pickup_address, pickup_lat, pickup_lng')
        .order('full_name'),
      supabase
        .from('bus_locations')
        .select('bus_id, lat, lng, updated_at')
        .order('updated_at', { ascending: true })
        .limit(500),
    ]);

    if (profilesRes.error) {
      setErrorMsg(`Error perfiles: ${profilesRes.error.message}`);
    } else {
      const list = profilesRes.data ?? [];
      setProfiles(list);
      syncEditForm(list, preferredProfileId);
    }

    const busList = busesRes.data ?? [];
    if (busesRes.error) setErrorMsg(`Error buses: ${busesRes.error.message}`);
    else {
      setBuses(busList);
      if (busList.length > 0 && !mapBusId) {
        setMapBusId(busList[0].id);
      }
    }

    if (studentsRes.error) setErrorMsg(`Error estudiantes: ${studentsRes.error.message}`);
    else setStudents(studentsRes.data ?? []);

    const routeMap: Record<string, RoutePoint[]> = {};
    (locsRes.data ?? []).forEach((row) => {
      if (!row.bus_id) return;
      const lat = Number(row.lat);
      const lng = Number(row.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      if (!routeMap[row.bus_id]) routeMap[row.bus_id] = [];
      routeMap[row.bus_id].push({ lat, lng, updated_at: row.updated_at });
    });
    setHistoryByBus(routeMap);

    setLoadingData(false);
  }

  useEffect(() => {
    loadAllAdminData();

    const channel = supabase
      .channel('admin-locations-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bus_locations' },
        (payload) => {
          const row = payload.new as
            | {
                bus_id?: string;
                lat?: number | string;
                lng?: number | string;
                updated_at?: string;
              }
            | undefined;
          if (!row?.bus_id) return;
          const lat = Number(row.lat);
          const lng = Number(row.lng);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

          setHistoryByBus((prev) => ({
            ...prev,
            [row.bus_id!]: [
              ...(prev[row.bus_id!] ?? []).slice(-499),
              { lat, lng, updated_at: row.updated_at || new Date().toISOString() },
            ],
          }));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  function clearAlerts() {
    setStatusMsg(null);
    setErrorMsg(null);
  }

  function openStudentMiniMap(student: StudentItem) {
    clearAlerts();
    if (editingStudentId === student.id) {
      setEditingStudentId(null);
      return;
    }
    setEditingStudentId(student.id);
    setDraftLat(student.pickup_lat ?? 14.4894);
    setDraftLng(student.pickup_lng ?? -90.6153);
  }

  async function handleSaveStudentCoordinates(studentId: string, lat: number | null, lng: number | null) {
    clearAlerts();
    if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      setErrorMsg('Selecciona un punto en el minimapa antes de guardar.');
      return;
    }

    setSavingCoordId(studentId);
    const { data, error } = await supabase
      .from('students')
      .update({ pickup_lat: lat, pickup_lng: lng })
      .eq('id', studentId)
      .select('id, pickup_lat, pickup_lng')
      .maybeSingle();

    if (error) {
      setErrorMsg(`No se pudo guardar la posición: ${error.message}`);
    } else {
      const savedLat = data?.pickup_lat ?? lat;
      const savedLng = data?.pickup_lng ?? lng;
      setStudents((prev) =>
        prev.map((s) =>
          s.id === studentId ? { ...s, pickup_lat: savedLat, pickup_lng: savedLng } : s
        )
      );
      setEditingStudentId(null);
      setStatusMsg(`Posición guardada (${savedLat.toFixed(5)}, ${savedLng.toFixed(5)}).`);
    }
    setSavingCoordId(null);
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
        pickup_lat: newStudentLat,
        pickup_lng: newStudentLng,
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
    setNewStudentLat(null);
    setNewStudentLng(null);
    setShowNewStudentPicker(false);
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

  const selectedMapBus = buses.find((b) => b.id === mapBusId) ?? buses[0] ?? null;
  const selectedMapPoints = selectedMapBus ? historyByBus[selectedMapBus.id] ?? [] : [];
  const busStops: StudentStop[] = selectedMapBus
    ? students
        .filter((s) => s.bus_id === selectedMapBus.id)
        .map((s) => ({
          id: s.id,
          full_name: s.full_name,
          pickup_address: s.pickup_address,
          lat: s.pickup_lat ?? null,
          lng: s.pickup_lng ?? null,
        }))
    : [];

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
            { id: 'map', label: 'Mapa en vivo' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                clearAlerts();
                setActiveTab(tab.id as 'buses' | 'users' | 'students' | 'map');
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
                      placeholder="Ej. Ruta Amatitlán Centro"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                    />
                  </div>

                  <SearchableSelect
                    label="Chofer asignado"
                    placeholder="Buscar chofer..."
                    emptyLabel="-- Sin chofer asignado --"
                    options={driverOptions}
                    value={selectedDriverId}
                    onChange={setSelectedDriverId}
                  />

                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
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
                    className="w-full py-3 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-sm transition-all cursor-pointer"
                  >
                    {savingBus ? 'Guardando bus...' : 'Agregar bus'}
                  </button>
                </form>

                <div className="lg:col-span-2 rounded-3xl bg-white border border-slate-200/90 p-6 space-y-4 shadow-sm h-fit">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Flota registrada ({filteredBuses.length})
                    </h2>
                    <input
                      type="search"
                      value={busSearch}
                      onChange={(e) => setBusSearch(e.target.value)}
                      placeholder="Buscar por placa, ruta o chofer..."
                      className="w-full sm:w-72 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs"
                    />
                  </div>

                  {filteredBuses.length === 0 ? (
                    <p className="text-sm text-slate-500 py-8 text-center">No hay buses registrados.</p>
                  ) : (
                    <div className="space-y-4">
                      {filteredBuses.map((b) => (
                        <div
                          key={b.id}
                          className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="font-extrabold text-slate-900">
                                {b.plate_number} · {b.route_name}
                              </p>
                              <p className="text-xs text-slate-500">
                                Chofer actual: {getProfileName(b.driver_id)}
                              </p>
                            </div>
                            <span
                              className={`text-xs px-3 py-1 rounded-full font-bold ${
                                b.is_active
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {b.is_active ? 'Activo' : 'Inactivo'}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <SearchableSelect
                              compact
                              placeholder="Cambiar chofer..."
                              emptyLabel="-- Sin chofer --"
                              options={driverOptions}
                              value={b.driver_id ?? ''}
                              onChange={(newDriverId) =>
                                handleUpdateBus(b.id, newDriverId || null, b.is_active)
                              }
                            />

                            <button
                              type="button"
                              onClick={() => handleUpdateBus(b.id, b.driver_id, !b.is_active)}
                              className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer"
                            >
                              {b.is_active ? 'Marcar como inactivo' : 'Activar bus'}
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
                      placeholder="Ej. Andrea Vega"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                      Punto de recogida
                    </label>
                    <input
                      type="text"
                      required
                      value={pickupAddress}
                      onChange={(e) => setPickupAddress(e.target.value)}
                      placeholder="Ej. 9 calle 3-94 zona 1"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                    />
                  </div>

                  <SearchableSelect
                    label="Papá / Mamá"
                    placeholder="Buscar encargado..."
                    emptyLabel="-- Sin asignar --"
                    options={parentOptions}
                    value={selectedParentId}
                    onChange={setSelectedParentId}
                  />

                  <SearchableSelect
                    label="Bus asignado"
                    placeholder="Buscar bus..."
                    emptyLabel="-- Sin bus --"
                    options={busOptions}
                    value={selectedBusId}
                    onChange={setSelectedBusId}
                  />

                  <div className="space-y-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowNewStudentPicker((prev) => !prev);
                        if (newStudentLat === null || newStudentLng === null) {
                          setNewStudentLat(14.4894);
                          setNewStudentLng(-90.6153);
                        }
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-900 text-xs font-extrabold cursor-pointer"
                    >
                      {showNewStudentPicker
                        ? 'Ocultar minimapa'
                        : newStudentLat !== null && newStudentLng !== null
                        ? 'Cambiar posición en minimapa'
                        : 'Abrir minimapa para ubicar casa'}
                    </button>

                    {showNewStudentPicker && (
                      <StudentLocationPickerMap
                        lat={newStudentLat}
                        lng={newStudentLng}
                        onChange={(lat, lng) => {
                          setNewStudentLat(lat);
                          setNewStudentLng(lng);
                        }}
                        heightClass="h-48"
                      />
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={savingStudent}
                    className="w-full py-3 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-sm transition-all cursor-pointer"
                  >
                    {savingStudent ? 'Registrando...' : 'Registrar estudiante'}
                  </button>
                </form>

                <div className="lg:col-span-2 rounded-3xl bg-white border border-slate-200/90 p-6 space-y-4 shadow-sm h-fit">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Estudiantes ({filteredStudents.length})
                    </h2>
                    <input
                      type="search"
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder="Buscar por nombre, dirección, papá o bus..."
                      className="w-full sm:w-72 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs"
                    />
                  </div>

                  {filteredStudents.length === 0 ? (
                    <p className="text-sm text-slate-500 py-8 text-center">
                      No hay estudiantes registrados.
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {filteredStudents.map((st) => {
                        const hasCoords =
                          typeof st.pickup_lat === 'number' &&
                          typeof st.pickup_lng === 'number' &&
                          Number.isFinite(st.pickup_lat) &&
                          Number.isFinite(st.pickup_lng);
                        const isPicking = editingStudentId === st.id;

                        return (
                          <div
                            key={st.id}
                            className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div>
                                <p className="font-extrabold text-slate-900">{st.full_name}</p>
                                <p className="text-xs text-slate-500">
                                  Recogida: {st.pickup_address} · Papá: {getProfileName(st.parent_id)}{' '}
                                  · Bus: {getBusLabel(st.bus_id)}
                                </p>
                                <p className="text-[11px] font-mono mt-0.5">
                                  {hasCoords ? (
                                    <span className="text-indigo-700 font-semibold">
                                      Coordenadas: {st.pickup_lat!.toFixed(5)},{' '}
                                      {st.pickup_lng!.toFixed(5)}
                                    </span>
                                  ) : (
                                    <span className="text-amber-700">
                                      Sin coordenadas guardadas
                                    </span>
                                  )}
                                </p>
                              </div>

                              <button
                                type="button"
                                onClick={() => openStudentMiniMap(st)}
                                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold cursor-pointer shrink-0"
                              >
                                {isPicking ? 'Cerrar minimapa' : 'Minimapa / Posición'}
                              </button>
                            </div>

                            {isPicking && (
                              <div className="p-3 rounded-2xl bg-white border border-indigo-200 space-y-3">
                                <StudentLocationPickerMap
                                  lat={draftLat}
                                  lng={draftLng}
                                  onChange={(lat, lng) => {
                                    setDraftLat(lat);
                                    setDraftLng(lng);
                                  }}
                                  heightClass="h-56"
                                />
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditingStudentId(null)}
                                    className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                                  >
                                    Cancelar
                                  </button>
                                  <button
                                    type="button"
                                    disabled={savingCoordId === st.id}
                                    onClick={() =>
                                      handleSaveStudentCoordinates(st.id, draftLat, draftLng)
                                    }
                                    className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer"
                                  >
                                    {savingCoordId === st.id
                                      ? 'Guardando...'
                                      : 'Guardar posición'}
                                  </button>
                                </div>
                              </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <SearchableSelect
                                compact
                                placeholder="Asignar papá/mamá..."
                                emptyLabel="-- Sin papá --"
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
                                placeholder="Asignar bus..."
                                emptyLabel="-- Sin bus --"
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
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'map' && (
              <div className="rounded-3xl bg-white border border-slate-200/90 p-6 space-y-4 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Monitoreo de recorridos y casas en vivo
                    </h2>
                    <p className="text-xs text-slate-500">
                      Selecciona una unidad para ver la trayectoria del bus y las casas de los
                      alumnos.
                    </p>
                  </div>

                  <select
                    value={selectedMapBus?.id ?? ''}
                    onChange={(e) => setMapBusId(e.target.value)}
                    className="w-full sm:w-72 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold"
                  >
                    {buses.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.plate_number} · {b.route_name}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedMapBus ? (
                  <>
                    <LiveRouteMap
                      points={selectedMapPoints}
                      stops={busStops}
                      busLabel={`${selectedMapBus.plate_number} · ${selectedMapBus.route_name}`}
                      heightClass="h-80"
                    />
                    <p className="text-xs text-slate-500">
                      Puntos de ruta: <strong>{selectedMapPoints.length}</strong> · Casas con pin:{' '}
                      <strong>
                        {busStops.filter((s) => s.lat !== null && s.lng !== null).length}/
                        {busStops.length}
                      </strong>
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-slate-500 py-8 text-center">
                    Agrega un bus en <strong>Flota y Rutas</strong> para ver su recorrido.
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}