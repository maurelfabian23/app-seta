// supabase/functions/admin-create-collector/index.ts
// Edge Function: Alta atómica de recaudadores/fiscales con verificación estricta de rol admin (BAJO-07)
// Despliegue: supabase functions deploy admin-create-collector

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Método no permitido.' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';

  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'No autorizado.' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: callerUserData, error: callerErr } = await callerClient.auth.getUser();
  if (callerErr || !callerUserData?.user?.id) {
    return new Response(JSON.stringify({ error: 'Sesión inválida.' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: callerProfile } = await adminClient
    .from('taxpayers')
    .select('id, role, is_active')
    .eq('auth_user_id', callerUserData.user.id)
    .maybeSingle();

  if (!callerProfile || callerProfile.role !== 'admin' || !callerProfile.is_active) {
    return new Response(JSON.stringify({ error: 'Acceso denegado: solo administradores activos.' }), {
      status: 403,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  let createdAuthUserId: string | null = null;
  try {
    const body = await req.json();
    const docType = String(body?.doc_type || '').toUpperCase().trim();
    const docNumber = String(body?.doc_number || '').replace(/[^0-9]/g, '');
    const fullName = String(body?.full_name || '').trim();
    const areaCode = String(body?.phone_area_code || '').replace(/[^0-9]/g, '');
    const phoneNumber = String(body?.phone_number || '').replace(/[^0-9]/g, '');
    const municipio = String(body?.municipio || 'Girardot (Maracay)').trim();
    const direccionFiscal = String(body?.direccion_fiscal || '').trim();
    const email = String(body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '').trim();
    const role = body?.role === 'cobrador' ? 'cobrador' : body?.role === 'fiscal' ? 'fiscal' : null;
    const badgeNumber = String(body?.badge_number || '').trim() || null;

    if (!['V', 'E', 'P'].includes(docType) || !/^\d{6,10}$/.test(docNumber) || !role) {
      return new Response(JSON.stringify({ error: 'Datos de documento o rol inválidos.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (fullName.length < 3 || password.length < 8 || !email.includes('@')) {
      return new Response(JSON.stringify({ error: 'Nombre, correo o contraseña inválidos.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: existingDoc } = await adminClient
      .from('taxpayers')
      .select('id')
      .eq('doc_type', docType)
      .eq('doc_number', docNumber)
      .maybeSingle();

    if (existingDoc) {
      return new Response(
        JSON.stringify({ error: `El documento ${docType}-${docNumber} ya pertenece a otra cuenta.` }),
        { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        doc_type: docType,
        doc_number: docNumber,
        full_name: fullName,
        phone_area_code: areaCode,
        phone_number: phoneNumber,
        municipio,
        direccion_fiscal: direccionFiscal,
      },
    });

    if (createErr || !created?.user?.id) {
      return new Response(JSON.stringify({ error: createErr?.message || 'No se pudo crear la cuenta Auth.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    createdAuthUserId = created.user.id;

    const { data: updatedRow, error: updErr } = await adminClient
      .from('taxpayers')
      .update({
        role,
        badge_number: badgeNumber,
        tax_status: 'solvente',
        is_verified: true,
        ritea_completed: true,
        is_active: true,
      })
      .eq('auth_user_id', createdAuthUserId)
      .select('id, role')
      .maybeSingle();

    if (updErr || !updatedRow) {
      // Rollback atómico para evitar cuentas huérfanas en auth.users
      await adminClient.auth.admin.deleteUser(createdAuthUserId);
      return new Response(
        JSON.stringify({ error: updErr?.message || 'No se pudo asignar el rol en el expediente.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({
        user_id: createdAuthUserId,
        taxpayer_id: updatedRow.id,
        role: updatedRow.role,
      }),
      { status: 201, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    if (createdAuthUserId) {
      await adminClient.auth.admin.deleteUser(createdAuthUserId).catch(() => {});
    }
    return new Response(JSON.stringify({ error: err?.message || 'Error interno creando recaudador.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
