'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import AdminPanel from '../components/AdminPanel';
import DriverView from '../components/DriverView';
import ParentView from '../components/ParentView';

interface Profile {
  id: string;
  full_name: string;
  role: 'admin' | 'driver' | 'parent' | string;
  phone: string | null;
}

export default function HomePage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  async function loadUserProfile(userId: string, currentEmail: string | null) {
    setUserEmail(currentEmail);
    const cleanId = userId.trim();

    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, role, phone')
      .eq('id', cleanId)
      .maybeSingle();

    if (error) {
      setProfile(null);
      setMessage(`Error al consultar perfil: ${error.message}`);
      return;
    }

    if (!data) {
      setProfile(null);
      setMessage(
        `Sesión iniciada (${cleanId.slice(0, 8)}...), pero aún no se vincula tu fila en public.profiles.`
      );
      return;
    }

    setProfile(data);
    setMessage(null);
  }

  useEffect(() => {
    async function initSession() {
      const { data } = await supabase.auth.getSession();
      if (data.session?.user) {
        await loadUserProfile(data.session.user.id, data.session.user.email ?? null);
      }
      setCheckingSession(false);
    }
    initSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (session?.user) {
        await loadUserProfile(session.user.id, session.user.email ?? null);
      } else {
        setProfile(null);
        setUserEmail(null);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) {
      setMessage(`No se pudo iniciar sesión: ${error.message}`);
      setLoading(false);
      return;
    }

    if (data.user) {
      await loadUserProfile(data.user.id, data.user.email ?? null);
    }
    setLoading(false);
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    setProfile(null);
    setUserEmail(null);
    setEmail('');
    setPassword('');
    setMessage(null);
  }

  if (checkingSession) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-950 via-blue-950 to-slate-900 p-4">
        <div className="flex flex-col items-center gap-3 text-white">
          <div className="h-10 w-10 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
          <p className="text-sm font-medium tracking-wide text-slate-200">
            Sincronizando Radar de Buses...
          </p>
        </div>
      </main>
    );
  }

  if (profile && profile.role === 'admin') {
    return <AdminPanel currentUser={profile} onLogout={handleLogout} />;
  }

  if (profile && profile.role === 'driver') {
    return <DriverView currentUser={profile} onLogout={handleLogout} />;
  }

  if (profile && profile.role === 'parent') {
    return <ParentView currentUser={profile} onLogout={handleLogout} />;
  }

  return (
    <main className="min-h-screen relative overflow-hidden flex items-center justify-center bg-gradient-to-br from-slate-950 via-blue-950 to-slate-900 p-4">
      {/* Efectos decorativos de iluminación */}
      <div className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-amber-400/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-blue-500/20 blur-3xl" />

      <div className="relative w-full max-w-md rounded-3xl bg-white/95 backdrop-blur-xl shadow-2xl border border-white/40 p-7 space-y-6 transition-all duration-300">
        <div className="text-center space-y-2">
          <div className="mx-auto inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-semibold tracking-wide">
            <span className="h-2 w-2 rounded-full bg-amber-500 animate-ping" />
            SEGURIDAD ESCOLAR EN TIEMPO REAL
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
            Radar de Buses
          </h1>
          <p className="text-sm text-slate-500">
            Acceso para administración, choferes y familias
          </p>
        </div>

        {message && (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm font-medium break-words shadow-sm">
            {message}
          </div>
        )}

        {profile ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5">
              <p className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                Sesión activa
              </p>
              <p className="text-lg font-bold text-slate-900">{profile.full_name}</p>
              <p className="text-xs text-slate-500">{userEmail}</p>
              <div className="pt-1">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-100 text-blue-900 text-xs font-bold">
                  Rol: {profile.role}
                </span>
              </div>
            </div>

            <button
              onClick={handleLogout}
              className="w-full py-3 px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] text-white font-semibold text-sm shadow-md transition-all cursor-pointer"
            >
              Cerrar sesión
            </button>
          </div>
        ) : (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Correo electrónico
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nombre@correo.com"
                className="w-full px-4 py-3 rounded-2xl border border-slate-200 bg-slate-50/70 text-slate-900 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Contraseña
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-4 py-3 rounded-2xl border border-slate-200 bg-slate-50/70 text-slate-900 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent transition-all"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60 active:scale-[0.99] text-white font-bold text-sm shadow-lg shadow-blue-600/25 transition-all cursor-pointer"
            >
              {loading ? 'Verificando acceso...' : 'Entrar al sistema'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}