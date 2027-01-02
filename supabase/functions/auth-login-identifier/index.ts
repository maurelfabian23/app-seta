// supabase/functions/auth-login-identifier/index.ts
// Edge Function: Autenticación por RIF o Cédula sin exponer el correo electrónico al cliente (ALTO-02 + MED-06)
// Despliegue: supabase functions deploy auth-login-identifier --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// Rate limiter básico por instancia (complementar con WAF/Cloudflare en producción)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 60_000;
const MAX_ATTEMPTS_PER_WINDOW = 10;

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_ATTEMPTS_PER_WINDOW;
}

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

  try {
    const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    const body = await req.json().catch(() => ({}));
    const rawIdentifier = String(body?.identifier || '').trim();
    const password = String(body?.password || '').trim();

    if (!rawIdentifier || !password) {
      return new Response(JSON.stringify({ error: 'Credenciales inválidas o cuenta inactiva.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const rateKey = `${clientIp}:${rawIdentifier.toUpperCase()}`;
    if (isRateLimited(rateKey)) {
      return new Response(
        JSON.stringify({ error: 'Demasiados intentos de acceso. Intenta nuevamente en un minuto.' }),
        {
          status: 429,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const upper = rawIdentifier.toUpperCase();
    const docDigits = upper.replace(/[^0-9]/g, '');
    const docTypeMatch = upper.match(/^([VEPJGC])\-?/);
    const docType = docTypeMatch ? docTypeMatch[1] : null;

    let query = adminClient
      .from('taxpayers')
      .select('email, is_active')
      .eq('doc_number', docDigits)
      .eq('is_active', true)
      .not('email', 'is', null);

    if (docType) {
      query = query.eq('doc_type', docType);
    }

    const { data: row } = await query.limit(1).maybeSingle();
    if (!row?.email) {
      return new Response(JSON.stringify({ error: 'Credenciales inválidas o cuenta inactiva.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: signInData, error: signInErr } = await authClient.auth.signInWithPassword({
      email: String(row.email).toLowerCase(),
      password,
    });

    if (signInErr || !signInData.session) {
      return new Response(JSON.stringify({ error: 'Credenciales inválidas o cuenta inactiva.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(
      JSON.stringify({
        session: {
          access_token: signInData.session.access_token,
          refresh_token: signInData.session.refresh_token,
          expires_at: signInData.session.expires_at,
        },
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch {
    return new Response(JSON.stringify({ error: 'Credenciales inválidas o cuenta inactiva.' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
