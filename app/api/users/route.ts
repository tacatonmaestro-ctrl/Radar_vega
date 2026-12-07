import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function POST(req: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        { error: 'Falta configurar NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.' },
        { status: 500 }
      );
    }

    const body = await req.json();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const fullName = String(body.full_name || '').trim();
    const role = String(body.role || 'parent').trim();
    const phone = body.phone ? String(body.phone).trim() : null;

    if (!email || !password || !fullName) {
      return NextResponse.json(
        { error: 'Correo, contraseña y nombre completo son obligatorios.' },
        { status: 400 }
      );
    }

    if (!['admin', 'driver', 'parent'].includes(role)) {
      return NextResponse.json({ error: 'Rol no válido.' }, { status: 400 });
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: createdAuth, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        role,
        phone,
      },
    });

    if (authError || !createdAuth.user) {
      return NextResponse.json(
        { error: authError?.message || 'No se pudo crear el usuario en Auth.' },
        { status: 400 }
      );
    }

    const userId = createdAuth.user.id;

    const { data: profileRow, error: profileError } = await supabaseAdmin
      .from('profiles')
      .upsert(
        {
          id: userId,
          full_name: fullName,
          role,
          phone,
        },
        { onConflict: 'id' }
      )
      .select()
      .single();

    if (profileError) {
      return NextResponse.json(
        { error: `Usuario creado en Auth, pero falló el perfil: ${profileError.message}` },
        { status: 400 }
      );
    }

    return NextResponse.json({ user: profileRow }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error inesperado en el servidor.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}